import { renderScene } from "./scene.js";

const userId = (() => {
  let id = sessionStorage.getItem("tw-user-id");
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem("tw-user-id", id);
  }
  return id;
})();

let playerName = sessionStorage.getItem("tw-name") || "";
let currentState = null;
let currentWindow = null;
let lastWindowSignature = null;

function showMessage(text, isError = false) {
  const el = document.getElementById("message");
  el.textContent = text;
  el.className = `message ${isError ? "error" : "ok"}`;
  el.hidden = false;
  clearTimeout(showMessage.timer);
  showMessage.timer = setTimeout(() => {
    el.hidden = true;
  }, 4000);
}

async function command(action, extra = {}) {
  const res = await fetch("/api/command", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      userId,
      name: playerName || "Human",
      kind: "human",
      action,
      ...extra,
    }),
  });
  const data = await res.json();
  if (!data.ok) showMessage(data.error, true);
  return data;
}

function findPaper(state, paperId) {
  for (const paper of [state.typewriters.human, state.typewriters.agent]) {
    if (paper?.id === paperId) return paper;
  }
  for (const box of [state.inbox, state.outbox, state.trash]) {
    const found = box.find((paper) => paper.id === paperId);
    if (found) return found;
  }
  for (const user of state.users) {
    if (user.holding?.id === paperId) return user.holding;
  }
  return null;
}

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function paperView(paper) {
  const div = el("div", { class: `paper-preview ${paper.written ? "written" : "blank"}` });
  div.appendChild(el("div", { class: "paper-content" }, paper.written ? paper.content : "(blank)"));
  if (paper.writtenByName) {
    div.appendChild(el("small", {}, `written by ${paper.writtenByName}`));
  }
  return div;
}

function closeButton() {
  const button = el("button", { class: "close-window" }, "Close");
  button.addEventListener("click", closeWindow);
  return button;
}

function openWindow(type, paperId = null) {
  currentWindow = { type, paperId };
  lastWindowSignature = null;
  document.getElementById("window").hidden = false;
  renderWindow();
}

function closeWindow() {
  currentWindow = null;
  lastWindowSignature = null;
  const container = document.getElementById("window");
  container.hidden = true;
  container.replaceChildren();
}

function renderBoxWindow(container, box, me) {
  const state = currentState;
  const titles = { inbox: "Agent Inbox", outbox: "Agent Outbox", trash: "Trash" };
  const papers = state[box];
  container.appendChild(el("h2", {}, `${titles[box]} (${papers.length})`));
  if (papers.length === 0) container.appendChild(el("p", {}, "Empty."));

  const list = el("div", { class: "paper-list" });
  const canTake = box === "outbox" || box === "trash";
  for (const paper of papers) {
    const row = el("div", { class: "paper-row" });
    row.appendChild(paperView(paper));
    row.addEventListener("click", () => openWindow("paper", paper.id));
    if (canTake) {
      const takeButton = el("button", {}, "Take");
      takeButton.addEventListener("click", (event) => {
        event.stopPropagation();
        command("take_from_box", { box, paperId: paper.id });
      });
      row.appendChild(takeButton);
    }
    list.appendChild(row);
  }
  container.appendChild(list);

  const canPut = box === "inbox" || box === "trash";
  if (me?.holding && canPut) {
    const putButton = el("button", {}, box === "trash" ? "Put held sheet in trash" : "Put held sheet in inbox");
    putButton.addEventListener("click", () => command("put_in_box", { box }));
    container.appendChild(putButton);
  }
  if (box === "trash" && state.trash.length > 0) {
    const emptyButton = el("button", { class: "danger" }, "Empty trash");
    emptyButton.addEventListener("click", () => command("empty_trash"));
    container.appendChild(emptyButton);
  }
  container.appendChild(closeButton());
}

function windowSignature() {
  const { type, paperId } = currentWindow;
  const state = currentState;
  const me = state.users.find((user) => user.id === userId);
  const holding = me?.holding?.id ?? null;
  if (type === "typewriter") {
    return JSON.stringify({ type, paper: state.typewriters.human, holding });
  }
  if (type === "inbox" || type === "outbox" || type === "trash") {
    return JSON.stringify({ type, papers: state[type], holding });
  }
  if (type === "paper") {
    return JSON.stringify({ type, paper: findPaper(state, paperId) ?? null });
  }
  return type;
}

