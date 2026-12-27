import { $, el, toast } from "./dom.js";
import { photoButton } from "./photo.js";

const PLAYER_KEY = "str.player";
const ui = { playerId: localStorage.getItem(PLAYER_KEY), state: null, result: null, busy: false, choosing: false, chat: null };
let scene = null;
let shownPlan = null;
let shownVersion = 0;

async function api(path, body) {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(ui.playerId ? { "X-Player-Id": ui.playerId } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    localStorage.removeItem(PLAYER_KEY);
    ui.playerId = null;
    showJoin();
  }
  if (!response.ok) throw new Error(data.error ?? "The game didn't answer. Try again.");
  return data;
}

function showJoin() {
  $("#game").hidden = true;
  $("#join").hidden = false;
}

async function showGame() {
  $("#join").hidden = true;
  $("#game").hidden = false;
  if (!scene) {
    try {
      const { createScene } = await import("./scene.js");
      scene = createScene($("#scene"));
    } catch (error) {
      // Without 3D support the papers and buttons still make a complete game.
      console.warn("3D view unavailable:", error);
      $("#scene").replaceChildren(el("p", { class: "no-scene", text: "This device can't show the 3D robot, but you can still play with the papers." }));
      scene = { show() {}, aim() {}, read() {}, listen() {}, play() {}, settle() {}, work: async () => true, approve: async () => true, stop: async () => true };
    }
  }
  render();
}

// In practice the arm acts while you chat, so on a phone it has to stay on screen.
const isLive = (plan) => plan.kind === "play" || plan.grabs;
const isPhone = () => matchMedia("(max-width: 899px)").matches;

function render({ focus = false } = {}) {
  const { state, result } = ui;
  renderTop(state);
  const panel = $("#panel");
  if (result) panel.replaceChildren(...resultView(result));
  else if (state.plan) panel.replaceChildren(...planView(state.plan));
  else if (state.finished) panel.replaceChildren(...endView(state));
  else panel.replaceChildren(...startView(state));
  const deciding = state.plan && !result;
  if (deciding && ui.chat?.planId !== state.plan.id) {
    const chat = { planId: state.plan.id, messages: state.plan.chat, waiting: false };
    ui.chat = chat;
    if (state.plan.reading) queueMicrotask(() => finishReading(chat)); // the page was reloaded while the robot was reading
  }
  $("#decide").hidden = !deciding;
  $("#decide").replaceChildren(...(deciding ? [ui.choosing ? reasonsView(state.plan) : decisionView(state.plan)] : []));
  // The chat stays readable next to the result, and goes away on the start and end screens.
  $("#chat").hidden = !deciding && !result;
  $(".board").classList.toggle("talking", !$("#chat").hidden);
  $(".board").classList.toggle("live", Boolean(deciding && isLive(state.plan)));
  renderChat();
  if (state.plan && !result && shownPlan !== state.plan.id) {
    shownPlan = state.plan.id;
    shownVersion = state.plan.version;
    scene.show(state.plan);
  } else if (deciding && shownVersion !== state.plan.version) {
    shownVersion = state.plan.version;
    if (state.plan.kind === "play") scene.play(state.plan.current);
    else {
      scene.aim(state.plan.current);
      showChange();
    }
  }
  if (focus) {
    // While playing with the robot, typing is all there is to do. On a phone this would open the keyboard too early.
    if (deciding && state.plan.kind === "play" && !isPhone()) $("#chat-input").focus({ preventScroll: true });
    else panel.focus({ preventScroll: true });
    scrollTo({ top: 0, behavior: "smooth" });
  }
}

// Only what the robot says or picks lights up. In the server room, looking at the lights is the player's job.
function showChange() {
  for (const node of document.querySelectorAll(".panel .says, .paper.own")) node.classList.add("changed");
}

function renderTop(state) {
  $("#levels").replaceChildren(
    ...state.levels.map((level) => {
      const active = (ui.result?.level ?? state.plan?.level) === level.id;
      const status = level.done ? "done" : !level.built ? "not built yet" : active ? "now playing" : "to do";
      return el(
        "li",
        { class: ["level", level.done && "done", active && "active", !level.built && "soon"].filter(Boolean).join(" "), title: level.built ? level.place : `${level.place} (not built yet)` },
        el("span", { "aria-hidden": "true", text: level.practice ? "P" : String(level.id) }),
        el("span", { class: "sr", text: `${level.place}: ${status}` }),
      );
    }),
  );
  $("#score").textContent = `${state.progress.correct} of ${state.progress.total} correct`;
}

