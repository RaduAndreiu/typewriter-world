import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld } from "../src/world.js";

function setup() {
  const world = createWorld();
  const user = { userId: "human-1", name: "Alice", kind: "human" };
  const act = (action, extra = {}) => world.dispatch({ ...user, action, ...extra });
  return { world, act };
}

test("full flow: dispense, insert, type, remove, box", () => {
  const { act } = setup();
  act("take_paper");
  let state = act("insert_typewriter");
  assert.equal(state.typewriter.written, false);
  assert.equal(state.users[0].holding, null);

  act("type", { text: "Dear diary," });
  state = act("remove_typewriter");
  assert.equal(state.typewriter, null);
  assert.equal(state.users[0].holding.written, true);

  state = act("put_in_box");
  assert.equal(state.box.length, 1);
  assert.equal(state.box[0].content, "Dear diary,");
  assert.equal(state.box[0].writtenBy, "human-1");
  assert.equal(state.box[0].writtenByName, "Alice");
});

test("typing requires paper in the typewriter", () => {
  const { act } = setup();
  assert.throws(() => act("type", { text: "hi" }), /no paper/);
});

test("cannot take a second paper with full hands", () => {
  const { act } = setup();
  act("take_paper");
  assert.throws(() => act("take_paper"), /hands are full/);
});

test("cannot insert a paper without holding one", () => {
  const { act } = setup();
  assert.throws(() => act("insert_typewriter"), /not holding/);
});

test("the typewriter holds only one paper at a time", () => {
  const { world } = setup();
  world.dispatch({ userId: "a", action: "take_paper" });
  world.dispatch({ userId: "a", action: "insert_typewriter" });
  world.dispatch({ userId: "b", action: "take_paper" });
  assert.throws(
    () => world.dispatch({ userId: "b", action: "insert_typewriter" }),
    /already contains/,
  );
});

test("humans and AI agents share the same world", () => {
  const world = createWorld();
  world.dispatch({ userId: "h", name: "Human", kind: "human", action: "take_paper" });
  world.dispatch({ userId: "h", action: "insert_typewriter" });
  world.dispatch({ userId: "bot", name: "Bot", kind: "ai", action: "type", text: "beep" });
  const state = world.snapshot();
  assert.equal(state.typewriter.content, "beep");
  assert.equal(state.typewriter.writtenBy, "bot");
  assert.equal(state.users.length, 2);
});

test("unknown actions are rejected", () => {
  const { act } = setup();
  assert.throws(() => act("fly"), /Unknown action/);
});

test("subscribers are notified of every change", () => {
  const { world, act } = setup();
  let notifications = 0;
  world.subscribe(() => {
    notifications += 1;
  });
  act("take_paper");
  act("insert_typewriter");
  assert.equal(notifications, 2);
});

test("renaming a participant does not rewrite paper authorship", () => {
  const world = createWorld();
  world.dispatch({ userId: "h", name: "Alice", action: "take_paper" });
  world.dispatch({ userId: "h", action: "insert_typewriter" });
  world.dispatch({ userId: "h", action: "type", text: "First paper" });
  world.dispatch({ userId: "h", action: "remove_typewriter" });
  world.dispatch({ userId: "h", action: "put_in_box" });
  world.dispatch({ userId: "h", name: "Alicia", action: "look" });

  world.dispatch({ userId: "h2", name: "Bob", action: "take_paper" });
  world.dispatch({ userId: "h2", action: "insert_typewriter" });
  world.dispatch({ userId: "h2", action: "type", text: "Second paper" });
  world.dispatch({ userId: "h2", action: "remove_typewriter" });
  const state = world.dispatch({ userId: "h2", action: "put_in_box" });

  assert.equal(state.users.length, 2);
  assert.equal(state.box.length, 2);
  assert.equal(state.box[0].writtenByName, "Alice");
  assert.equal(state.box[1].writtenByName, "Bob");
});

test("failed commands leave no side effects", () => {
  const { world, act } = setup();
  assert.throws(() => world.dispatch({ userId: "ghost", action: "type", text: "hi" }), /no paper/);
  assert.equal(world.snapshot().users.length, 0);

  act("take_paper");
  assert.throws(
    () => world.dispatch({ userId: "human-1", name: "Mallory", action: "type", text: "hi" }),
    /no paper/,
  );
  const state = world.snapshot();
  assert.equal(state.users.length, 1);
  assert.equal(state.users[0].name, "Alice");
  assert.equal(state.users[0].holding.id, "paper-1");
});

test("reset restores the initial state and notifies subscribers", () => {
  const { world, act } = setup();
  let notifications = 0;
  world.subscribe(() => {
    notifications += 1;
  });
  act("take_paper");
  act("insert_typewriter");
  act("type", { text: "Hello" });
  world.reset();
  assert.deepEqual(world.snapshot(), createWorld().snapshot());
  assert.equal(notifications, 4);
});
