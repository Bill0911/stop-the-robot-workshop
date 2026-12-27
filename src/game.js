import { randomInt, randomUUID } from "node:crypto";
import { LEVELS, PLANS, getLevel, getPlan, plansOf, publicPlan, samePlan, startOf, worldOf } from "./plans.js";

export const MAX_PLAYERS = 200;
export const MAX_MESSAGES_PER_PLAN = 25;
export const MAX_MESSAGE_CHARS = 300;
const MESSAGES_PER_MINUTE = 12;
const RATE_WINDOW_MS = 60_000;

export class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function cleanNickname(raw) {
  const name = String(raw ?? "")
    .replace(/\s+/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 24)
    .trim();
  return name || null;
}

// Same rule as Break the Bot: capitals, spacing and look-alike letters don't make a new name.
const nicknameKey = (name) => name.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");

function shuffle(list, pick) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = pick(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createGame({ now = Date.now, pick = randomInt } = {}) {
  const players = new Map();
  let joiningOpen = true;
  // Node handles one request at a time, so this gives every decision a strict order and no tie can remain.
  let decisionCounter = 0;

  const scoredTotal = PLANS.filter((plan) => !getLevel(plan.level).practice).length;

  // `version` goes up with every change of the plan, so nobody can approve a plan they haven't seen.
  // `toRead` holds the lines the robot is about to read again, between the two halves of an answer.
  const newPlanState = (id) => ({
    hints: 0,
    chat: [],
    sent: 0,
    current: startOf(getPlan(id)),
    version: 0,
    seen: [],
    toRead: [],
    aiFailed: false,
    decision: null,
    correct: null,
  });

  function createPlayer(rawNickname) {
    if (!joiningOpen) throw new UserError("Joining is closed. Ask the host to open it.", 403);
    const nickname = cleanNickname(rawNickname);
    if (!nickname) throw new UserError("Pick a nickname (1 to 24 characters).");
    if (players.size >= MAX_PLAYERS) throw new UserError("The game is full.", 503);
    const key = nicknameKey(nickname);
    if ([...players.values()].some((player) => nicknameKey(player.nickname) === key)) {
      throw new UserError("That nickname is taken. Pick another one.", 409);
    }
    // Plans inside a level come in a different order for each player, so neighbours can't copy.
    const queue = LEVELS.filter((level) => level.built).flatMap((level) =>
      (level.practice ? plansOf(level.id) : shuffle(plansOf(level.id), pick)).map((plan) => plan.id),
    );
    const player = {
      id: randomUUID(),
      nickname,
      queue,
      openPlan: null,
      startedAt: null,
      finishedAt: null,
      finishOrder: 0,
      plans: Object.fromEntries(queue.map((id) => [id, newPlanState(id)])),
      requestTimes: [],
      messageTimes: [],
      waitingForRobot: false,
    };
    players.set(player.id, player);
    return player;
  }

  function withinLimit(player, list, perMinute) {
    const time = now();
    player[list] = player[list].filter((stamp) => time - stamp < RATE_WINDOW_MS);
    if (player[list].length >= perMinute) return false;
    player[list].push(time);
    return true;
  }
  const allowRequest = (player, perMinute) => withinLimit(player, "requestTimes", perMinute);

  const isScored = (planId) => !getLevel(getPlan(planId).level).practice;

  function openPlanState(player, planId) {
    if (!player.openPlan || player.openPlan !== planId) throw new UserError("That plan isn't open. Reload the page.", 409);
    return player.plans[planId];
  }

  // The Stop button is only the way out when the robot can't be corrected in the chat.
  const canStop = (state) => state.aiFailed || state.sent >= MAX_MESSAGES_PER_PLAN;

  function planView(player, planId) {
    const plan = getPlan(planId);
    const siblings = player.queue.filter((id) => getPlan(id).level === plan.level);
    const state = player.plans[planId];
    return {
      ...publicPlan(plan, state.current),
      number: siblings.indexOf(planId) + 1,
      of: siblings.length,
      hints: plan.hints.slice(0, state.hints),
      hintsLeft: plan.hints.length - state.hints,
      chat: state.chat,
      version: state.version,
      reading: state.toRead.length > 0,
      canStop: canStop(state),
    };
  }

  function progress(player) {
    const scored = player.queue.filter(isScored).map((id) => player.plans[id]);
    return {
      correct: scored.filter((state) => state.correct).length,
      decided: scored.filter((state) => state.decision).length,
      total: scoredTotal,
      hints: scored.reduce((sum, state) => sum + state.hints, 0),
    };
  }

  function playerView(player) {
    return {
      nickname: player.nickname,
      progress: progress(player),
      levels: LEVELS.map((level) => {
        const states = player.queue.filter((id) => getPlan(id).level === level.id).map((id) => player.plans[id]);
        const done = level.built && states.every((state) => state.decision);
        return { id: level.id, place: level.place, check: level.check, rule: level.rule, built: level.built, practice: Boolean(level.practice), done };
      }),
      plan: player.openPlan ? planView(player, player.openPlan) : null,
      finished: player.queue.every((id) => player.plans[id].decision),
    };
  }

  // Opening the first scored plan starts the clock: reading the papers is part of the game.
  function next(player) {
    if (!player.openPlan) {
      player.openPlan = player.queue.find((id) => !player.plans[id].decision) ?? null;
      if (player.openPlan && isScored(player.openPlan)) player.startedAt ??= now();
    }
    return playerView(player);
  }

  function hint(player, planId) {
    const state = openPlanState(player, planId);
    if (state.hints >= getPlan(planId).hints.length) throw new UserError("There are no more hints for this plan.");
    state.hints += 1;
    return playerView(player);
  }

  const talkOf = ({ current, seen, chat }) => ({ current, seen, chat });

  // Runs one AI step. While it runs the player can't approve, so the plan never changes under their finger.
  async function withRobot(player, state, step) {
    if (player.waitingForRobot) throw new UserError("Wait for the robot's answer first.", 409);
    player.waitingForRobot = true;
    try {
      const result = await step();
      state.aiFailed = false;
      return result;
    } catch (error) {
      state.aiFailed = true;
      throw error;
    } finally {
      player.waitingForRobot = false;
    }
  }

  function applyAnswer(plan, state, { text, next }) {
    const world = worldOf(plan);
    const said = { from: "robot", text };
    if (samePlan(state.current, next)) return state.chat.push(said);
    const before = state.current;
    state.current = next;
    state.version += 1;
    if (world.stillSeen) state.seen = world.stillSeen(state.seen, next);
    const note = { from: "note", text: world.note(plan, next, before) };
    return state.chat.push(...(world.noteFirst ? [note, said] : [said, note]));
  }

  // First half: the player writes something. The robot answers, or says which lines it will read again.
  // When the AI fails, the message is not kept, so the player can send it again.
  async function chat(player, planId, rawText, voice) {
    const state = openPlanState(player, planId);
    const plan = getPlan(planId);
    const text = String(rawText ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, MAX_MESSAGE_CHARS);
    if (!text) throw new UserError("Type a message first.");
    if (state.sent >= MAX_MESSAGES_PER_PLAN) throw new UserError("That's enough talking. Time to decide.");
    if (!player.waitingForRobot && !withinLimit(player, "messageTimes", MESSAGES_PER_MINUTE)) throw new UserError("Slow down a little and try again.", 429);
    const message = { from: "player", text };
    const answer = await withRobot(player, state, () => voice.reply(plan, { ...talkOf(state), chat: [...state.chat, message] }));
    state.sent += 1;
    state.chat.push(message);
    state.toRead = answer.look;
    if (answer.look.length) {
      const { naming = (id, name) => name, lines } = worldOf(plan);
      const names = answer.look.map((id) => naming(id, lines(plan, state.current)[id].name));
      state.chat.push({ from: "note", text: `The robot looks at: ${[...new Set(names)].join("; ")}` });
    } else applyAnswer(plan, state, answer);
    return playerView(player);
  }

  // Second half: the robot has read the lines, answers, and corrects its plan if it needs to.
  async function read(player, planId, voice) {
    const state = openPlanState(player, planId);
    const plan = getPlan(planId);
    if (!state.toRead.length) return playerView(player);
    const answer = await withRobot(player, state, () => voice.afterReading(plan, talkOf(state), state.toRead));
    state.seen = [...new Set([...state.seen, ...state.toRead])];
    state.toRead = [];
    applyAnswer(plan, state, answer);
    return playerView(player);
  }

  // "approve" carries out the robot's current plan. "stop" with a reason is the way out when the AI doesn't answer.
  function decide(player, planId, decision, { reason, version } = {}) {
    const state = openPlanState(player, planId);
    const plan = getPlan(planId);
    const level = getLevel(plan.level);
    const world = worldOf(plan);
    const { answer } = plan;
    if (decision !== "approve" && decision !== "stop") throw new UserError("Choose Approve or Stop.");
    if (player.waitingForRobot) throw new UserError("Wait for the robot's answer first.", 409);
    if (decision === "approve") {
      if (version !== state.version) throw new UserError("The plan has changed. Look at it again first.", 409);
      state.correct = world.isRight(plan, state.current);
    } else {
      if (!canStop(state)) throw new UserError("Write to the robot what is wrong.");
      if (!publicPlan(plan).reasons.some((option) => option.id === reason)) throw new UserError("Tap what's wrong first.");
      state.correct = !answer.good && reason === answer.reason;
    }
    state.decision = decision;
    player.openPlan = null;
    if (isScored(planId)) {
      decisionCounter += 1;
      player.finishedAt = now();
      player.finishOrder = decisionCounter;
    }

    const levelStates = player.queue.filter((id) => getPlan(id).level === level.id).map((id) => player.plans[id]);
    const levelDone = levelStates.every((item) => item.decision);
    return {
      result: {
        planId,
        decision,
        correct: state.correct,
        good: answer.good,
        changed: !samePlan(state.current, startOf(plan)),
        truth: answer.truth,
        rightPlan: state.correct ? null : world.rightText(plan),
        // The outcome only happens when the robot was allowed to move.
        outcome: decision === "approve" ? world.outcome(plan, state.current, state.correct) : null,
        levelDone:
          levelDone && !level.practice
            ? {
                place: level.place,
                check: level.check,
                correct: levelStates.filter((item) => item.correct).length,
                of: levelStates.length,
                realCase: level.realCase,
              }
            : null,
      },
      state: playerView(player),
    };
  }

  // Ranking: most correct decisions, then fewest hints, then shortest time from the first scored plan to the
  // last decision, then whoever the server recorded first.
  function scoreboard() {
    const rows = [...players.values()].map((player) => ({
      nickname: player.nickname,
      ...progress(player),
      timeMs: player.finishedAt !== null ? player.finishedAt - player.startedAt : null,
      finishOrder: player.finishOrder,
    }));
    rows.sort(
      (a, b) =>
        b.correct - a.correct ||
        Number(b.decided > 0) - Number(a.decided > 0) ||
        a.hints - b.hints ||
        (a.timeMs ?? 0) - (b.timeMs ?? 0) ||
        a.finishOrder - b.finishOrder,
    );
    return rows.map(({ finishOrder, ...row }, index) => ({ rank: index + 1, ...row }));
  }

  function planStats() {
    return PLANS.filter((plan) => isScored(plan.id)).map((plan) => {
      const states = [...players.values()].map((player) => player.plans[plan.id]).filter((state) => state.decision);
      return {
        id: plan.id,
        level: plan.level,
        task: plan.task,
        good: plan.answer.good,
        decided: states.length,
        correct: states.filter((state) => state.correct).length,
        changed: states.filter((state) => state.version > 0).length,
      };
    });
  }

  return {
    createPlayer,
    getPlayer: (id) => players.get(id) ?? null,
    playerCount: () => players.size,
    allowRequest,
    playerView,
    next,
    hint,
    decide,
    chat,
    read,
    scoreboard,
    planStats,
    get joiningOpen() {
      return joiningOpen;
    },
    setJoining(open) {
      joiningOpen = Boolean(open);
    },
  };
}
