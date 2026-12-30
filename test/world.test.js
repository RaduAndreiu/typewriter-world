import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld } from "../src/world.js";

function setup() {
  const world = createWorld();
  const act = (action, extra = {}) =>
    world.dispatch({ userId: "human-1", name: "Alice", kind: "human", action, ...extra });
  const agent = (action, extra = {}) =>
    world.dispatch({ userId: "agent-1", name: "Agent Writer", kind: "ai", action, ...extra });
  const me = (state) => state.users.find((user) => user.id === "human-1");
  return { world, act, agent, me };
}

test("human flow: dispense, type, send to the agent inbox", () => {
  const { act, me } = setup();
  act("take_paper");
  let state = act("insert_typewriter");
  assert.equal(state.typewriters.human.written, false);
  assert.equal(state.typewriters.agent, null);
  assert.equal(me(state).holding, null);

  act("type", { text: "Dear agent," });
  state = act("remove_typewriter");
  assert.equal(state.typewriters.human, null);
  assert.equal(me(state).holding.written, true);

  state = act("put_in_box", { box: "inbox" });
  assert.equal(state.inbox.length, 1);
  assert.equal(state.inbox[0].content, "Dear agent,");
  assert.equal(state.inbox[0].writtenBy, "human-1");
  assert.equal(state.inbox[0].writtenByName, "Alice");
  assert.equal(me(state).holding, null);
});

test("agent flow: inbox to outbox via the agent room typewriter", () => {
  const { act, agent } = setup();
  act("take_paper");
  act("insert_typewriter");
  act("type", { text: "Hello agent" });
  act("remove_typewriter");
  act("put_in_box", { box: "inbox" });

  agent("take_from_box", { box: "inbox" });
  agent("insert_typewriter");
  agent("type", { text: "\nHere is my reply!" });
  agent("remove_typewriter");
  const state = agent("put_in_box", { box: "outbox" });

  assert.equal(state.inbox.length, 0);
  assert.equal(state.outbox.length, 1);
  assert.ok(state.outbox[0].content.includes("Hello agent"));
  assert.ok(state.outbox[0].content.includes("Here is my reply!"));
  assert.equal(state.outbox[0].writtenBy, "agent-1");
  assert.equal(state.typewriters.agent, null);
});

test("agent flow handles blank inbox papers", () => {
  const { act, agent } = setup();
  act("take_paper");
  act("put_in_box", { box: "inbox" });

  agent("take_from_box", { box: "inbox" });
  agent("insert_typewriter");
  agent("type", { text: "You sent me a blank sheet." });
  agent("remove_typewriter");
  const state = agent("put_in_box", { box: "outbox" });

  assert.equal(state.outbox.length, 1);
  assert.ok(state.outbox[0].content.includes("blank sheet"));
  assert.equal(state.outbox[0].writtenBy, "agent-1");
});

test("human can take from the outbox, use the trash, and empty it", () => {
  const { act, agent, me } = setup();
  agent("take_paper");
  agent("insert_typewriter");
  agent("type", { text: "Reply" });
  agent("remove_typewriter");
  agent("put_in_box", { box: "outbox" });

  let state = act("take_from_box", { box: "outbox" });
  assert.equal(me(state).holding.content, "Reply");
  assert.equal(state.outbox.length, 0);

  act("put_in_box", { box: "trash" });
  assert.equal(act("look").trash.length, 1);

  act("take_from_box", { box: "trash" });
  assert.equal(me(act("look")).holding.content, "Reply");
  act("put_in_box", { box: "trash" });
  act("empty_trash");

  state = act("look");
  assert.equal(state.trash.length, 0);
  assert.throws(() => act("take_from_box", { box: "trash" }), /no paper/);
});

test("box direction rules are enforced", () => {
  const { act, agent } = setup();
  act("take_paper");
  assert.throws(() => act("put_in_box", { box: "outbox" }), /cannot put/);
  assert.throws(() => act("take_from_box", { box: "inbox" }), /cannot take/);
  assert.throws(() => act("put_in_box", { box: "nowhere" }), /Unknown box/);
  assert.throws(() => agent("empty_trash"), /Only humans/);
});

test("typewriters are per room", () => {
  const { act, agent } = setup();
  act("take_paper");
  act("insert_typewriter");
  let state = act("look");
  assert.ok(state.typewriters.human);
  assert.equal(state.typewriters.agent, null);

  agent("take_paper");
  agent("insert_typewriter");
  state = act("look");
  assert.ok(state.typewriters.human);
  assert.ok(state.typewriters.agent);
});

test("typing requires paper in your room typewriter", () => {
  const { act } = setup();
  assert.throws(() => act("type", { text: "hi" }), /no paper/);
});

