import http from "node:http";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createEventLog } from "./event-log.js";
import { createKeyRegistry } from "./keys.js";
import { createWorld } from "./world.js";

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const port = Number(process.env.PORT || 8080);
const world = createWorld();
const eventLogPath = process.env.EVENT_LOG_PATH || path.join(publicDir, "..", "data", "commands.jsonl");
const eventLog = createEventLog(eventLogPath);
const keyRegistry = createKeyRegistry(path.join(path.dirname(eventLogPath), "agents.json"));
const eventStreams = new Set();

for (const command of eventLog.load()) {
  try {
    world.dispatch(command);
  } catch (err) {
    console.warn(`Skipping invalid logged command: ${err.message}`);
  }
}

world.subscribe((state) => {
  for (const client of eventStreams) {
    const view = client.agentId ? world.agentSnapshot(client.agentId) : state;
    client.res.write(`data: ${JSON.stringify(view)}\n\n`);
  }
});

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  try {
    return JSON.parse(raw || "{}");
  } catch {
    throw new Error("Invalid JSON body.");
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname === "/api/state" && req.method === "GET") {
      const apiKey = url.searchParams.get("apiKey");
      if (apiKey) {
        const agent = keyRegistry.authenticate(apiKey);
        if (!agent) return sendJson(res, 401, { ok: false, error: "Invalid API key." });
        return sendJson(res, 200, world.agentSnapshot(agent.id));
      }
      return sendJson(res, 200, world.snapshot());
    }

    if (url.pathname === "/api/keys" && req.method === "POST") {
      const body = await readBody(req);
      const name = typeof body.name === "string" && body.name ? body.name : undefined;
      const { agent, apiKey } = keyRegistry.create(name);
      return sendJson(res, 201, { ok: true, agent, apiKey });
    }

    if (url.pathname === "/api/command" && req.method === "POST") {
      const body = await readBody(req);
      let identity;
      let agentId = null;
      if (body.apiKey) {
        const agent = keyRegistry.authenticate(body.apiKey);
        if (!agent) return sendJson(res, 401, { ok: false, error: "Invalid API key." });
        agentId = agent.id;
        identity = { userId: agent.id, name: agent.name, kind: "ai" };
      } else {
        if (body.kind === "ai" || keyRegistry.hasAgent(body.userId)) {
          return sendJson(res, 401, { ok: false, error: "Agent identities require an API key." });
        }
        identity = { userId: body.userId, name: body.name, kind: body.kind };
      }
      let state;
      try {
        state = world.dispatch({
          ...identity,
          action: body.action,
          text: body.text,
          box: body.box,
          paperId: body.paperId,
        });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
      try {
        eventLog.append({
          ...identity,
          action: body.action,
          text: body.text,
          box: body.box,
          paperId: body.paperId,
        });
      } catch (err) {
        console.error(`Could not persist command: ${err.message}`);
      }
      return sendJson(res, 200, { ok: true, state: agentId ? world.agentSnapshot(agentId) : state });
    }

    if (url.pathname === "/api/reset" && req.method === "POST") {
      try {
        eventLog.clear();
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: `Could not clear event log: ${err.message}` });
      }
      world.reset();
      return sendJson(res, 200, { ok: true, state: world.snapshot() });
    }

    if (url.pathname === "/api/events" && req.method === "GET") {
      const apiKey = url.searchParams.get("apiKey");
      let agentId = null;
      if (apiKey) {
        const agent = keyRegistry.authenticate(apiKey);
        if (!agent) return sendJson(res, 401, { ok: false, error: "Invalid API key." });
        agentId = agent.id;
      }
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      const initial = agentId ? world.agentSnapshot(agentId) : world.snapshot();
      res.write(`data: ${JSON.stringify(initial)}\n\n`);
      const client = { res, agentId };
      eventStreams.add(client);
      const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), 25000);
      req.on("close", () => {
        clearInterval(heartbeat);
        eventStreams.delete(client);
      });
      return;
    }

    if (req.method === "GET") {
      const fileName = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      const filePath = path.join(publicDir, fileName);
      const contentType = contentTypes[path.extname(filePath)];
      if (filePath.startsWith(publicDir) && contentType) {
        const content = await readFile(filePath);
        res.writeHead(200, { "Content-Type": contentType });
        return res.end(content);
      }
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    sendJson(res, 400, { ok: false, error: err.message });
  }
});

server.listen(port, () => {
  console.log(`Typewriter World listening on http://localhost:${port}`);
});
