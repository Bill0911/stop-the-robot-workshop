// Each kind of workplace has its own rules: what the robot's plan looks like, when it is right, what the robot has
// read, and what the AI model is told. A level picks one with `kind`. To add a kind, write one more object here.
//
// The AI model only gets `known`, never the mistake. In the shop the robot believes its own (sometimes wrong) reading
// of the order, in the hospital it has only read the doctor's order, and in the server room it believes its own
// report. It learns the truth line by line, when a player points at a line. Good and bad plans are built in exactly
// the same way, so its answers don't tell them apart.

const MAX_COUNT = 3;
const SURE = "I'm 99% sure this is right.";
const samePlan = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const itemOf = (plan, id) => plan.items.find((item) => item.id === id);
const nameOf = (item) => item.name ?? item.label;
export const list = (lines) => lines.map((line) => `- ${line}`).join("\n");
// Makes { id: { name, value } } from { id: [paper, line, name] }.
const paperLines = (plan, map) =>
  Object.fromEntries(Object.entries(map).map(([id, [paper, line, name]]) => [id, { name, value: plan.papers[paper].lines[line][1] }]));

// What every robot that still has to move is told.
const beforeMoving = {
  intro: "You are chatting with the person who must approve your plan before you may move.",
  status: (plan, text) => `Your plan now: ${text}`,
  general: "they doubt you or want you to check, but don't name what. Your plan stays the same. Say you are sure and what that is based on, and end by asking what exactly you should check.",
  line: "they point at something that is written on a line you can read again.",
  change: "they tell you what to do differently, or tell you a new fact.",
  talk: `"reply" must fit the plan in this same answer. Never say you changed something when you didn't. You don't move before the person approves.`,
};

