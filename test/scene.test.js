import { test } from "node:test";
import assert from "node:assert/strict";
import { renderScene } from "../public/scene.js";

function makeNode(name) {
  return {
    name,
    attrs: {},
    children: [],
    textContent: "",
    listeners: {},
    setAttribute(key, value) {
      this.attrs[key] = value;
    },
    getAttribute(key) {
      return this.attrs[key] ?? null;
    },
    addEventListener(type, fn) {
      this.listeners[type] = fn;
    },
    appendChild(child) {
      this.children.push(child);
    },
    replaceChildren() {
      this.children = [];
    },
  };
}

globalThis.document = { createElementNS: (_ns, name) => makeNode(name) };

function walk(node, out = []) {
  out.push(node);
  for (const child of node.children) walk(child, out);
  return out;
}

function click(node) {
  node.listeners.click({ stopPropagation() {} });
}

const state = {
  typewriters: {
    human: { id: "paper-1", content: "Hi", written: true, writtenByName: "Alice" },
    agent: null,
  },
  inbox: [],
  outbox: [{ id: "paper-2", content: "Boxed", written: true, writtenByName: "Bob" }],
  trash: [],
  users: [
    { id: "u1", name: "Alice", kind: "human", holding: { id: "paper-3" } },
    { id: "u2", name: "Bot", kind: "ai", holding: null },
  ],
};

test("scene renders without errors for an empty world", () => {
  const svg = makeNode("svg");
  renderScene(svg, { typewriters: { human: null, agent: null }, inbox: [], outbox: [], trash: [], users: [] }, "u1");
  assert.ok(svg.children.length > 0);
});

test("scene renders avatars in both rooms and distinguishes written from blank sheets", () => {
  const svg = makeNode("svg");
  renderScene(svg, state, "u1");
  const nodes = walk(svg);

  const avatars = nodes.filter((n) => n.name === "circle" && (n.attrs.class || "").includes("avatar"));
  assert.equal(avatars.length, 2);
  assert.ok(avatars.some((n) => (n.attrs.class || "").includes("you")));
  assert.ok(avatars.some((n) => (n.attrs.class || "").includes("ai")));

  const blank = nodes.filter((n) => n.attrs.class === "sheet blank");
  const written = nodes.filter((n) => n.attrs.class === "sheet written");
  assert.equal(blank.length, 2);
  assert.equal(written.length, 2);

  const resetButtons = nodes.filter((n) => n.attrs.class === "reset-button");
  assert.equal(resetButtons.length, 1);

  const walls = nodes.filter((n) => n.attrs.class === "wall");
  assert.equal(walls.length, 1);
});

test("scene objects trigger interactions on click", () => {
  const svg = makeNode("svg");
  const actions = [];
  renderScene(svg, state, "u1", (action) => actions.push(action));

  const byAction = Object.fromEntries(
    walk(svg)
      .filter((n) => n.attrs["data-action"])
      .map((n) => [n.attrs["data-action"], n]),
  );
  const expected = [
    "dispenser",
    "typewriter",
    "paper:paper-1",
    "inbox",
    "outbox",
    "trash",
    "reset",
    "self",
    "paper:paper-3",
  ];
  for (const action of expected) {
    assert.ok(byAction[action], `missing interactive element for ${action}`);
    click(byAction[action]);
  }
  assert.deepEqual(actions, expected);
});

test("no interactive elements are registered without a handler", () => {
  const svg = makeNode("svg");
  renderScene(svg, state, "u1");
  const interactive = walk(svg).filter((n) => n.attrs["data-action"]);
  assert.equal(interactive.length, 0);
});
