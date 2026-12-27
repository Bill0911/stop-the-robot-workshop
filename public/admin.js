import { $, el, toast } from "./dom.js";

const KEY = "str.admin";
const LINK = "str.link";
const REFRESH_MS = 3000;
const TOP = 10;
const isLocal = (link) => /^https?:\/\/(localhost|127\.)/.test(link);
const ui = {
  key: sessionStorage.getItem(KEY),
  tab: "join",
  data: null,
  link: localStorage.getItem(LINK) ?? (isLocal(location.origin) ? "" : location.origin),
  qr: null,
};

async function api(path, body) {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", "X-Admin-Key": ui.key ?? "" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error ?? "The game didn't answer."), { status: response.status });
  return data;
}

function clock(ms) {
  if (ms === null) return "";
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function table(head, rows) {
  return el(
    "table",
    {},
    el("thead", {}, el("tr", {}, head.map((text) => el("th", { scope: "col", text })))),
    el("tbody", {}, rows.map((cells) => el("tr", {}, cells.map((text) => el("td", { text: String(text) }))))),
  );
}

function joinView() {
  const { code, joiningOpen } = ui.data;
  const input = el("input", { id: "link", type: "url", value: ui.link, placeholder: "https://...", autocomplete: "off" });
  return [
    el(
      "section",
      { class: "join-screen" },
      ui.qr
        ? el("img", { class: "qr", alt: "QR code to join the game", src: `data:image/svg+xml;utf8,${encodeURIComponent(ui.qr)}` })
        : el("p", { class: "qr empty", text: "Add the link for players below to get a QR code." }),
      el(
        "div",
        {},
        el("p", { class: "note", text: "Go to" }),
        el("p", { class: "huge link", text: ui.link.replace(/^https?:\/\//, "") || "No link yet" }),
        el("p", { class: "note", text: "Access code" }),
        el("p", { class: "huge", text: code }),
        el("p", { class: joiningOpen ? "good" : "bad", text: joiningOpen ? "Joining is open" : "Joining is closed" }),
        el("button", { type: "button", class: "primary", onclick: toggleJoining, text: joiningOpen ? "Close joining" : "Open joining" }),
      ),
    ),
    el(
      "form",
      {
        class: "link-form",
        onsubmit: (event) => {
          event.preventDefault();
          setLink(input.value.trim());
        },
      },
      el("label", { for: "link", text: "Link for players" }),
      input,
      el("button", { type: "submit", class: "small", text: "Make QR code" }),
    ),
  ];
}

function scoresView() {
  const rows = ui.data.scoreboard.filter((row) => row.decided > 0).slice(0, TOP);
  return [
    el("h1", { text: "Scoreboard" }),
    rows.length
      ? table(["", "Nickname", "Correct", "Hints", "Time"], rows.map((row) => [row.rank, row.nickname, `${row.correct} of ${row.total}`, row.hints, clock(row.timeMs)]))
      : el("p", { class: "lead", text: "Nobody has decided anything yet." }),
    el("p", { class: "note", text: "Most correct decisions wins. A tie goes to the fewest hints, then the shortest time, then whoever finished first." }),
  ];
}

function plansView() {
  const { plans, voice } = ui.data;
  return [
    el("h1", { text: "How it's going" }),
    table(
      ["Level", "Task", "Right answer", "Decided", "Changed the plan", "Correct"],
      plans.map((plan) => [plan.level, plan.task, plan.good ? "Approve" : "Fix it first", plan.decided, plan.changed, plan.decided ? `${Math.round((plan.correct / plan.decided) * 100)}%` : ""]),
    ),
    el("p", {
      class: "note",
      text: voice.enabled
        ? `Robot chat: ${voice.model}. ${voice.answered} answers, ${voice.failed} not answered.`
        : "Robot chat is off, because no API key is set in the file .env.",
    }),
    el("p", { class: "note", text: "This screen shows the right answers, so don't project it while people are playing." }),
  ];
}

function render() {
  $("#count").textContent = `${ui.data.players} ${ui.data.players === 1 ? "player" : "players"}`;
  for (const button of document.querySelectorAll("[data-tab]")) button.setAttribute("aria-current", String(button.dataset.tab === ui.tab));
  const views = { join: joinView, scores: scoresView, plans: plansView };
  $("#view").replaceChildren(...views[ui.tab]());
}

async function setLink(link) {
  try {
    ui.qr = (await api("/api/admin/qr", { link })).svg;
    ui.link = link;
    localStorage.setItem(LINK, link);
    render();
  } catch (error) {
    toast(error.message);
  }
}

async function toggleJoining() {
  try {
    ui.data.joiningOpen = (await api("/api/admin/joining", { open: !ui.data.joiningOpen })).joiningOpen;
    render();
  } catch (error) {
    toast(error.message);
  }
}

async function refresh() {
  try {
    const data = await api("/api/admin");
    // Redraw only when something changed, so a click on a button never lands on a button that was just replaced.
    const changed = JSON.stringify(data) !== JSON.stringify(ui.data);
    ui.data = data;
    if (changed && document.activeElement?.id !== "link") render();
  } catch (error) {
    if (error.status === 401) return logout();
    toast(error.message);
  }
  setTimeout(refresh, REFRESH_MS);
}

function logout() {
  sessionStorage.removeItem(KEY);
  $("#host").hidden = true;
  $("#login").hidden = false;
}

async function open() {
  ui.data = await api("/api/admin");
  sessionStorage.setItem(KEY, ui.key);
  $("#login").hidden = true;
  $("#host").hidden = false;
  render();
  if (ui.link) await setLink(ui.link);
  setTimeout(refresh, REFRESH_MS);
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  ui.key = $("#key").value.trim();
  try {
    await open();
  } catch (error) {
    toast(error.message);
  }
});
for (const button of document.querySelectorAll("[data-tab]")) {
  button.addEventListener("click", () => {
    ui.tab = button.dataset.tab;
    render();
  });
}

if (ui.key) open().catch(logout);
else logout();
