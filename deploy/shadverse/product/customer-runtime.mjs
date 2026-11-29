import { lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, normalize } from "node:path";

export function customerRuntime(env = process.env) {
  const { JARVIS_CUSTOMER_ACCOUNT: account, JARVIS_CUSTOMER_SOCKET: socket, JARVIS_ORIGIN: url } = env;
  if (account === undefined && socket === undefined) return null;
  if (
    !/^[a-zA-Z0-9_.-]{3,48}$/u.test(account ?? "") ||
    !url
  )
    throw Error("Configure the customer account, Unix socket and HTTPS origin together.");
  const origin = new URL(url);
  if (origin.protocol !== "https:" || origin.href !== origin.origin + "/" || origin.port)
    throw Error("Use a dedicated HTTPS hostname at the default port for each customer.");
  return { account: account.toLowerCase(), origin: origin.origin, socket: verifiedProductSocket(socket) };
}

export function verifiedProductSocket(socket) {
  if (!isAbsolute(socket ?? "") || normalize(socket) !== socket || Buffer.byteLength(socket) > 107)
    throw Error("Use a normalized absolute product socket path.");
  const parent = dirname(socket);
  const directory = lstatSync(parent);
  if (
    !directory.isDirectory() ||
    realpathSync(parent) !== parent ||
    directory.uid !== process.getuid() ||
    directory.mode & 0o027
  )
    throw Error("Use a service-owned socket directory without group write or public access.");
  return socket;
}

// Bind a fresh database before constructing module stores. Carry the binding with every snapshot.
export function bindCustomerStore(db, customer) {
  const existing = db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all();
  const bound = existing.some(({ name }) => name === "customer_runtime");
  if (bound) {
    const { account, origin } = db.prepare("SELECT account,origin FROM customer_runtime").get() ?? {};
    if (!customer || account !== customer.account || origin !== customer.origin)
      throw Error("Customer state belongs to a different runtime.");
  } else if (customer) {
    if (existing.length) throw Error("Provision customer mode with a fresh state directory.");
    db.exec(`CREATE TABLE customer_runtime (
      id INTEGER PRIMARY KEY CHECK (id=1), account TEXT NOT NULL, origin TEXT NOT NULL
    )`);
    db.prepare("INSERT INTO customer_runtime VALUES (1,?,?)").run(customer.account, customer.origin);
  }
}
