const base = process.env.WORLD_URL || "http://localhost:8080";
const userId = crypto.randomUUID();

async function command(action, extra = {}) {
  const res = await fetch(`${base}/api/command`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, name: "Agent Writer", kind: "ai", action, ...extra }),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`${action} failed: ${data.error}`);
  return data.state;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  console.log("Agent Writer joining the world…");
  await command("join");
  await command("take_paper");
  console.log("-> took a blank sheet");
  await sleep(400);
  await command("insert_typewriter");
  console.log("-> inserted it into the typewriter");
  await sleep(400);
  await command("type", { text: "Hello from an AI agent! This paper was written by a bot." });
  console.log("-> typed a message");
  await sleep(400);
  await command("remove_typewriter");
  console.log("-> took the written sheet out");
  await sleep(400);
  await command("put_in_box");
  console.log("-> filed it in the outbox box");

  const state = await command("look");
  console.log("\nPapers in the box:");
  for (const paper of state.box) console.log(`  ${paper.id}: "${paper.content}"`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
