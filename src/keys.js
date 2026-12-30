import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

function hashKey(apiKey) {
  return createHash("sha256").update(apiKey).digest("hex");
}

function newApiKey() {
  return `tw_${randomBytes(32).toString("base64url")}`;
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

  function findByKey(apiKey) {
    if (typeof apiKey !== "string" || !apiKey) return null;
    const actual = Buffer.from(hashKey(apiKey), "hex");
    const entry =
      agents.find((candidate) => {
        const expected = Buffer.from(candidate.keyHash, "hex");
        return expected.length === actual.length && timingSafeEqual(expected, actual);
      }) ?? null;
    return entry;
  }

  function publicAgent(entry) {
    return { id: entry.id, name: entry.name };
  }

  return {
    create(name) {
      const apiKey = newApiKey();
      const agent = {
        id: `agent-${agents.length + 1}`,
        name: name || `Agent ${agents.length + 1}`,
        keyHash: hashKey(apiKey),
      };
      agents.push(agent);
      save();
      return { agent: publicAgent(agent), apiKey };
    },
    authenticate(apiKey) {
      const entry = findByKey(apiKey);
      return entry ? publicAgent(entry) : null;
    },
    rotate(apiKey) {
      const entry = findByKey(apiKey);
      if (!entry) return null;
      const rotatedKey = newApiKey();
      entry.keyHash = hashKey(rotatedKey);
      save();
      return { agent: publicAgent(entry), apiKey: rotatedKey };
    },
    revoke(apiKey) {
      const entry = findByKey(apiKey);
      if (!entry) return false;
      agents = agents.filter((candidate) => candidate !== entry);
      save();
      return true;
    },
    hasAgent(userId) {
      return agents.some((entry) => entry.id === userId);
    },
  };
}
