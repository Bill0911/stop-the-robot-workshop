import { fileURLToPath } from "node:url";
import { createApp } from "./src/app.js";
import { createArchive } from "./src/archive.js";
import { readConfig } from "./src/config.js";
import { createGame } from "./src/game.js";
import { createVoice } from "./src/robot-voice.js";

const SAVE_DELAY_MS = 2_000;
const config = readConfig(process.env);
const game = createGame();
const voice = createVoice(config.voice);
const archive = createArchive({ folder: fileURLToPath(new URL("./results", import.meta.url)) });

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (game.playerCount() === 0) return;
  try {
    archive.save({ scoreboard: game.scoreboard(), plans: game.planStats(), voice: voice.stats() });
  } catch (error) {
    console.error(`Could not save the results: ${error.message}`);
  }
}

const server = createApp({
  game,
  voice,
  config,
  publicFolder: fileURLToPath(new URL("./public", import.meta.url)),
  onChange: () => {
    saveTimer ??= setTimeout(save, SAVE_DELAY_MS);
  },
});

server.listen(config.port, config.host, () => {
  console.log(`Stop That Robot! is running.`);
  console.log(`  Play:  http://localhost:${config.port}        (access code: ${config.code})`);
  console.log(`  Host:  http://localhost:${config.port}/admin  (admin key: ${config.adminKeyIsRandom ? config.adminKey : "the one in your .env"})`);
  console.log(
    voice.stats().enabled
      ? `  Chat:  live, ${voice.stats().model}`
      : `  Chat:  OFF. Put your key after LLM_API_KEY= in the file .env (not .env.example) and start again.`,
  );
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    save();
    process.exit(0);
  });
}
