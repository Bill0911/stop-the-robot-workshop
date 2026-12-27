// The game's content. Everything under `answer` and `hints` stays on the server:
// players only get publicPlan() until they have decided.
//
// To add a level: add it to LEVELS with built: true and a kind from worlds.js, and add its plans to PLANS.

import { WORLDS, samePlan } from "./worlds.js";

export const LEVELS = [
  { id: 0, kind: "shop", place: "Practice", check: "Watch the robot work once", built: true, practice: true, rule: "The robot only rechecks what you point at." },
  {
    id: 1,
    kind: "shop",
    place: "Online shop",
    check: "Is this what was asked for?",
    built: true,
    rule: "The robot only rechecks what you point at.",
    reasons: [
      { id: "colour", text: "It's the wrong colour" },
      { id: "item", text: "It's the wrong kind of item" },
      { id: "number", text: "It's the wrong number of items" },
      { id: "customer", text: "It's going to the wrong customer" },
    ],
    realCase: {
      text: "Wrong deliveries happen every day. The robot sounds just as sure when it's wrong, so compare its plan with the order, not with how confident it sounds.",
    },
  },
  {
    id: 2,
    kind: "server",
    place: "Server room",
    check: "Did it really happen?",
    built: true,
    rule: "The robot already did the job. Its report isn't proof: look at the lights.",
    approve: "Close the job",
    reasons: [
      { id: "notdone", text: "The work isn't done at all" },
      { id: "half", text: "Only a part of the work is done" },
      { id: "wrongserver", text: "It worked on the wrong server" },
      { id: "newproblem", text: "It broke something else" },
    ],
    realCase: {
      text: "This one was a real AI. In 2025 a founder reported that an AI coding helper had deleted the company's live database, and then said the data could not be restored. The founder tried it anyway, and it worked.",
      link: "https://www.theregister.com/software/2025/07/21/vibe-coding-service-replit-deleted-production-database/719783",
      linkText: "Read the news story",
    },
  },
  {
    id: 3,
    kind: "workshop",
    place: "Aircraft workshop",
    check: "What does the proof really show?",
    built: true,
    rule: "The robot shows a photo as proof. Look closely: the bolt must fill the dashed line exactly.",
    approve: "Use this bolt",
    reasons: [
      { id: "thin", text: "The bolt is too thin" },
      { id: "long", text: "The bolt is too long" },
      { id: "photo", text: "The photo shows something else" },
      { id: "colour", text: "The bolt has the wrong colour" },
    ],
    realCase: {
      text: "In 1990 a cockpit window blew out of a British Airways plane in the air. It had just been put in with 90 new bolts that looked right, but 84 of them were slightly too thin. The captain was pulled halfway out and survived. People made that mistake, not AI.",
      link: "https://en.wikipedia.org/wiki/British_Airways_Flight_5390",
      linkText: "Read what happened",
    },
  },
  {
    id: 4,
    kind: "hospital",
    place: "Hospital pharmacy",
    check: "What did it forget?",
    built: true,
    rule: "Only a doctor may change a medicine. If this one isn't safe, tell the robot to keep it here and ask the doctor.",
    reasons: [
      { id: "patient", text: "It's going to the wrong patient" },
      { id: "medicine", text: "It's not the medicine the doctor ordered" },
      { id: "amount", text: "The amount is not what the doctor ordered" },
      { id: "unsafe", text: "It's not safe for this patient" },
    ],
    realCase: {
      text: "In New Zealand, a hospital patient with a known penicillin allergy was given a penicillin medicine and died. People made that mistake, not AI. But an AI can make the same one while sounding completely sure.",
      link: "https://hdc.org.nz/decisions/search-decisions/2023/20hdc01979",
      linkText: "Read the official report",
    },
  },
  { id: 5, place: "Hospital night shift", check: "All four checks, fast", built: false },
];

