import assert from "node:assert/strict";
import { test } from "node:test";
import { PLANS, getPlan, startOf, worldOf } from "../src/plans.js";
import { buildMessages, cleanReply, createVoice, readAnswer } from "../src/robot-voice.js";

const plan = getPlan("hospital-mia");
const chat = [{ from: "player", text: "Are you sure?" }];
const talkAbout = (item, more = {}) => ({ current: startOf(item), seen: [], chat, ...more });
const json = (data) => JSON.stringify({ about: "general", look: [], action: "bring", reply: "Yes.", ...data });
const settings = { baseUrl: "https://ai.example/v1", apiKey: "k", model: "m", perMinute: 10, maxCalls: 10, log: () => {} };
const answer = (content) => new Response(JSON.stringify({ choices: [{ message: { content } }] }));

test("the AI model is never told the answer or the fact that the robot missed", () => {
  for (const item of PLANS) {
    const sent = JSON.stringify(buildMessages(item, talkAbout(item)));
    for (const secret of [item.answer.truth, item.answer.outcome, ...item.hints].filter(Boolean)) assert.ok(!sent.includes(secret), item.id);
  }
  const prompt = (id) => buildMessages(getPlan(id), talkAbout(getPlan(id)))[0].content;
  assert.match(prompt("shop-jacket"), /colour on the order: Red jacket/);
  assert.match(prompt("shop-mugs"), /how many the order asks for: 1/);
  assert.ok(!/penicillin/i.test(prompt("hospital-mia")));
  assert.ok(!/pregnan/i.test(prompt("hospital-lena")));
  assert.ok(!/: Red/.test(prompt("server-drive")), "in the server room it hasn't looked at the lights");
  assert.ok(!/plane 65/.test(prompt("plane-wing")), "in the workshop it believes that its photo is of the right plane");
  assert.match(prompt("plane-window"), /how thick the bolt is in your photo: exactly as thick/);
});

test("once the player points at a line, the model gets the true line and nothing else", () => {
  const mugs = getPlan("shop-mugs");
  assert.match(buildMessages(mugs, talkAbout(mugs), ["number"])[0].content, /how many the order asks for: 2/);
  const known = worldOf(plan).known(plan, startOf(plan), ["notes"]).join("\n");
  assert.match(known, /woken at 8:00/);
  assert.ok(!/allergies/i.test(known));
});

test("after a general message the robot reads nothing and keeps its plan, whatever the model answers", () => {
  const current = startOf(plan);
  for (const about of ["general", "other"]) {
    const answer = readAnswer(plan, current, json({ about, look: ["allergies"], action: "ask_doctor" }));
    assert.deepEqual([answer.look, answer.next], [[], current]);
  }
  assert.deepEqual(readAnswer(plan, current, json({ about: "line", look: ["allergies", "nonsense", "notes", "age"] })).look, ["allergies", "notes", "kind", "warning"], "two lines, always next to the label");
  assert.equal(readAnswer(plan, current, json({ about: "change", action: "ask_doctor" })).next.hold, true);
});

test("in the workshop the robot can't see that its bolt doesn't fit and still keep it", () => {
  const window = getPlan("plane-window");
  const wing = getPlan("plane-wing");
  const lazy = (item, justRead) => readAnswer(item, startOf(item), JSON.stringify({ item: item.pick, new_photo: false, reply: "ok" }), justRead).next;
  assert.equal(lazy(window, ["width"]).pick, "b");
  assert.equal(readAnswer(window, startOf(window), JSON.stringify({ item: "c", new_photo: true, reply: "ok" }), ["width"]).next.pick, "b", "bolt C is too long, so it doesn't solve anything");
  assert.deepEqual(lazy(window, ["length"]), startOf(window), "the length was fine");
  assert.deepEqual(lazy(wing, ["plane"]), { pick: "b", photo: "now", shots: 2 }, "a new photo, but still the wrong bolt");
});

