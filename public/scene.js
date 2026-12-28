const NS = "http://www.w3.org/2000/svg";

function el(name, attrs = {}, text) {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function group(attrs, children) {
  const g = el("g", attrs);
  for (const child of children) g.appendChild(child);
  return g;
}

function makeInteractive(node, action, onInteract) {
  if (!onInteract) return node;
  const current = node.getAttribute("class") || "";
  node.setAttribute("class", `${current} interactive`.trim());
  node.setAttribute("data-action", action);
  node.addEventListener("click", (event) => {
    event.stopPropagation();
    onInteract(action);
  });
  return node;
}

function sheet(paper, x, y, width, height) {
  const written = Boolean(paper?.written);
  const parts = [
    el("rect", { x, y, width, height, rx: 2, class: written ? "sheet written" : "sheet blank" }),
  ];
  if (written) {
    const lines = height >= 20 ? 3 : 1;
    for (let i = 0; i < lines; i++) {
      parts.push(
        el("rect", {
          x: x + 6,
          y: y + 8 + i * 8,
          width: Math.max(width - 12, 4),
          height: 2,
          class: "sheet-line",
        }),
      );
    }
  }
  return group({}, parts);
}

function typewriterParts() {
  return [
    el("rect", { x: 15, y: 10, width: 130, height: 12, rx: 3, class: "typewriter-roller" }),
    el("rect", { width: 160, height: 90, rx: 8, class: "typewriter-body" }),
    el("rect", { x: 15, y: 55, width: 130, height: 20, rx: 3, class: "typewriter-keys" }),
  ];
}

function avatar(user, x, y, userId, onInteract) {
  const classes = ["avatar", user.kind === "ai" ? "ai" : "human"];
  if (user.id === userId) classes.push("you");
  const avatarGroup = group({}, [
    el("circle", { cx: x, cy: y, r: 20, class: classes.join(" ") }),
    el("text", { x, y: y + 38, class: "avatar-name" }, user.name),
  ]);
  if (user.holding) {
    avatarGroup.appendChild(
      makeInteractive(
        sheet(user.holding, x + 26, y - 12, 16, 22),
        `paper:${user.holding.id}`,
        onInteract,
      ),
    );
  }
  if (user.id === userId) makeInteractive(avatarGroup, "self", onInteract);
  return avatarGroup;
}

export function renderScene(svg, state, userId, onInteract) {
  svg.replaceChildren();

  svg.appendChild(el("rect", { x: 8, y: 8, width: 784, height: 300, rx: 14, class: "floor agent-floor" }));
  svg.appendChild(el("text", { x: 400, y: 40, class: "scene-label", "text-anchor": "middle" }, "Agent Room"));

  const agentTypewriter = group({ transform: "translate(120,40)" }, typewriterParts());
  if (state.typewriters.agent) {
    agentTypewriter.appendChild(
      makeInteractive(
        sheet(state.typewriters.agent, 35, -28, 90, 42),
        `paper:${state.typewriters.agent.id}`,
        onInteract,
      ),
    );
  }
  svg.appendChild(
    group({ transform: "translate(200,60)" }, [
      el("rect", { width: 400, height: 170, rx: 10, class: "desk-top" }),
      agentTypewriter,
      el("text", { x: 200, y: 158, class: "scene-label", "text-anchor": "middle" }, "Desk"),
    ]),
  );

  const agentUsers = state.users.filter((user) => user.kind === "ai");
  agentUsers.forEach((user, i) => {
    svg.appendChild(avatar(user, 110 + (i % 5) * 145, 250, userId, onInteract));
  });

  svg.appendChild(el("rect", { x: 8, y: 308, width: 784, height: 90, class: "wall" }));

  svg.appendChild(
    makeInteractive(
      group({ transform: "translate(180,320)" }, [
        el("rect", { width: 120, height: 50, rx: 6, class: "box" }),
        el("text", { x: 60, y: 16, class: "box-label" }, `Inbox (${state.inbox.length})`),
        ...state.inbox
          .slice(0, 2)
          .map((paper, i) => sheet(paper, 40 + i * 4, 30 - i * 3, 40, 12)),
      ]),
      "inbox",
      onInteract,
    ),
  );
  svg.appendChild(
    makeInteractive(
      group({ transform: "translate(500,320)" }, [
        el("rect", { width: 120, height: 50, rx: 6, class: "box" }),
        el("text", { x: 60, y: 16, class: "box-label" }, `Outbox (${state.outbox.length})`),
        ...state.outbox
          .slice(0, 2)
          .map((paper, i) => sheet(paper, 40 + i * 4, 30 - i * 3, 40, 12)),
      ]),
      "outbox",
      onInteract,
    ),
  );

  svg.appendChild(el("rect", { x: 8, y: 398, width: 784, height: 294, rx: 14, class: "floor human-floor" }));
  svg.appendChild(el("text", { x: 400, y: 425, class: "scene-label", "text-anchor": "middle" }, "Human Room"));

  svg.appendChild(
    makeInteractive(
      group({ transform: "translate(40,440)" }, [
        el("rect", { width: 130, height: 100, rx: 10, class: "machine" }),
        el("rect", { x: 20, y: 20, width: 90, height: 14, rx: 3, class: "slot" }),
        sheet(null, 25, 45, 80, 30),
        el("text", { x: 65, y: 125, class: "scene-label", "text-anchor": "middle" }, "Dispenser"),
      ]),
      "dispenser",
      onInteract,
    ),
  );

  const humanTypewriter = group({ transform: "translate(120,40)" }, typewriterParts());
  if (state.typewriters.human) {
    humanTypewriter.appendChild(
      makeInteractive(
        sheet(state.typewriters.human, 35, -28, 90, 42),
        `paper:${state.typewriters.human.id}`,
        onInteract,
      ),
    );
  }
  makeInteractive(humanTypewriter, "typewriter", onInteract);

  const resetButton = group({ transform: "translate(315,15)" }, [
    el("rect", { width: 60, height: 40, rx: 6, class: "reset-base" }),
    el("circle", { cx: 30, cy: 20, r: 12, class: "reset-button" }),
    el("text", { x: 30, y: 58, class: "scene-label", "text-anchor": "middle" }, "Reset"),
  ]);
  makeInteractive(resetButton, "reset", onInteract);

  svg.appendChild(
    group({ transform: "translate(190,440)" }, [
      el("rect", { width: 400, height: 170, rx: 10, class: "desk-top" }),
      humanTypewriter,
      resetButton,
      el("text", { x: 200, y: 158, class: "scene-label", "text-anchor": "middle" }, "Desk"),
    ]),
  );

  svg.appendChild(
    makeInteractive(
      group({ transform: "translate(630,440)" }, [
        el("rect", { width: 130, height: 100, rx: 6, class: "trash" }),
        el("rect", { x: 15, y: 10, width: 100, height: 12, rx: 3, class: "trash-lid" }),
        el("text", { x: 65, y: 125, class: "scene-label", "text-anchor": "middle" }, "Trash"),
      ]),
      "trash",
      onInteract,
    ),
  );

  const humanUsers = state.users.filter((user) => user.kind !== "ai");
  humanUsers.forEach((user, i) => {
    svg.appendChild(avatar(user, 110 + (i % 5) * 145, 640, userId, onInteract));
  });
}
