import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { renderSVG } from "../vendor/uqr.mjs";
import { UserError } from "./game.js";

const MAX_BODY_BYTES = 4_096;
const REQUESTS_PER_MINUTE = 90;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
};
const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: blob:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

// Only files that exist at start are served, so a request can never reach outside public/.
function loadStatic(folder) {
  const files = new Map();
  const add = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) add(join(dir, entry.name), `${prefix}${entry.name}/`);
      else if (TYPES[extname(entry.name)]) {
        const body = readFileSync(join(dir, entry.name));
        files.set(`${prefix}${entry.name}`, { type: TYPES[extname(entry.name)], body, zipped: gzipSync(body) });
      }
    }
  };
  add(folder, "/");
  files.set("/", files.get("/index.html"));
  files.set("/admin", files.get("/admin.html"));
  return files;
}

const digest = (value) => createHash("sha256").update(String(value ?? "")).digest();
const sameSecret = (a, b) => timingSafeEqual(digest(a), digest(b));

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new UserError("That request is too large.", 413);
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch {
    // handled below
  }
  throw new UserError("That request could not be read.");
}

export function createApp({ game, voice, config, publicFolder, onChange = () => {} }) {
  const files = loadStatic(publicFolder);

  function playerOf(request) {
    const player = game.getPlayer(request.headers["x-player-id"]);
    if (!player) throw new UserError("Join the game first.", 401);
    if (!game.allowRequest(player, REQUESTS_PER_MINUTE)) throw new UserError("Slow down a little and try again.", 429);
    return player;
  }

  function requireAdmin(request) {
    if (!sameSecret(request.headers["x-admin-key"], config.adminKey)) throw new UserError("Wrong admin key.", 401);
  }

  const routes = {
    "POST /api/join": async (request) => {
      const body = await readJson(request);
      if (!sameSecret(String(body.code ?? "").trim().toLowerCase(), config.code.toLowerCase())) {
        throw new UserError("That access code is not right.", 403);
      }
      const player = game.createPlayer(body.nickname);
      onChange();
      return { playerId: player.id, ...game.playerView(player) };
    },
    "GET /api/state": async (request) => game.playerView(playerOf(request)),
    "POST /api/next": async (request) => game.next(playerOf(request)),
    "POST /api/hint": async (request) => {
      const player = playerOf(request);
      const body = await readJson(request);
      return game.hint(player, body.planId);
    },
    "POST /api/chat": async (request) => {
      const player = playerOf(request);
      const body = await readJson(request);
      return game.chat(player, body.planId, body.text, voice);
    },
    "POST /api/read": async (request) => {
      const player = playerOf(request);
      const body = await readJson(request);
      return game.read(player, body.planId, voice);
    },
    "POST /api/decide": async (request) => {
      const player = playerOf(request);
      const body = await readJson(request);
      const outcome = game.decide(player, body.planId, body.decision, { reason: body.reason, version: body.version });
      onChange();
      return outcome;
    },
    "GET /api/admin": async (request) => {
      requireAdmin(request);
      return {
        code: config.code,
        joiningOpen: game.joiningOpen,
        players: game.playerCount(),
        scoreboard: game.scoreboard(),
        plans: game.planStats(),
        voice: voice.stats(),
      };
    },
    "POST /api/admin/joining": async (request) => {
      requireAdmin(request);
      game.setJoining((await readJson(request)).open === true);
      return { joiningOpen: game.joiningOpen };
    },
    "POST /api/admin/qr": async (request) => {
      requireAdmin(request);
      const { link } = await readJson(request);
      let url;
      try {
        url = new URL(String(link));
      } catch {
        throw new UserError("Paste a full link that starts with https://");
      }
      if (!["http:", "https:"].includes(url.protocol)) throw new UserError("Paste a full link that starts with https://");
      return { svg: renderSVG(url.href, { border: 2 }) };
    },
  };

  return createServer(async (request, response) => {
    const send = (status, type, body, extra = {}) => {
      response.writeHead(status, { ...HEADERS, "Content-Type": type, ...extra });
      response.end(body);
    };
    const sendJson = (status, data) =>
      send(status, "application/json; charset=utf-8", JSON.stringify(data), { "Cache-Control": "no-store" });
    try {
      const path = request.url.split("?")[0];
      const route = routes[`${request.method} ${path}`];
      if (route) return sendJson(200, await route(request));
      const file = request.method === "GET" ? files.get(path) : null;
      if (!file) return sendJson(404, { error: "Not found." });
      const zip = /\bgzip\b/.test(request.headers["accept-encoding"] ?? "");
      return send(200, file.type, zip ? file.zipped : file.body, {
        "Cache-Control": path.startsWith("/vendor/") ? "public, max-age=86400" : "no-cache",
        ...(zip ? { "Content-Encoding": "gzip", Vary: "Accept-Encoding" } : {}),
      });
    } catch (error) {
      if (error instanceof UserError) return sendJson(error.status, { error: error.message });
      console.error(error);
      return sendJson(500, { error: "Something went wrong. Try again." });
    }
  });
}