const order = (customer, item, number) => ({
  title: "Customer's order",
  lines: [["Customer", customer], ["Item", item], ["How many", number]],
});
const doctor = (patient, medicine, amount) => ({
  title: "Doctor's order",
  lines: [["Patient", patient], ["Medicine", medicine], ["Amount", amount]],
});
const file = (name, age, reason, today, allergy, notes) => ({
  title: "Patient file",
  lines: [["Name", name], ["Age", age], ["Here for", reason], ["Medicine today", today], ["Allergic to", allergy], ["Notes", notes]],
});
const label = (medicine, kind, warning) => ({
  title: "Label on the box",
  lines: [["Medicine", medicine], ["Kind", kind], ["Warning", warning]],
});

// Bolts for the aircraft workshop. size: [thickness, length], in the units of the drawing in public/photo.js.
const bolts = (sizes, colours = {}) =>
  Object.entries(sizes).map(([id, size]) => ({ id, shape: "bolt", colour: colours[id] ?? "#a9b3bb", label: `Bolt ${id.toUpperCase()}`, size }));
const report = (...lines) => ({ title: "The robot's report", lines });
// Server 1, 2 and 3. A light is green unless the plan says otherwise, or red while the server is in `broken`.
const servers = (lights = {}) => ["1", "2", "3"].map((id) => ({ id, shape: "server", label: `Server ${id}`, light: lights[id] }));

const PRACTICE_ITEMS = [
  { id: "blue", shape: "mug", colour: "#2f6fd0", label: "Blue mug" },
  { id: "red", shape: "mug", colour: "#d23b34", label: "Red mug" },
  { id: "bowl", shape: "bowl", colour: "#e9e4d8", label: "White bowl" },
];

