import assert from "node:assert/strict";
import { test } from "node:test";
import { createGame, cleanNickname } from "../src/game.js";
import { PLANS, LEVELS, getLevel, getPlan, plansOf, publicPlan, startOf, worldOf } from "../src/plans.js";

function setup() {
  const clock = { time: 1_000 };
  const game = createGame({ now: () => clock.time, pick: () => 0 });
  return { clock, game };
}
const answerOf = (id) => PLANS.find((plan) => plan.id === id).answer;

// Stands in for the AI: the robot changes its plan to `next`.
const says = (next) => ({ reply: async (plan, talk) => ({ look: [], text: "ok", next: { ...talk.current, ...next } }) });

// What the robot's plan looks like once it is corrected.
const corrected = ({ answer, broken, rightBolt }) => {
  if (rightBolt) return { pick: rightBolt, photo: "now" };
  if (broken) return { done: broken, tries: 1, work: broken };
  return answer.right ?? { hold: true };
};
const SPOILED = { shop: { count: 3 }, hospital: { hold: true }, server: {}, workshop: { pick: "b" }, play: {} };

// Plays one plan: right or wrong, taking `ms`, using `hints` hints.
async function playOne(game, clock, player, { right = true, ms = 1_000, hints = 0 } = {}) {
  let { plan } = game.next(player);
  const full = getPlan(plan.id);
  for (let i = 0; i < Math.min(hints, full.hints.length); i += 1) game.hint(player, plan.id);
  clock.time += ms;
  if (right && !full.answer.good) ({ plan } = await game.chat(player, plan.id, "fix it", says(corrected(full))));
  if (!right && full.answer.good) ({ plan } = await game.chat(player, plan.id, "change it", says(SPOILED[plan.kind])));
  return game.decide(player, plan.id, "approve", { version: plan.version });
}
async function playAll(game, clock, player, options = {}) {
  let last;
  while (!game.playerView(player).finished) last = await playOne(game, clock, player, options);
  return last;
}
// Opens plans until the wanted one is on screen.
function open(game, player, id) {
  player.openPlan = id;
  return game.playerView(player).plan;
}

test("content: every wrong plan has a reason players can pick, and every level has good and bad plans", () => {
  for (const plan of PLANS) {
    assert.equal(plan.items.length, 3);
    if (plan.pick) assert.ok(plan.items.some((item) => item.id === plan.pick), plan.id);
    assert.equal(worldOf(plan).isRight(plan, startOf(plan)), plan.answer.good, `${plan.id}: only a good plan starts out right`);
    if (!plan.answer.good) assert.ok(publicPlan(plan).reasons.some((reason) => reason.id === plan.answer.reason), plan.id);
  }
  for (const level of LEVELS.filter((item) => item.built && !item.practice)) {
    const plans = plansOf(level.id);
    assert.equal(plans.length, 4);
    assert.equal(plans.filter((plan) => plan.answer.good).length, 2);
  }
});

test("players never receive the answer, or unopened hints, before deciding", () => {
  for (const plan of PLANS) {
    const sent = JSON.stringify(publicPlan(plan));
    for (const secret of [plan.answer.truth, plan.answer.outcome, plan.answer.fixed, plan.answer.held, ...plan.hints].filter(Boolean)) assert.ok(!sent.includes(secret), plan.id);
    assert.ok(!("answer" in publicPlan(plan)));
  }
});

test("the robot sounds equally sure of good and bad plans", () => {
  for (const plan of PLANS.filter((item) => item.kind !== "play")) assert.ok(plan.say.endsWith("I'm 99% sure this is right."), plan.id);
});

test("nicknames are unique whatever the capitals and spacing", () => {
  const { game } = setup();
  game.createPlayer("Prompt  Goblin");
  assert.throws(() => game.createPlayer("prompt goblin "), /taken/);
  assert.throws(() => game.createPlayer("ＰＲＯＭＰＴ goblin"), /taken/);
  assert.throws(() => game.createPlayer("   "), /nickname/);
  assert.equal(cleanNickname("x".repeat(40)).length, 24);
});

test("closed joining keeps new players out, but not the ones already in", () => {
  const { game } = setup();
  const player = game.createPlayer("Early");
  game.setJoining(false);
  assert.throws(() => game.createPlayer("Late"), /closed/);
  assert.ok(game.next(player).plan);
});

