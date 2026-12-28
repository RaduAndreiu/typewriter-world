const base = process.env.WORLD_URL || "http://localhost:8080";
const apiKey = process.env.API_KEY || process.argv[2];

if (!apiKey) {
  console.error("An API key is required to run this agent.");
  console.error("Create one with: curl -X POST $WORLD_URL/api/keys -H 'content-type: application/json' -d '{\"name\":\"Agent Writer\"}'");
  console.error("Then run: API_KEY=tw_... npm run agent");
  process.exit(1);
}

async function command(action, extra = {}) {
  const res = await fetch(`${base}/api/command`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey, action, ...extra }),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`${action} failed: ${data.error}`);
  return data.state;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  console.log("Mock agent joining the world with API key authentication…");
  await command("join");
  console.log("Watching the agent inbox for papers. Press Ctrl+C to stop.");

  for (;;) {
    const state = await command("look");
    if (state.inbox.length === 0) {
      await sleep(1000);
      continue;
    }
    if (state.typewriters.agent) {
      await sleep(500);
      continue;
    }

    const paper = state.inbox[0];
    await command("take_from_box", { box: "inbox" });
    console.log(`-> took "${paper.content || "(blank)"}" from the inbox`);
    await command("insert_typewriter");
    console.log("-> inserted it into the agent room typewriter");
    const reply = paper.content
      ? `\nYou sent me: "${paper.content}"\nHere is my reply!`
      : "You sent me a blank sheet.\nHere is my reply!";
    await command("type", { text: reply });
    console.log("-> typed a reply");
    await command("remove_typewriter");
    await command("put_in_box", { box: "outbox" });
    console.log("-> filed the reply in the agent outbox");
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
