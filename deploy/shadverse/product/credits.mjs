// Internal USD microcredit ledger. The product only opens the read-only view.
// Mutation is restricted to explicit simulations until a settlement adapter is approved.
export function openCredits(db, { simulation = false, userDaily = 0, globalDaily = 0 } = {}) {
  const amount = (n) => Number.isSafeInteger(n) && n > 0 && n <= 1_000_000_000_000;
  if (simulation && (!amount(userDaily) || !amount(globalDaily))) throw Error("invalid credit caps");
  db.exec(`
    CREATE TABLE IF NOT EXISTS simulation_credit_control (
      id INTEGER PRIMARY KEY CHECK(id=1), paused INTEGER NOT NULL
    );
    INSERT OR IGNORE INTO simulation_credit_control VALUES(1,1);
    CREATE TABLE IF NOT EXISTS simulation_credit_entries (
      ref TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id),
      kind TEXT NOT NULL, amount INTEGER NOT NULL, time INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS simulation_credit_holds (
      ref TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id),
      reserved INTEGER NOT NULL, day INTEGER NOT NULL, state TEXT NOT NULL, settled INTEGER,
      refunded INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS simulation_credit_owner ON simulation_credit_entries(owner);
    CREATE INDEX IF NOT EXISTS simulation_credit_day ON simulation_credit_holds(day,owner);
  `);
  const entry = db.prepare("SELECT * FROM simulation_credit_entries WHERE ref=?");
  const hold = db.prepare("SELECT * FROM simulation_credit_holds WHERE ref=?");
  const record = db.prepare("INSERT INTO simulation_credit_entries VALUES(?,?,?,?,?)");
  const stopped = db.prepare("SELECT paused FROM simulation_credit_control WHERE id=1");
  const balance = db.prepare(`SELECT
    (SELECT COALESCE(SUM(amount),0) FROM simulation_credit_entries WHERE owner=?) AS balance,
    (SELECT COALESCE(SUM(reserved),0) FROM simulation_credit_holds WHERE owner=? AND state='held') AS held`);
  const spend = db.prepare(`SELECT COALESCE(SUM(CASE state WHEN 'held' THEN reserved ELSE settled END),0) AS used
    FROM simulation_credit_holds WHERE day=? AND state IN ('held','settled') AND (? IS NULL OR owner=?)`);
  const validRef = (v) => typeof v === "string" && /^[a-zA-Z0-9_-]{1,96}$/.test(v);
  function transaction(work) {
    if (!simulation) throw Error("spending disabled");
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function replay(ref, owner, kind, micros) {
    if (!validRef(ref)) throw Error("invalid credit reference");
    const row = entry.get(ref);
    if (!row) return false;
    if (row.owner !== owner || row.kind !== kind || row.amount !== micros) throw Error("credit reference conflict");
    return true;
  }
  function ownedHold(owner, ref) {
    const row = validRef(ref) && hold.get(ref);
    if (!row || row.owner !== owner) throw Error("credit hold unavailable");
    return row;
  }
  return {
    setPaused(paused) {
      if (typeof paused !== "boolean") throw Error("invalid spending state");
      return transaction(() => db.prepare("UPDATE simulation_credit_control SET paused=? WHERE id=1").run(Number(paused)));
    },
    fund(owner, settlementRef, micros) {
      if (!amount(micros)) throw Error("invalid funding amount");
      return transaction(() => {
        if (!replay(settlementRef, owner, "funding", micros)) record.run(settlementRef, owner, "funding", micros, Date.now());
      });
    },
    reserve(owner, ref, micros, now = Date.now()) {
      if (!validRef(ref) || !amount(micros) || !Number.isSafeInteger(now) || now < 0) throw Error("invalid reservation");
      return transaction(() => {
        const existing = hold.get(ref);
        if (existing) {
          if (existing.owner !== owner || existing.reserved !== micros) throw Error("credit reference conflict");
          return { state: existing.state, created: false };
        }
        if (stopped.get().paused) throw Error("spending paused");
        const account = balance.get(owner, owner);
        const day = Math.floor(now / 86_400_000);
        if (micros > account.balance - account.held) throw Error("insufficient credit");
        if (micros > userDaily - spend.get(day, owner, owner).used ||
            micros > globalDaily - spend.get(day, null, null).used) throw Error("spending limit");
        db.prepare("INSERT INTO simulation_credit_holds(ref,owner,reserved,day,state) VALUES(?,?,?,?,'held')").run(ref, owner, micros, day);
        return { state: "held", created: true };
      });
    },
    reconcile(owner, ref, outcome, micros = 0) {
      if (!["settled", "rejected", "uncertain"].includes(outcome) ||
          (outcome === "settled" ? !amount(micros) : micros !== 0)) throw Error("invalid settlement");
      return transaction(() => {
        const row = ownedHold(owner, ref);
        if (row.state !== "held") {
          if (row.state !== outcome || row.settled !== micros) throw Error("settlement conflict");
          return;
        }
        if (outcome === "uncertain") return; // Hold the full amount until a trusted receipt or confirmed rejection.
        if (micros > row.reserved) throw Error("settlement exceeds hold");
        if (micros) record.run("usage:" + ref, owner, "usage", -micros, Date.now());
        db.prepare("UPDATE simulation_credit_holds SET state=?,settled=? WHERE ref=?").run(outcome, micros, ref);
      });
    },
    refund(owner, ref, refundRef, micros) {
      if (!amount(micros)) throw Error("invalid refund");
      return transaction(() => {
        const row = ownedHold(owner, ref);
        const kind = "refund:" + ref;
        if (replay(refundRef, owner, kind, micros)) return;
        if (row.state !== "settled" || micros > row.settled - row.refunded) throw Error("refund exceeds settlement");
        record.run(refundRef, owner, kind, micros, Date.now());
        db.prepare("UPDATE simulation_credit_holds SET refunded=refunded+? WHERE ref=?").run(micros, ref);
      });
    },
    view(from, to) {
      return {
        mode: "simulation", currency: "USD", paidDispatch: "disabled",
        ...db.prepare(`SELECT COALESCE(SUM(amount),0) AS balanceMicros,
          COUNT(DISTINCT owner) AS fundedAccounts FROM simulation_credit_entries`).get(),
        ...db.prepare(`SELECT COALESCE(SUM(reserved),0) AS heldMicros
          FROM simulation_credit_holds WHERE state='held'`).get(),
        ...db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind='funding' THEN amount END),0) AS fundingMicros,
          COALESCE(-SUM(CASE WHEN kind='usage' THEN amount END),0) AS usageMicros,
          COALESCE(SUM(CASE WHEN kind LIKE 'refund:%' THEN amount END),0) AS refundMicros
          FROM simulation_credit_entries WHERE time>=? AND time<?`).get(from, to),
      };
    },
  };
}