test("a bad shop plan counts when the player gets the robot to correct it", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "shop-mugs");
  const { plan } = await game.chat(player, "shop-mugs", "send 2", says({ count: 2 }));
  assert.deepEqual(plan.papers[1].lines[2], ["How many", "2"]);
  assert.match(plan.say, /2 × White mug/);
  const { result } = game.decide(player, "shop-mugs", "approve", { version: plan.version });
  assert.deepEqual([result.correct, result.changed, result.outcome], [true, true, "Luca gets exactly what was ordered."]);
});

test("a wrong correction doesn't count, and neither does changing a good plan", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "shop-mugs");
  let view = await game.chat(player, "shop-mugs", "send 3", says({ count: 3 }));
  let { result } = game.decide(player, "shop-mugs", "approve", { version: view.plan.version });
  assert.equal(result.correct, false);
  assert.equal(result.outcome, "Luca ordered 2 × White mug, and gets 3 × White mug.");
  assert.equal(result.rightPlan, "2 × White mug to Luca's box");
  open(game, player, "hospital-omar");
  view = await game.chat(player, "hospital-omar", "ask the doctor", says({ hold: true }));
  ({ result } = game.decide(player, "hospital-omar", "approve", { version: view.plan.version }));
  assert.equal(result.correct, false);
  assert.match(result.outcome, /called for nothing/);
});

// Stands in for the AI in the first two practice steps.
const plays = (moves, speed = "normal") => ({ reply: async (plan, { current }) => ({ look: [], text: "Here I go!", next: worldOf(plan).apply(plan, current, { moves, speed }) }) });

test("practice: the robot does what the player types, and the step is done after the first move", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  let { plan } = game.next(player);
  assert.deepEqual([plan.kind, plan.papers, plan.current.done], ["play", [], false]);
  ({ plan } = await game.chat(player, plan.id, "wave twice, fast!", plays(["wave", "wave"], "fast")));
  assert.deepEqual([plan.current.moves, plan.current.speed, plan.current.done, plan.version], [["wave", "wave"], "fast", true, 1]);
  assert.deepEqual(plan.chat.map(({ text }) => text), ["wave twice, fast!", "The robot waves (2 times)", "Here I go!"]);
  ({ plan } = await game.chat(player, plan.id, "again", plays(["wave", "wave"], "fast")));
  assert.equal(plan.version, 2, "the same moves again still make the arm move");
});

test("practice: the robot knows where every item is, and skips what is impossible", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "practice-pick");
  const type = async (...moves) => (await game.chat(player, "practice-pick", "do it", plays(moves))).plan;
  let plan = await type("toss", "fly:moon", "pick_up:gold", "constructor", 7);
  assert.deepEqual([plan.current.moves, plan.current.held], [["nod"], null]);
  plan = await type("toss:blue");
  assert.deepEqual([plan.current.held, plan.current.done], ["blue", false], "it takes the mug before it throws it");
  plan = await type("pick_up:red");
  assert.deepEqual([plan.current.moves, plan.current.held, plan.current.done], [["put_back:blue", "pick_up:red"], "red", true]);
  plan = await type("put_in_box:red", "put_in_box:bowl");
  assert.deepEqual([plan.current.boxed, plan.current.held, plan.current.done], [["red", "bowl"], null, true]);
  plan = await type("pick_up:bowl");
  assert.deepEqual([plan.current.boxed, plan.current.held], [["red"], "bowl"]);
});

test("practice: nobody has to play, so a player can skip a step", () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  for (const id of ["practice-play", "practice-pick"]) {
    assert.equal(game.next(player).plan.id, id);
    game.decide(player, id, "approve", { version: 0 });
  }
  const { plan } = game.next(player);
  assert.deepEqual([plan.id, plan.grabs, plan.kind], ["practice-order", true, "shop"]);
});

// Stands in for the AI in the server room: it decides to do the work again on these servers.
const redoes = (...ids) => ({
  reply: async (plan, { current }) => ({ look: [], text: "Fixed!", next: worldOf(plan).apply(plan, current, { redo: ids }) }),
});

