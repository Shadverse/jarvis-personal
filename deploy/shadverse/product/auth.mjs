import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync, realpathSync, existsSync, statSync, lstatSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { bindCustomerStore, customerRuntime } from "./customer-runtime.mjs";

const derive = promisify(scrypt);
const digest = (value) => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("base64url");
export { digest as codeDigest, token as generateCode };
export const validCode = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/u.test(value);
export const sessionAge = 4 * 3600;
export const rememberedSessionAge = 7 * 86400;
const dummySalt = token();
const hash = (password, salt) =>
  derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
export const validName = (name) => typeof name === "string" && /^[a-zA-Z0-9_.-]{3,48}$/.test(name);
export const validPassword = (password) =>
  typeof password === "string" && password.length >= 12 && Buffer.byteLength(password) <= 256;

export function privateStateDirectory(dir) {
  if (!dir || !path.isAbsolute(dir))
    throw Error("Set JARVIS_STATE to a private absolute directory outside Git.");
  const resolved = realpathSync(dir);
  for (let here = resolved; here !== path.dirname(here); here = path.dirname(here)) {
    const marker = path.join(here, ".git");
    if (
      statSync(marker, { throwIfNoEntry: false })?.isFile() ||
      existsSync(path.join(marker, "HEAD")) ||
      existsSync(path.join(marker, "index"))
    )
      throw Error("State belongs outside Git");
  }
  const info = statSync(dir);
  if (info.uid !== process.getuid() || info.mode & 0o077)
    throw Error("Use an owner-only state directory.");
  return resolved;
}
export function openStore(dir, customer = customerRuntime()) {
  if (!dir || !path.isAbsolute(dir))
    throw Error("Set JARVIS_STATE to a private absolute directory outside Git.");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(privateStateDirectory(dir), "gate.sqlite");
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (info && (!info.isFile() || info.nlink !== 1 || info.uid !== process.getuid() ||
      info.mode & (customer ? 0o077 : 0o022)))
    throw Error("Use a private, unshared product database.");
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000; BEGIN IMMEDIATE;");
    bindCustomerStore(db, customer);
    db.exec(`
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, role TEXT NOT NULL CHECK(role IN ('creator','member')), salt TEXT NOT NULL, hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, user INTEGER REFERENCES users(id), csrf TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS member_suspensions (
      user INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, suspended INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS codes(id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS account_recovery (
      user INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, digest TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS registration_redemptions (
      user INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, ref TEXT NOT NULL, recorded INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS registration_audit (
      id INTEGER PRIMARY KEY, actor INTEGER NOT NULL REFERENCES users(id),
      operation TEXT NOT NULL CHECK(operation IN ('issue','revoke')), recorded INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY, n INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS account_session_audit(
      id INTEGER PRIMARY KEY, actor INTEGER NOT NULL REFERENCES users(id),
      member INTEGER NOT NULL REFERENCES users(id), count INTEGER NOT NULL, recorded INTEGER NOT NULL
    );
    `);
    for (const [table, column, type] of [
      ["users", "created", "INTEGER"], ["users", "registered_by_code", "INTEGER"],
      ["sessions", "authenticated", "INTEGER"], ["member_suspensions", "revoked", "INTEGER"],
    ]) {
      if (!db.prepare(`PRAGMA table_info(${table})`).all().some(({ name }) => name === column))
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
    if (customer) {
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS customer_identity_insert BEFORE INSERT ON users
        WHEN NEW.role <> 'member' OR NEW.name COLLATE NOCASE <> (SELECT account FROM customer_runtime)
        BEGIN SELECT RAISE(ABORT, 'customer account mismatch'); END;
        CREATE TRIGGER IF NOT EXISTS customer_identity_update BEFORE UPDATE OF role, name ON users
        WHEN NEW.role <> 'member' OR NEW.name COLLATE NOCASE <> (SELECT account FROM customer_runtime)
        BEGIN SELECT RAISE(ABORT, 'customer account mismatch'); END;
      `);
    }
    db.exec("COMMIT; PRAGMA journal_mode=WAL;");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
export async function addUser(db, name, password, role, code) {
  if (!validName(name) || !validPassword(password) || (role === "member" && !validCode(code))) return false;
  const salt = token();
  const secret = await hash(password, salt);
  db.exec("BEGIN IMMEDIATE");
  try {
    if (
      role === "member" &&
      !db.prepare("DELETE FROM codes WHERE id=? AND expires>?").run(digest(code), Date.now())
        .changes
    ) {
      db.exec("ROLLBACK");
      return false;
    }
    const created = db.prepare("INSERT INTO users(name,role,salt,hash,created,registered_by_code) VALUES (?,?,?,?,?,?)").run(
      name,
      role,
      salt,
      secret.toString("hex"), Date.now(), Number(role === "member"),
    );
    if (role === "member")
      db.prepare("INSERT INTO registration_redemptions VALUES (?,?,?)").run(created.lastInsertRowid, digest(code).slice(0, 24), Date.now());
    db.exec("COMMIT");
    return true;
  } catch (error) {
    db.exec("ROLLBACK");
    if (error.errstr === "constraint failed") return false;
    throw error;
  }
}
export function invite(db) {
  const code = token();
  db.prepare("DELETE FROM codes WHERE expires<=?").run(Date.now());
  db.prepare("INSERT INTO codes VALUES (?,?)").run(digest(code), Date.now() + 86400000);
  return code;
}
export async function login(db, name, password, remember = false) {
  const user = db.prepare("SELECT * FROM users WHERE name=?").get(name);
  const secret = await hash(password, user?.salt ?? dummySalt);
  if (!user || !timingSafeEqual(secret, Buffer.from(user.hash, "hex")) ||
      (user.role === "member" && db.prepare("SELECT user FROM member_suspensions WHERE user=?").get(user.id)))
    return null;
  const id = token(),
    csrf = token();
  db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
  // The password or suspension may have changed while scrypt was running.
  const { changes } = db.prepare(`
    INSERT INTO sessions(id,user,csrf,expires,authenticated)
    SELECT ?,id,?,?,? FROM users WHERE id=? AND hash=?
      AND NOT EXISTS (SELECT 1 FROM member_suspensions WHERE user=users.id)
  `).run(digest(id), csrf, Date.now() + (remember ? rememberedSessionAge : sessionAge) * 1000, Date.now(), user.id, user.hash);
  if (!changes) return null;
  return { id, csrf, userId: user.id, name: user.name, role: user.role };
}
export function getSession(db, cookie = "") {
  const match = /(?:^|;\s*)__Host-jarvis=([\w-]{43})(?:;|$)/.exec(cookie);
  return (
    match &&
    db
      .prepare(
        "SELECT s.id,s.csrf,s.authenticated,u.id AS userId,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user WHERE s.id=? AND s.expires>? AND NOT EXISTS (SELECT 1 FROM member_suspensions x WHERE x.user=u.id)",
      )
      .get(digest(match[1]), Date.now())
  );
}
export function issueRecovery(db, name, memberOnly = false) {
  if (!validName(name)) return null;
  const code = token();
  const issued = db.prepare(`
    INSERT INTO account_recovery(user,digest,expires) SELECT id,?,? FROM users WHERE name=? AND (?=0 OR (role='member' AND NOT EXISTS(SELECT 1 FROM member_suspensions s WHERE s.user=users.id AND s.revoked IS NOT NULL)))
    ON CONFLICT(user) DO UPDATE SET digest=excluded.digest, expires=excluded.expires
  `).run(digest(code), Date.now() + 15 * 60_000, name, Number(memberOnly));
  return issued.changes ? code : null;
}

export async function recoverAccount(db, name, code, password, mayRecover = () => true) {
  if (!validName(name) || !validCode(code) || !validPassword(password)) return false;
  const secret = digest(code);
  const owner = db.prepare("SELECT id FROM users WHERE name=?").get(name);
  const matches = db.prepare("SELECT 1 FROM account_recovery WHERE user=? AND digest=? AND expires>?");
  if (!owner || !matches.get(owner.id, secret, Date.now())) return false;
  const salt = token();
  const newHash = await hash(password, salt);
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!mayRecover() || !db.prepare("DELETE FROM account_recovery WHERE user=? AND digest=? AND expires>?")
      .run(owner.id, secret, Date.now()).changes) {
      db.exec("ROLLBACK");
      return false;
    }
    db.prepare("UPDATE users SET salt=?,hash=? WHERE id=?").run(salt, newHash.toString("hex"), owner.id);
    db.prepare("DELETE FROM sessions WHERE user=?").run(owner.id);
    db.exec("COMMIT");
    return true;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function registrationView(db) {
  return {
    active: db.prepare("SELECT substr(id,1,24) AS ref, expires FROM codes WHERE expires>? ORDER BY expires DESC LIMIT 25")
      .all(Date.now()),
    redemptions: db.prepare(`SELECT u.name AS account,r.ref,r.recorded FROM registration_redemptions r
      JOIN users u ON u.id=r.user ORDER BY r.recorded DESC LIMIT 25`).all(),
    activity: db.prepare(`SELECT a.operation,a.recorded,u.name AS actor FROM registration_audit a
      JOIN users u ON u.id=a.actor ORDER BY a.id DESC LIMIT 20`).all(),
  };
}

export function changeRegistration(db, actor, operation, ref) {
  const now = Date.now();
  db.exec("BEGIN IMMEDIATE");
  try {
    let code;
    if (operation === "issue" && db.prepare("SELECT COUNT(*) AS n FROM codes WHERE expires>?").get(now).n < 25) {
      code = invite(db);
    } else if (operation === "revoke" && /^[a-f0-9]{24}$/u.test(ref ?? "") &&
      db.prepare("DELETE FROM codes WHERE substr(id,1,24)=? AND expires>?").run(ref, now).changes === 1) {
      // The reference identifies a digest, and contains no bytes of the registration code.
    } else {
      db.exec("ROLLBACK");
      return { status: operation === "issue" ? 409 : 404, error: "registration_change" };
    }
    db.prepare("INSERT INTO registration_audit(actor,operation,recorded) VALUES (?,?,?)").run(actor, operation, now);
    db.exec(`DELETE FROM registration_audit WHERE id < (
      SELECT id FROM registration_audit ORDER BY id DESC LIMIT 1 OFFSET 199
    )`);
    db.exec("COMMIT");
    return { status: operation === "issue" ? 201 : 200, ...registrationView(db), ...(code ? { code } : {}) };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function rateLimit(db, key, limit) {
  const now = Date.now();
  db.prepare("DELETE FROM attempts WHERE expires<=?").run(now);
  const row = db
    .prepare("INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET n=n+1 RETURNING n")
    .get(digest(key), now + 600000);
  return row.n > limit;
}

export function memberRevocations(db) {
  return db.prepare(`
    SELECT u.name AS member, a.count, a.recorded FROM account_session_audit a
    JOIN users u ON u.id=a.member ORDER BY a.id DESC LIMIT 10
  `).all();
}

export function revokeMemberSessions(db, actor, name) {
  const member = db.prepare("SELECT id FROM users WHERE name=? AND role='member'").get(name);
  if (!member) return null;
  db.exec("BEGIN IMMEDIATE");
  try {
    const now = Date.now();
    const { changes: count } = db.prepare("DELETE FROM sessions WHERE user=? AND expires>?").run(
      member.id,
      now,
    );
    if (count) {
      db.prepare("INSERT INTO account_session_audit(actor,member,count,recorded) VALUES (?,?,?,?)")
        .run(actor, member.id, count, now);
      db.exec(`DELETE FROM account_session_audit WHERE id < (
        SELECT id FROM account_session_audit ORDER BY id DESC LIMIT 1 OFFSET 199
      )`);
    }
    db.exec("COMMIT");
    return count;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