function renderWindow() {
  if (!currentWindow || !currentState) return;
  const signature = windowSignature();
  if (signature === lastWindowSignature) return;
  lastWindowSignature = signature;
  const container = document.getElementById("window");
  container.replaceChildren();
  const { type, paperId } = currentWindow;
  const state = currentState;
  const me = state.users.find((user) => user.id === userId);

  if (type === "typewriter") {
    const paper = state.typewriters.human;
    container.appendChild(el("h2", {}, "Typewriter"));
    if (paper) {
      container.appendChild(paperView(paper));
      const input = el("input", { type: "text", placeholder: "Type text…", maxlength: "500" });
      const typeButton = el("button", {}, "Type");
      const submit = () => {
        if (!input.value) return;
        command("type", { text: input.value }).then((data) => {
          if (data.ok) input.value = "";
        });
      };
      typeButton.addEventListener("click", submit);
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") submit();
      });
      const controls = el("div", { class: "window-controls" });
      controls.appendChild(input);
      controls.appendChild(typeButton);
      container.appendChild(controls);
      if (!me?.holding) {
        const takeButton = el("button", {}, "Take sheet out");
        takeButton.addEventListener("click", () => command("remove_typewriter"));
        container.appendChild(takeButton);
      }
    } else {
      container.appendChild(el("p", {}, "No paper inserted."));
      if (me?.holding) {
        const insertButton = el("button", {}, "Insert held sheet");
        insertButton.addEventListener("click", () => command("insert_typewriter"));
        container.appendChild(insertButton);
      }
    }
    container.appendChild(closeButton());
  } else if (type === "inbox" || type === "outbox" || type === "trash") {
    renderBoxWindow(container, type, me);
  } else if (type === "paper") {
    container.appendChild(el("h2", {}, "Paper"));
    const paper = findPaper(state, paperId);
    if (paper) container.appendChild(paperView(paper));
    else container.appendChild(el("p", {}, "This paper is no longer in the world."));
    container.appendChild(closeButton());
  } else if (type === "reset") {
    container.appendChild(el("h2", {}, "Reset the world?"));
    container.appendChild(el("p", {}, "This clears all papers and participants."));
    const controls = el("div", { class: "window-controls" });
    const confirmButton = el("button", { class: "danger" }, "Yes, reset");
    confirmButton.addEventListener("click", async () => {
      const res = await fetch("/api/reset", { method: "POST" });
      const data = await res.json();
      if (!data.ok) showMessage(data.error || "Reset failed", true);
      closeWindow();
    });
    const cancelButton = el("button", {}, "Cancel");
    cancelButton.addEventListener("click", closeWindow);
    controls.appendChild(confirmButton);
    controls.appendChild(cancelButton);
    container.appendChild(controls);
  } else if (type === "name") {
    container.appendChild(el("h2", {}, "Your name"));
    const input = el("input", { type: "text", maxlength: "30", placeholder: "Human" });
    input.value = playerName;
    const save = () => {
      playerName = input.value;
      sessionStorage.setItem("tw-name", playerName);
      command("join").then(() => closeWindow());
    };
    const saveButton = el("button", {}, "Save");
    saveButton.addEventListener("click", save);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") save();
    });
    const controls = el("div", { class: "window-controls" });
    controls.appendChild(input);
    controls.appendChild(saveButton);
    container.appendChild(controls);
    container.appendChild(closeButton());
  }
}

function handleSceneInteraction(action) {
  if (action === "dispenser") return command("take_paper");
  if (action === "typewriter") return openWindow("typewriter");
  if (action === "inbox" || action === "outbox" || action === "trash") return openWindow(action);
  if (action === "reset") return openWindow("reset");
  if (action === "self") return openWindow("name");
  if (action.startsWith("paper:")) return openWindow("paper", action.slice(6));
}

function render(state) {
  currentState = state;
  renderScene(document.getElementById("world"), state, userId, handleSceneInteraction);
  renderWindow();
}

new EventSource(`/api/events?userId=${encodeURIComponent(userId)}`).onmessage = (event) =>
  render(JSON.parse(event.data));
