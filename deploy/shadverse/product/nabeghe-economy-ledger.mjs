import { economyBlockers, economyBudgetRials, economyModel } from "./nabeghe-catalog.mjs";
import { validPaidRequestId } from "./paid-models.mjs";

const validRials = (value) => Number.isSafeInteger(value) && value >= 0;
const fingerprint = (value) => typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);

// Internal accounting boundary. Only an authenticated, provider-enforced ceiling and
// an authoritative receipt can feed this contract. The current Gateway cannot supply them.
export function openEconomyLedger(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS model_nabeghe_economy_attempts (
      request TEXT PRIMARY KEY, owner INTEGER NOT NULL, started INTEGER NOT NULL,
      maximum INTEGER NOT NULL, models TEXT NOT NULL, tariff TEXT NOT NULL,
      charged INTEGER, state TEXT NOT NULL, upstream TEXT UNIQUE
    );
  `);
  const totals = db.prepare(`SELECT COALESCE(SUM(charged),0) AS chargedRials,
    COALESCE(SUM(CASE WHEN state != 'settled' THEN maximum ELSE 0 END),0) AS heldRials,
    COUNT(CASE WHEN state != 'settled' THEN 1 END) AS holds
    FROM model_nabeghe_economy_attempts`);
  const get = db.prepare("SELECT * FROM model_nabeghe_economy_attempts WHERE request=?");
  const pending = db.prepare(`INSERT INTO model_nabeghe_economy_attempts
    (request,owner,started,maximum,models,tariff,state) VALUES(?,?,?,?,?,?,'pending')`);
  const settle = db.prepare(`UPDATE model_nabeghe_economy_attempts SET state=?, charged=?, upstream=?
    WHERE request=? AND state='pending'`);
  const receiptSeen = db.prepare("SELECT 1 FROM model_nabeghe_economy_attempts WHERE upstream=?");
  return {
    inspect() {
      const usage = totals.get();
      return { model: economyModel, state: "disabled", blockers: [...economyBlockers],
        cumulativeLimitRials: economyBudgetRials,
        availableRials: Math.max(0, economyBudgetRials - usage.chargedRials - usage.heldRials),
        ...usage };
    },
    reserve({ request, owner, maximumRials, eligibleModels, tariff }, now = Date.now()) {
      if (!validPaidRequestId(request) ||
          !Number.isSafeInteger(owner) || owner <= 0 ||
          !validRials(maximumRials) || maximumRials === 0 || !fingerprint(tariff) ||
          !Array.isArray(eligibleModels) || !eligibleModels.length || eligibleModels.length > 40 ||
          eligibleModels.some((id) => typeof id !== "string" || !/^[a-z0-9][a-z0-9_.:-]{0,63}\/[a-z0-9_.:/-]{1,120}$/iu.test(id) ||
            id.toLowerCase().startsWith("nabeghe/"))) return "economy_unverified";
      db.exec("BEGIN IMMEDIATE");
      try {
        const { chargedRials, heldRials, holds } = totals.get();
        const error = get.get(request) ? "paid_duplicate" : holds ? "paid_closed"
          : maximumRials > economyBudgetRials - chargedRials - heldRials ? "paid_budget" : null;
        if (!error) pending.run(request, owner, now, maximumRials, JSON.stringify(eligibleModels), tariff);
        db.exec("COMMIT");
        return error;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    reconcile(request, receipt) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const attempt = get.get(request);
        if (!attempt || attempt.state !== "pending") {
          db.exec("COMMIT");
          return "paid_duplicate";
        }
        const charge = validRials(receipt?.chargedRials) ? receipt.chargedRials : null;
        const id = typeof receipt?.providerRequestId === "string" &&
          /^[A-Za-z0-9_.:-]{1,120}$/u.test(receipt.providerRequestId) ? receipt.providerRequestId : null;
        const uniqueReceipt = id && !receiptSeen.get(id);
        const verified = uniqueReceipt && charge !== null && charge <= attempt.maximum &&
          receipt.tariff === attempt.tariff && JSON.parse(attempt.models).includes(receipt.model);
        // Keep the entire hold for an uncertain receipt. Record a unique, well-formed
        // overrun even when it exceeds the budget, then close further admission.
        settle.run(verified ? "settled" : "uncertain", verified || (uniqueReceipt && charge > attempt.maximum) ? charge : null,
          uniqueReceipt ? id : null, request);
        db.exec("COMMIT");
        return verified ? null : "paid_metering";
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