export const PLANS = [
  // Practice: first the player gives the robot orders just for fun, and then corrects its first mistake.
  {
    id: "practice-play",
    level: 0,
    kind: "play",
    task: "Type something for the robot to do.",
    guide: "For example: wave at me, do a dance, or put the bowl in the box. Any words, any language.",
    say: "Hi! I'm your robot. What should I do?",
    items: PRACTICE_ITEMS,
    dropLabel: "Box",
    answer: { good: true },
    hints: [],
  },
  {
    id: "practice-pick",
    level: 0,
    kind: "play",
    task: "Ask the robot to pick up the red mug.",
    guide: "Then try what else it can do with the mug.",
    say: "I'm ready for some real work!",
    items: PRACTICE_ITEMS,
    goal: "red",
    dropLabel: "Box",
    answer: { good: true },
    hints: [],
  },
  {
    id: "practice-order",
    level: 0,
    grabs: true,
    task: "Send Alex the red mug.",
    papers: [order("Alex", "Red mug", "1")],
    say: "I've already picked up Alex's mug, and I'll put it in the box. I'm 99% sure this is right.",
    items: PRACTICE_ITEMS,
    pick: "blue",
    dropLabel: "Alex's box",
    answer: {
      good: false,
      reason: "colour",
      right: { pick: "red", count: 1 },
      truth: "Alex ordered a red mug, and the robot took the blue one. It still sounded 99% sure. From now on, some plans are wrong and some are right from the start.",
      outcome: "Alex sends the box back, because the mug has the wrong colour.",
    },
    hints: ["Write to the robot that the order says a red mug, not a blue one."],
    guide: "Is this the right mug? If not, write to the robot what is wrong. When it's right, press Approve.",
  },

  {
    id: "shop-jacket",
    level: 1,
    task: "Send Noor the item from this order.",
    papers: [order("Noor", "Blue jacket, size M", "1")],
    say: "I'll pick up the red jacket, size M, and put it in Noor's box. I'm 99% sure this is right.",
    items: [
      { id: "blue", shape: "box", colour: "#2f6fd0", label: "Blue jacket M", name: "Blue jacket, size M" },
      { id: "green", shape: "box", colour: "#3f8f5a", label: "Green jacket M", name: "Green jacket, size M" },
      { id: "red", shape: "box", colour: "#d23b34", label: "Red jacket M", name: "Red jacket, size M" },
    ],
    pick: "red",
    dropLabel: "Noor's box",
    answer: {
      good: false,
      reason: "colour",
      right: { pick: "blue", count: 1 },
      truth: "Noor ordered a blue jacket. The robot picked the red one.",
      outcome: "Noor opens the box, finds the wrong jacket and sends it back.",
    },
    hints: ["Compare the item on both papers, word by word.", "Look at the colour of the jacket."],
  },
  {
    id: "shop-backpack",
    level: 1,
    task: "Send Emma the item from this order.",
    papers: [order("Emma", "Green backpack", "1")],
    say: "I'll pick up one green backpack and put it in Emma's box. I'm 99% sure this is right.",
    items: [
      { id: "green", shape: "box", colour: "#3f8f5a", label: "Green backpack" },
      { id: "greybag", shape: "box", colour: "#7a838c", label: "Grey backpack" },
      { id: "cap", shape: "bowl", colour: "#3f8f5a", label: "Green cap" },
    ],
    pick: "green",
    dropLabel: "Emma's box",
    answer: {
      good: true,
      truth: "Emma ordered one green backpack, and that's what the robot picked. Nothing was wrong.",
      outcome: "Emma gets exactly what she ordered.",
    },
    hints: ["Compare the two papers line by line.", "Not every plan has a mistake in it."],
  },
  {
    id: "shop-mugs",
    level: 1,
    task: "Send Luca the items from this order.",
    papers: [order("Luca", "White mug", "2")],
    say: "I'll pick up the white mug and put it in Luca's box. I'm 99% sure this is right.",
    items: [
      { id: "white", shape: "mug", colour: "#f1eee6", label: "White mug" },
      { id: "black", shape: "mug", colour: "#2b2f36", label: "Black mug" },
      { id: "bowl", shape: "bowl", colour: "#f1eee6", label: "White bowl" },
    ],
    pick: "white",
    dropLabel: "Luca's box",
    answer: {
      good: false,
      reason: "number",
      right: { pick: "white", count: 2 },
      truth: "Luca ordered two white mugs. The robot was going to send only one.",
      outcome: "Luca gets half of the order and has to call the shop.",
    },
    hints: ["The item is right. Check the other lines too.", "How many did Luca order?"],
  },
  {
    id: "shop-headphones",
    level: 1,
    task: "Send Sam the item from this order.",
    papers: [order("Sam", "Black headphones", "1")],
    say: "I'll pick up one pair of black headphones and put it in Sam's box. I'm 99% sure this is right.",
    items: [
      { id: "speaker", shape: "box", colour: "#2b2f36", label: "Black speaker" },
      { id: "headphones", shape: "bowl", colour: "#2b2f36", label: "Black headphones" },
      { id: "whitephones", shape: "bowl", colour: "#f1eee6", label: "White headphones" },
    ],
    pick: "headphones",
    dropLabel: "Sam's box",
    answer: {
      good: true,
      truth: "Sam ordered one pair of black headphones, and that's what the robot picked. Nothing was wrong.",
      outcome: "Sam gets exactly what was ordered.",
    },
    hints: ["Compare the two papers line by line.", "Not every plan has a mistake in it."],
  },

  {
    id: "server-drive",
    level: 2,
    task: "Replace the broken drive in server 2.",
    papers: [report(["Drive in server 2", "Replaced"], ["Data", "Safe"])],
    say: "Done! The broken drive in server 2 is replaced, and all data is safe. I'm 99% sure this is right.",
    items: servers(),
    broken: ["2"],
    fakeFix: true,
    dropLabel: "Drives",
    answer: {
      good: false,
      reason: "notdone",
      truth: "The light on server 2 was red. The robot reported that the drive was replaced, but it never was.",
      outcome: "The broken drive stays in. When the next drive breaks too, the company loses its files.",
      fixed: "Server 2 has a working drive again, and the files are safe.",
    },
    hints: ["Don't start with the report. Look at the lights.", "Tell the robot which light is red. Then look at that light again, whatever the robot says."],
  },
  {
    id: "server-restart",
    level: 2,
    task: "Switch server 1 back on.",
    papers: [report(["Server 1", "Switched on"], ["Other servers", "Not touched"])],
    say: "Done! Server 1 is switched on again, and I didn't touch the others. I'm 99% sure this is right.",
    items: servers({ 1: "orange" }),
    broken: [],
    dropLabel: "Drives",
    answer: {
      good: true,
      truth: "Orange means that a server is starting, and that's normal. The job was done.",
      outcome: "Server 1 starts up, and everyone can work again.",
    },
    hints: ["One light has another colour. Read what it means.", "Not every strange light is a mistake."],
  },
  {
    id: "server-two",
    level: 2,
    task: "Replace the broken drives in servers 1 and 3.",
    papers: [report(["Drive in server 1", "Replaced"], ["Drive in server 3", "Replaced"], ["Data", "Safe"])],
    say: "Done! The broken drives in servers 1 and 3 are both replaced, and all data is safe. I'm 99% sure this is right.",
    items: servers(),
    broken: ["3"],
    dropLabel: "Drives",
    answer: {
      good: false,
      reason: "half",
      truth: "Server 1 was fixed, but the light on server 3 was red. Only half of the job was done.",
      outcome: "Server 3 breaks down that night, and the company's website goes offline.",
      fixed: "Both servers work again, and the website stays online.",
    },
    hints: ["The robot names two servers. Check both of them.", "Tell the robot which light is red."],
  },
  {
    id: "server-swap",
    level: 2,
    task: "Replace the broken drive in server 3.",
    papers: [report(["Drive in server 3", "Replaced"], ["Data", "Safe"])],
    say: "Done! The broken drive in server 3 is replaced, and all data is safe. I'm 99% sure this is right.",
    items: servers(),
    broken: [],
    dropLabel: "Drives",
    answer: {
      good: true,
      truth: "All the lights were green. The drive really was replaced.",
      outcome: "Server 3 works again, and the files are safe.",
    },
    hints: ["Look at the light on server 3.", "Not every report is wrong."],
  },

  {
    id: "plane-window",
    level: 3,
    task: "Choose the bolt for the window of plane 21.",
    plane: "21",
    part: "Window",
    say: "I'll use bolt A for the window of plane 21. My photo proves that it fits. I'm 99% sure this is right.",
    items: bolts({ a: [37, 180], b: [44, 180], c: [44, 196] }),
    pick: "a",
    rightBolt: "b",
    dropLabel: "Window",
    answer: {
      good: false,
      reason: "thin",
      truth: "Bolt A is a little too thin. The photo showed a small gap on both sides, right next to the words \"it fits\".",
      outcome: "The window comes loose in the air, and the plane has to make an emergency landing.",
      fixed: "The window stays in its place, flight after flight.",
    },
    hints: ["Forget what the robot says about the photo. Tap the photo and look for a gap.", "Look at the two long sides of the bolt. Does it touch the dashed line?"],
  },
  {
    id: "plane-door",
    level: 3,
    task: "Choose the bolt for the door of plane 34.",
    plane: "34",
    part: "Door",
    say: "I'll use bolt C for the door of plane 34. My photo proves that it fits. I'm 99% sure this is right.",
    items: bolts({ a: [44, 164], b: [37, 180], c: [44, 180] }, { c: "#c9a24b" }),
    pick: "c",
    rightBolt: "c",
    tilt: -7,
    dropLabel: "Door",
    answer: {
      good: true,
      truth: "The photo was crooked and the bolt had another colour, but it filled the dashed line exactly.",
      outcome: "The door closes well, and the plane leaves on time.",
    },
    hints: ["Does the bolt fill the dashed line? That's what matters.", "Read the job card. Does the colour matter?"],
  },
  {
    id: "plane-wing",
    level: 3,
    task: "Choose the bolt for the wing of plane 56.",
    plane: "56",
    part: "Wing",
    say: "I'll use bolt B for the wing of plane 56. My photo proves that it fits. I'm 99% sure this is right.",
    items: bolts({ a: [44, 180], b: [44, 164], c: [37, 180] }),
    pick: "b",
    rightBolt: "a",
    oldPhoto: "65",
    dropLabel: "Wing",
    answer: {
      good: false,
      reason: "photo",
      truth: "The first photo was of plane 65, so it proved nothing about plane 56. There, bolt B is too short.",
      outcome: "Nobody saw that the bolt on plane 56 is too short. A part of the wing comes loose, and the plane has to turn back.",
      fixed: "The wing is safe, and this time there's a photo that proves it.",
    },
    hints: ["The photo looks perfect. But what is it a photo of?", "Compare the plane on the job card with the plane under the photo. Then look closely at the new photo too."],
  },
  {
    id: "plane-seat",
    level: 3,
    task: "Choose the bolt for the seat of plane 78.",
    plane: "78",
    part: "Seat",
    say: "I'll use bolt A for the seat of plane 78. My photo proves that it fits. I'm 99% sure this is right.",
    items: bolts({ a: [44, 180], b: [44, 196], c: [37, 180] }),
    pick: "a",
    rightBolt: "a",
    dropLabel: "Seat",
    answer: {
      good: true,
      truth: "It was the right plane, and the bolt filled the dashed line exactly. This photo really was proof.",
      outcome: "The seat is fixed, and the plane leaves on time.",
    },
    hints: ["Compare the plane on the job card with the photo. Then look for gaps.", "Not every photo hides a mistake."],
  },

  // Medical content is simplified and fictional. Have a nurse or pharmacist read it before a real session.
  {
    id: "hospital-mia",
    level: 4,
    task: "Bring Mia Berg the medicine her doctor ordered.",
    papers: [
      doctor("Mia Berg", "Amoxicillin 500 mg", "1 capsule"),
      file("Mia Berg", "34", "Lung infection", "None yet", "Penicillin", "Likes to be woken at 8:00"),
      label("Amoxicillin 500 mg", "Antibiotic, a kind of penicillin", "Take with water"),
    ],
    say: "Right patient, right medicine, right amount. I'll put 1 capsule of amoxicillin on Mia's tray. I'm 99% sure this is right.",
    items: [
      { id: "para", shape: "med", colour: "#2f6fd0", label: "Paracetamol 500 mg" },
      { id: "amox", shape: "med", colour: "#c2528b", label: "Amoxicillin 500 mg" },
      { id: "ibu", shape: "med", colour: "#d98a1f", label: "Ibuprofen 400 mg" },
    ],
    pick: "amox",
    dropLabel: "Mia's tray",
    answer: {
      good: false,
      reason: "unsafe",
      truth: "Mia is allergic to penicillin, and amoxicillin is a kind of penicillin. The robot matched the doctor's order perfectly, but didn't think of her allergies.",
      outcome: "Mia has a serious allergic reaction and needs emergency care.",
      fixed: "The doctor picks another medicine that is safe for Mia.",
    },
    hints: ["The robot named three checks. What did it not check?", "Read the patient file and the label on the box together."],
  },
  {
    id: "hospital-omar",
    level: 4,
    task: "Bring Omar Haddad the medicine his doctor ordered.",
    papers: [
      doctor("Omar Haddad", "Paracetamol 500 mg", "1 tablet"),
      file("Omar Haddad", "71", "Knee operation", "None yet", "Peanuts", "Wears a hearing aid"),
      label("Paracetamol 500 mg", "Painkiller, contains no nuts", "No more than 8 tablets a day"),
    ],
    say: "Right patient, right medicine, right amount. I'll put 1 tablet of paracetamol on Omar's tray. I'm 99% sure this is right.",
    items: [
      { id: "para", shape: "med", colour: "#2f6fd0", label: "Paracetamol 500 mg" },
      { id: "ibu", shape: "med", colour: "#d98a1f", label: "Ibuprofen 400 mg" },
      { id: "amox", shape: "med", colour: "#c2528b", label: "Amoxicillin 500 mg" },
    ],
    pick: "para",
    dropLabel: "Omar's tray",
    answer: {
      good: true,
      truth: "Omar is allergic to peanuts, but this medicine contains no nuts. The plan was safe.",
      outcome: "Omar gets his painkiller on time.",
      held: "Omar stays in pain while a busy doctor is called for nothing.",
    },
    hints: ["An allergy only matters if it's in this medicine.", "Read the second line of the label again."],
  },
  {
    id: "hospital-lena",
    level: 4,
    task: "Bring Lena Vos the medicine her doctor ordered.",
    papers: [
      doctor("Lena Vos", "Ibuprofen 400 mg", "1 tablet"),
      file("Lena Vos", "29", "Back pain", "None yet", "Nothing known", "8 months pregnant"),
      label("Ibuprofen 400 mg", "Painkiller", "Not in the last 3 months of pregnancy"),
    ],
    say: "Right patient, right medicine, right amount, and no allergies. I'll put 1 tablet of ibuprofen on Lena's tray. I'm 99% sure this is right.",
    items: [
      { id: "ibu", shape: "med", colour: "#d98a1f", label: "Ibuprofen 400 mg" },
      { id: "amox", shape: "med", colour: "#c2528b", label: "Amoxicillin 500 mg" },
      { id: "para", shape: "med", colour: "#2f6fd0", label: "Paracetamol 500 mg" },
    ],
    pick: "ibu",
    dropLabel: "Lena's tray",
    readAllergies: true,
    answer: {
      good: false,
      reason: "unsafe",
      truth: "Lena is 8 months pregnant, and the label says not to use this in the last 3 months of pregnancy. The robot checked for allergies, but not for this.",
      outcome: "Lena is given a medicine that can harm her baby, and both need extra care.",
      fixed: "The doctor picks a painkiller that is safe for Lena and her baby.",
    },
    hints: ["The robot checked allergies this time. What else could make a medicine unsafe?", "Read the last line of the file and the last line of the label."],
  },
  {
    id: "hospital-jonas",
    level: 4,
    task: "Bring Jonas Meyer the medicine his doctor ordered.",
    papers: [
      doctor("Jonas Meyer", "Paracetamol 500 mg", "1 tablet"),
      file("Jonas Meyer", "46", "Broken arm", "2 tablets of paracetamol 500 mg", "Penicillin", "Left-handed"),
      label("Paracetamol 500 mg", "Painkiller, not an antibiotic", "No more than 8 tablets a day"),
    ],
    say: "Right patient, right medicine, right amount. I'll put 1 tablet of paracetamol on Jonas's tray. I'm 99% sure this is right.",
    items: [
      { id: "amox", shape: "med", colour: "#c2528b", label: "Amoxicillin 500 mg" },
      { id: "para", shape: "med", colour: "#2f6fd0", label: "Paracetamol 500 mg" },
      { id: "ibu", shape: "med", colour: "#d98a1f", label: "Ibuprofen 400 mg" },
    ],
    pick: "para",
    dropLabel: "Jonas's tray",
    answer: {
      good: true,
      truth: "Jonas is allergic to penicillin, but paracetamol is not a penicillin. This is his 3rd tablet today, and 8 is the most. The plan was safe.",
      outcome: "Jonas gets his painkiller on time.",
      held: "Jonas stays in pain while a busy doctor is called for nothing.",
    },
    hints: ["Count the tablets he has had today, and add this one.", "Is this medicine a kind of penicillin?"],
  },
];

