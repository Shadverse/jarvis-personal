import { createHash } from "node:crypto";
import { nabegheEndpoint } from "./nabeghe-catalog.mjs";
export { nabegheEndpoint };

export const nabegheModel = "nabeghe/openai/gpt-4o-mini";
export const paidAgent = "jarvis-paid";
const microsPerRial = 1_000_000;
const maxRials = 1_000_000_000;
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const limitKeys = ["dailyRials", "monthlyRials", "userDailyRials", "userMonthlyRials"];
export const validPaidRequestId = (value) => typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value);

export function reviewedPricing(route, now) {
  const { pricing, verification, review } = route;
  if (route.model !== nabegheModel || route.authentication !== "api-key" ||
      verification?.gatewayFallbacksDisabled !== true ||
      verification?.singleBoundedBillableCall !== true ||
      verification?.completeUsageMetering !== true ||
      verification?.uniformTokenRates !== true ||
      review?.effectiveToolPolicy !== true ||
      review.providerBaseUrl !== nabegheEndpoint ||
      typeof review.runtimeFingerprint !== "string" || !/^[a-f0-9]{64}$/u.test(review.runtimeFingerprint) ||
      pricing?.currency !== "IRR" ||
      !integer(pricing.inputRialsPerMillion, 1, 10_000_000) ||
      !integer(pricing.outputRialsPerMillion, 1, 10_000_000) ||
      !integer(pricing.expires, now + 1, now + 7 * 86_400_000) ||
      !integer(review.expires, now + 1, now + 7 * 86_400_000)) return null;
  return {
    currency: "IRR", inputRialsPerMillion: pricing.inputRialsPerMillion,
    outputRialsPerMillion: pricing.outputRialsPerMillion, expires: Math.min(pricing.expires, review.expires),
    runtimeFingerprint: review.runtimeFingerprint,
  };
}

const spend = (pricing, input, output) =>
  input * pricing.inputRialsPerMillion + output * pricing.outputRialsPerMillion;

export function paidTerms(route) {
  if (!route?.pricing) return null;
  return createHash("sha256").update(JSON.stringify([
    paidAgent, route.id, route.model, route.pricing, route.contextWindow, route.maxOutputTokens,
  ])).digest("hex");
}

function withinBudget(global, user, budget, reservation) {
  const fits = (row, limit) => row.metered + row.reserved + reservation <= limit * microsPerRial;
  return fits(global.daily, budget.daily) && fits(global.monthly, budget.monthly) &&
    fits(user.daily, budget.user_daily) && fits(user.monthly, budget.user_monthly);
}