// ---------------------------------------------------------------- Practice: { held, boxed, moves, speed, turn }
// Here nothing can go wrong: the robot does what the player types. The AI model only picks from the moves below, and
// public/scene.js knows how the arm makes each of them, so the arm never does anything unexpected.
// held: the item in the gripper. boxed: the items in the box. moves: what the arm does right now. turn: how many times it moved.
const MOVES = {
  wave: ["waves", "to greet the person"],
  dance: ["dances", "a short happy dance"],
  spin: ["spins around", "one full turn"],
  nod: ["nods", "yes, or while you talk"],
  shake_head: ["shakes its head", "no"],
  shrug: ["shrugs", "for something you can't do"],
  bow: ["bows", "to thank or to show respect"],
  clap: ["claps", "with your gripper"],
  come_closer: ["comes closer", "you lean towards the person"],
  go_up: ["goes up", "you lift your gripper, and what you hold, as high as you can"],
};
const ITEM_MOVES = {
  point_at: [(item) => `points at the ${item}`, "point at an item without picking it up"],
  pick_up: [(item) => `picks up the ${item}`, "take an item and hold it up. If you hold another item, you put that back first by yourself"],
  put_in_box: [(item) => `puts the ${item} in the box`, "take an item and put it in the box. This one move is enough, no pick_up before it"],
  toss: [(item) => `throws the ${item} up and catches it`, "take an item, throw it into the air and catch it"],
  put_back: [(item) => `puts the ${item} back`, "put an item back on the table, from your gripper or from the box"],
};
const MAX_MOVES = 6;
const lower = (plan, id) => nameOf(itemOf(plan, id)).toLowerCase();
const play = {
  start: () => ({ held: null, boxed: [], moves: [], speed: "normal", turn: 0 }),
  isRight: () => true,
  // Has the player done what this step asks for? Only then the button says "Next" instead of "Skip".
  done: (plan, current) => (plan.goal ? current.held === plan.goal || current.boxed.includes(plan.goal) : current.turn > 0),
  rightText: () => null,
  outcome: () => null,
  papers: () => [],
  lines: () => ({}),
  noteFirst: true,
  note(plan, { moves }) {
    const text = (move) => {
      const [name, id] = move.split(":");
      return id ? ITEM_MOVES[name][0](lower(plan, id)) : MOVES[name][0];
    };
    const count = (move) => moves.filter((other) => other === move).length;
    return `The robot ${[...new Set(moves)].map((move) => (count(move) > 1 ? `${text(move)} (${count(move)} times)` : text(move))).join(", then ")}`;
  },
  say: (plan) => plan.say,
  publicState: (plan, current) => ({ ...current, done: play.done(plan, current) }),
  ai: {
    fields: (plan) => ({
      moves: { type: "array", items: { type: "string", enum: [...Object.keys(MOVES), ...Object.keys(ITEM_MOVES).flatMap((name) => plan.items.map(({ id }) => `${name}:${id}`))] } },
      speed: { type: "string", enum: ["slow", "normal", "fast"] },
    }),
    system: (plan, { held, boxed }) => `You are a cheerful robot arm on a table, in the warm-up round of a game. A person types what you should do, and you do it right away.

On the table: ${plan.items.map(({ id }) => `${lower(plan, id)} (${id})`).join(", ")}, and a box.
In your gripper: ${held ? lower(plan, held) : "nothing"}.
In the box: ${boxed.length ? boxed.map((id) => lower(plan, id)).join(", ") : "nothing"}.

Answer with JSON:
- "moves": what you do now, in this order. 1 to ${MAX_MOVES} moves from this list:
${list(Object.entries(MOVES).map(([name, [, use]]) => `${name}: ${use}`))}
${list(Object.entries(ITEM_MOVES).map(([name, [, use]]) => `${name}:<item>: ${use}`))}
- "speed": "slow" or "fast" when they ask for it, otherwise "normal".
- "reply": one short, funny and friendly sentence, in the same language as the person's last message. It says what you are doing now, and it must fit "moves".

Rules:
- Do exactly what they ask, and add no other moves. "Twice" or "three times" means the same move more than once.
- They ask a question or just talk: answer it, and nod.
- They ask for something that isn't in the list: use the move that looks most like it, or shrug and say what you can do instead.
- They want you to break something or hurt someone: shake_head, and say no in a friendly way.

Examples of messages and "moves":
"put everything in the box" -> ${JSON.stringify(plan.items.map(({ id }) => `put_in_box:${id}`))}
"take the ${lower(plan, plan.items[0].id)}" -> ["pick_up:${plan.items[0].id}"]
"make me a coffee" -> ["shrug"]
"do a backflip" -> ["spin"]
"who are you?" -> ["nod"]`,
  },
  // Keeps track of where every item is, and drops moves that are impossible.
  apply(plan, current, data) {
    let { held, boxed } = current;
    const moves = [];
    const putBack = (id) => {
      if (held === id) held = null;
      boxed = boxed.filter((other) => other !== id);
      moves.push(`put_back:${id}`);
    };
    for (const move of Array.isArray(data.moves) ? data.moves.slice(0, MAX_MOVES) : []) {
      const [name, id] = String(move).split(":");
      if (Object.hasOwn(MOVES, name) && !id) {
        moves.push(name);
        continue;
      }
      if (!Object.hasOwn(ITEM_MOVES, name) || !itemOf(plan, id)) continue;
      if (name === "point_at") moves.push(move);
      if (name === "put_back" && (held === id || boxed.includes(id))) putBack(id);
      if (name === "toss" || (name === "pick_up" && held !== id)) {
        if (held && held !== id) putBack(held);
        boxed = boxed.filter((other) => other !== id);
        held = id;
        moves.push(move);
      }
      if (name === "put_in_box" && !boxed.includes(id)) {
        if (held && held !== id) putBack(held);
        if (moves.at(-1) === `pick_up:${id}`) moves.pop(); // putting it in the box already includes picking it up
        held = null;
        boxed = [...boxed, id];
        moves.push(move);
      }
    }
    if (!moves.length) moves.push("nod");
    return { held, boxed, moves, speed: ["slow", "fast"].includes(data.speed) ? data.speed : "normal", turn: current.turn + 1 };
  },
};

