import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const pad = (value) => String(value).padStart(2, "0");

export function sessionId(date = new Date()) {
  const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
  return `${day}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

// One file per server start. It holds nicknames, scores and plan statistics, never what players asked the robot.
export function createArchive({ folder, id = sessionId() }) {
  return {
    id,
    save(data) {
      mkdirSync(folder, { recursive: true });
      const file = join(folder, `${id}.json`);
      writeFileSync(`${file}.tmp`, JSON.stringify({ session: id, savedAt: new Date().toISOString(), ...data }, null, 2));
      renameSync(`${file}.tmp`, file);
      return file;
    },
  };
}
