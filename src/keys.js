import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

function hashKey(apiKey) {
  return createHash("sha256").update(apiKey).digest("hex");
}

export function createKeyRegistry(filePath) {
  let agents = [];
  if (existsSync(filePath)) {
    agents = JSON.parse(readFileSync(filePath, "utf8") || "[]");
  }

  function save() {
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(agents, null, 2));
  }

  return {
    create(name) {
      const apiKey = `tw_${randomBytes(32).toString("base64url")}`;
      const agent = {
        id: `agent-${agents.length + 1}`,
        name: name || `Agent ${agents.length + 1}`,
        keyHash: hashKey(apiKey),
      };
      agents.push(agent);
      save();
      return { agent: { id: agent.id, name: agent.name }, apiKey };
    },
    authenticate(apiKey) {
      const actual = Buffer.from(hashKey(apiKey), "hex");
      const agent = agents.find((entry) => {
        const expected = Buffer.from(entry.keyHash, "hex");
        return expected.length === actual.length && timingSafeEqual(expected, actual);
      });
      return agent ? { id: agent.id, name: agent.name } : null;
    },
    hasAgent(userId) {
      return agents.some((entry) => entry.id === userId);
    },
  };
}
