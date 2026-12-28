import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createEventLog } from "../src/event-log.js";
import { createWorld } from "../src/world.js";

function tempLog() {
  const dir = mkdtempSync(path.join(tmpdir(), "tw-event-log-"));
  return createEventLog(path.join(dir, "commands.jsonl"));
}

test("event log roundtrip: append and load", () => {
  const log = tempLog();
  assert.deepEqual(log.load(), []);

  log.append({ userId: "u1", action: "take_paper" });
  log.append({ userId: "u1", action: "type", text: "hi" });

  assert.deepEqual(log.load(), [
    { userId: "u1", action: "take_paper" },
    { userId: "u1", action: "type", text: "hi" },
  ]);
});

test("replaying the log rebuilds the exact same world", () => {
  const log = tempLog();
  const world = createWorld();
  const commands = [
    { userId: "h", name: "Alice", kind: "human", action: "take_paper" },
    { userId: "h", action: "insert_typewriter" },
    { userId: "h", action: "type", text: "Hello" },
    { userId: "h", action: "remove_typewriter" },
    { userId: "h", action: "put_in_box", box: "inbox" },
    { userId: "bot", name: "Bot", kind: "ai", action: "take_paper" },
  ];
  for (const command of commands) {
    world.dispatch(command);
    log.append(command);
  }
  const expected = world.snapshot();

  const restored = createWorld();
  for (const command of log.load()) restored.dispatch(command);

  assert.deepEqual(restored.snapshot(), expected);
});

test("clear empties the log", () => {
  const log = tempLog();
  log.append({ userId: "u1", action: "take_paper" });
  log.clear();
  assert.deepEqual(log.load(), []);
});
