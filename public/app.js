import { renderScene } from "./scene.js";

const userId = (() => {
  let id = sessionStorage.getItem("tw-user-id");
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem("tw-user-id", id);
  }
  return id;
})();

const nameInput = document.getElementById("name-input");
nameInput.value = sessionStorage.getItem("tw-name") || "";
nameInput.addEventListener("change", () => sessionStorage.setItem("tw-name", nameInput.value));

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
      name: nameInput.value || "Human",
      kind: "human",
      action,
      ...extra,
    }),
  });
  const data = await res.json();
  if (!data.ok) showMessage(data.error, true);
  return data;
}

function paperCard(paper) {
  const div = document.createElement("div");
  div.className = "paper";
  div.textContent = paper.written ? paper.content : "(blank)";
  const author = paper.writtenByName;
  if (author) {
    const small = document.createElement("small");
    small.textContent = `written by ${author}`;
    div.appendChild(small);
  }
  return div;
}

function render(state) {
  renderScene(document.getElementById("world"), state, userId);

  const typewriterEl = document.getElementById("typewriter-paper");
  typewriterEl.replaceChildren();
  if (state.typewriter) {
    typewriterEl.appendChild(paperCard(state.typewriter));
  } else {
    typewriterEl.textContent = "No paper inserted.";
  }

  const me = state.users.find((u) => u.id === userId);
  const heldEl = document.getElementById("held-paper");
  heldEl.replaceChildren();
  if (me && me.holding) {
    heldEl.appendChild(paperCard(me.holding));
  } else {
    heldEl.textContent = "Empty — take a blank sheet from the dispenser.";
  }

  const boxEl = document.getElementById("box-papers");
  boxEl.replaceChildren();
  if (state.box.length === 0) {
    boxEl.textContent = "The box is empty.";
  }
  for (const paper of state.box) boxEl.appendChild(paperCard(paper));

  const userList = document.getElementById("user-list");
  userList.replaceChildren();
  for (const user of state.users) {
    const li = document.createElement("li");
    const icon = user.kind === "ai" ? "AI" : "Human";
    li.textContent = `[${icon}] ${user.name}${user.id === userId ? " (you)" : ""}${user.holding ? " — holding a sheet" : ""}`;
    userList.appendChild(li);
  }
}

document.getElementById("take-paper").addEventListener("click", () => command("take_paper"));
document.getElementById("insert-paper").addEventListener("click", () => command("insert_typewriter"));
document.getElementById("remove-paper").addEventListener("click", () => command("remove_typewriter"));
document.getElementById("box-paper").addEventListener("click", () => command("put_in_box"));

document.getElementById("reset-world").addEventListener("click", async () => {
  if (!confirm("Reset the world? This clears all papers and participants.")) return;
  const res = await fetch("/api/reset", { method: "POST" });
  const data = await res.json();
  if (!data.ok) showMessage(data.error || "Reset failed", true);
});

const typeInput = document.getElementById("type-text");
function submitType() {
  const text = typeInput.value;
  if (!text) return;
  command("type", { text }).then((data) => {
    if (data.ok) typeInput.value = "";
  });
}
document.getElementById("type-submit").addEventListener("click", submitType);
typeInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") submitType();
});

new EventSource("/api/events").onmessage = (event) => render(JSON.parse(event.data));
