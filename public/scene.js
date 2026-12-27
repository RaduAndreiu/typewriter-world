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

export function renderScene(svg, state, userId, onInteract) {
  svg.replaceChildren();
  svg.appendChild(el("rect", { x: 8, y: 8, width: 784, height: 484, rx: 14, class: "floor" }));

  svg.appendChild(
    makeInteractive(
      group({ transform: "translate(50,50)" }, [
        el("rect", { width: 130, height: 100, rx: 10, class: "machine" }),
        el("rect", { x: 20, y: 20, width: 90, height: 14, rx: 3, class: "slot" }),
        el("rect", { x: 25, y: 45, width: 80, height: 30, rx: 2, class: "sheet" }),
        el("text", { x: 65, y: 125, class: "scene-label", "text-anchor": "middle" }, "Dispenser"),
      ]),
      "dispenser",
      onInteract,
    ),
  );

  const boxedSheets = state.box.slice(0, 3).map((_, i) =>
    el("rect", { x: 25 + i * 5, y: 40 - i * 4, width: 80, height: 10, rx: 2, class: "sheet" }),
  );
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
        el("rect", { x: 35, y: -28, width: 90, height: 42, rx: 2, class: "sheet" }),
        "typewriter-paper",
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
    const parts = [
      el("circle", { cx: x, cy: y, r: 20, class: classes.join(" ") }),
      el("text", { x, y: y + 38, class: "avatar-name" }, user.name),
    ];
    if (user.holding) {
      parts.push(el("rect", { x: x + 26, y: y - 12, width: 16, height: 22, rx: 2, class: "sheet" }));
    }
    svg.appendChild(group({}, parts));
  });
}
