import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export function createStateStore(filePath) {
  return {
    load() {
      if (!existsSync(filePath)) return null;
      const content = readFileSync(filePath, "utf8").trim();
      if (!content) return null;
      return JSON.parse(content);
    },
    save(state) {
      mkdirSync(path.dirname(filePath), { recursive: true });
      const tempPath = `${filePath}.tmp`;
      writeFileSync(tempPath, JSON.stringify(state));
      renameSync(tempPath, filePath);
    },
  };
}
