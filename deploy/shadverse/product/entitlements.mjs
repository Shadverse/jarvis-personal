const MiB = 1024 * 1024;
export const plans = {
  free: { projects: 5, notes: 25, files: 10, storageBytes: MiB, workflows: false, meetings: false, meetingAudioBytes: 0 },
  pro: { projects: 25, notes: 75, files: 25, storageBytes: 5 * MiB, workflows: true, meetings: true, meetingAudioBytes: 16 * MiB },
  ultra: { projects: 50, notes: 100, files: 50, storageBytes: 10 * MiB, workflows: true, meetings: true, meetingAudioBytes: 32 * MiB },
};

export function openEntitlements(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS customer_entitlement (
      id INTEGER PRIMARY KEY CHECK (id=1),
      plan TEXT NOT NULL CHECK (plan IN ('free','pro','ultra')),
      term TEXT CHECK (term IN ('monthly','annual')), expires INTEGER,
      status TEXT NOT NULL CHECK (status IN ('active','suspended','revoked'))
    );
    INSERT INTO customer_entitlement VALUES (1,'free',NULL,NULL,'active') ON CONFLICT DO NOTHING;
    CREATE TABLE IF NOT EXISTS customer_entitlement_audit (
      id INTEGER PRIMARY KEY, changed INTEGER NOT NULL, operation TEXT NOT NULL,
      plan TEXT NOT NULL, term TEXT, expires INTEGER, status TEXT NOT NULL
    );
  `);
  const select = db.prepare("SELECT plan,term,expires,status FROM customer_entitlement WHERE id=1");
  const update = db.prepare("UPDATE customer_entitlement SET plan=?,term=?,expires=?,status=? WHERE id=1");
  const audit = db.prepare(
    "INSERT INTO customer_entitlement_audit(changed,operation,plan,term,expires,status) VALUES (?,?,?,?,?,?)",
  );
  function read() {
    const { plan, term, expires, status } = select.get();
    return {
      plan, term, expires,
      status: status === "active" && expires !== null && expires <= Date.now() ? "expired" : status,
      limits: plans[plan],
      intelligence: { status: "provider_not_admitted", providers: [], models: [], dailyRequests: 0, dailySpendMicros: 0 },
      availability: { models: false, voice: false, vision: false, deviceLimit: 0, connectorLimit: 0, meetingRuntime: false, billing: false },
    };
  }
  return {
    read,
    applyGrant(plan, term, expires, now) {
      update.run(plan, term, expires, "active");
      audit.run(now, "activate", plan, term, expires, "active");
    },
    active() {
      return read().status === "active";
    },
    allowsWorkflows() {
      const plan = read();
      return plan.status === "active" && plan.limits.workflows;
    },
    override(operation, args) {
      const now = Date.now();
      db.exec("BEGIN IMMEDIATE");
      try {
        const current = read();
        let { plan, term, expires, status } = current;
        if (operation === "set" && args.length === 3) {
          [plan, term] = args;
          const date = args[2];
          expires = Date.parse(date + "T00:00:00Z");
          if (
            !Object.hasOwn(plans, plan) ||
            !["monthly", "annual"].includes(term) ||
            !/^\d{4}-\d{2}-\d{2}$/u.test(date) ||
            !Number.isFinite(expires) ||
            new Date(expires).toISOString().slice(0, 10) !== date ||
            expires <= now
          ) throw Error("Use a known tier, term and future UTC expiration date.");
          status = ["suspended", "revoked"].includes(current.status) ? current.status : "active";
        } else if (args.length === 0 && ["suspend", "restore", "revoke"].includes(operation)) {
          if (current.status === "revoked" && operation !== "revoke")
            throw Error("A revoked entitlement cannot be restored.");
          status = { suspend: "suspended", restore: "active", revoke: "revoked" }[operation];
        } else {
          throw Error("Expected entitlement show, set PLAN TERM YYYY-MM-DD, suspend, restore or revoke.");
        }
        if (plan !== current.plan || term !== current.term || expires !== current.expires || status !== current.status) {
          update.run(plan, term, expires, status);
          audit.run(now, operation, plan, term, expires, status);
          if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='plan_codes'").get())
            db.prepare("UPDATE plan_codes SET revoked=? WHERE redeemed IS NULL AND revoked IS NULL").run(now);
          db.exec(`DELETE FROM customer_entitlement_audit WHERE id < (
            SELECT id FROM customer_entitlement_audit ORDER BY id DESC LIMIT 1 OFFSET 199
          )`);
        }
        if (current.status !== "active" || status !== "active")
          db.exec("DELETE FROM sessions; DELETE FROM codes;");
        db.exec("COMMIT");
        return read();
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
