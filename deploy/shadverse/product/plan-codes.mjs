import { randomUUID } from "node:crypto";
import { codeDigest, generateCode, validCode, validName } from "./auth.mjs";

import { plans } from "./entitlements.mjs";

// Commercial grants use the same tier definitions in the Creator test environment and
// each isolated customer database. A grant is valid only for its bound account.
export function openPlanCodes(db, tenant) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS member_plans (
      owner INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      plan TEXT NOT NULL, term TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS plan_codes (
      ref TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE,
      owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan TEXT NOT NULL, term TEXT NOT NULL, ends INTEGER NOT NULL,
      issued INTEGER NOT NULL, expires INTEGER NOT NULL, redeemed INTEGER, revoked INTEGER
    );
    CREATE INDEX IF NOT EXISTS plan_codes_owner ON plan_codes(owner,issued);
  `);
  const member = db.prepare(`SELECT u.id FROM users u WHERE name=? AND role='member'
    AND NOT EXISTS(SELECT 1 FROM member_suspensions s WHERE s.user=u.id)`);
  const lookup = db.prepare("SELECT plan,term,expires FROM member_plans WHERE owner=?");
  const grant = db.prepare(`INSERT INTO member_plans VALUES (?,?,?,?) ON CONFLICT(owner)
    DO UPDATE SET plan=excluded.plan,term=excluded.term,expires=excluded.expires`);
  const replace = db.prepare("UPDATE plan_codes SET revoked=? WHERE owner=? AND redeemed IS NULL AND revoked IS NULL");
  const insert = db.prepare("INSERT INTO plan_codes VALUES (?,?,?,?,?,?,?, ?,NULL,NULL)");
  const revoke = db.prepare("UPDATE plan_codes SET revoked=? WHERE ref=? AND expires>? AND redeemed IS NULL AND revoked IS NULL");
  const consume = db.prepare(`UPDATE plan_codes SET redeemed=? WHERE owner=? AND digest=? AND expires>? AND ends>?
    AND redeemed IS NULL AND revoked IS NULL
    AND NOT EXISTS(SELECT 1 FROM member_suspensions s WHERE s.user=plan_codes.owner)
    RETURNING plan,term,ends`);
  const list = db.prepare(`SELECT ref,u.name AS account,plan,term,ends,issued,expires,redeemed,revoked
    FROM plan_codes c JOIN users u ON u.id=c.owner ORDER BY issued DESC,ref LIMIT 40`);

  function read(owner) {
    const current = lookup.get(owner);
    if (!current) return null;
    const expired = current.expires <= Date.now();
    return { ...current, status: expired ? "expired" : "active", limits: plans[expired ? "free" : current.plan] };
  }

  return {
    read,
    view: () => list.all(),
    issue({ account, plan, term, date }) {
      const now = Date.now();
      const ends = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(date) ? Date.parse(date + "T00:00:00Z") : NaN;
      if (!validName(account) || !Object.hasOwn(plans, plan) || !["monthly", "annual"].includes(term) ||
          !(ends > now) || new Date(ends).toISOString().slice(0, 10) !== date) return { status: 400, error: "invalid" };
      const code = generateCode();
      db.exec("BEGIN IMMEDIATE");
      try {
        const owner = member.get(account)?.id;
        if (!owner || (tenant && !tenant.active())) {
          db.exec("ROLLBACK");
          return { status: 404, error: "member_missing" };
        }
        replace.run(now, owner);
        insert.run(randomUUID(), codeDigest(code), owner, plan, term, ends, now, Math.min(ends, now + 86400_000));
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return { status: 201, code };
    },
    revoke(ref) {
      const now = Date.now();
      return typeof ref === "string" && revoke.run(now, ref, now).changes ? { status: 200 } :
        { status: 404, error: "activation" };
    },
    redeem(owner, code) {
      if (!validCode(code)) return null;
      const now = Date.now();
      db.exec("BEGIN IMMEDIATE");
      try {
        const value = consume.get(now, owner, codeDigest(code), now, now);
        if (!value || (tenant && !tenant.active())) {
          db.exec("ROLLBACK");
          return null;
        }
        if (tenant) tenant.applyGrant(value.plan, value.term, value.ends, now);
        else grant.run(owner, value.plan, value.term, value.ends);
        db.exec("COMMIT");
        return tenant ? tenant.read() : read(owner);
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