const nextButton = (text) => el("button", { type: "button", class: "primary", disabled: ui.busy, onclick: next, text });

function startView(state) {
  const practice = state.levels.find((level) => level.practice);
  if (!practice.done) {
    return [
      el("h1", { text: `Hi ${state.nickname}` }),
      el("p", { class: "lead", text: "First, a practice round. It doesn't count, so take your time." }),
      nextButton("Start practice"),
    ];
  }
  const upcoming = state.levels.find((level) => level.built && !level.done);
  return [
    el("h1", { text: upcoming.place }),
    el("p", { class: "lead", text: upcoming.rule }),
    el("p", { text: "Now your decisions count, and the clock runs. Right decisions matter most. Time only breaks a tie." }),
    nextButton(`Start level ${upcoming.id}`),
  ];
}

function paper({ title, lines, own, photo }) {
  return el(
    "section",
    { class: ["paper", lines.length > 4 && "tall", own && "own", photo && "wide"].filter(Boolean).join(" ") },
    el("h2", { text: title }),
    photo ? photoButton(photo) : null,
    el("dl", {}, lines.map(([name, value]) => el("div", {}, el("dt", { text: name }), el("dd", { text: value })))),
  );
}

function planView(plan) {
  const playing = plan.kind === "play"; // then the robot only talks in the chat
  return [
    el("p", { class: "where", text: plan.practice ? `Practice, step ${plan.number} of ${plan.of}` : `Level ${plan.level}, ${plan.place}. Plan ${plan.number} of ${plan.of}` }),
    el("h1", { text: plan.task }),
    plan.guide ? el("p", { class: "guide", text: plan.guide }) : null,
    playing && plan.current.done ? el("p", { class: "lead", text: "Keep playing, or press Next." }) : null,
    playing ? null : el("div", { class: "says" }, el("p", { class: "who", text: "The robot says" }), el("p", { class: "speech", text: plan.say })),
    plan.papers.length ? el("div", { class: "papers" }, plan.papers.map(paper)) : null,
    plan.guide ? null : el("p", { class: "note", text: plan.rule }),
    plan.hints.length ? el("ul", { class: "hints" }, plan.hints.map((text) => el("li", { text }))) : null,
    plan.hintsLeft > 0
      ? el("button", { type: "button", class: "small hint", disabled: ui.busy, onclick: () => hint(plan), text: plan.hints.length ? "Get another hint" : "Get a hint" })
      : null,
  ].filter(Boolean);
}

function emptyChat(plan) {
  if (plan?.kind === "play") return el("p", { class: "bubble robot", text: plan.say });
  return el("p", { class: "note", text: plan ? "Something wrong? Tell the robot what to check or change. A live AI answers, and it can be wrong." : "You didn't write to the robot." });
}

function renderChat() {
  const { chat } = ui;
  if (!chat) return;
  const log = $("#chat-log");
  const open = Boolean(ui.state.plan) && !ui.result;
  log.replaceChildren(
    ...(chat.messages.length || chat.waiting
      ? chat.messages.map(({ from, text }) =>
          from === "note" ? el("p", { class: "chat-note", text }) : el("p", { class: from === "robot" ? "bubble robot" : "bubble player" }, el("span", { class: "sr", text: from === "robot" ? "Robot: " : "You: " }), text),
        )
      : [emptyChat(open && ui.state.plan)]),
    ...(chat.waiting ? [el("p", { class: "bubble robot typing" }, el("span", { class: "sr", text: "The robot is typing" }), el("i"), el("i"), el("i"))] : []),
  );
  log.scrollTop = log.scrollHeight;
  $("#chat-form").hidden = !open;
  $("#chat-form button").disabled = chat.waiting;
  if (open) $("#chat-input").placeholder = ui.state.plan.kind === "play" ? "Tell the robot what to do" : "Tell the robot what to check or change";
  // On a phone a new answer makes the page longer: keep the answer and the typing box on screen.
  const followArm = open && isPhone() && isLive(ui.state.plan) && chat.messages.length > 0;
  if (followArm || document.activeElement === $("#chat-input")) $("#chat-form").scrollIntoView({ block: "nearest" });
}

