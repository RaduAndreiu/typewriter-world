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

export function renderScene(svg, state, userId, onInteract) {
  svg.replaceChildren();
  svg.appendChild(el("rect", { x: 8, y: 8, width: 784, height: 484, rx: 14, class: "floor" }));

  const resetButton = group({ transform: "translate(370,30)" }, [
    el("rect", { width: 60, height: 40, rx: 6, class: "reset-base" }),
    el("circle", { cx: 30, cy: 20, r: 12, class: "reset-button" }),
    el("text", { x: 30, y: 58, class: "scene-label", "text-anchor": "middle" }, "Reset"),
  ]);
  svg.appendChild(makeInteractive(resetButton, "reset", onInteract));

  svg.appendChild(
    makeInteractive(
      group({ transform: "translate(50,50)" }, [
        el("rect", { width: 130, height: 100, rx: 10, class: "machine" }),
        el("rect", { x: 20, y: 20, width: 90, height: 14, rx: 3, class: "slot" }),
        sheet(null, 25, 45, 80, 30),
        el("text", { x: 65, y: 125, class: "scene-label", "text-anchor": "middle" }, "Dispenser"),
      ]),
      "dispenser",
      onInteract,
    ),
  );

  const boxedSheets = state.box
    .slice(0, 3)
    .map((paper, i) => sheet(paper, 25 + i * 5, 40 - i * 4, 80, 10));
  svg.appendChild(
    makeInteractive(
      group({ transform: "translate(620,50)" }, [
        el("rect", { width: 130, height: 100, rx: 6, class: "box" }),
        el("rect", { x: 20, y: 15, width: 90, height: 10, rx: 3, class: "slot" }),
        ...boxedSheets,
        el(
          "text",
          { x: 65, y: 125, class: "scene-label", "text-anchor": "middle" },
          `Outbox (${state.box.length})`,
        ),
      ]),
      "box",
      onInteract,
    ),
  );

  const typewriter = group({ transform: "translate(120,40)" }, [
    el("rect", { x: 15, y: 10, width: 130, height: 12, rx: 3, class: "typewriter-roller" }),
    el("rect", { width: 160, height: 90, rx: 8, class: "typewriter-body" }),
    el("rect", { x: 15, y: 55, width: 130, height: 20, rx: 3, class: "typewriter-keys" }),
  ]);
  if (state.typewriter) {
    typewriter.appendChild(
      makeInteractive(
        sheet(state.typewriter, 35, -28, 90, 42),
        `paper:${state.typewriter.id}`,
        onInteract,
      ),
    );
  }
  makeInteractive(typewriter, "typewriter", onInteract);
  svg.appendChild(
    group({ transform: "translate(200,170)" }, [
      el("rect", { width: 400, height: 170, rx: 10, class: "desk-top" }),
      typewriter,
      el("text", { x: 200, y: 158, class: "scene-label", "text-anchor": "middle" }, "Desk"),
    ]),
  );

  state.users.forEach((user, i) => {
    const x = 110 + (i % 5) * 145;
    const y = 380 + Math.floor(i / 5) * 70;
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
    svg.appendChild(avatarGroup);
  });
}