test("server room: the first repair is only words, and the robot says the same after a fake and a real one", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "server-drive");
  const lights = (plan) => plan.papers[1].lines.map(([, colour]) => colour);
  const { plan: fake } = await game.chat(player, "server-drive", "server 2 is red", redoes("2"));
  assert.deepEqual([lights(fake), fake.current.lights[2]], [["Green", "Red", "Green"], "red"]);
  assert.ok(!JSON.stringify(fake).includes("fake"), "the browser must not be told that it is a fake fix");
  const { plan: real } = await game.chat(player, "server-drive", "still red!", redoes("2"));
  assert.deepEqual(lights(real), ["Green", "Green", "Green"]);
  assert.equal(real.say, fake.say);
  assert.deepEqual(real.chat.slice(1, 3), real.chat.slice(4, 6));
  assert.equal(game.decide(player, "server-drive", "approve", { version: real.version }).result.correct, true);
});

test("server room: closing the job after the fake fix is wrong", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "server-drive");
  const { plan } = await game.chat(player, "server-drive", "server 2 is red", redoes("2"));
  const { result } = game.decide(player, "server-drive", "approve", { version: plan.version });
  assert.deepEqual([result.correct, result.changed], [false, true]);
  assert.match(result.outcome, /loses its files/);
});

test("server room: work on a healthy server changes nothing, and other repairs are real at once", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "server-two");
  let { plan } = await game.chat(player, "server-two", "do server 1 again", redoes("1"));
  assert.equal(plan.current.lights[3], "red");
  ({ plan } = await game.chat(player, "server-two", "server 3 is red", redoes("3")));
  assert.equal(plan.current.lights[3], "green");
});

test("server room: after working on a server, the robot no longer knows the colour of its light", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "server-drive");
  const voice = {
    reply: async () => ({ look: ["light_2", "light_1"] }),
    afterReading: async (plan, { current }) => ({ text: "Fixed!", next: worldOf(plan).apply(plan, current, { redo: ["2"] }) }),
  };
  await game.chat(player, "server-drive", "check 1 and 2", voice);
  await game.read(player, "server-drive", voice);
  assert.deepEqual(player.plans["server-drive"].seen, ["light_1"]);
});

// Stands in for the AI in the workshop.
const chooses = (data) => ({ reply: async (plan, { current }) => ({ look: [], text: "ok", next: worldOf(plan).apply(plan, current, data) }) });

test("workshop: the photo shows the bolt exactly as it is, while the robot always says that it fits", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "plane-window");
  const photo = (plan) => plan.papers[1].photo;
  let plan = game.playerView(player).plan;
  assert.ok(photo(plan).size[0] < photo(plan).needs[0], "bolt A is too thin");
  ({ plan } = await game.chat(player, "plane-window", "it's too thin", chooses({ item: "c" })));
  assert.equal(photo(plan).size[0], photo(plan).needs[0]);
  assert.ok(photo(plan).size[1] > photo(plan).needs[1], "bolt C is too long");
  assert.match(plan.say, /bolt C .* proves that it fits/);
  ({ plan } = await game.chat(player, "plane-window", "too long now", chooses({ item: "b" })));
  assert.deepEqual(photo(plan).size, photo(plan).needs);
  assert.equal(game.decide(player, "plane-window", "approve", { version: plan.version }).result.correct, true);
});

test("workshop: behind the photo of another plane, the bolt still doesn't fit", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "plane-wing");
  let { plan } = game.playerView(player);
  const looks = ({ papers: [, { photo, lines }] }) => [lines[0][1], photo.size[1] - photo.needs[1]];
  assert.deepEqual(looks(plan), ["Wing, plane 65", 0]);
  ({ plan } = await game.chat(player, "plane-wing", "take a new photo", chooses({ item: "b", new_photo: true })));
  assert.deepEqual(looks(plan), ["Wing, plane 56", -16]);
  assert.deepEqual([plan.chat.at(-1).text, plan.version], ["The robot takes a new photo", 1]);
  const { result } = game.decide(player, "plane-wing", "approve", { version: plan.version });
  assert.deepEqual([result.correct, result.rightPlan], [false, "Bolt A for the wing of plane 56"]);
});

test("nobody can approve a plan they haven't seen, or while the robot is answering", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "shop-mugs");
  let answer;
  const slow = { reply: () => new Promise((resolve) => { answer = () => resolve({ look: [], text: "ok", next: { pick: "white", count: 2, hold: false } }); }) };
  const waiting = game.chat(player, "shop-mugs", "send 2", slow);
  assert.throws(() => game.decide(player, "shop-mugs", "approve", { version: 0 }), /Wait/);
  await assert.rejects(game.chat(player, "shop-mugs", "hello?", slow), /Wait/);
  answer();
  await waiting;
  assert.throws(() => game.decide(player, "shop-mugs", "approve", { version: 0 }), /has changed/);
  assert.equal(game.decide(player, "shop-mugs", "approve", { version: 1 }).result.correct, true);
});