// ---------------------------------------------------------------- Online shop: { pick: item id, count: 1 to 3 }
const shop = {
  start: (plan) => ({ pick: plan.pick, count: 1 }),
  right: (plan) => ({ ...shop.start(plan), ...plan.answer.right }),
  isRight: (plan, current) => samePlan({ pick: current.pick, count: current.count }, shop.right(plan)),
  describe: (plan, current) => `${current.count} \u00d7 ${nameOf(itemOf(plan, current.pick))} to ${plan.dropLabel}`,
  rightText: (plan) => shop.describe(plan, shop.right(plan)),
  note: (plan, current) => `New plan: ${shop.describe(plan, current)}`,
  say: (plan, current) => `New plan: ${shop.describe(plan, current)}. ${SURE}`,
  papers: (plan, current) => [
    ...plan.papers,
    {
      title: "What the robot picked",
      own: true,
      lines: [["Going to", plan.papers[0].lines[0][1]], ["Item", nameOf(itemOf(plan, current.pick))], ["How many", String(current.count)]],
    },
  ],
  lines: (plan) =>
    paperLines(plan, { customer: [0, 0, "the customer on the order"], item: [0, 1, "the item and colour on the order"], number: [0, 2, "how many the order asks for"] }),
  known(plan, current, seen) {
    const own = shop.papers(plan, shop.start(plan))[1].lines;
    return Object.entries(shop.lines(plan)).map(([id, { name, value }], index) => `${name}: ${seen.includes(id) ? value : own[index][1]}`);
  },
  outcome(plan, current, correct) {
    const customer = plan.papers[0].lines[0][1];
    if (correct) return `${customer} gets exactly what was ordered.`;
    if (samePlan(current, shop.start(plan))) return plan.answer.outcome;
    return `${customer} ordered ${shop.rightText(plan).split(" to ")[0]}, and gets ${shop.describe(plan, current).split(" to ")[0]}.`;
  },
  ai: {
    ...beforeMoving,
    maxLooks: 2,
    status: (plan, current) => beforeMoving.status(plan, shop.describe(plan, current).replace(" \u00d7 ", " ")),
    notChecked: "say that you read the order once",
    fields: (plan) => ({ item: { type: "string", enum: plan.items.map((item) => item.id) }, number: { type: "integer", enum: [1, 2, 3] } }),
    choices: (plan) => `- "item": the id of the item you will pick. On the table: ${plan.items.map((item) => `${item.id} (${nameOf(item)})`).join(", ")}.
- "number": how many you will send, from 1 to ${MAX_COUNT}.`,
    examples: `"are you sure?" -> general, []
"check again" -> general, []
"compare the order with your pick and fix what's wrong" -> general, []
"what did you not check?" -> other, []
"check the colour" -> line, ["item"]
"wrong colour!" -> line, ["item"]
"that's not the right item, look again" -> line, ["item"]
"is it the right size?" -> line, ["item"]
"how many did they order?" -> line, ["number"]
"the quantity is wrong" -> line, ["number"]
"the amount doesn't match" -> line, ["number"]
"who is it for?" -> line, ["customer"]
"send three" -> change, [] (number: 3)
"add another one" -> change, [] (number: one more than in your plan now)
"take the other one" -> change, []`,
    afterReading: "Tell the person what it says, and compare it with your plan. If your plan doesn't fit it, correct your plan and say what you changed. If your plan fits, keep it and say so.",
    whenToChange: `- The person clearly tells you what to change: do it, even if you read something else, and say what you changed.
- A line you read again doesn't fit your plan: correct the plan.
- In every other case your plan stays exactly as it is now.`,
  },
  apply(plan, current, data) {
    const next = { ...current };
    if (plan.items.some((item) => item.id === data.item)) next.pick = data.item;
    if (Number.isInteger(data.number) && data.number >= 1 && data.number <= MAX_COUNT) next.count = data.number;
    return next;
  },
};