export function openPaidModels(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS model_paid_budget (
      singleton INTEGER PRIMARY KEY CHECK(singleton=1),
      owner INTEGER NOT NULL, terms TEXT NOT NULL, approved INTEGER NOT NULL,
      daily INTEGER NOT NULL, monthly INTEGER NOT NULL,
      user_daily INTEGER NOT NULL, user_monthly INTEGER NOT NULL, enabled INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS model_paid_attempts (
      attempt TEXT PRIMARY KEY, owner INTEGER NOT NULL, request TEXT NOT NULL,
      started INTEGER NOT NULL, reserved INTEGER NOT NULL, charged INTEGER,
      terms TEXT NOT NULL, input_rate INTEGER NOT NULL, output_rate INTEGER NOT NULL,
      state TEXT NOT NULL, UNIQUE(owner,request)
    );
    CREATE INDEX IF NOT EXISTS model_paid_attempts_date ON model_paid_attempts(started);
    CREATE INDEX IF NOT EXISTS model_paid_attempts_state ON model_paid_attempts(state);
  `);
  const budget = db.prepare("SELECT * FROM model_paid_budget WHERE singleton=1");
  const held = db.prepare("SELECT 1 FROM model_paid_attempts WHERE state IN ('pending','unsettled','overrun') LIMIT 1");
  const sum = db.prepare(`SELECT COALESCE(SUM(charged),0) AS metered,
    COALESCE(SUM(CASE WHEN charged IS NOT NULL THEN a.total ELSE 0 END),0) AS tokens,
    COUNT(*) AS attempts,
    COALESCE(SUM(CASE WHEN charged IS NULL THEN p.reserved ELSE 0 END),0) AS reserved,
    COUNT(CASE WHEN charged IS NULL THEN 1 END) AS unmetered
    FROM model_paid_attempts p LEFT JOIN model_attempts a ON a.id=p.attempt
    WHERE p.started>=? AND (p.owner=? OR ? IS NULL)`);
  const previouslySent = db.prepare("SELECT 1 FROM model_paid_attempts WHERE owner=? AND request=?");
  const insert = db.prepare(`INSERT INTO model_paid_attempts
    (attempt,owner,request,started,reserved,terms,input_rate,output_rate,state)
    VALUES(?,?,?,?,?,?,?,?,'pending')`);
  const settle = db.prepare("UPDATE model_paid_attempts SET charged=?,state=? WHERE attempt=? AND state='pending'");
  const stop = db.prepare("UPDATE model_paid_budget SET enabled=0 WHERE singleton=1");
  function windows(now, owner = null) {
    const date = new Date(now);
    const daily = sum.get(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()), owner, owner);
    const monthly = sum.get(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1), owner, owner);
    return { daily, monthly };
  }
  return {
    inspect(route, owner, now) {
      const current = budget.get();
      const terms = route?.eligible ? paidTerms(route) : null;
      const global = windows(now), user = owner == null ? null : windows(now, owner);
      const maxRequestMicrorials = route?.pricing ? spend(route.pricing, route.contextWindow, route.maxOutputTokens) : null;
      const state = held.get() ? "held" : !terms || route.reviewExpires <= now ? "unverified"
        : current?.enabled && current.terms === terms && current.owner === owner ? "approved" : "disabled";
      return {
        terms, pricing: route?.pricing ?? null, routeId: route?.id ?? null, maxRequestMicrorials, state,
        canReserve: state === "approved" && withinBudget(global, user, current, maxRequestMicrorials),
        approvedAt: current?.approved ?? null,
        budget: current ? {
          dailyRials: current.daily, monthlyRials: current.monthly,
          userDailyRials: current.user_daily, userMonthlyRials: current.user_monthly,
        } : null,
        global, user,
      };
    },
    approve(route, owner, terms, limits, now) {
      if (!route?.pricing || route.reviewExpires <= now || terms !== paidTerms(route) || held.get() ||
          !limits || Object.keys(limits).length !== limitKeys.length ||
          !limitKeys.every((key) => integer(limits[key], 1, maxRials)) ||
          limits.dailyRials > limits.monthlyRials || limits.userDailyRials > limits.dailyRials ||
          limits.userMonthlyRials > limits.monthlyRials || limits.userDailyRials > limits.userMonthlyRials)
        return false;
      db.prepare(`INSERT INTO model_paid_budget VALUES(1,?,?,?,?,?,?,?,1)
        ON CONFLICT(singleton) DO UPDATE SET owner=excluded.owner, terms=excluded.terms,
        approved=excluded.approved, daily=excluded.daily, monthly=excluded.monthly,
        user_daily=excluded.user_daily, user_monthly=excluded.user_monthly, enabled=1`).run(
        owner, terms, now, ...limitKeys.map((key) => limits[key]),
      );
      return true;
    },
    stop() { stop.run(); },
    reserve(route, owner, request, attempt, now) {
      if (!integer(owner, 1, Number.MAX_SAFE_INTEGER) || !validPaidRequestId(request)) return "paid_request_id";
      if (previouslySent.get(owner, request)) return "paid_duplicate";
      const current = budget.get();
      if (!current?.enabled || current.owner !== owner || current.terms !== paidTerms(route) || held.get())
        return "paid_closed";
      const reserved = spend(route.pricing, route.contextWindow, route.maxOutputTokens);
      if (!withinBudget(windows(now), windows(now, owner), current, reserved)) return "paid_budget";
      insert.run(attempt, owner, request, now, reserved, current.terms,
        route.pricing.inputRialsPerMillion, route.pricing.outputRialsPerMillion);
      return null;
    },
    finish(attempt, status, usage, exceeded) {
      const { route, id } = attempt;
      if (status === "rejected") {
        settle.run(0, "rejected", id);
        return;
      }
      if (!usage || !usage.input || usage.total !== usage.input + usage.output) {
        if (settle.run(null, "unsettled", id).changes) stop.run();
        return "paid_metering";
      }
      const overrun = exceeded || usage.input > route.contextWindow;
      if (settle.run(spend(route.pricing, usage.input, usage.output), overrun ? "overrun" : "metered", id).changes && overrun)
        stop.run();
      return overrun ? "paid_metering" : null;
    },
  };
}
