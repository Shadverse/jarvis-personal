import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { openMcpConnector } from "../mcp-connector.mjs";

test("revoked, replaced, or expired connector grants abort an active probe", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES (1),(2);");
    let launched, onStart, finish, stopCount = 0;
    const connector = openMcpConnector(db, {
      identity: "fixture reviewed installation",
      async check(signal) {
        signal.throwIfAborted();
        const result = new Promise((resolve, reject) => {
          finish = resolve;
          signal.addEventListener("abort", () => { stopCount++; reject(signal.reason); }, { once: true });
        });
        onStart();
        return await result;
      },
    });
    const live = new AbortController().signal;
    const change = (operation, owner = 1) =>
      connector.change(owner, { operation, connector: "mcp", scope: "catalog:probe" }, live);
    assert.equal(await change("probe"), "integration_scope");
    await change("grant");
    const start = async () => {
      launched = new Promise((resolve) => { onStart = resolve; });
      const operation = change("probe");
      await launched;
      return { operation };
    };
    const first = await start();
    assert.equal(await change("probe"), "integration_busy");
    await change("revoke", 2);
    assert.equal(stopCount, 0);
    await change("revoke");
    assert.equal(await first.operation, "integration_scope");
    assert.equal(connector.inspect(1).status, "revoked");
    assert.equal(connector.inspect(1).health, "unchecked");
    await change("grant");
    const old = await start();
    await change("grant");
    assert.equal(await old.operation, "integration_scope");
    const renewed = await start();
    finish();
    assert.equal(await renewed.operation, null);
    assert.equal(connector.inspect(1).health, "reachable");
    db.prepare("UPDATE mcp_probe_grants SET expires=? WHERE owner=1").run(Date.now() + 60);
    const expiring = await start();
    const keepTimer = setTimeout(() => {}, 140);
    try {
      assert.equal(await expiring.operation, "integration_scope");
    } finally {
      clearTimeout(keepTimer);
    }
    assert.equal(stopCount, 3);
    assert.equal(await change("probe"), "integration_scope");
    assert.equal(connector.inspect(1).status, "expired");
  } finally {
    db.close();
  }
});
