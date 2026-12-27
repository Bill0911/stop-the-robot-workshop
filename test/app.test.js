import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createApp } from "../src/app.js";
import { UserError, createGame } from "../src/game.js";

let server;
let base;
before(async () => {
  server = createApp({
    game: createGame(),
    voice: { stats: () => ({}), reply: async (plan, { current, chat }) => { const { text } = chat.at(-1); if (text === "fail") throw new UserError("no answer", 503); return { look: [], text: `echo ${text}`, next: current }; } },
    config: { code: "demo", adminKey: "secret-key" },
    publicFolder: fileURLToPath(new URL("../public", import.meta.url)),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = async (path, body, headers = {}) => {
  const response = await fetch(base + path, { method: "POST", headers, body: JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
};

test("joining needs the access code, and a full round works over HTTP", async () => {
  assert.equal((await post("/api/join", { code: "nope", nickname: "A" })).status, 403);
  const joined = await post("/api/join", { code: " DEMO ", nickname: "A" });
  assert.equal(joined.status, 200);
  const headers = { "X-Player-Id": joined.data.playerId };
  const { data } = await post("/api/next", {}, headers);
  assert.ok(!("answer" in data.plan));
  const say = (text) => post("/api/chat", { planId: data.plan.id, text }, headers);
  assert.deepEqual((await say("hello  robot")).data.plan.chat, [{ from: "player", text: "hello  robot" }, { from: "robot", text: "echo hello  robot" }]);
  assert.equal((await say("   ")).status, 400);
  assert.equal((await say("fail")).status, 503);
  assert.equal((await say("again")).data.plan.chat.length, 4, "a failed message is taken back");
  assert.equal((await say("x".repeat(900))).data.plan.chat[4].text.length, 300);
  assert.equal((await post("/api/chat", { planId: "hospital-mia", text: "hi" }, headers)).status, 409, "only the open plan");
  const decided = await post("/api/decide", { planId: data.plan.id, decision: "approve", version: 0 }, headers);
  assert.equal(decided.data.result.correct, true);
});

test("strangers can't play or open the host screen", async () => {
  assert.equal((await fetch(`${base}/api/state`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin`, { headers: { "X-Admin-Key": "wrong" } })).status, 401);
  assert.equal((await fetch(`${base}/api/admin`, { headers: { "X-Admin-Key": "secret-key" } })).status, 200);
});

test("only files in public are served, and big or broken requests are refused", async () => {
  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/..%2fsrc/plans.js`)).status, 404);
  assert.equal((await fetch(`${base}/src/plans.js`)).status, 404);
  assert.equal((await fetch(`${base}/api/join`, { method: "POST", body: "x".repeat(9000) })).status, 413);
  assert.equal((await fetch(`${base}/api/join`, { method: "POST", body: "not json" })).status, 400);
});

test("the QR code only takes web links", async () => {
  const headers = { "X-Admin-Key": "secret-key" };
  assert.match((await post("/api/admin/qr", { link: "https://example.com" }, headers)).data.svg, /^<svg/);
  assert.equal((await post("/api/admin/qr", { link: "javascript:alert(1)" }, headers)).status, 400);
});

test("one player can't flood the AI", async () => {
  const { data } = await post("/api/join", { code: "demo", nickname: "Flood" });
  const headers = { "X-Player-Id": data.playerId };
  const { data: state } = await post("/api/next", {}, headers);
  const statuses = [];
  for (let i = 0; i < 14; i += 1) statuses.push((await post("/api/chat", { planId: state.plan.id, text: `m${i}` }, headers)).status);
  assert.deepEqual([statuses.filter((status) => status === 200).length, statuses.at(-1)], [12, 429]);
});
