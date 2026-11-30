import { randomUUID } from "node:crypto";
import { open } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { nabegheModel, openPaidModels, reviewedPricing } from "./paid-models.mjs";
import { cloudGateway, cloudListing } from "./gateway-catalog.mjs";

const tasks = ["chat", "analysis", "code", "translation"];
const modes = ["codex", "siwc", "api-key", "local"];
const modelRef = /^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_./:\-]{0,126}$/i;
const validInt = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
export const creatorSiwcAgent = "jarvis-siwc";
const siwcSlots = new Map([["siwc-luna", "luna"], ["siwc-astra", "astra"]]);
const siwcChecks = ["planUsageGranted", "includedAllowanceOnly", "apiKeyDisabled",
  "gatewayRetriesDisabled", "singleBillableCall", "completeUsageMetering", "supportedLocation"];
const siwcModel = /^openai\/gpt-(?:6(?:\.[0-9]+)?|5\.6)-(luna|astra)$/u;
const dayMs = 86_400_000;
const cooldown = 60_000;
export const routingModes = ["free-first", "balanced", "quality", "manual"];

export async function loadModelPolicy(path = process.env.JARVIS_MODEL_POLICY_FILE, { requireReview = false, requirePlans = false, allowPaid = false, allowCreatorSiwc = false } = {}) {
  if (path === undefined) return null;
  if (!isAbsolute(path)) throw Error("Use an absolute owner-only model policy file.");
  const file = await open(path);
  let source;
  try {
    const stat = await file.stat();
    if (
      !stat.isFile() ||
      stat.uid !== process.getuid() ||
      stat.mode & 0o077 ||
      stat.size > 256 * 1024
    )
      throw Error("Use an owner-only model policy file of at most 256 KiB.");
    source = await file.readFile("utf8");
  } finally {
    await file.close();
  }
  try {
    const policy = JSON.parse(source);
    if (
      !validInt(policy.dailyTokens, 1, 100_000_000) ||
      policy.dailySpendMicros !== 0 ||
      !Array.isArray(policy.routes) ||
      policy.routes.length > 40 ||
      !Array.isArray(policy.catalog?.models)
    )
      throw Error();
    const creatorSiwc = policy.mode === "creator-siwc";
    if (creatorSiwc && (!allowCreatorSiwc || requirePlans ||
        ![0, 2].includes(policy.routes.length))) throw Error();
    const byModel = new Map(policy.catalog.models.map((model) => [model.key, model]));
    const ids = new Set();
    const now = Date.now();
    const routes = policy.routes.map((route) => {
      const {
        id,
        model,
        authentication,
        cost,
        languages,
        priority,
        qualityRank,
        maxOutputTokens,
        verification,
        review,
        dailyRequests,
        allowedPlans,
      } = route;
      if (
        typeof id !== "string" ||
        !/^[a-z0-9][a-z0-9-]{0,47}$/.test(id) ||
        ids.has(id) ||
        typeof model !== "string" ||
        !modelRef.test(model) ||
        !modes.includes(authentication) ||
        !["free", "paid", "unknown"].includes(cost) ||
        !Array.isArray(languages) ||
        languages.length === 0 ||
        languages.some((language) => !["fa", "en"].includes(language)) ||
        !Array.isArray(route.tasks) ||
        route.tasks.length === 0 ||
        route.tasks.some((task) => !tasks.includes(task)) ||
        !validInt(priority, 0, 1000) ||
        (qualityRank !== undefined && !validInt(qualityRank, 1, 1000)) ||
        (allowedPlans !== undefined && (!Array.isArray(allowedPlans) || !allowedPlans.length ||
          allowedPlans.some((plan) => !["free", "pro", "ultra"].includes(plan)))) ||
        (dailyRequests !== undefined && !validInt(dailyRequests, 1, 100_000_000)) ||
        (review !== undefined && (!review || !validInt(review.expires, 1, Number.MAX_SAFE_INTEGER))) ||
        !validInt(maxOutputTokens, 1, 2048)
      )
        throw Error();
      const slot = creatorSiwc ? siwcSlots.get(id) : null;
      if (creatorSiwc && (!slot || siwcModel.exec(model)?.[1] !== slot || authentication !== "siwc" ||
          cost !== "free" || dailyRequests !== 3 || allowedPlans !== undefined ||
          !languages.includes("fa") || !route.tasks.includes("chat"))) throw Error();
      const siwcApproved = Boolean(slot && review?.expires > now && review.expires <= now + dayMs &&
        siwcChecks.every((key) => verification?.[key] === true));
      ids.add(id);
      const discovered = byModel.get(model);
      const input =
        typeof discovered?.input === "string"
          ? discovered.input
              .split("+")
              .filter((kind) => ["text", "image", "audio", "video"].includes(kind))
          : [];
      const contextWindow = validInt(discovered?.contextWindow, 2, 10_000_000)
        ? discovered.contextWindow
        : null;
      const available = discovered?.available === true;
      const provider = model.split("/")[0];
      const pricing = allowPaid && !requirePlans && cost === "paid" ? reviewedPricing(route, now) : null;
      const verified = (authentication !== "siwc" || siwcApproved) && verification?.authentication === true &&
        verification?.eligibility === true && verification?.gatewayFallbacksDisabled === true &&
        (cost === "free" ? verification?.noCharge === true && provider.toLowerCase() !== "nabeghe" : Boolean(pricing));
      const reviewApproved = review?.accountScope === true && review?.dataRetention === true &&
        review?.quota === true && review?.effectiveToolPolicy === true;
      const gateway = cloudGateway(model);
      const listing = cloudListing(policy.cloudCatalog, model, now);
      const cloudApproved = !gateway || (
        authentication === "api-key" && reviewApproved && listing?.fixedModel && listing.textOnly &&
        listing.pricing === "listed_zero" && review?.commercialUse === true &&
        review?.enforcedZeroCost === true && dailyRequests !== undefined
      );
      const eligible =
        verified && cloudApproved &&
        (!(requireReview || creatorSiwc) || reviewApproved) &&
        (!requirePlans || Array.isArray(allowedPlans)) &&
        available &&
        input.includes("text") &&
        contextWindow !== null &&
        maxOutputTokens < contextWindow &&
        (cost === "free" || Boolean(pricing && reviewApproved));
      return {
        id,
        model,
        provider,
        ...(pricing && { pricing }),
        ...(slot && { creatorSiwc: slot }),
        ...(gateway ? { catalogPricing: listing?.pricing ?? "unknown", catalogExpires: listing?.expires ?? null } : {}),
        authentication,
        cost,
        languages,
        priority,
        qualityRank: qualityRank ?? null,
        maxOutputTokens,
        tasks: route.tasks,
        input,
        capabilities: {
          text: input.includes("text"),
          reasoning: route.tasks.includes("analysis"),
          vision: !slot && !gateway && input.includes("image"),
          multimodal: !slot && !gateway && input.length > 1,
          // OpenClaw's model inventory reports input modalities, not speech services.
          speechRecognition: "unverified",
          speechSynthesis: "unverified",
          imageGeneration: "unverified",
          videoGeneration: "unverified",
        },
        contextWindow,
        available,
        verified: verified && (!requireReview || reviewApproved),
        eligible,
        reviewExpires: pricing ? pricing.expires : listing ? Math.min(review?.expires ?? listing.expires, listing.expires) : review?.expires ?? null,
        dailyRequests: dailyRequests ?? null,
        allowedPlans: allowedPlans ?? [],
        estimatedSpendMicros: eligible && cost === "free" ? 0 : null,
      };
    });
    return { dailyTokens: policy.dailyTokens, dailySpendMicros: 0, routes, ...(creatorSiwc && { creatorSiwc: true }) };
  } catch {
    throw Error("Invalid model policy. Use the OpenClaw catalog and documented approval fields.");
  }
}

