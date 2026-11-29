import { createHash, randomUUID } from "node:crypto";
import { open } from "node:fs/promises";
import { isIP } from "node:net";
import { isAbsolute } from "node:path";
import { postResearchTool, readGatewayJson, readGatewayToken } from "./gateway.mjs";

const lifetime = 300_000;
const credentials = (text, tokens, max) =>
  typeof text === "string" && !tokens.some((token) => text.includes(token))
    ? text.trim().slice(0, max)
    : "";

function publicHttps(value) {
  if (typeof value !== "string" || value.length > 2000) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      isIP(host.replace(/^\[|\]$/g, "")) ||
      !host.includes(".") ||
      /(?:^|\.)(?:localhost|local|internal|lan|test|invalid|home\.arpa)\.?$/u.test(host)
    )
      return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

async function privateFile(path, maxSize) {
  if (typeof path !== "string" || !isAbsolute(path)) throw Error("Invalid research policy path.");
  const file = await open(path);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.uid !== process.getuid() || stat.mode & 0o077 || stat.size > maxSize)
      throw Error("Use an owner-only research policy.");
    return await file.readFile("utf8");
  } finally {
    await file.close();
  }
}

export async function openResearch(
  creator,
  productPort,
  path = process.env.JARVIS_RESEARCH_POLICY_FILE,
) {
  if (!path) return null;
  if (!creator) throw Error("Invalid research admission.");
  const policy = JSON.parse(await privateFile(path, 16_384));
  const { port, tokenFile, provider, expires, evidence, configFile, configSha256, dailyRequests } = policy;
  const now = Date.now();
  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    port === creator.port ||
    port === productPort ||
    typeof tokenFile !== "string" ||
    !isAbsolute(tokenFile) ||
    typeof provider !== "string" ||
    !/^[a-z0-9][a-z0-9-]{0,47}$/u.test(provider) ||
    !Number.isSafeInteger(dailyRequests) || dailyRequests < 1 || dailyRequests > 1000 ||
    !Number.isSafeInteger(expires) ||
    expires <= now ||
    expires - now > 30 * 86_400_000 ||
    ![
      "officialAuth",
      "zeroMarginalCost",
      "noPaidFallbacks",
      "restrictedRuntime",
      "privateIngress", "retentionReviewed", "quotaVerified", "directGuardedFetch",
    ].every((field) => evidence?.[field] === true)
  )
    throw Error("Invalid research admission.");
  const readConfig = async () => {
    const input = await privateFile(configFile, 256_000);
    if (createHash("sha256").update(input).digest("hex") !== configSha256)
      throw Error("The reviewed research configuration changed.");
    return JSON.parse(input);
  };
  const config = await readConfig();
  const fetch = config.tools?.web?.fetch;
  if (
    fetch?.maxRedirects !== 0 || fetch.cacheTtlMinutes !== 0 ||
    fetch.useTrustedEnvProxy === true || fetch.provider || fetch.headers ||
    fetch.ssrfPolicy?.dangerouslyAllowPrivateNetwork === true || fetch.ssrfPolicy?.allowRfc2544BenchmarkRange === true ||
    fetch.ssrfPolicy?.allowIpv6UniqueLocalRange === true || fetch.ssrfPolicy?.allowedHostnames?.length ||
    config.gateway?.bind !== "loopback" ||
    config.gateway.port !== port ||
    config.gateway.auth?.mode !== "token" ||
    config.gateway.http?.endpoints?.responses?.enabled === true ||
    config.agents?.list?.length !== 1 ||
    config.agents.list[0]?.id !== "research" ||
    !Array.isArray(config.tools?.allow) ||
    config.tools.allow.length !== 2 ||
    !["web_search", "web_fetch"].every((tool) => config.tools.allow.includes(tool))
  )
    throw Error("Use an isolated read-only research Gateway.");
  const token = await readGatewayToken(tokenFile);
  if (token === creator.token) throw Error("Research requires a separate credential.");
  const tokens = [token, creator.token];
  const contexts = new Map();
  let active = false;

  async function invoke(tool, args, signal) {
    const response = await postResearchTool(port, tool, args, token, signal);
    if (response.statusCode !== 200) {
      response.destroy();
      return null;
    }
    const packet = await readGatewayJson(response, 96 * 1024);
    return packet?.ok === true ? packet.result?.details : null;
  }

  return {
    available: () => Date.now() < expires,
    clearReviews() { contexts.clear(); },
    clear(sessionId) {
      contexts.delete(sessionId);
    },
    async run(session, body, canceled, reserve) {
      if (Date.now() >= expires) return { status: 503, error: "research_unavailable" };
      const operation = body?.operation;
      if (!["search", "read"].includes(operation))
        return { status: 400, error: "research_request" };
      const deadline = AbortSignal.timeout(12_000);
      const signal = AbortSignal.any([canceled, deadline]);
      const now = Date.now();
      for (const [key, value] of contexts) if (value.expires <= now) contexts.delete(key);
      const query = operation === "search" ? credentials(body.query, tokens, 301) : "";
      const context = contexts.get(session.id);
      const source =
        operation === "read" && context?.owner === session.userId
          ? context.sources.find(({ id }) => id === body.id)
          : null;
      if (operation === "search" && (!query || query.length > 300 || /[\x00-\x1f\x7f]/u.test(query)))
        return { status: 400, error: "research_request" };
      if (operation === "read" && !source) return { status: 404, error: "research_source" };
      if (active) return { status: 429, error: "busy" };
      active = true;
      try {
        try {
          await readConfig();
        } catch {
          return { status: 503, error: "research_unavailable" };
        }
        if (signal.aborted) return deadline.aborted && !canceled.aborted ? { status: 504, error: "research_timeout" } : undefined;
        if (source?.read) return { status: 200, source: source.read };
        if (!reserve(session.userId, dailyRequests)) return { status: 429, error: "research_quota" };
        if (operation === "search") {
          const details = await invoke("web_search", { query, count: 4 }, signal);
          if (
            details?.kind !== "results" ||
            details.provider !== provider ||
            !Array.isArray(details.results) ||
            details.externalContent?.untrusted !== true ||
            details.externalContent?.wrapped !== true ||
            details.externalContent?.source !== "web_search"
          )
            return { status: 502, error: "research_failed" };
          const seen = new Set();
          const sources = [];
          for (const item of details.results.slice(0, 12)) {
            const url = publicHttps(credentials(item?.url, tokens, 2001));
            if (!url || seen.has(url)) continue;
            sources.push({
              id: randomUUID(),
              url,
              title: credentials(item.title, tokens, 220) || url,
              excerpt: credentials(item.snippet, tokens, 900),
              published: credentials(item.published, tokens, 80),
            });
            seen.add(url);
            if (sources.length === 4) break;
          }
          if (signal.aborted) return deadline.aborted && !canceled.aborted ? { status: 504, error: "research_timeout" } : undefined;
          if (!contexts.has(session.id) && contexts.size >= 32)
            contexts.delete(contexts.keys().next().value);
          const checkedAt = Date.now();
          const expiresAt = checkedAt + lifetime;
          contexts.set(session.id, { owner: session.userId, expires: expiresAt, sources });
          return { status: 200, sources, checkedAt, expiresAt, capturedQuery: query };
        }
        const details = await invoke(
          "web_fetch",
          { url: source.url, extractMode: "text", maxChars: 6000 },
          signal,
        );
        const url = publicHttps(credentials(details?.finalUrl, tokens, 2001));
        const excerpt = credentials(details?.text, tokens, 6000);
        if (
          !url || url !== source.url ||
          !excerpt || !Number.isInteger(details.status) ||
          details.status < 200 ||
          details.status > 299 ||
          details.externalContent?.untrusted !== true ||
          details.externalContent?.wrapped !== true ||
          details.externalContent?.source !== "web_fetch" || details.externalContent.provider !== undefined || details.cached === true
        )
          return { status: 502, error: "research_source_unavailable" };
        if (signal.aborted) return deadline.aborted && !canceled.aborted ? { status: 504, error: "research_timeout" } : undefined;
        const read = {
          id: source.id,
          url, verified: true,
          title: credentials(details.title, tokens, 220) || source.title,
          excerpt,
          checkedAt: Date.now(),
          truncated: details.truncated === true,
        };
        source.read = read;
        return { status: 200, source: read };
      } catch {
        if (canceled.aborted) return;
        return deadline.aborted || (signal.aborted && signal.reason?.name === "TimeoutError")
          ? { status: 504, error: "research_timeout" } : { status: 502, error: "research_failed" };
      } finally {
        active = false;
      }
    },
  };
}