test("cannot take a second paper with full hands", () => {
  const { act } = setup();
  act("take_paper");
  assert.throws(() => act("take_paper"), /hands are full/);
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
  const me = state.users.find((user) => user.id === "human-1");
  assert.equal(me.name, "Alice");
  assert.equal(me.holding.id, "paper-1");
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
  assert.equal(world.snapshot().users.length, 0);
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

test("read-only and unchanged commands do not notify subscribers", () => {
  const { world } = setup();
  let notifications = 0;
  world.subscribe(() => {
    notifications += 1;
  });
  const look = () =>
    world.dispatch({ userId: "human-1", name: "Alice", kind: "human", action: "look" });

  look(); // registers the user → identity changed → notify
  assert.equal(notifications, 1);

  look(); // unchanged → no notify
  assert.equal(notifications, 1);

  world.dispatch({ userId: "human-1", name: "Alice", kind: "human", action: "take_paper" });
  assert.equal(notifications, 2);

  world.dispatch({ userId: "human-1", name: "Alicia", kind: "human", action: "join" });
  assert.equal(notifications, 3);
  assert.equal(world.snapshot().users[0].name, "Alicia");

  look(); // read-only: does not rename or notify
  assert.equal(notifications, 3);
  assert.equal(world.snapshot().users[0].name, "Alicia");
});

test("agent snapshot is limited to the agent room", () => {
  const { world, act, agent } = setup();
  act("take_paper");
  act("insert_typewriter");
  act("type", { text: "Human note" });
  act("remove_typewriter");
  act("put_in_box", { box: "inbox" });
  act("take_paper");
  act("put_in_box", { box: "trash" });

  agent("take_from_box", { box: "inbox" });
  agent("insert_typewriter");
  agent("type", { text: "Reply" });
  agent("remove_typewriter");
  agent("put_in_box", { box: "outbox" });

  const full = world.snapshot();
  assert.equal(full.trash.length, 1);
  assert.equal(full.users.length, 2);

  const view = world.agentSnapshot("agent-1");
  assert.deepEqual(Object.keys(view).sort(), ["inbox", "outbox", "typewriters", "users"]);
  assert.deepEqual(Object.keys(view.typewriters), ["agent"]);
  assert.equal(view.trash, undefined);
  assert.equal(view.typewriters.human, undefined);
  assert.equal(view.users.length, 1);
  assert.equal(view.users[0].id, "agent-1");
  assert.equal(view.outbox.length, 1);
  assert.equal(view.inbox.length, 0);
});

test("exported state restores an identical world", () => {
  const { world, act, agent } = setup();
  act("take_paper");
  act("insert_typewriter");
  act("type", { text: "Hello agent" });
  act("remove_typewriter");
  act("put_in_box", { box: "inbox" });
  act("take_paper");
  act("put_in_box", { box: "trash" });

  agent("take_from_box", { box: "inbox" });
  agent("insert_typewriter");
  agent("type", { text: "Reply" });
  agent("remove_typewriter");
  agent("put_in_box", { box: "outbox" });

  const restored = createWorld(world.exportState());
  assert.deepEqual(restored.snapshot(), world.snapshot());

  const view = restored.agentSnapshot("agent-1");
  assert.deepEqual(Object.keys(view.typewriters), ["agent"]);
  assert.equal(view.users.length, 1);
  assert.equal(view.outbox.length, 1);
});

test("errors carry stable codes", () => {
  const { act } = setup();
  act("take_paper");
  assert.throws(() => act("take_paper"), (err) => err.code === "hands_full");
  assert.throws(() => act("type", { text: "hi" }), (err) => err.code === "typewriter_empty");
  assert.throws(() => act("put_in_box", { box: "outbox" }), (err) => err.code === "box_not_allowed");
  assert.throws(() => act("put_in_box", { box: "nowhere" }), (err) => err.code === "unknown_box");
  assert.throws(() => act("dance"), (err) => err.code === "unknown_action");
});

test("schema describes every action, the box rules, and the error codes", () => {
  const { world } = setup();
  const schema = world.schema();

  assert.deepEqual(
    schema.actions.map((action) => action.name).sort(),
    [
      "empty_trash",
      "insert_typewriter",
      "join",
      "look",
      "put_in_box",
      "remove_typewriter",
      "take_from_box",
      "take_paper",
      "type",
    ],
  );

  const type = schema.actions.find((action) => action.name === "type");
  assert.equal(type.fields[0].name, "text");
  assert.equal(type.fields[0].required, true);

  assert.deepEqual(schema.boxes.inbox.put, ["human"]);
  assert.deepEqual(schema.boxes.inbox.take, ["ai"]);
  assert.deepEqual(schema.boxes.outbox.put, ["ai"]);

  assert.ok(schema.errors.some((error) => error.code === "hands_full"));
  assert.ok(schema.errors.some((error) => error.code === "box_not_allowed"));
});
