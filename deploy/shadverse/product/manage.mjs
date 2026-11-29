import { openStore, addUser, invite, issueRecovery } from "./auth.mjs";
import { checkGateway, loadGateway, probeResponses } from "./gateway.mjs";
import { loadVisionAdmission } from "./vision.mjs";
import { openEntitlements } from "./entitlements.mjs";
import { openPlanCodes } from "./plan-codes.mjs";
import { customerRuntime } from "./customer-runtime.mjs";
process.umask(0o077);

const [action, name] = process.argv.slice(2);
const customer = customerRuntime();
if (customer && !["invite", "revoke", "entitlement", "plan-code", "recovery"].includes(action))
  throw Error("Customer mode permits member invitation, verified recovery, session revocation and entitlement management.");
if (action === "check-vision-gateway") {
  const result = await checkVisionGateway();
  console.log(JSON.stringify(result));
  process.exitCode = result.status === "ready_for_live_review" ? 0 : 1;
} else if (action === "check-gateway") {
  const status = await checkGateway();
  console.log(JSON.stringify({ status }));
  process.exitCode = status === "ready_for_live_review" ? 0 : 1;
} else {
  await manageAccounts();
}

async function checkVisionGateway() {
  let creator;
  try {
    creator = await loadGateway();
  } catch {
    return { stage: "creator", status: "invalid_configuration" };
  }
  if (!creator) return { stage: "creator", status: "not_configured" };
  const status = await probeResponses(creator);
  if (status !== "ready_for_live_review") return { stage: "creator", status };
  let admission;
  try {
    admission = await loadVisionAdmission(creator, Number(process.env.PORT || 3000));
  } catch {
    return { stage: "vision_admission", status: "invalid_configuration" };
  }
  if (!admission) return { stage: "vision_admission", status: "not_configured" };
  return { stage: "vision", status: await probeResponses(admission) };
}

async function manageAccounts() {
  const db = openStore(process.env.JARVIS_STATE, customer);
  try {
    const entitlements = customer ? openEntitlements(db) : null;
    if (action === "plan-code" && entitlements) {
      const codes = openPlanCodes(db, entitlements);
      const args = process.argv.slice(4);
      if (name === "list" && !args.length) console.log(JSON.stringify(codes.view()));
      else if (name === "revoke" && args.length === 1) {
        if (codes.revoke(args[0]).status !== 200) throw Error("Code unavailable.");
      } else if (name === "issue" && args.length === 3 && process.stdin.isTTY && process.stdout.isTTY) {
        if (!entitlements.active()) throw Error("Renew inactive entitlement through the operator CLI first.");
        const [plan, term, date] = args;
        const result = codes.issue({ account: customer.account, plan, term, date });
        if (!result.code) throw Error("Use an active registered member, known tier, term and future UTC date.");
        console.log(result.code);
      } else throw Error("Use a private interactive session for plan-code issue PLAN TERM YYYY-MM-DD, or use list or revoke REF.");
    } else if (action === "entitlement" && entitlements) {
      const args = process.argv.slice(4);
      if (name === "show" && args.length === 0) console.log(JSON.stringify(entitlements.read()));
      else console.log(JSON.stringify(entitlements.override(name, args)));
    } else if (action === "invite") {
      if (entitlements && !entitlements.active()) throw Error("Customer entitlement is inactive.");
      console.log(invite(db));
    } else if (action === "recovery") {
      if (!process.stdout.isTTY || !process.stdin.isTTY)
        throw Error("Issue recovery only in a private interactive operator session after verifying the account holder.");
      if (customer && name?.toLowerCase() !== customer.account) throw Error("Account unavailable.");
      const code = issueRecovery(db, name);
      if (!code) throw Error("Account unavailable.");
      console.log(code);
    } else if (action === "revoke")
      db.prepare("DELETE FROM sessions WHERE user=(SELECT id FROM users WHERE name=?)").run(name);
    else if (action === "creator") {
      if (process.stdin.isTTY)
        throw Error("Supply the new password on stdin from a private source.");
      const chunks = [];
      for await (const chunk of process.stdin) chunks.push(chunk);
      if (
        !(await addUser(
          db,
          name,
          Buffer.concat(chunks)
            .toString()
            .replace(/\r?\n$/, ""),
          "creator",
        ))
      )
        throw Error("Invalid or existing account.");
    } else
      throw Error(
        "Expected creator NAME, invite, recovery NAME, revoke NAME, check-gateway, or check-vision-gateway.",
      );
  } finally {
    db.close();
  }
}
