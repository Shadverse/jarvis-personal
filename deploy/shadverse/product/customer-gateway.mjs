import { open, lstat, realpath } from "node:fs/promises";
import { dirname, isAbsolute } from "node:path";
import { readGatewayToken } from "./gateway.mjs";

// A product tenant can only reach a separately provisioned, service-owned Unix socket.
export async function loadCustomerGateway(customer, path = process.env.JARVIS_CUSTOMER_GATEWAY_FILE) {
  if (!path) return null;
  if (!isAbsolute(path)) throw Error("Use an absolute customer Gateway profile.");
  const file = await open(path);
  let profile;
  try {
    const info = await file.stat();
    if (!info.isFile() || info.uid !== process.getuid() || info.mode & 0o077 || info.size > 4096)
      throw Error("Use an owner-only customer Gateway profile.");
    profile = JSON.parse(await file.readFile("utf8"));
  } finally {
    await file.close();
  }
  const { account, origin, socket, tokenFile, policyFile } = profile;
  if (account !== customer.account || origin !== customer.origin ||
      ![socket, tokenFile, policyFile].every((value) => typeof value === "string" && isAbsolute(value)) ||
      socket === customer.socket || Buffer.byteLength(socket) > 107)
    throw Error("Customer Gateway profile does not match this tenant.");
  const parent = dirname(socket);
  const directory = await lstat(parent);
  const target = await lstat(socket);
  if (!directory.isDirectory() || await realpath(parent) !== parent ||
      directory.uid !== process.getuid() || directory.mode & 0o077 ||
      !target.isSocket() || target.uid !== process.getuid() || target.mode & 0o077)
    throw Error("Use a service-owned private Gateway socket and directory.");
  return { socketPath: socket, token: await readGatewayToken(tokenFile), policyFile };
}