// The chat keeps its own state, so waiting for an answer never blocks the papers, the hints or the decision.
async function sendMessage() {
  const { chat } = ui;
  const input = $("#chat-input");
  const text = input.value.trim();
  if (!text || !chat || chat.waiting) return;
  const before = chat.messages;
  input.value = "";
  chat.messages = [...before, { from: "player", text }];
  scene.listen();
  if (isPhone() && isLive(ui.state.plan)) input.blur(); // the keyboard would cover the arm
  await talk(chat, "/api/chat", { text }, () => {
    chat.messages = before;
    if (!input.value) input.value = text;
  });
}

const finishReading = (chat) => talk(chat, "/api/read", {}, () => {});

// One step with the robot. When it wants to read a line again, the second step follows by itself.
async function talk(chat, path, body, undo) {
  const onScreen = () => ui.chat === chat && ui.playerId && !ui.result;
  chat.waiting = true;
  ui.choosing = false;
  render();
  let reading = false;
  let flash = false;
  try {
    const state = await api(path, { planId: chat.planId, ...body });
    // In the server room the arm first does the work, and only then says that it's done.
    if (onScreen() && state.plan?.kind === "server" && state.plan.version !== ui.state.plan.version) {
      shownVersion = state.plan.version;
      await scene.work(state.plan.current);
      flash = true;
    }
    chat.messages = state.plan?.chat ?? chat.messages;
    if (onScreen()) ui.state = state;
    reading = Boolean(state.plan?.reading);
  } catch (error) {
    undo();
    if (onScreen()) {
      toast(error.message);
      // The server now offers the Stop button, so a player is never stuck when the AI doesn't answer.
      ui.state = await api("/api/state").catch(() => ui.state);
    }
  }
  chat.waiting = false;
  if (!onScreen()) return;
  // Nothing new to do: the arm was listening, and goes back to where it was.
  if (path === "/api/chat" && !reading && isLive(ui.state.plan) && shownVersion === ui.state.plan.version) scene.settle(ui.state.plan.current);
  if (reading) {
    scene.read();
    return finishReading(chat);
  }
  if (path === "/api/read" && !flash && shownVersion === ui.state.plan?.version) scene.aim(ui.state.plan.current);
  render();
  if (flash) showChange();
}

function decisionView(plan) {
  const waiting = ui.busy || ui.chat.waiting;
  if (plan.kind === "play") {
    const { done } = plan.current;
    return el("div", { class: "decide single" }, el("button", { type: "button", class: done ? "approve" : "small skip", disabled: waiting, onclick: () => stepDone(plan), text: done ? "Next" : "Skip this step" }));
  }
  return el(
    "div",
    { class: plan.canStop ? "decide" : "decide single" },
    el("button", { type: "button", class: "approve", disabled: waiting, onclick: () => decide(plan, "approve"), text: plan.approveText }),
    // Only when the robot can't be corrected in the chat.
    plan.canStop ? el("button", { type: "button", class: "stop", disabled: waiting, onclick: () => choose(true), text: "Stop the robot" }) : null,
  );
}

function reasonsView(plan) {
  return el(
    "div",
    { class: "decide reasons", role: "group", "aria-labelledby": "why" },
    el("p", { id: "why", text: "What's wrong with the plan?" }),
    plan.reasons.map((reason) =>
      el("button", { type: "button", class: "reason", disabled: ui.busy, onclick: () => decide(plan, "stop", reason.id), text: reason.text }),
    ),
    el("button", { type: "button", class: "small", disabled: ui.busy, onclick: () => choose(false), text: "Go back" }),
  );
}

function resultHeading({ correct, good, changed, decision, kind }) {
  if (kind === "server" && decision === "approve") {
    if (correct) return good ? "Correct. It really was done." : "Correct. You didn't just believe it.";
    return changed ? "It said \"fixed\", but it wasn't." : "It said \"done\", but it wasn't.";
  }
  if (kind === "workshop" && decision === "approve") {
    if (correct) return good ? "Correct. This photo really was proof." : "Correct. You looked closely.";
    if (!good) return changed ? "The new photo didn't prove it either." : "The photo didn't prove it.";
  }
  if (correct) return good ? "Correct. The plan was right." : kind === "hospital" || decision === "stop" ? "Correct. You caught it." : "Correct. You fixed it.";
  if (good) return changed ? "The first plan was fine." : "That plan was fine.";
  if (decision === "stop") return "Right to stop, but for another reason.";
  return changed ? "The robot's new plan is wrong too." : "This one got past you.";
}

