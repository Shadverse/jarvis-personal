import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { request } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";

const nginx = process.env.NGINX_TEST_BINARY;
const hostname = "jarvis.shadverse.ir";

test("the Nginx candidate enforces its private TLS, forwarding, upload, rate and streaming boundaries",
  { skip: !nginx, timeout: 12000 }, async (t) => {
    const prefix = await mkdtemp(join(tmpdir(), "jarvis-f06-nginx-test-"));
    const socket = join(prefix, "product.sock");
    const cert = join(prefix, "cert.pem");
    const key = join(prefix, "key.pem");
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
      "-subj", "/CN=" + hostname, "-addext", "subjectAltName=DNS:" + hostname, "-keyout", key, "-out", cert],
    { stdio: "ignore" });
    let stream;
    const upstream = createServer((req, res) => {
      if (req.url === "/api/chat") {
        stream = res;
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write("data: first\n\n");
      } else res.end(JSON.stringify(req.headers));
    }).listen(socket);
    await once(upstream, "listening");
    const reserve = createServer().listen(0, "127.0.0.1");
    await once(reserve, "listening");
    const port = reserve.address().port;
    await new Promise((resolve) => reserve.close(resolve));
    const candidate = (await readFile(new URL("../release-template/domain.nginx.example", import.meta.url), "utf8"))
      .replace("listen 443 ssl;", "listen 127.0.0.1:" + port + " ssl;")
      .replace("/REVIEWED/tls/fullchain.pem", cert).replace("/REVIEWED/tls/private-key.pem", key)
      .replace("/REVIEWED/jarvis-private-access.conf", join(prefix, "access.conf"))
      .replace("/run/jarvis-creator/http.sock", socket);
    const config = join(prefix, "nginx.conf");
    await writeFile(join(prefix, "access.conf"), "allow 127.0.0.1; deny all;\n");
    await writeFile(config, `daemon off; master_process off; error_log stderr error; pid ${prefix}/nginx.pid;
      events {} http {
        client_body_temp_path ${prefix}/body; proxy_temp_path ${prefix}/proxy;
        fastcgi_temp_path ${prefix}/fastcgi; uwsgi_temp_path ${prefix}/uwsgi; scgi_temp_path ${prefix}/scgi;
        ${candidate}
      }`);
    const args = ["-p", prefix + "/", "-e", "stderr", "-c", config];
    const worker = spawn(nginx, args);
    const stopped = once(worker, "exit");
    t.after(async () => {
      stream?.destroy();
      worker.kill();
      await stopped;
      await new Promise((resolve) => upstream.close(resolve));
      await rm(prefix, { recursive: true, force: true });
    });
    execFileSync(nginx, [...args, "-t"], { stdio: "pipe" });
    const ca = await readFile(cert);
    const call = (path, { headers = {}, servername = hostname, payload, first } = {}) => new Promise((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, servername, ca, rejectUnauthorized: servername === hostname,
        method: payload === undefined ? "GET" : "POST", path, headers: { Host: hostname, ...headers } }, (res) => {
        const data = [];
        res.on("data", (chunk) => { data.push(chunk); if (first) first(chunk.toString()); });
        res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(data).toString() }));
        res.on("error", reject);
      });
      req.on("error", reject);
      req.end(payload);
    });

    const headers = { "X-Jarvis-Client-IP": "192.0.2.30",
      "X-Forwarded-For": "192.0.2.31", Forwarded: "for=192.0.2.32", Authorization: "fixture" };
    let forwarded;
    const startupDeadline = performance.now() + 3000;
    while (!forwarded) {
      try {
        forwarded = await call("/api/guide", { headers });
      } catch (error) {
        if (error.code !== "ECONNREFUSED" || performance.now() >= startupDeadline || worker.exitCode !== null) throw error;
        await delay(30);
      }
    }
    assert.equal(forwarded.status, 200);
    const received = JSON.parse(forwarded.body);
    assert.equal(received.host, hostname);
    assert.equal(received["x-jarvis-client-ip"], "127.0.0.1");
    for (const name of ["x-forwarded-for", "forwarded", "authorization"]) assert.ok(!(name in received));
    assert.equal((await call("/", { headers: { Host: "other.example" } })).status, 421);
    assert.equal((await call("/", { servername: "other.example" })).status, 421);
    for (const path of ["/v1/responses", "/tools/invoke", "/_openclaw/", "/ws"])
      assert.equal((await call(path)).status, 404);
    assert.equal((await call("/api/documents", { headers: { "Content-Length": 3_000_000 } })).status, 413);
    assert.equal((await call("/api/chat", { first(chunk) {
      assert.match(chunk, /data: first/u);
      stream.end();
    } })).status, 200);
    for (let i = 0; i < 11; i++) assert.equal((await call("/api/login")).status, 200);
    assert.equal((await call("/api/login", { headers: { "X-Jarvis-Client-IP": "192.0.2.22" } })).status, 429);
  });
