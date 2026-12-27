// The robot in the chat is a live AI model. A player's message can make it look at a line of a paper again and
// change its plan. It never scores anything: the right plan is fixed in plans.js, and the model doesn't know it.

import { UserError } from "./game.js";
import { getLevel, worldOf } from "./plans.js";
import { list } from "./worlds.js";

const MAX_REPLY_CHARS = 500;
const MAX_REPLY_TOKENS = 260;
const HISTORY_MESSAGES = 14;
const TIMEOUT_MS = 12_000;
const BACKUP_AFTER_MS = 2_500;
const RATE_WINDOW_MS = 60_000;

// What kind of message the model thinks it got. The game acts on this, not only on the model's good behaviour:
// after a general message the robot reads nothing and keeps its plan, whatever else the model answers.
// The field is called "about" because some providers write fields in alphabetical order, and this one must come first.
const KINDS = ["general", "line", "change", "other"];

// In the first of the two calls the robot may pick lines to read again. In practice there is nothing to read.
const canRead = (plan, current, justRead) => justRead.length === 0 && Object.keys(worldOf(plan).lines(plan, current)).length > 0;

function schemaFor(plan, current, justRead) {
  const world = worldOf(plan);
  const canLook = canRead(plan, current, justRead);
  const look = { type: "array", items: { type: "string", enum: Object.keys(world.lines(plan, current)) } };
  const properties = {
    ...(canLook ? { about: { type: "string", enum: KINDS } } : {}),
    ...world.ai.fields(plan, current, justRead),
    ...(canLook ? { look } : {}),
    reply: { type: "string" },
  };
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

// Two kinds of calls: the first answers, or picks the lines to look at again. The second comes after reading them.
export function buildMessages(plan, { current, seen, chat }, justRead = []) {
  const world = worldOf(plan);
  const { ai } = world;
  const talk = chat
    .filter(({ from }) => from !== "note")
    .slice(-HISTORY_MESSAGES)
    .map(({ from, text }) => ({ role: from === "robot" ? "assistant" : "user", content: text }));
  if (ai.system) return [{ role: "system", content: ai.system(plan, current) }, ...talk];
  const lines = world.lines(plan, current);
  const canLook = canRead(plan, current, justRead);
  const fields = `${ai.choices(plan, current, justRead)}
- "reply": what you say to the person.`;
  const task = canLook
    ? `- "about": what the person's last message is about.
  - "general": ${ai.general}
  - "line": ${ai.line}
  - "change": ${ai.change}
  - "other": anything else. Nothing changes. If they ask what you haven't checked, ${ai.notChecked}.
- "look": only for "line": the lines they point at, and no others. At most ${ai.maxLooks}. The lines are: ${Object.entries(lines).map(([id, { name }]) => `${id} (${name})`).join(", ")}.

Examples of messages, with "about" and "look":
${ai.examples}

The other fields:
${fields}
`
    : `${fields}

You have just looked at this again because the person asked for it:
${list(justRead.map((id) => `${lines[id].name}: ${lines[id].value}`))}
${ai.afterReading}
`;

  const system = `You are a robot arm at work. Your workplace: ${getLevel(plan.level).place}. ${ai.intro}

Your task: ${plan.task}
${ai.status(plan, current)}

What you know:
${list(world.known(plan, current, [...seen, ...justRead]))}
${ai.unread ? `${ai.unread}\n` : ""}
Answer with JSON:
${task}
When to change something:
${ai.whenToChange}

How you talk in "reply":
- One to three short sentences, the way a friendly colleague talks, in the person's language. Answer exactly what the person said. Don't repeat an earlier answer in the same words.
- You sound sure. Don't bring up risks or unread lines on your own.
- If the person asks about something you haven't read and you don't look at it now, say honestly that you haven't read it. Never guess what it says. Never say or suggest that you know something about a line you haven't read.
- ${ai.talk}
- If the person talks about something else, answer in one friendly sentence and come back to your work.`;
  return [{ role: "system", content: system }, ...talk];
}

export function cleanReply(raw) {
  const text = String(raw ?? "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  if (text.length <= MAX_REPLY_CHARS) return text;
  const cut = text.slice(0, MAX_REPLY_CHARS);
  const end = cut.lastIndexOf(". ");
  return end > 40 ? cut.slice(0, end + 1) : `${cut.trimEnd()}...`;
}

// Never trust the model's JSON: keep only allowed values, and otherwise keep the plan as it was.
export function readAnswer(plan, current, raw, justRead = []) {
  let data;
  try {
    data = JSON.parse(String(raw).replace(/^[^{]*/, "").replace(/[^}]*$/, ""));
  } catch {
    throw new Error("the AI service sent an answer that can't be read");
  }
  const world = worldOf(plan);
  const lines = Object.keys(world.lines(plan, current));
  const pointedAt = data.about === "line" && Array.isArray(data.look) ? [...new Set(data.look)].filter((id) => lines.includes(id)) : [];
  const chosen = pointedAt.slice(0, world.ai.maxLooks);
  const look = world.withRelated ? world.withRelated(chosen) : chosen;
  const nothingChanges = data.about === "general" || data.about === "other";
  return { look, reply: cleanReply(data.reply), next: nothingChanges ? current : world.apply(plan, current, data, justRead) };
}

export function createVoice({ baseUrl, apiKey, model, perMinute, maxCalls, fetchImpl = fetch, backupAfterMs = BACKUP_AFTER_MS, now = Date.now, log = console.warn }) {
  const enabled = Boolean(apiKey && baseUrl && model);
  // OpenRouter only: use companies that don't keep people's messages. The first call goes to the one that usually
  // starts quickest, the backup call to the one that writes fastest, so one slow company can't hold up the game.
  const routing = (backup) =>
    baseUrl?.includes("openrouter.ai")
      ? { provider: { sort: backup ? "throughput" : "latency", data_collection: "deny", require_parameters: true } }
      : {};
  const stats = { enabled, model: enabled ? model : null, answered: 0, failed: 0 };
  let calls = 0;
  let callTimes = [];

  function hasRoom() {
    const time = now();
    callTimes = callTimes.filter((stamp) => time - stamp < RATE_WINDOW_MS);
    if (calls >= maxCalls || callTimes.length >= perMinute) return false;
    calls += 1;
    callTimes.push(time);
    return true;
  }

  async function askModel(messages, schema, backup, signal) {
    const response = await fetchImpl(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: MAX_REPLY_TOKENS,
        temperature: 0.5,
        response_format: { type: "json_schema", json_schema: { name: "robot_answer", strict: true, schema } },
        ...routing(backup),
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (!response.ok) throw new Error(`the AI service answered ${response.status}`);
    return (await response.json())?.choices?.[0]?.message?.content;
  }

  // Asks once, and once more when that fails or takes long. The first good answer wins.
  function ask(plan, talk, justRead) {
    const messages = buildMessages(plan, talk, justRead);
    const schema = schemaFor(plan, talk.current, justRead);
    const stop = new AbortController();
    return new Promise((resolve, reject) => {
      let started = 0;
      let failed = 0;
      let timer = null;
      const finish = (action) => {
        clearTimeout(timer);
        stop.abort();
        action();
      };
      const giveUp = () =>
        finish(() => {
          stats.failed += 1;
          reject(new UserError("The robot can't answer right now. Send it again in a moment.", 503));
        });
      const start = () => {
        clearTimeout(timer);
        if (started === 2 || !hasRoom()) {
          if (failed === started) giveUp();
          return;
        }
        started += 1;
        if (started === 1) timer = setTimeout(start, backupAfterMs);
        askModel(messages, schema, started === 2, stop.signal)
          .then((raw) => {
            const answer = readAnswer(plan, talk.current, raw, justRead);
            if (!answer.reply && !answer.look.length) throw new Error("the AI service sent an empty answer");
            finish(() => resolve(answer));
          })
          .catch((error) => {
            if (stop.signal.aborted) return;
            log(`Robot chat: ${error.message}`);
            failed += 1;
            start();
          });
      };
      start();
    });
  }

  const requireKey = () => {
    if (!enabled) throw new UserError("The robot's chat is off, because the host hasn't set an API key.", 503);
  };

  return {
    stats: () => ({ ...stats }),
    // talk = { current, seen, chat }. Gives either the lines the robot wants to read again, or its answer and plan.
    async reply(plan, talk) {
      requireKey();
      const { look, reply, next } = await ask(plan, talk, []);
      if (look.length) return { look };
      stats.answered += 1;
      return { look: [], text: reply, next };
    },
    // The second half: the robot has read the lines, and now it answers and may correct its plan.
    async afterReading(plan, talk, justRead) {
      requireKey();
      const { reply, next } = await ask(plan, talk, justRead);
      stats.answered += 1;
      return { text: reply, next };
    },
  };
}
