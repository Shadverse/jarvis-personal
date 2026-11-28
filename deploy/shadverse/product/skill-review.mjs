const permissions = ["workspace.read_owned", "artifact.write_private"];
const idPattern = /^[a-zA-Z0-9_.:/@+-]{1,96}$/u;
const versionPattern = /^\d{1,6}\.\d{1,6}\.\d{1,6}(?:[-+][a-zA-Z0-9.-]{1,32})?$/u;
const pinPattern = /^[0-9a-f]{64}$/u;
const invalid = { status: 400, error: "skill_review_invalid" };

export function openSkillApprovals(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS executable_skill_reviews (
      owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      skill TEXT NOT NULL, version TEXT NOT NULL, digest TEXT NOT NULL,
      permissions TEXT NOT NULL, approved INTEGER NOT NULL, revoked INTEGER,
      PRIMARY KEY(owner,skill)
    );
  `);
  const list = db.prepare(`SELECT skill,version,digest,permissions,approved,revoked
    FROM executable_skill_reviews WHERE owner=? ORDER BY skill`);
  const cap = db.prepare("SELECT count(*) AS count FROM executable_skill_reviews WHERE owner=?");
  const existing = db.prepare("SELECT 1 FROM executable_skill_reviews WHERE owner=? AND skill=?");
  const save = db.prepare(`INSERT INTO executable_skill_reviews VALUES (?,?,?,?,?,?,NULL)
    ON CONFLICT(owner,skill) DO UPDATE SET version=excluded.version,digest=excluded.digest,
      permissions=excluded.permissions,approved=excluded.approved,revoked=NULL`);
  const revoke = db.prepare("UPDATE executable_skill_reviews SET revoked=? WHERE owner=? AND skill=? AND revoked IS NULL");
  const revokeAll = db.prepare("UPDATE executable_skill_reviews SET revoked=? WHERE revoked IS NULL");
  const pending = new Map();
  function view(owner) {
    return {
      status: 200, execution: "disabled",
      isolationRequired: ["dedicated-runtime", "no-network", "no-provider-credentials", "bounded-resources"],
      reviews: list.all(owner).map((row) => ({ ...row, permissions: JSON.parse(row.permissions) })),
    };
  }
  return {
    view,
    revokeAll() {
      revokeAll.run(Date.now());
      for (const request of pending.values()) request.abort();
    },
    async change(owner, body, inventory, current, safety) {
      if (typeof body?.skill !== "string" || !idPattern.test(body.skill)) return invalid;
      const key = owner + "/" + body.skill;
      if (body.operation === "revoke" && Object.keys(body).length === 2) {
        revoke.run(Date.now(), owner, body.skill);
        pending.get(key)?.abort();
        return view(owner);
      }
      if (body.operation !== "review" || Object.keys(body).length !== 5 ||
          typeof body.version !== "string" || !versionPattern.test(body.version) ||
          typeof body.digest !== "string" || !pinPattern.test(body.digest) ||
          !Array.isArray(body.permissions) || !body.permissions.length ||
          new Set(body.permissions).size !== body.permissions.length ||
          body.permissions.some((entry) => !permissions.includes(entry))) return invalid;
      if (!inventory || safety.aborted) return { status: 503, error: "skill_review_unavailable" };
      if (pending.has(key) || pending.size >= 2)
        return { status: 409, error: "skill_review_busy" };
      const controller = new AbortController();
      const signal = AbortSignal.any([safety, controller.signal]);
      pending.set(key, controller);
      try {
        const rows = await inventory(signal);
        if (signal.aborted || !current()) return { status: 409, error: "skill_review_stale" };
        if (!rows.some((row) => row.id === body.skill && row.version === body.version &&
            row.digest === body.digest && row.status === "eligible"))
          return { status: 409, error: "skill_review_stale" };
        if (!existing.get(owner, body.skill) && cap.get(owner).count >= 50)
          return { status: 409, error: "skill_review_limit" };
        save.run(owner, body.skill, body.version, body.digest, JSON.stringify([...body.permissions].sort()), Date.now());
        return view(owner);
      } catch {
        return { status: 503, error: "skill_review_unavailable" };
      } finally {
        pending.delete(key);
      }
    },
  };
}