export function taskFor(message) {
  if (/^(?:translate|ترجمه)(?:\b|\s|:)/iu.test(message)) return "translation";
  if (/^(?:code|implement|write code|کد|برنامه‌نویسی)(?:\b|\s|:)/iu.test(message)) return "code";
  if (/^(?:analyze|analyse|compare|تحلیل|مقایسه)(?:\b|\s|:)/iu.test(message)) return "analysis";
  return "chat";
}

export function readUsage(usage) {
  const input = usage?.input_tokens,
    output = usage?.output_tokens,
    total = usage?.total_tokens;
  return validInt(input, 0, 100_000_000) &&
    validInt(output, 0, 100_000_000) &&
    validInt(total, Math.max(1, input + output), 100_000_000)
    ? { input, output, total }
    : null;
}

export function createModelRegistry(db, policy, { evidence = "unverified_runtime" } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS model_pauses (id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS model_attempts (
      id TEXT PRIMARY KEY, route TEXT NOT NULL, model TEXT NOT NULL,
      started INTEGER NOT NULL, reserved INTEGER NOT NULL, status TEXT NOT NULL,
      input INTEGER, output INTEGER, total INTEGER, latency INTEGER
    );
    CREATE INDEX IF NOT EXISTS model_attempts_day ON model_attempts(started);
    CREATE INDEX IF NOT EXISTS model_attempts_route ON model_attempts(route, started);
  `);
  db.exec("BEGIN IMMEDIATE");
  try {
    const columns = db.prepare("PRAGMA table_info(model_attempts)").all();
    if (!columns.some(({ name }) => name === "strategy"))
      db.exec("ALTER TABLE model_attempts ADD COLUMN strategy TEXT NOT NULL DEFAULT 'free-first'");
    if (!columns.some(({ name }) => name === "task"))
      db.exec("ALTER TABLE model_attempts ADD COLUMN task TEXT");
    if (!columns.some(({ name }) => name === "evidence"))
      db.exec("ALTER TABLE model_attempts ADD COLUMN evidence TEXT NOT NULL DEFAULT 'legacy_unknown'");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  const paidRoutes = policy.routes.filter((route) => route.eligible && route.pricing);
  if (paidRoutes.length > 1) throw Error("Configure one reviewed Nabeghe paid route.");
  const paidRoute = paidRoutes[0] ?? policy.routes.find((route) => route.cost === "paid" && route.model === nabegheModel);
  const paid = (paidRoute || db.prepare("SELECT 1 FROM sqlite_schema WHERE name='model_paid_attempts'").get()) &&
    openPaidModels(db);
  const reviewed = (route, now) => route.eligible && (route.reviewExpires === null || route.reviewExpires > now);
  const routeUsage = db.prepare(`SELECT COUNT(*) AS n FROM model_attempts
    WHERE route=? AND model=? AND started>=? AND status<>'rejected'`);
  const siwcHeld = db.prepare(`SELECT 1 FROM model_attempts WHERE route=? AND model=?
    AND (status IN ('pending','limit_exceeded') OR (status IN ('uncertain','completed') AND total IS NULL)) LIMIT 1`);
  const siwcUsage = db.prepare("SELECT COUNT(*) AS n FROM model_attempts WHERE model=? AND started>=?");
  const isHeld = (route) => route.creatorSiwc && Boolean(siwcHeld.get(route.id, route.model));
  const publicRoute = (route, now, owner = null) => {
    const held = isHeld(route);
    const paused = held || Boolean(pausedRoute.get(route.id));
    const last = db
      .prepare(
        "SELECT status, started, latency FROM model_attempts WHERE route=? AND model=? ORDER BY started DESC, rowid DESC LIMIT 1",
      )
      .get(route.id, route.model);
    const health = !last
      ? "unknown"
      : last.status === "completed"
        ? "healthy"
        : route.creatorSiwc && last.status === "rejected"
          ? "retryable"
          : last.status === "pending" && now - last.started < 120_000
          ? "busy"
          : now - last.started < cooldown
            ? "cooldown"
            : "retryable";
    const eligible = reviewed(route, now) && (route.cost === "free" || paid?.inspect(route, owner, now).state === "approved");
    return {
      ...route,
      ...(route.catalogExpires !== undefined && { catalogPricing: route.catalogExpires > now ? route.catalogPricing : "unknown" }),
      eligible, estimatedSpendMicros: eligible ? route.estimatedSpendMicros : null,
      paused, ...(route.creatorSiwc && { accountingHeld: Boolean(held) }), health, latencyMs: last?.latency ?? null,
      requestsRemaining: route.dailyRequests === null ? null
        : Math.max(0, route.dailyRequests - (route.creatorSiwc
          ? siwcUsage.get(route.model, Math.floor(now / dayMs) * dayMs).n
          : routeUsage.get(route.id, route.model, Math.floor(now / dayMs) * dayMs).n)),
    };
  };
  const use = (now) =>
    db
      .prepare(`
    SELECT COALESCE(SUM(CASE WHEN total IS NOT NULL THEN total WHEN status <> 'rejected'
      THEN reserved ELSE 0 END),0) AS chargedTokens,
      COALESCE(SUM(total),0) AS measuredTokens,
      COUNT(*) AS attempts, COUNT(total) AS attemptsWithReceipts,
      SUM(CASE WHEN status IN ('uncertain','rejected') THEN 1 ELSE 0 END) AS failedOrUncertain,
      COALESCE(SUM(CASE WHEN status <> 'rejected' AND total IS NULL THEN 1 ELSE 0 END),0) AS unmeasured
    FROM model_attempts WHERE started >= ?
  `)
      .get(Math.floor(now / dayMs) * dayMs);
  const pausedRoute = db.prepare("SELECT 1 FROM model_pauses WHERE id=?");
  const matchesPlan = (route, plan) => !plan || route.allowedPlans.includes(plan);
  const eligible = (language, plan) => policy.routes.some((route) => reviewed(route, Date.now()) &&
    route.cost === "free" && !isHeld(route) && matchesPlan(route, plan) && (!language || route.languages.includes(language)) && !pausedRoute.get(route.id));
  return {
    creatorSiwc: Boolean(policy.creatorSiwc),
    hasTextRoute: (plan) => eligible(null, plan),
    hasPersianRoute: (plan) => eligible("fa", plan),
    forPlan(plan) {
      const now = Date.now();
      return policy.routes.filter((route) => !route.creatorSiwc && matchesPlan(route, plan))
        .map((route) => publicRoute(route, now))
        .filter((route) => route.eligible && !route.paused)
        .map(({ id, model, provider, languages, requestsRemaining }) => ({ id, model, provider, languages, requestsRemaining, eligible: true, paused: false }));
    },
    hasPaidRoute(owner, now = Date.now()) {
      return Boolean(paidRoute && reviewed(paidRoute, now) && !pausedRoute.get(paidRoute.id) &&
        paid.inspect(paidRoute, owner, now).state === "approved");
    },
    approvePaid(owner, terms, limits, now = Date.now()) {
      if (!paidRoute || !reviewed(paidRoute, now)) return false;
      db.exec("BEGIN IMMEDIATE");
      try {
        const approved = paid.approve(paidRoute, owner, terms, limits, now);
        db.exec("COMMIT");
        return approved;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    stopPaid() {
      if (!paid) return false;
      paid.stop();
      return true;
    },
    inspect(now = Date.now(), owner = null) {
      return {
        routes: policy.routes.map((route) => publicRoute(route, now, owner)),
        ...(paid && { paid: paid.inspect(paidRoute, owner, now) }),
        routingModes,
        ...(policy.creatorSiwc && { creatorSiwc: true }),
        evidence,
        lastSelection:
          db
            .prepare(`
          SELECT route,model,strategy,task,status FROM model_attempts
          WHERE route NOT LIKE 'vision:%' ORDER BY started DESC,rowid DESC LIMIT 1
        `)
            .get() ?? null,
        usage: use(now),
        dailyTokens: policy.dailyTokens,
        dailySpendMicros: policy.dailySpendMicros,
      };
    },
    setPaused(id, paused) {
      const route = policy.routes.find((item) => item.id === id);
      if (!route || typeof paused !== "boolean" || (!paused && (!reviewed(route, Date.now()) || isHeld(route)))) return false;
      if (paused) db.prepare("INSERT OR IGNORE INTO model_pauses VALUES (?)").run(id);
      else db.prepare("DELETE FROM model_pauses WHERE id=?").run(id);
      return true;
    },
    setProviderPaused(provider, paused) {
      const routes = policy.routes.filter((route) => route.provider === provider);
      if (!routes.length || typeof paused !== "boolean") return false;
      const selected = paused ? routes : routes.filter((route) => reviewed(route, Date.now()) && !isHeld(route));
      if (!selected.length) return false;
      db.exec("BEGIN IMMEDIATE");
      try {
        const update = db.prepare(paused ? "INSERT OR IGNORE INTO model_pauses VALUES (?)" : "DELETE FROM model_pauses WHERE id=?");
        for (const route of selected) update.run(route.id);
        db.exec("COMMIT");
        return true;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    reserve(
      message,
      exclude,
      input = message,
      { image = false, capability = image ? "vision" : "text", routeId = null, strategy = "free-first", plan = null, owner = null, paidRequestId = null } = {},
    ) {
      const now = Date.now();
      const task = taskFor(message);
      const language = /[\u0600-\u06ff]/u.test(input) ? "fa" : "en";
      db.exec("BEGIN IMMEDIATE");
      try {
        const remaining = policy.dailyTokens - use(now).chargedTokens;
        const manuallyPaid = strategy === "manual" && !plan && !image && capability === "text" && paidRoute?.id === routeId;
        const pinnedId = policy.creatorSiwc && strategy !== "manual" ? "siwc-luna" : routeId;
        if (policy.creatorSiwc && (plan || image || capability !== "text" || !siwcSlots.has(pinnedId) || !owner)) {
          db.exec("COMMIT");
          return { error: "no_model" };
        }
        const candidates = policy.routes
          .filter((route) => (route.cost === "free" && paidRequestId === null) || (manuallyPaid && route === paidRoute))
          .map((route) => publicRoute(route, now, owner))
          .filter(
            (route) =>
              route.eligible &&
              matchesPlan(route, plan) &&
              (strategy !== "quality" || route.qualityRank !== null) &&
              route.capabilities[capability] === true &&
              (!image || route.capabilities.vision) &&
              (pinnedId === null || route.id === pinnedId) &&
              !route.paused &&
              !exclude.has(route.model) &&
              route.health !== "cooldown" &&
              route.health !== "busy" &&
              route.languages.includes(language) &&
              (route.tasks.includes(task) || route.tasks.includes("chat")) &&
              Buffer.byteLength(input) + route.maxOutputTokens <= route.contextWindow,
          )
          .sort(
            (a, b) =>
              Number(b.tasks.includes(task)) - Number(a.tasks.includes(task)) ||
              (strategy === "quality" ? b.qualityRank - a.qualityRank : 0) ||
              (strategy === "balanced"
                ? Number(b.health === "healthy") - Number(a.health === "healthy") ||
                  (a.latencyMs ?? Infinity) - (b.latencyMs ?? Infinity)
                : 0) ||
              a.priority - b.priority ||
              (a.latencyMs ?? Infinity) - (b.latencyMs ?? Infinity) ||
              a.id.localeCompare(b.id),
          );
        const route = candidates.find(
          (item) => item.requestsRemaining !== 0 && item.contextWindow + item.maxOutputTokens <= remaining,
        );
        if (!route) {
          db.exec("COMMIT");
          return { error: candidates.length === 0 ? "no_model"
            : candidates.every(({ requestsRemaining }) => requestsRemaining === 0) ? "route_quota" : "token_budget" };
        }
        const id = randomUUID();
        if (route.cost === "paid") {
          const error = paid.reserve(route, owner, paidRequestId, id, now);
          if (error) {
            db.exec("COMMIT");
            return { error };
          }
        }
        db.prepare(`INSERT INTO model_attempts(id,route,model,started,reserved,status,strategy,task,evidence)
          VALUES (?,?,?,?,?,'pending',?,?,?)`).run(
          id,
          route.id,
          route.model,
          now,
          route.contextWindow + route.maxOutputTokens,
          strategy,
          task,
          evidence,
        );
        db.exec("COMMIT");
        return { id, route, now };
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    finish(attempt, status, usage, now = Date.now()) {
      const siwcUncertain = attempt.route.creatorSiwc && status !== "rejected" &&
        (!usage || usage.input === 0 || usage.total !== usage.input + usage.output);
      if (siwcUncertain) usage = null;
      let exceeded =
        usage &&
        ((attempt.route.creatorSiwc && usage.input > attempt.route.contextWindow) || usage.output > attempt.route.maxOutputTokens ||
          usage.total > attempt.route.contextWindow + attempt.route.maxOutputTokens);
      db.exec("BEGIN IMMEDIATE");
      try {
        const paidError = attempt.route.cost === "paid" ? paid.finish(attempt, status, usage, exceeded) : null;
        if (paidError && usage && usage.input > attempt.route.contextWindow) exceeded = true;
        const updated = db
          .prepare(`UPDATE model_attempts SET status=?,input=?,output=?,total=?,latency=?
          WHERE id=? AND status='pending'`)
          .run(
            exceeded ? "limit_exceeded" : paidError || siwcUncertain ? "uncertain" : status,
            usage?.input ?? null,
            usage?.output ?? null,
            usage?.total ?? null,
            Math.max(0, now - attempt.now),
            attempt.id,
          );
        if (updated.changes && exceeded) {
          db.prepare("INSERT OR IGNORE INTO model_pauses VALUES (?)").run(attempt.route.id);
        }
        db.exec("COMMIT");
        return paidError || (attempt.route.creatorSiwc && (siwcUncertain || exceeded) ? "siwc_metering" : null);
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
}