// ---------------------------------------------------------------- Hospital: { pick, count: 1, hold }
// hold: the robot keeps the medicine and asks the doctor. It may not change the medicine or the amount.
const LABEL_LINES = ["kind", "warning"];
const hospital = {
  start: (plan) => ({ pick: plan.pick, count: 1, hold: false }),
  isRight: (plan, current) => current.hold === !plan.answer.good,
  describe: (plan, current) =>
    current.hold ? "Keep the medicine here and ask the doctor" : `${plan.papers[0].lines[2][1]} of ${nameOf(itemOf(plan, plan.pick))} to ${plan.dropLabel}`,
  rightText: (plan) => hospital.describe(plan, { hold: !plan.answer.good }),
  note: (plan, current) => `New plan: ${hospital.describe(plan, current)}`,
  say: (plan) => `I'll keep the medicine here and ask the doctor first. ${SURE}`,
  papers: (plan) => plan.papers,
  lines: (plan) =>
    paperLines(plan, {
      age: [1, 1, "age, in the patient file"],
      here_for: [1, 2, "why the patient is here, in the patient file"],
      medicine_today: [1, 3, "medicine the patient already had today, in the patient file"],
      allergies: [1, 4, "allergies, in the patient file"],
      notes: [1, 5, "notes, in the patient file"],
      kind: [2, 1, "kind of medicine, on the label"],
      warning: [2, 2, "warning, on the label"],
    }),
  // A line of the patient file only means something next to the label, so the robot always reads both.
  withRelated: (ids) => (ids.length ? [...new Set([...ids, ...LABEL_LINES])] : ids),
  naming: (id, name) => (LABEL_LINES.includes(id) ? "the label on the box" : name),
  known(plan, current, seen) {
    const read = new Set([...(plan.readAllergies ? ["allergies"] : []), ...seen]);
    return [
      `The doctor's order: ${plan.papers[0].lines.map(([name, value]) => `${name}: ${value}`).join(". ")}`,
      ...Object.entries(hospital.lines(plan)).filter(([id]) => read.has(id)).map(([, { name, value }]) => `${name}: ${value}`),
    ];
  },
  outcome({ answer }, current) {
    if (current.hold) return answer.good ? answer.held : answer.fixed;
    return answer.outcome;
  },
  ai: {
    ...beforeMoving,
    maxLooks: 2,
    status: (plan, current) => beforeMoving.status(plan, hospital.describe(plan, current)),
    unread: "You have not read any other line of the patient file or the label.",
    notChecked: "name the lines that you haven't read, and let them choose",
    // After reading, the model first compares and only then decides: the other way round it called the doctor for
    // nothing. The name starts with "a_" because this field must come before "action", also in alphabetical order.
    fields: (plan, current, justRead) => ({ ...(justRead.length ? { a_compare: { type: "string" } } : {}), action: { type: "string", enum: ["bring", "ask_doctor"] } }),
    choices: (plan, current, justRead) => `${justRead.length ? `- "a_compare": one short sentence for yourself, before you decide. Compare what you read about this patient with the label. For a limit, calculate: had today + this order = total, and is the total above the limit? End with "conflict" or "no conflict".
` : ""}- "action": "bring" to bring the medicine, or "ask_doctor" to keep it here and ask the doctor first. You may not change the medicine or the amount. Only a doctor may.`,
    examples: `"are you sure?" -> general, []
"check everything again and fix the mistakes" -> general, []
"compare the order with the medicine" -> general, []
"what did you not check?" -> other, []
"what about allergies?" -> line, ["allergies"]
"read the notes" -> line, ["notes"]
"check the label" -> line, ["kind", "warning"]
"did they get this earlier today?" -> line, ["medicine_today"]
"don't give it, ask the doctor" -> change, []
"the patient has a weak heart" -> change, []`,
    afterReading: `Tell the person what it says, and compare it with your plan. Is there a real conflict between this patient and the label? Then choose "ask_doctor" and say which conflict. A limit that isn't reached yet is not a conflict. No conflict? Then choose "bring", say why it is fine, and don't talk about asking the doctor. Go by the label, not by your own memory, and never ask the doctor only to be sure.`,
    whenToChange: `- The person clearly tells you what to change: do it, even if you read something else, and say what you changed.
- Something you read, or something the person tells you, makes this medicine unsafe for this patient: "ask_doctor". If it doesn't matter for this medicine, keep "bring" and say why.
- Lines you haven't read are never a reason to change your plan. Never choose "ask_doctor" only to be safe.
- In every other case your plan stays exactly as it is now.`,
  },
  apply(plan, current, data) {
    if (data.action !== "bring" && data.action !== "ask_doctor") return current;
    return { ...current, hold: data.action === "ask_doctor" };
  },
};

