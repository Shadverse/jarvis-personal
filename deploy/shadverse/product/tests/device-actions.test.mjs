import assert from "node:assert/strict";
import test from "node:test";
import { notification, openDeviceActions } from "../device-actions.mjs";

test("a device approval is exact, revocable, expiring, and single use", async () => {
  const main = { id: "session", userId: 1 };
  const expires = Date.now() + 10_000;
  let grant = { revision: "r1", expires, label: "Test device" };
  let current = true;
  let supported = true;
  const audit = [];
  const calls = [];
  let finish, started;
  const change = openDeviceActions({
    grant: (owner, device) => owner === 1 && device === "desk" && grant?.expires > Date.now() ? grant : null,
    supports: async () => supported,
    dispatch: async (device, approval, signal) => {
      calls.push([device, approval]);
      if (started) {
        const wait = new Promise((resolve, reject) => {
          finish = resolve;
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
        started();
        return await wait;
      }
      return true;
    },
    audit: (plan, result) => audit.push([plan.owner, result]),
    timeout: 220,
  });
  const request = (body, actor = main) => change(actor, body, () => current);
  const preview = { operation: "preview", device: "desk", capability: "system.notify" };
  const confirm = (plan, actor) => request({ operation: "confirm", id: plan.id }, actor);
  assert.equal((await request({ ...preview, capability: "system.run" })).status, 400);
  assert.equal((await request({ ...preview, args: {} })).status, 400);
  assert.equal((await request(preview, { id: "other", userId: 2 })).status, 404);
  supported = false;
  assert.equal((await request(preview)).status, 409);
  supported = true;
  const first = (await request(preview)).plan;
  assert.deepEqual(first.args, notification);
  assert.equal(first.expires, expires);
  assert.equal(calls.length, 0);
  assert.equal((await confirm(first, { id: "other-session", userId: 1 })).status, 404);
  current = false;
  assert.equal((await confirm(first)).status, 404);
  current = true;
  assert.equal((await request({ operation: "cancel", id: first.id })).outcome, "canceled");
  assert.equal((await confirm(first)).status, 404);

  const changed = (await request(preview)).plan;
  grant = { ...grant, revision: "r2" };
  assert.equal((await confirm(changed)).status, 404);
  const stale = (await request(preview)).plan;
  grant = { ...grant, expires: 1 };
  assert.equal((await confirm(stale)).status, 404);
  grant = { ...grant, expires };
  assert.equal(calls.length, 0);
  const noCapability = (await request(preview)).plan;
  supported = false;
  assert.equal((await confirm(noCapability)).status, 409);
  supported = true;
  const once = (await request(preview)).plan;
  const race = await Promise.all([confirm(once), confirm(once)]);
  assert.deepEqual(race.map(({ status }) => status).sort(), [200, 404]);
  assert.deepEqual(calls, [["desk", once.id]]);

  const revoked = (await request(preview)).plan;
  const calling = new Promise((resolve) => { started = resolve; });
  const inFlight = confirm(revoked);
  await calling;
  grant = null;
  assert.equal((await inFlight).status, 404);
  finish(true);
  assert.equal((await confirm(revoked)).status, 404);
  grant = { revision: "r3", expires, label: "Test device" };
  const timed = (await request(preview)).plan;
  const keepTimer = setTimeout(() => {}, 300);
  try {
    assert.equal((await confirm(timed)).status, 502);
  } finally {
    clearTimeout(keepTimer);
  }
  assert.equal((await confirm(timed)).status, 404);
  assert.deepEqual(audit, [[1, "canceled"], [1, "unsupported"], [1, "acknowledged"],
    [1, "unconfirmed"], [1, "unconfirmed"]]);
});