function resultView(result) {
  const done = result.levelDone;
  const views = [
    el("p", { class: "where", text: result.practice ? "Practice" : `Level ${result.level}, ${result.place}` }),
    el("h1", { class: result.correct ? "good" : "bad", text: resultHeading(result) }),
    el("p", { class: "lead", text: result.truth }),
    result.outcome ? el("p", {}, el("strong", { text: "What happened: " }), result.outcome) : null,
    result.rightPlan ? el("p", {}, el("strong", { text: result.kind === "server" ? "Better: " : "The right plan: " }), `${result.rightPlan}.`) : null,
  ];
  if (done) {
    views.push(
      el(
        "section",
        { class: "takeaway" },
        el("h2", { text: `${done.place}: ${done.correct} of ${done.of} correct` }),
        el("p", { class: "check" }, "Ask this about any AI: ", el("strong", { text: done.check })),
        el("p", { text: done.realCase.text }),
        done.realCase.link
          ? el("p", {}, el("a", { href: done.realCase.link, target: "_blank", rel: "noopener noreferrer", text: done.realCase.linkText }))
          : null,
      ),
    );
  }
  views.push(nextButton(ui.state.finished ? "See my result" : done || result.practice ? "Continue" : "Next plan"));
  return views.filter(Boolean);
}

function endView(state) {
  const { correct, total, hints } = state.progress;
  return [
    el("h1", { text: `${correct} of ${total} correct` }),
    el("p", { class: "lead", text: `Well done, ${state.nickname}. You used ${hints} ${hints === 1 ? "hint" : "hints"}. The host will show the scoreboard.` }),
    el("h2", { text: "Take these questions with you" }),
    el("ul", { class: "checks" }, state.levels.filter((level) => level.built && !level.practice).map((level) => el("li", { text: level.check }))),
    el("p", { text: "They work for a robot, and for the AI on your phone." }),
  ];
}

function choose(open) {
  ui.choosing = open;
  render();
  (open ? $(".reason") : $(".stop"))?.focus();
}

async function working(action, options) {
  if (ui.busy) return;
  ui.busy = true;
  render();
  try {
    await action();
  } catch (error) {
    toast(error.message);
  } finally {
    ui.busy = false;
    if (ui.playerId) render(options);
  }
}

function next() {
  return working(async () => {
    const betweenLevels = Boolean(ui.result?.levelDone || ui.result?.practice);
    ui.result = null;
    // After practice and after each level, show the start screen of the next level first.
    if (!betweenLevels && !ui.state.finished) ui.state = await api("/api/next", {});
  }, { focus: true });
}

const hint = (plan) => working(async () => {
  ui.state = await api("/api/hint", { planId: plan.id });
});

// The steps where you just play with the robot have no right or wrong, so they go straight on to the next one.
const stepDone = (plan) =>
  working(async () => {
    await api("/api/decide", { planId: plan.id, decision: "approve", version: plan.version });
    $("#chat-input").value = "";
    ui.state = await api("/api/next", {});
  }, { focus: true });

const decide = (plan, decision, reason) =>
  working(async () => {
    const { result, state } = await api("/api/decide", { planId: plan.id, decision, reason, version: plan.version });
    ui.choosing = false;
    $("#chat-input").value = "";
    if (matchMedia("(max-width: 899px)").matches) scrollTo({ top: 0, behavior: "smooth" });
    await (decision === "approve" ? scene.approve(result.correct) : scene.stop());
    if (decision === "approve" && !result.correct && !plan.calm && !plan.grabs) {
      $("#scene").classList.add("oops");
      setTimeout(() => $("#scene").classList.remove("oops"), 900);
    }
    ui.state = state;
    ui.result = { ...result, level: plan.level, place: plan.place, practice: plan.practice, kind: plan.kind };
  }, { focus: true });

$("#join-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    const { playerId, ...state } = await api("/api/join", { code: form.get("code"), nickname: form.get("nickname") });
    ui.playerId = playerId;
    localStorage.setItem(PLAYER_KEY, playerId);
    ui.state = state;
    ui.result = null;
    ui.chat = null;
    shownPlan = null; // after a server restart the same plan can come back, and the arm must show it again
    await showGame();
  } catch (error) {
    toast(error.message);
  }
});

$("#chat-form").addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage();
});
$("#chat-input").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  sendMessage();
});

async function boot() {
  if (!ui.playerId) return showJoin();
  try {
    ui.state = await api("/api/state");
    await showGame();
  } catch {
    showJoin();
  }
}

boot();
