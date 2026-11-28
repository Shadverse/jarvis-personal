import { open } from "node:fs/promises";
import { request } from "node:http";
import { validName } from "./auth.mjs";

export async function loadGateway(env = process.env) {
  const creator = env.JARVIS_GATEWAY_CREATOR?.toLowerCase();
  const tokenFile = env.JARVIS_GATEWAY_TOKEN_FILE;
  if (!creator && !tokenFile) return null;
  const port = Number(env.JARVIS_GATEWAY_PORT || 18789);
  if (
    !tokenFile?.startsWith("/") ||
    !validName(creator) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    port === Number(env.PORT || 3000)
  ) {
    throw Error("Configure the private Gateway token file, Creator username and loopback port.");
  }
  return { creator, port, token: await readGatewayToken(tokenFile) };
}

export async function readGatewayToken(tokenFile) {
  const file = await open(tokenFile);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > 4096 || info.uid !== process.getuid() || info.mode & 0o077)
      throw Error("Use an owner-only Gateway token file.");
    const token = (await file.readFile("utf8")).trim();
    if (!/^[!-~]{32,512}$/.test(token)) throw Error("Invalid Gateway credential.");
    return token;
  } finally {
    await file.close();
  }
}

export function postResponses(address, payload, token, timeout, modelOverride, cancel) {
  return postGatewayJson("/v1/responses", address, payload, token, timeout, cancel, modelOverride);
}

export function postResearchTool(port, tool, args, token, signal) {
  if (!["web_search", "web_fetch"].includes(tool)) throw Error("Invalid research tool.");
  return postGatewayJson(
    "/tools/invoke",
    port,
    { tool, args, agentId: "research" },
    token,
    12_000,
    signal,
  );
}

function postGatewayJson(path, address, payload, token, timeout, cancel, modelOverride) {
  const body = Buffer.from(JSON.stringify(payload));
  return new Promise((resolve, reject) => {
    // A fresh direct loopback connection keeps the owner credential off environment proxies.
    const call = request(
      {
        ...(typeof address === "number" ? { host: "127.0.0.1", port: address } : { socketPath: address }),
        path,
        method: "POST",
        agent: false,
        signal: cancel
          ? AbortSignal.any([cancel, AbortSignal.timeout(timeout)])
          : AbortSignal.timeout(timeout),
        headers: {
          ...(token ? { Authorization: "Bearer " + token } : {}),
          ...(modelOverride ? { "x-openclaw-model": modelOverride } : {}),
          "Content-Type": "application/json",
          "Content-Length": body.length,
        },
      },
      resolve,
    );
    call.on("error", reject);
    call.end(body);
  });
}

export async function readGatewayJson(response, limit) {
  let size = 0;
  const chunks = [];
  for await (const chunk of response) {
    size += chunk.length;
    if (size > limit) throw Error("Gateway response exceeds the limit.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks));
}

export async function checkGateway() {
  let gateway;
  try {
    gateway = await loadGateway();
  } catch {
    return "invalid_configuration";
  }
  if (!gateway) return "not_configured";
  return probeResponses(gateway);
}

export async function probeResponses(gateway) {
  try {
    // An empty request fails the Responses schema before any model dispatch.
    // Check that anonymous access is denied before using the local credential.
    const anonymous = await postResponses(gateway.port, {}, null, 5000);
    const status = anonymous.statusCode;
    anonymous.destroy();
    if (status === 404) return "responses_unavailable";
    if (status !== 401) return "unexpected_anonymous_status";
    const authenticated = await postResponses(gateway.port, {}, gateway.token, 5000);
    const authenticatedStatus = authenticated.statusCode;
    if (authenticatedStatus !== 400) {
      authenticated.destroy();
      if (authenticatedStatus === 401 || authenticatedStatus === 403) return "credential_rejected";
      return "unexpected_authenticated_status";
    }
    const result = await readGatewayJson(authenticated, 4096);
    return result?.error?.type === "invalid_request_error"
      ? "ready_for_live_review"
      : "unexpected_validation_response";
  } catch {
    return "gateway_unreachable_or_invalid_response";
  }
}