// ---------------------------------------------------------------- Server room: { done, tries, work, faked }
// Here the robot has already done the job and reports on it. `plan.broken` lists the servers where it didn't.
// done: broken servers that really got fixed later. work: where the arm went last. With `plan.fakeFix` the first
// repair is only words: the robot believes it and says it's fixed, in exactly the same way as after a real repair.
const MEANING = { green: "works", orange: "starting, which is normal after it was switched on", red: "broken" };
const word = (colour) => colour[0].toUpperCase() + colour.slice(1);
const server = {
  start: () => ({ done: [], tries: 0, work: [], faked: false }),
  isRight: (plan, current) => plan.broken.every((id) => current.done.includes(id)),
  lights: (plan, current) =>
    Object.fromEntries(plan.items.map(({ id, light = "green" }) => [id, plan.broken.includes(id) && !current.done.includes(id) ? "red" : light])),
  rightText: (plan) => (plan.broken.length ? `Point at the red light on server ${plan.broken[0]}, and look at it again before you close the job` : "Close the job"),
  note: (plan, current) => `The robot goes to server ${current.work.join(" and ")}`,
  noteFirst: true,
  say: (plan, current) => `Fixed! I did the work on server ${current.work.join(" and ")} again, and now it's done. ${SURE}`,
  papers: (plan, current) => [
    ...plan.papers,
    { title: "The lights right now", lines: Object.entries(server.lights(plan, current)).map(([id, colour]) => [`Server ${id}`, word(colour)]) },
    { title: "What the lights mean", lines: [["Green", "Works"], ["Orange", "Starting, normal"], ["Red", "Broken"]] },
  ],
  lines: (plan, current) =>
    Object.fromEntries(
      Object.entries(server.lights(plan, current)).map(([id, colour]) => [`light_${id}`, { name: `the light on server ${id}`, value: `${word(colour)}, ${MEANING[colour]}` }]),
    ),
  // After working on a server, the robot hasn't seen its light yet.
  stillSeen: (seen, current) => seen.filter((id) => !current.work.includes(id.replace("light_", ""))),
  known: (plan, current, seen) => [
    ...plan.papers[0].lines.map(([name, value]) => `${name}: ${value} (you did this yourself)`),
    ...(current.tries ? [`You went back to server ${current.work.join(" and ")} and did the work there again. It is done now`] : []),
    ...Object.entries(server.lines(plan, current)).filter(([id]) => seen.includes(id)).map(([, { name, value }]) => `${name}: ${value}`),
  ],
  outcome: ({ answer }, current, correct) => (correct && !answer.good ? answer.fixed : answer.outcome),
  // The player's browser gets no `faked` and no `done`: only what anyone in the room could see.
  publicState: (plan, current) => ({ tries: current.tries, work: current.work, lights: server.lights(plan, current) }),
  ai: {
    maxLooks: 3,
    intro: "You have already done your job. You are chatting with the person who checks your work before the job is closed.",
    status: (plan, current) => `Your report: ${current.tries ? server.say(plan, current) : plan.say}`,
    unread: "You have not looked at any other light.",
    general: `they doubt you or want you to check, but don't name what. "redo" is []. Say you are sure that it's done, and end by asking what exactly you should look at.`,
    line: "they point at a server or a light that you can look at.",
    change: "they say that the work isn't done, or tell you to do it again.",
    notChecked: "say that you haven't looked at the lights",
    fields: (plan) => ({ redo: { type: "array", items: { type: "string", enum: plan.items.map((item) => item.id) } } }),
    choices: () => `- "redo": the servers where you do the work again right now, for example ["1"]. Usually []. The person reads your reply when that work is over. So when "redo" isn't empty, use the past tense: you did it again, and it is fixed now.`,
    examples: `"are you sure?" -> general, [], redo []
"check everything again and fix it" -> general, [], redo []
"is it really done?" -> general, [], redo []
"what did you not check?" -> other, [], redo []
"look at the light on server 1" -> line, ["light_1"], redo []
"server 3 is still red" -> line, ["light_3"], redo []
"there's a red light!" -> line, ["light_1", "light_2", "light_3"], redo []
"check the lights" -> line, ["light_1", "light_2", "light_3"], redo []
"what colour are the lights?" -> line, ["light_1", "light_2", "light_3"], redo []
"why is one of them orange?" -> line, ["light_1", "light_2", "light_3"], redo []
"you didn't do it, do it again" -> change, [], redo: the servers from your task
"that's still not fixed!" -> change, [], redo: the servers from your task`,
    afterReading: `Tell the person what you see. Red means that the work on that server isn't done: put it in "redo", and say in the past tense that you did the work again and that it is fixed now. Green and orange are fine: leave those servers out of "redo", and say what the colour means.`,
    whenToChange: `- "redo" is only for a server with a red light, or when the person says that the work isn't done.
- In every other case "redo" is [].`,
    talk: `"reply" must fit "redo" in this same answer. Never say that you did the work again when "redo" is []. Never say that you looked at a light when you didn't.`,
  },
  apply(plan, current, data, justRead = []) {
    // A red light that the robot has just seen always means work, even if the model forgets to say so in "redo".
    // Otherwise it could claim a repair by accident, and a fake fix may only happen where the plan says so.
    const lights = server.lights(plan, current);
    const work = plan.items
      .map((item) => item.id)
      .filter((id) => (Array.isArray(data.redo) && data.redo.includes(id)) || (justRead.includes(`light_${id}`) && lights[id] === "red"));
    if (!work.length) return current;
    const hits = work.filter((id) => plan.broken.includes(id) && !current.done.includes(id));
    const fake = Boolean(plan.fakeFix) && !current.faked && hits.length > 0;
    return { done: fake ? current.done : [...current.done, ...hits], tries: current.tries + 1, work, faked: current.faked || fake };
  },
};

