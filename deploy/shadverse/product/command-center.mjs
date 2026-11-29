import { plans } from "./entitlements.mjs";

export function openCommandCenter(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS command_center_audit (
    id INTEGER PRIMARY KEY, actor INTEGER NOT NULL REFERENCES users(id),
    operation TEXT NOT NULL, target TEXT, recorded INTEGER NOT NULL
  )`);
  const record = db.prepare("INSERT INTO command_center_audit(actor,operation,target,recorded) VALUES (?,?,?,?)");
  const prune = db.prepare("DELETE FROM command_center_audit WHERE id<(SELECT id FROM command_center_audit ORDER BY id DESC LIMIT 1 OFFSET 199)");
  const audit = db.prepare(`SELECT a.operation,a.target,a.recorded,u.name AS actor
    FROM command_center_audit a JOIN users u ON u.id=a.actor ORDER BY a.id DESC LIMIT 25`);
  const list = db.prepare(`SELECT u.name,u.role,u.created,m.plan,m.term,m.expires,u.registered_by_code AS registeredByCode,
      CASE WHEN s.revoked IS NOT NULL THEN 'revoked' WHEN s.user IS NOT NULL THEN 'suspended' ELSE 'active' END AS state,
      (SELECT COUNT(*) FROM sessions WHERE user=u.id AND expires>?) AS sessions
    FROM users u LEFT JOIN member_suspensions s ON s.user=u.id LEFT JOIN member_plans m ON m.owner=u.id
    WHERE u.name COLLATE NOCASE>? AND instr(lower(u.name),lower(?))>0 ORDER BY u.name LIMIT 51`);
  const accounts = db.prepare(`SELECT COUNT(*) AS total, COUNT(*)-COUNT(s.user) AS active,
      COUNT(s.user)-COUNT(s.revoked) AS suspended, COUNT(s.revoked) AS revoked,
      COUNT(CASE WHEN u.registered_by_code=1 THEN 1 END) AS knownRegistrations,
      COUNT(CASE WHEN u.created IS NULL THEN 1 END) AS unknownRegistrationDates,
      COUNT(CASE WHEN m.expires>? AND m.expires<=? AND s.user IS NULL THEN 1 END) AS expiring,
      COUNT(CASE WHEN m.expires<=? THEN 1 END) AS expired
    FROM users u LEFT JOIN member_suspensions s ON s.user=u.id LEFT JOIN member_plans m ON m.owner=u.id`);
  const byPlan = db.prepare("SELECT plan,COUNT(*) AS count FROM member_plans GROUP BY plan ORDER BY plan");
  const activeTerms = db.prepare(`SELECT m.plan,m.term,COUNT(*) AS count FROM member_plans m
    JOIN users u ON u.id=m.owner
    LEFT JOIN member_suspensions s ON s.user=m.owner
    WHERE m.expires>? AND s.user IS NULL AND u.role='member'
    GROUP BY m.plan,m.term ORDER BY m.plan,m.term`);
  const activations = db.prepare("SELECT COUNT(redeemed) AS redeemed FROM plan_codes");
  const workspace = db.prepare(`SELECT (SELECT COUNT(*) FROM workspace_projects) AS projects,
    (SELECT COUNT(*) FROM private_documents) AS documents,
    (SELECT COALESCE(SUM(bytes),0) FROM private_documents) AS documentBytes,
    (SELECT COUNT(*) FROM meetings WHERE expires>?) AS meetings,
    (SELECT COALESCE(SUM(a.bytes),0) FROM meeting_audio a JOIN meetings m ON m.id=a.meeting WHERE m.expires>?) AS recordingBytes,
    (SELECT COUNT(*) FROM workspace_workflows WHERE failures>0) AS workflowsWithFailures,
    (SELECT COALESCE(SUM(attempts),0) FROM research_usage WHERE day=?) AS researchAttempts,
    (SELECT COALESCE(SUM(attempts),0) FROM studio_usage WHERE window=?) AS studioAttempts`);
  return {
    accounts(query, after) {
      const rows = list.all(Date.now(), after, query);
      const users = rows.slice(0, 50);
      return { users, next: rows.length > 50 ? users.at(-1).name : null };
    },
    report() {
      const now = Date.now(), today = Math.floor(now / 86400_000);
      return {
        scope: "creator_instance", commercialMode: "test",
        accounts: { ...accounts.get(now, now + 30 * 86400_000, now), byPlan: byPlan.all(), activeTerms: activeTerms.all(now), ...activations.get() },
        workspace: workspace.get(now, now, today, today),
        actualProviderSpendMicros: null, revenueMicros: null,
      };
    },
    plans,
    audit: () => audit.all(),
    record(actor, operation, target = null) {
      record.run(actor, operation, target, Date.now());
      prune.run();
    },
  };
}
