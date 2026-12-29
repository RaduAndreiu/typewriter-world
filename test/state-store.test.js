import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createStateStore } from "../src/state-store.js";

function tempStore() {
  const dir = mkdtempSync(path.join(tmpdir(), "tw-state-store-"));
  const filePath = path.join(dir, "world.json");
  return { filePath, store: createStateStore(filePath) };
}

test("load returns null when no state has been saved", () => {
  const { store } = tempStore();
  assert.equal(store.load(), null);
});

test("save and load roundtrip the world state", () => {
  const { filePath, store } = tempStore();
  const state = { papers: [{ id: "paper-1" }], users: [], inbox: ["paper-1"], nextPaperNumber: 2 };
  store.save(state);
  assert.deepEqual(store.load(), state);
  assert.equal(existsSync(`${filePath}.tmp`), false);
});

test("saved state survives creating a new store instance", () => {
  const { filePath, store } = tempStore();
  store.save({ users: [{ id: "u1" }] });
  const reloaded = createStateStore(filePath);
  assert.deepEqual(reloaded.load(), { users: [{ id: "u1" }] });
});