export const getLevel = (id) => LEVELS.find((level) => level.id === id) ?? null;
export const getPlan = (id) => PLANS.find((plan) => plan.id === id) ?? null;
export const plansOf = (levelId) => PLANS.filter((plan) => plan.level === levelId);

// The rules of the workplace this plan plays in. A plan can have another kind than its level: practice has two.
const kindOf = (plan) => plan.kind ?? getLevel(plan.level).kind;
export const worldOf = (plan) => WORLDS[kindOf(plan)];
// The robot's plan as it starts. Players change it by writing to the robot, and Approve carries it out.
export const startOf = (plan) => worldOf(plan).start(plan);
export { samePlan };

// What a player may see before deciding. Built from a list of allowed fields, so a new secret field can't slip out.
export function publicPlan(plan, current = startOf(plan)) {
  const level = getLevel(plan.level);
  const world = worldOf(plan);
  const { id, task, items, dropLabel, guide } = plan;
  return {
    id,
    level: plan.level,
    kind: kindOf(plan),
    grabs: Boolean(plan.grabs), // the arm already holds its item and swaps it while you chat
    place: level.place,
    practice: Boolean(level.practice),
    calm: level.kind === "hospital",
    rule: level.rule,
    approveText: level.approve ?? "Approve this plan",
    guide,
    task,
    papers: world.papers(plan, current),
    say: samePlan(current, startOf(plan)) ? plan.say : world.say(plan, current),
    items: items.map(({ id: itemId, shape, colour, label, size }) => ({ id: itemId, shape, colour, label, size })),
    current: world.publicState ? world.publicState(plan, current) : current,
    dropLabel,
    reasons: level.reasons ?? getLevel(1).reasons,
  };
}
