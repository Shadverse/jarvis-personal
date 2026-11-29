import { validName } from "./auth.mjs";

const features = ["inference", "voice", "vision", "research", "device_actions", "meeting_audio", "studio", "skill_review"];

export function openGuardian(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS guardian_pauses (feature TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS guardian_audit (
      id INTEGER PRIMARY KEY, actor INTEGER NOT NULL REFERENCES users(id),
      operation TEXT NOT NULL, target TEXT NOT NULL, time INTEGER NOT NULL
    );
  `);
  const controllers = new Map(features.map((feature) => [feature, new AbortController()]));
  const paused = db.prepare("SELECT feature FROM guardian_pauses").all();
  for (const { feature } of paused) controllers.get(feature)?.abort();
  const pause = db.prepare("INSERT OR IGNORE INTO guardian_pauses VALUES (?)");
  const resume = db.prepare("DELETE FROM guardian_pauses WHERE feature=?");
  const member = db.prepare("SELECT u.id,u.name,s.revoked FROM users u LEFT JOIN member_suspensions s ON s.user=u.id WHERE u.role='member' AND u.name=?");
  const suspend = db.prepare("INSERT OR IGNORE INTO member_suspensions(user,suspended) VALUES (?,?)");
  const revoke = db.prepare(`INSERT INTO member_suspensions(user,suspended,revoked) VALUES (?,?,?)
    ON CONFLICT(user) DO UPDATE SET revoked=excluded.revoked WHERE member_suspensions.revoked IS NULL`);
  const restore = db.prepare("DELETE FROM member_suspensions WHERE user=?");
  const invalidate = db.prepare("DELETE FROM sessions WHERE user=?");
  const record = db.prepare("INSERT INTO guardian_audit (actor,operation,target,time) VALUES (?,?,?,?)");
  const audit = db.prepare("SELECT operation,target,time FROM guardian_audit ORDER BY id DESC LIMIT 20");
  const prune = db.prepare(`DELETE FROM guardian_audit WHERE id IN (
    SELECT id FROM guardian_audit ORDER BY id DESC LIMIT -1 OFFSET 200
  )`);
  const accounts = db.prepare(`SELECT u.name FROM users u JOIN member_suspensions s ON u.id=s.user
    ORDER BY u.name`);
  function view() {
    return {
      features: features.map((id) => ({ id, paused: controllers.get(id).signal.aborted })),
      suspended: accounts.all().map(({ name }) => name), audit: audit.all(),
    };
  }
  return {
    view,
    signal(feature) { return controllers.get(feature).signal; },
    change(actor, body) {
      const operation = body?.operation;
      const feature = ["pause", "resume"].includes(operation);
      const emergency = operation === "pause" && body?.target === "all";
      const scopes = emergency ? features : [body?.target];
      if (!body || Object.keys(body).length !== 2 ||
          (feature ? !emergency && !features.includes(body.target)
            : !["suspend", "restore", "revoke"].includes(operation) || !validName(body.target)))
        return { status: 400, error: "guardian_invalid" };
      const target = feature ? null : member.get(body.target);
      if (!feature && !target) return { status: 404, error: "guardian_member_missing" };
      if (operation === "restore" && target?.revoked) return { status: 409, error: "account_revoked" };
      const now = Date.now();
      let changed;
      db.exec("BEGIN IMMEDIATE");
      try {
        changed = feature ? scopes.reduce((total, scope) => total +
          (operation === "pause" ? pause : resume).run(scope).changes, 0)
          : operation === "suspend" ? suspend.run(target.id, now).changes
            : operation === "revoke" ? revoke.run(target.id, now, now).changes : restore.run(target.id).changes;
        if (changed) {
          if (operation === "suspend" || operation === "revoke") {
            invalidate.run(target.id);
            db.prepare("DELETE FROM account_recovery WHERE user=?").run(target.id);
            if (operation === "revoke")
              db.prepare("UPDATE plan_codes SET revoked=? WHERE owner=? AND redeemed IS NULL AND revoked IS NULL").run(now, target.id);
          }
          record.run(actor, operation, target?.name ?? body.target, now);
          prune.run();
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      if (changed && feature) {
        if (operation === "pause") {
          for (const scope of scopes) controllers.get(scope).abort();
        } else controllers.set(body.target, new AbortController());
      }
      return { status: 200, ...view() };
    },
  };
}