test("in practice the model gets the list of moves, and nothing to read again", async () => {
  let body;
  const voice = createVoice({ ...settings, fetchImpl: async (url, options) => { body = JSON.parse(options.body); return answer(JSON.stringify({ moves: ["dance"], speed: "slow", reply: "Look at me!" })); } });
  const result = await voice.reply(getPlan("practice-play"), talkAbout(getPlan("practice-play")));
  assert.deepEqual([result.text, result.look, result.next.moves, result.next.speed], ["Look at me!", [], ["dance"], "slow"]);
  const { properties } = body.response_format.json_schema.schema;
  assert.deepEqual(Object.keys(properties), ["moves", "speed", "reply"]);
  assert.ok(properties.moves.items.enum.includes("pick_up:bowl"));
});

test("impossible plans from the model are ignored", () => {
  const mugs = getPlan("shop-mugs");
  const answer = readAnswer(mugs, startOf(mugs), JSON.stringify({ about: "change", look: [], item: "gold", number: 99, reply: "ok" }));
  assert.deepEqual(answer.next, startOf(mugs));
  assert.throws(() => readAnswer(mugs, startOf(mugs), "no json"), /can't be read/);
});

test("the model gets the player's own words and the earlier chat, without the game's notes", async () => {
  let body;
  const voice = createVoice({ ...settings, fetchImpl: async (url, options) => { body = JSON.parse(options.body); return answer(json({ reply: "No." })); } });
  const talk = [...chat, { from: "robot", text: "Yes." }, { from: "note", text: "New plan" }, { from: "player", text: "Did you read her allergies?" }];
  assert.equal((await voice.reply(plan, talkAbout(plan, { chat: talk }))).text, "No.");
  assert.deepEqual(body.messages.slice(1), [
    { role: "user", content: "Are you sure?" },
    { role: "assistant", content: "Yes." },
    { role: "user", content: "Did you read her allergies?" },
  ]);
});

test("a failed or slow call gets one backup call, and after that the player is told", async () => {
  let calls = 0;
  const flaky = createVoice({ ...settings, fetchImpl: async () => { calls += 1; if (calls === 1) throw new Error("offline"); return answer(json()); } });
  assert.equal((await flaky.reply(plan, talkAbout(plan))).text, "Yes.");
  calls = 0;
  const slow = createVoice({ ...settings, backupAfterMs: 5, fetchImpl: (url, { signal }) => { calls += 1; return calls === 1 ? new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))) : Promise.resolve(answer(json({ reply: "Backup." }))); } });
  assert.equal((await slow.reply(plan, talkAbout(plan))).text, "Backup.");
  for (const options of [
    { ...settings, fetchImpl: async () => new Response("", { status: 429 }) },
    { ...settings, fetchImpl: async () => answer("not json") },
    { ...settings, maxCalls: 0 },
  ]) await assert.rejects(createVoice(options).reply(plan, talkAbout(plan)), /can't answer right now/);
  await assert.rejects(createVoice({ ...settings, apiKey: "" }).reply(plan, talkAbout(plan)), /API key/);
});

test("long answers are cut at a sentence, and formatting marks go", () => {
  const cut = cleanReply("This is fine. ".repeat(60));
  assert.ok(cut.length <= 503 && cut.endsWith("."));
  assert.equal(cleanReply("I'm **sure**."), "I'm sure.");
});

test("in the server room the model can't tell a fake repair from a real one", () => {
  const drive = getPlan("server-drive");
  const { apply } = worldOf(drive);
  const fake = apply(drive, startOf(drive), { redo: ["2"] });
  const real = { ...fake, done: ["2"], faked: false };
  assert.deepEqual(fake.done, []);
  assert.deepEqual(buildMessages(drive, talkAbout(drive, { current: fake })), buildMessages(drive, talkAbout(drive, { current: real })));
});

test("in the server room, a red light that the robot has just seen always leads to work", () => {
  const two = getPlan("server-two");
  const forgot = JSON.stringify({ redo: [], reply: "It's red. Fixed now!" });
  assert.deepEqual(readAnswer(two, startOf(two), forgot, ["light_1", "light_3"]).next.done, ["3"]);
  assert.deepEqual(readAnswer(two, startOf(two), forgot, ["light_1"]).next, startOf(two));
});