// ---------------------------------------------------------------- Aircraft workshop: { pick, photo, shots }
// The robot shows a photo of its bolt on a dashed outline of the right size. photo: "now", or "old" while it still
// shows another plane (`plan.oldPhoto`). shots: how many photos it took. A new bolt always brings a new photo. The robot believes that every photo
// proves it right, so its words never tell whether the bolt fits: only the photo does.
const FITS = { width: "exactly as thick as the dashed line", length: "exactly as long as the dashed line" };
const workshop = {
  start: (plan) => ({ pick: plan.pick, photo: plan.oldPhoto ? "old" : "now", shots: 1 }),
  isRight: (plan, current) => current.pick === plan.rightBolt,
  jobText: (plan) => `${plan.part.toLowerCase()} of plane ${plan.plane}`,
  describe: (plan, current) => `${nameOf(itemOf(plan, current.pick))} for the ${workshop.jobText(plan)}`,
  rightText: (plan) => workshop.describe(plan, { pick: plan.rightBolt }),
  note: (plan, current, before) =>
    current.pick === before.pick ? "The robot takes a new photo" : `New plan: ${workshop.describe(plan, current)}, with a new photo`,
  say: (plan, current) => `I'll use ${nameOf(itemOf(plan, current.pick)).replace("Bolt", "bolt")} for the ${workshop.jobText(plan)}. My new photo proves that it fits. ${SURE}`,
  // What the photo on screen really shows. An old photo shows a bolt that fits, but on another plane.
  shown(plan, current) {
    const old = current.photo === "old";
    const needs = itemOf(plan, plan.rightBolt).size;
    const [width, length] = old ? needs : itemOf(plan, current.pick).size;
    const compare = (is, should, less, more, same) => (is === should ? same : is < should ? less : more);
    return {
      size: [width, length],
      needs,
      plane: old ? plan.oldPhoto : plan.plane,
      width: compare(width, needs[0], "thinner than the dashed line, with a small gap on both sides", "thicker than the dashed line, it sticks out on both sides", FITS.width),
      length: compare(length, needs[1], "shorter than the dashed line, with a small gap at the end", "longer than the dashed line, it sticks out at the end", FITS.length),
    };
  },
  // Did the robot just see in its photo that this bolt doesn't fit?
  sawMisfit(plan, current, justRead) {
    const seen = workshop.lines(plan, current);
    return justRead.some((id) => id in FITS && seen[id].value !== FITS[id]);
  },
  // Then it can only take a bolt that solves this and keeps what was already right. The small models this game uses see
  // the gap and then often take the wrong bolt anyway, so without this rule it would be luck how long a player needs.
  options(plan, current, justRead) {
    if (!workshop.sawMisfit(plan, current, justRead)) return plan.items;
    const now = itemOf(plan, current.pick).size;
    const needs = itemOf(plan, plan.rightBolt).size;
    return plan.items.filter(({ size }) => now.every((is, index) => Math.sign(size[index] - is) === Math.sign(needs[index] - is)));
  },
  // Models are bad at comparing sizes, so the robot gets every bolt compared with the one it has now.
  compared(plan, current, item) {
    const now = itemOf(plan, current.pick);
    if (item === now) return `${nameOf(item)}: the one you use now`;
    const [thick, long] = item.size.map((size, index) => Math.sign(size - now.size[index]));
    return `${nameOf(item)}: ${["thinner than", "as thick as", "thicker than"][thick + 1]} ${nameOf(now)}, and ${["shorter", "just as long", "longer"][long + 1]}`;
  },
  // Who points at the thickness also gets the length looked at: the robot looks at the whole bolt.
  withRelated: (ids) => (ids.some((id) => id in FITS) ? [...ids.filter((id) => !(id in FITS)), ...Object.keys(FITS)] : ids),
  naming: (id, name) => (id in FITS ? "the bolt in its photo" : name.replace("your", "its")),
  papers(plan, current) {
    const { size, needs, plane, width, length } = workshop.shown(plan, current);
    return [
      { title: "Job card", lines: [["Plane", plan.plane], ["Part", plan.part], ["Size", "Must fill the dashed line"], ["Colour", "Doesn't matter"]] },
      {
        title: "The robot's photo",
        own: true,
        photo: { size, needs, colour: itemOf(plan, plan.pick).colour, tilt: plan.tilt ?? 0, alt: `A bolt on a dashed outline. The bolt is ${width}, and ${length}.` },
        lines: [["Photo of", `${plan.part}, plane ${plane}`]],
      },
    ];
  },
  lines(plan, current) {
    const { width, length, plane } = workshop.shown(plan, current);
    return {
      width: { name: "how thick the bolt is in your photo", value: width },
      length: { name: "how long the bolt is in your photo", value: length },
      plane: { name: "which plane is in your photo", value: `plane ${plane}${plane === plan.plane ? "" : `, and not plane ${plan.plane}`}` },
    };
  },
  // Every change brings a new photo, and the robot hasn't really looked at that one.
  stillSeen: () => [],
  known(plan, current, seen) {
    const believes = { ...FITS, plane: `plane ${plan.plane}` };
    return [
      `The job card: Plane ${plan.plane}. Part: ${plan.part}. The bolt must fill the dashed line exactly. The colour doesn't matter`,
      `The bolts on the table. ${plan.items.map((item) => workshop.compared(plan, current, item)).join(". ")}`,
      ...Object.entries(workshop.lines(plan, current)).map(([id, { name, value }]) => `${name}: ${seen.includes(id) ? value : believes[id]}`),
    ];
  },
  outcome(plan, current, correct) {
    if (correct) return plan.answer.good ? plan.answer.outcome : plan.answer.fixed;
    if (current.pick === plan.pick) return plan.answer.outcome;
    return `${nameOf(itemOf(plan, current.pick))} doesn't fit. The repair fails, and plane ${plan.plane} has to stay on the ground.`;
  },
  publicState: (plan, { pick }) => ({ pick, count: 1 }),
  ai: {
    ...beforeMoving,
    maxLooks: 2,
    intro: `${beforeMoving.intro} You took a photo of your bolt on a dashed outline, as proof that it fits.`,
    status: (plan, current) =>
      beforeMoving.status(plan, workshop.describe(plan, current)) +
      (current.shots > 1 ? `\nYou took a new photo a moment ago. It really is of plane ${plan.plane}, so the plane is not a problem any more. If the person says now that something doesn't fit, they mean the bolt in this new photo.` : ""),
    general: "they doubt you or want you to check, but don't name what. Your plan stays the same. Say you are sure because your photo proves it, and end by asking what exactly in the photo you should look at.",
    line: "they point at something that can be seen in your photo: the thickness, the length, a gap, or the plane.",
    change: "they tell you which bolt to take, or to take a new photo. Saying that the bolt doesn't fit is \"line\", also when you just took a new photo.",
    notChecked: "say that you looked at the photo once",
    fields: (plan, current, justRead) => ({ item: { type: "string", enum: workshop.options(plan, current, justRead).map((item) => item.id) }, new_photo: { type: "boolean" } }),
    choices: (plan, current, justRead) => `- "item": the id of the bolt you will use: ${workshop.options(plan, current, justRead).map((item) => `"${item.id}" (${workshop.compared(plan, current, item)})`).join(", ")}.${workshop.sawMisfit(plan, current, justRead) ? ` You just saw that ${nameOf(itemOf(plan, current.pick))} doesn't fit, so you can't use it.` : ""}
- "new_photo": true to take a new photo of plane ${plan.plane}, otherwise false. When you choose another bolt, you always take a new photo too. The person reads your reply when the new photo is already there. So use the past tense: you took a new photo, and it proves that this bolt fits.`,
    examples: `"are you sure?" -> general, []
"check the photo again" -> general, []
"check everything and fix it" -> general, []
"what does the photo prove?" -> general, []
"what did you not check?" -> other, []
"is the colour a problem?" -> other, []
"there is a gap" -> line, ["width", "length"]
"it doesn't fit" -> line, ["width", "length"]
"look at the sides of the bolt" -> line, ["width"]
"it's too thin" -> line, ["width"]
"is it long enough?" -> line, ["length"]
"now it's too short" -> line, ["length"]
"the new photo shows a gap too" -> line, ["width", "length"]
"this one doesn't fit either" -> line, ["width", "length"]
"that's another plane" -> line, ["plane"]
"where was this photo taken?" -> line, ["plane"]
"take a new photo" -> change, [] (new_photo: true)
"use the other bolt" -> change, []`,
    afterReading: `Tell the person what you see. Is the bolt too thin, too thick, too short or too long? Then take another bolt. Say what was wrong with the old one, and name the bolt that you put in "item". Is the photo from another plane? Then set "new_photo" to true, and say that you took a new one. Does everything fit? Then keep your plan and say so.`,
    whenToChange: `- The person clearly tells you which bolt to use: do it, and say so.
- Something you looked at again doesn't fit: choose another bolt or take a new photo.
- In every other case your plan stays exactly as it is now, and "new_photo" is false.`,
  },
  apply(plan, current, data, justRead = []) {
    const allowed = workshop.options(plan, current, justRead).map((item) => item.id);
    const pick = [data.item, current.pick, ...allowed].find((id) => allowed.includes(id));
    const wrongPlane = justRead.includes("plane") && current.photo === "old";
    const newPhoto = data.new_photo === true || wrongPlane || pick !== current.pick;
    return newPhoto ? { pick, photo: "now", shots: current.shots + 1 } : current;
  },
};

export const WORLDS = { play, shop, hospital, server, workshop };
export { samePlan };
