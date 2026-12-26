import { test } from "node:test";
import assert from "node:assert/strict";
import { renderScene } from "../public/scene.js";

function makeNode(name) {
  return {
    name,
    attrs: {},
    children: [],
    textContent: "",
    setAttribute(key, value) {
      this.attrs[key] = value;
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

const state = {
  typewriter: { id: "paper-1", content: "Hi", written: true, writtenByName: "Alice" },
  box: [{ id: "paper-2", content: "Boxed", written: true, writtenByName: "Bob" }],
  users: [
    { id: "u1", name: "Alice", kind: "human", holding: { id: "paper-3" } },
    { id: "u2", name: "Bot", kind: "ai", holding: null },
  ],
};

test("scene renders without errors for an empty world", () => {
  const svg = makeNode("svg");
  renderScene(svg, { typewriter: null, box: [], users: [] }, "u1");
  assert.ok(svg.children.length > 0);
});

test("scene renders avatars, held sheets, and the typewriter sheet", () => {
  const svg = makeNode("svg");
  renderScene(svg, state, "u1");
  const nodes = walk(svg);

  const avatars = nodes.filter((n) => n.name === "circle" && (n.attrs.class || "").includes("avatar"));
  assert.equal(avatars.length, 2);
  assert.ok(avatars.some((n) => (n.attrs.class || "").includes("you")));
  assert.ok(avatars.some((n) => (n.attrs.class || "").includes("ai")));

  const sheets = nodes.filter((n) => n.attrs.class === "sheet");
  assert.equal(sheets.length, 4);
});