const historyRetention = 30 * 86400_000;

export function openResearchHistory(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS research_history (
      id INTEGER PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      searched INTEGER NOT NULL, query TEXT NOT NULL, citations TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS research_history_owner ON research_history(owner,id DESC);
    CREATE TABLE IF NOT EXISTS research_usage (owner INTEGER REFERENCES users(id) ON DELETE CASCADE,
      day INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(owner,day));
  `);
  if (!db.prepare("PRAGMA table_info(research_history)").all().some(({ name }) => name === "project_id"))
    db.exec("ALTER TABLE research_history ADD COLUMN project_id TEXT REFERENCES workspace_projects(id) ON DELETE CASCADE");
  const recent = db.prepare("SELECT id,searched,query,citations,project_id AS projectId FROM research_history WHERE owner=? AND searched>? AND (? IS NULL OR project_id=?) ORDER BY id DESC LIMIT 25");
  const insert = db.prepare("INSERT INTO research_history(owner,searched,query,citations,project_id) VALUES (?,?,?,?,?)");
  const charge = db.prepare(`INSERT INTO research_usage VALUES (?,?,1)
    ON CONFLICT(owner,day) DO UPDATE SET attempts=attempts+1 WHERE attempts<?`);
  const deleteOne = db.prepare("DELETE FROM research_history WHERE owner=? AND id=?");
  const trim = db.prepare(`DELETE FROM research_history WHERE owner=? AND id IN (
    SELECT id FROM research_history WHERE owner=? ORDER BY id DESC LIMIT -1 OFFSET 25
  )`);
  const remove = db.prepare("DELETE FROM research_history WHERE owner=?");
  const expired = db.prepare("DELETE FROM research_history WHERE searched<=?");
  return {
    list: (owner, project = null) => recent.all(owner, Date.now() - historyRetention, project, project).map(
      ({ citations, ...entry }) => ({ ...entry, citations: JSON.parse(citations) }),
    ),
    reserve(owner, maximum) {
      return charge.run(owner, Math.floor(Date.now() / 86400000), maximum).changes === 1;
    },
    save(owner, searched, query, sources, project) {
      insert.run(owner, searched, query, JSON.stringify(sources.map(({ title, url }) => ({ title, url }))), project);
      trim.run(owner, owner);
    },
    clear: (owner) => remove.run(owner),
    remove: (owner, id) => Boolean(deleteOne.run(owner, id).changes),
    purge() {
      expired.run(Date.now() - historyRetention);
      db.prepare("DELETE FROM research_usage WHERE day < ?").run(Math.floor(Date.now() / 86400000) - 1);
    },
  };
}