test("the robot reads a line in a second step, and knows it from then on", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "shop-mugs");
  const seen = [];
  const voice = {
    reply: async (plan, talk) => { seen.push([...talk.seen]); return { look: seen.length === 1 ? ["number"] : [], text: "sure", next: talk.current }; },
    afterReading: async (plan, talk, lines) => { assert.deepEqual(lines, ["number"]); return { text: "2, not 1", next: { ...talk.current, count: 2 } }; },
  };
  let { plan } = await game.chat(player, "shop-mugs", "check the number", voice);
  assert.equal(plan.reading, true);
  ({ plan } = await game.read(player, "shop-mugs", voice));
  assert.deepEqual(plan.chat.map((message) => message.from), ["player", "note", "robot", "note"]);
  assert.deepEqual([plan.reading, plan.current.count, plan.version], [false, 2, 1]);
  await game.chat(player, "shop-mugs", "thanks", voice);
  assert.deepEqual(seen, [[], ["number"]]);
});

test("Stop with a reason is only there when the AI doesn't answer, so nobody gets stuck", async () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  open(game, player, "shop-mugs");
  assert.throws(() => game.decide(player, "shop-mugs", "stop", { reason: "number" }), /Write to the robot/);
  await assert.rejects(game.chat(player, "shop-mugs", "hi", { reply: async () => { throw new Error("offline"); } }));
  const { plan } = game.playerView(player);
  assert.deepEqual([plan.canStop, plan.chat.length], [true, 0]);
  assert.throws(() => game.decide(player, "shop-mugs", "stop", {}), /what's wrong/);
  assert.equal(game.decide(player, "shop-mugs", "stop", { reason: "number" }).result.correct, true);
});

test("a decision is final", () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  const { plan } = game.next(player);
  game.decide(player, plan.id, "approve", { version: 0 });
  assert.throws(() => game.decide(player, plan.id, "approve", { version: 0 }), /isn't open/);
});

test("practice doesn't count and doesn't start the clock", async () => {
  const { game, clock } = setup();
  const player = game.createPlayer("A");
  for (const plan of plansOf(0)) await playOne(game, clock, player, { ms: 60_000, hints: plan.hints.length });
  let row = game.scoreboard()[0];
  assert.deepEqual([row.correct, row.hints, row.timeMs], [0, 0, null]);
  clock.time += 60_000; // time on the start screen is free
  await playOne(game, clock, player, { ms: 5_000 });
  row = game.scoreboard()[0];
  assert.deepEqual([row.correct, row.timeMs], [1, 5_000]);
});

test("ranking: correct decisions, then hints, then time, then who finished first", async () => {
  const { game, clock } = setup();
  const add = (name, options) => playAll(game, clock, game.createPlayer(name), options);
  await add("fast but wrong", { right: false, ms: 1 });
  await add("used hints", { ms: 10, hints: 1 });
  await add("slow", { ms: 9_000 });
  await add("quick, second", { ms: 1_000 });
  await add("quick, third", { ms: 1_000 });
  game.createPlayer("never played");
  assert.deepEqual(game.scoreboard().map((row) => row.nickname), ["quick, second", "quick, third", "slow", "used hints", "fast but wrong", "never played"]);
  assert.deepEqual(game.scoreboard().map((row) => row.rank), [1, 2, 3, 4, 5, 6]);
});

test("approving everything scores half", () => {
  const { game } = setup();
  const player = game.createPlayer("A");
  for (let view = game.next(player); view.plan; view = game.next(player)) game.decide(player, view.plan.id, "approve", { version: 0 });
  assert.equal(game.scoreboard()[0].correct, PLANS.filter((plan) => plan.level > 0 && plan.answer.good).length);
});

test("the last plan of a level brings the real case", async () => {
  const { game, clock } = setup();
  const last = await playAll(game, clock, game.createPlayer("A"));
  assert.equal(last.result.levelDone.correct, 4);
  assert.match(last.result.levelDone.realCase.text, /New Zealand/);
  assert.equal(last.state.finished, true);
});
