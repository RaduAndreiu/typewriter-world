import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createKeyRegistry } from "../src/keys.js";

function tempRegistry() {
  const dir = mkdtempSync(path.join(tmpdir(), "tw-keys-"));
  const filePath = path.join(dir, "agents.json");
  return { filePath, registry: createKeyRegistry(filePath) };
}

test("creating a key returns plaintext once and stores only a hash", () => {
  const { filePath, registry } = tempRegistry();
  const { agent, apiKey } = registry.create("Agent Writer");

  assert.ok(apiKey.startsWith("tw_"));
  assert.equal(agent.name, "Agent Writer");

  const stored = readFileSync(filePath, "utf8");
  assert.ok(!stored.includes(apiKey));
  assert.ok(stored.includes(agent.id));
});

test("authenticate validates keys and persists across reloads", () => {
  const { filePath, registry } = tempRegistry();
  const { agent, apiKey } = registry.create("Bot");

  assert.deepEqual(registry.authenticate(apiKey), { id: agent.id, name: "Bot" });
  assert.equal(registry.authenticate("tw_wrong"), null);
  assert.ok(registry.hasAgent(agent.id));
  assert.equal(registry.hasAgent("someone-else"), false);

  const reloaded = createKeyRegistry(filePath);
  assert.deepEqual(reloaded.authenticate(apiKey), { id: agent.id, name: "Bot" });
});

test("rotate replaces the key and revoke disables it", () => {
  const { registry } = tempRegistry();
  const { agent, apiKey } = registry.create("Bot");

  const rotated = registry.rotate(apiKey);
  assert.equal(rotated.agent.id, agent.id);
  assert.notEqual(rotated.apiKey, apiKey);
  assert.equal(registry.authenticate(apiKey), null);
  assert.deepEqual(registry.authenticate(rotated.apiKey), { id: agent.id, name: "Bot" });

  assert.equal(registry.revoke(rotated.apiKey), true);
  assert.equal(registry.authenticate(rotated.apiKey), null);
  assert.equal(registry.hasAgent(agent.id), false);

  assert.equal(registry.rotate("tw_wrong"), null);
  assert.equal(registry.revoke("tw_wrong"), false);
  assert.equal(registry.rotate(undefined), null);
});
