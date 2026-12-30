import http from "node:http";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { createKeyRegistry } from "./keys.js";
import { createStateStore } from "./state-store.js";
import { createWorld } from "./world.js";

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const port = Number(process.env.PORT || 8080);
const statePath = process.env.WORLD_STATE_PATH || path.join(publicDir, "..", "data", "world.json");
const stateStore = createStateStore(statePath);
const keyRegistry = createKeyRegistry(path.join(path.dirname(statePath), "agents.json"));
const eventStreams = new Set();

function readLegacyCommands(filePath) {
  if (!existsSync(filePath)) return [];
  const content = readFileSync(filePath, "utf8").trim();
  if (!content) return [];
  return content.split("\n").map((line) => JSON.parse(line));
}

let saved = stateStore.load();
if (!saved) {
  const legacyPath =
    process.env.LEGACY_LOG_PATH ||
    process.env.EVENT_LOG_PATH ||
    path.join(path.dirname(statePath), "commands.jsonl");
  const legacyCommands = readLegacyCommands(legacyPath);
  if (legacyCommands.length > 0) {
    const replayed = createWorld();
    for (const command of legacyCommands) {
      try {
        replayed.dispatch(command);
      } catch (err) {
        console.warn(`Skipping invalid logged command: ${err.message}`);
      }
    }
    saved = replayed.exportState();
    stateStore.save(saved);
    console.log(`Migrated legacy command log ${legacyPath} into a world state snapshot.`);
  }
}

const world = createWorld(saved ?? undefined);

world.subscribe(() => {
  try {
    stateStore.save(world.exportState());
  } catch (err) {
    console.error(`Could not save world state: ${err.message}`);
  }
});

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

function sendError(res, status, code, message, hint) {
  return sendJson(res, status, { ok: false, error: message, code, ...(hint ? { hint } : {}) });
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
    if (url.pathname === "/api/schema" && req.method === "GET") {
      return sendJson(res, 200, world.schema());
    }

    if (url.pathname === "/api/state" && req.method === "GET") {
      const apiKey = url.searchParams.get("apiKey");
      const userId = url.searchParams.get("userId");
      if (apiKey) {
        const agent = keyRegistry.authenticate(apiKey);
        if (!agent) return sendError(res, 401, "invalid_api_key", "Invalid API key.");
        return sendJson(res, 200, world.agentSnapshot(agent.id));
      }
      if (userId) return sendJson(res, 200, world.snapshot());
      return sendError(
        res,
        401,
        "authentication_required",
        "Authentication required: provide apiKey or userId as a query parameter.",
      );
    }

    if (url.pathname === "/api/keys" && req.method === "POST") {
      const body = await readBody(req);
      const name = typeof body.name === "string" && body.name ? body.name : undefined;
      const { agent, apiKey } = keyRegistry.create(name);
      return sendJson(res, 201, { ok: true, agent, apiKey });
    }

    if (url.pathname === "/api/keys/rotate" && req.method === "POST") {
      const body = await readBody(req);
      const rotated = keyRegistry.rotate(body.apiKey);
      if (!rotated) return sendError(res, 401, "invalid_api_key", "Invalid API key.");
      return sendJson(res, 200, { ok: true, ...rotated });
    }

    if (url.pathname === "/api/keys/revoke" && req.method === "POST") {
      const body = await readBody(req);
      if (!keyRegistry.revoke(body.apiKey)) {
        return sendError(res, 401, "invalid_api_key", "Invalid API key.");
      }
      return sendJson(res, 200, { ok: true });
    }

    if (url.pathname === "/api/command" && req.method === "POST") {
      const body = await readBody(req);
      let identity;
      let agentId = null;
      if (body.apiKey) {
        const agent = keyRegistry.authenticate(body.apiKey);
        if (!agent) return sendError(res, 401, "invalid_api_key", "Invalid API key.");
        agentId = agent.id;
        identity = { userId: agent.id, name: agent.name, kind: "ai" };
      } else {
        if (body.kind === "ai" || keyRegistry.hasAgent(body.userId)) {
          return sendError(res, 401, "agent_auth_required", "Agent identities require an API key.");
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
        return sendError(res, 400, err.code ?? "invalid_request", err.message, err.hint);
      }
      return sendJson(res, 200, { ok: true, state: agentId ? world.agentSnapshot(agentId) : state });
    }

    if (url.pathname === "/api/reset" && req.method === "POST") {
      world.reset();
      return sendJson(res, 200, { ok: true, state: world.snapshot() });
    }

    if (url.pathname === "/api/events" && req.method === "GET") {
      const apiKey = url.searchParams.get("apiKey");
      const userId = url.searchParams.get("userId");
      let agentId = null;
      if (apiKey) {
        const agent = keyRegistry.authenticate(apiKey);
        if (!agent) return sendError(res, 401, "invalid_api_key", "Invalid API key.");
        agentId = agent.id;
      } else if (!userId) {
        return sendError(
          res,
          401,
          "authentication_required",
          "Authentication required: provide apiKey or userId as a query parameter.",
        );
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

    sendError(res, 404, "not_found", "Not found");
  } catch (err) {
    sendError(res, 400, err.code ?? "invalid_request", err.message, err.hint);
  }
});

server.listen(port, () => {
  console.log(`Typewriter World listening on http://localhost:${port}`);
});
