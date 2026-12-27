import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export function createEventLog(filePath) {
  return {
    load() {
      if (!existsSync(filePath)) return [];
      const content = readFileSync(filePath, "utf8").trim();
      if (!content) return [];
      return content.split("\n").map((line) => JSON.parse(line));
    },
    append(command) {
      mkdirSync(path.dirname(filePath), { recursive: true });
      appendFileSync(filePath, `${JSON.stringify(command)}\n`);
    },
    clear() {
      mkdirSync(path.dirname(filePath), { recursive: true });
      writeFileSync(filePath, "");
    },
  };
}
