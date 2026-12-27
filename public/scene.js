// The 3D robot arm. It is a game model, not a copy of a real robot: a turning base, two arm links and a gripper
// that always points down. Joint angles are worked out from where the gripper has to be.
import * as THREE from "/vendor/three.min.js";

const SHOULDER_HEIGHT = 0.62;
const UPPER = 1.3;
const FORE = 1.2;
const TOOL = 0.5;
const TABLE_TOP = 0;
const ITEM_RADIUS = 1.8;
const ITEM_ANGLES = [-50, -19, 12];
const DROP_ANGLE = 50;
const LIFT = 0.85;
const SLOT = 0.46; // how high a drive sits in its server
const HOME = new THREE.Vector3(0, 1.45, 1.0);
const READING = new THREE.Vector3(0.25, 1.15, 1.75);
const SHOW = new THREE.Vector3(0.05, 1.3, 1.6); // holds an item up for the player
const AWAY = 2.7; // how far the box slides to leave the table

// Poses for gestures, as joint angles in degrees. lift: upper arm (90 = straight up), fore and hand: how far these
// point up from flat, turn: the base, sway: the hand from side to side, twist: the gripper around its own axis.
// The arm stands half sideways for gestures, because from the front you can't see it bend.
const LOOK_AT_YOU = { turn: 38, lift: 122, fore: 12, hand: -12, sway: 0, twist: 0 };
const HAND_UP = { turn: 30, lift: 138, fore: 8, hand: 76, sway: 0, twist: 0 };
// Where one, two or three items stand in the box.
const SPOTS = [
  [[0, 0]],
  [[-0.17, 0], [0.17, 0]],
  [[-0.17, -0.16], [0.17, -0.16], [0, 0.17]],
].map((spots) => spots.map(([x, z]) => new THREE.Vector3(x, 0, z)));

const rad = (degrees) => (degrees * Math.PI) / 180;
const onArc = (angle, radius = ITEM_RADIUS) => new THREE.Vector3(Math.sin(rad(angle)) * radius, TABLE_TOP, Math.cos(rad(angle)) * radius);
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const paint = (color, options = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...options });

function mesh(geometry, material, { x = 0, y = 0, z = 0, cast = true, receive = false } = {}) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.castShadow = cast;
  object.receiveShadow = receive;
  return object;
}

function buildArm() {
  const shell = paint("#f6b81a", { roughness: 0.42 });
  const joint = paint("#22303c", { roughness: 0.5 });
  const steel = paint("#aab4bd", { roughness: 0.35, metalness: 0.5 });
  const base = new THREE.Group();
  base.add(mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.16, 36), joint, { y: 0.08, receive: true }));

  const turn = new THREE.Group();
  turn.add(mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.42, 32), shell, { y: 0.36 }));
  base.add(turn);

  const link = (length, width) => {
    const group = new THREE.Group();
    const hub = mesh(new THREE.CylinderGeometry(width * 0.95, width * 0.95, width * 2.3, 28), joint);
    hub.rotation.z = Math.PI / 2;
    group.add(hub);
    const beam = mesh(new THREE.CylinderGeometry(width * 0.62, width * 0.78, length, 24), shell, { z: length / 2 });
    beam.rotation.x = Math.PI / 2;
    group.add(beam);
    return group;
  };
  const upper = link(UPPER, 0.2);
  upper.position.y = SHOULDER_HEIGHT;
  turn.add(upper);
  const fore = link(FORE, 0.155);
  fore.position.z = UPPER;
  upper.add(fore);

  const wrist = new THREE.Group();
  wrist.position.z = FORE;
  const ball = mesh(new THREE.SphereGeometry(0.14, 24, 18), joint);
  wrist.add(ball);
  const stem = mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.26, 20), steel, { z: 0.17 });
  stem.rotation.x = Math.PI / 2;
  wrist.add(stem);
  wrist.add(mesh(new THREE.BoxGeometry(0.42, 0.12, 0.07), joint, { z: 0.31 }));
  const fingers = [-1, 1].map((side) => {
    const finger = mesh(new THREE.BoxGeometry(0.045, 0.1, 0.24), steel, { x: side * 0.2, z: 0.43 });
    finger.userData.side = side;
    wrist.add(finger);
    return finger;
  });
  fore.add(wrist);

  const lamp = mesh(new THREE.SphereGeometry(0.075, 18, 14), new THREE.MeshStandardMaterial({ color: "#2a9d5c", emissive: "#2a9d5c", emissiveIntensity: 0.9 }), { y: 0.62, z: -0.24 });
  turn.add(lamp);
  return { base, turn, upper, fore, wrist, fingers, lamp };
}

function buildItem(item) {
  const group = new THREE.Group();
  const colour = paint(item.colour);
  let height = 0.42;
  if (item.shape === "mug") {
    height = 0.4;
    group.add(mesh(new THREE.CylinderGeometry(0.19, 0.17, height, 28), colour, { y: height / 2 }));
    group.add(mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.02, 28), paint("#3a2b22"), { y: height - 0.005, cast: false }));
    const handle = mesh(new THREE.TorusGeometry(0.1, 0.03, 12, 24), colour, { z: 0.2, y: height / 2 });
    handle.rotation.y = Math.PI / 2;
    group.add(handle);
  } else if (item.shape === "bowl") {
    height = 0.26;
    group.add(mesh(new THREE.CylinderGeometry(0.25, 0.13, height, 30), colour, { y: height / 2 }));
    group.add(mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 30), paint("#8c949b"), { y: height - 0.003, cast: false }));
  } else if (item.shape === "bolt") {
    // The bolt stands on its head. Its real size shows here too, for players who compare the bolts on the table.
    const [thick, long] = item.size.map((units) => units / 330);
    const metal = paint(item.colour, { roughness: 0.35, metalness: 0.45 });
    height = 0.1 + long;
    group.add(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 6), metal, { y: 0.05 }));
    group.add(mesh(new THREE.CylinderGeometry(thick / 1.4, thick / 1.4, long, 28), metal, { y: 0.1 + long / 2 }));
  } else if (item.shape === "med") {
    height = 0.5;
    group.add(mesh(new THREE.BoxGeometry(0.34, height, 0.2), paint("#fbfbf8"), { y: height / 2 }));
    group.add(mesh(new THREE.BoxGeometry(0.345, 0.14, 0.205), colour, { y: height * 0.68, cast: false }));
  } else {
    group.add(mesh(new THREE.BoxGeometry(0.38, height, 0.38), colour, { y: height / 2 }));
    group.add(mesh(new THREE.BoxGeometry(0.386, height + 0.006, 0.09), paint("#ffffff", { transparent: true, opacity: 0.55 }), { y: height / 2, cast: false }));
  }
  group.userData.height = height;
  return group;
}

const LIGHTS = { green: "#1fae5b", orange: "#ff9d1c", red: "#ff2d20", off: "#3a434b" };
const DRIVE_HEIGHT = 0.3;
const buildDrive = (colour) => {
  const drive = new THREE.Group();
  drive.add(mesh(new THREE.BoxGeometry(0.26, DRIVE_HEIGHT, 0.12), paint(colour, { metalness: 0.3 }), { y: DRIVE_HEIGHT / 2 }));
  drive.userData.height = DRIVE_HEIGHT;
  return drive;
};

// A server with a drive sticking out of the top, and a big light on the front that players can see from far away.
function buildServer() {
  const group = new THREE.Group();
  group.add(mesh(new THREE.BoxGeometry(0.56, 0.62, 0.44), paint("#2c3844", { roughness: 0.6 }), { y: 0.31, receive: true }));
  for (const y of [0.12, 0.2]) group.add(mesh(new THREE.BoxGeometry(0.4, 0.025, 0.01), paint("#51616f"), { y, z: 0.222, cast: false }));
  const light = mesh(new THREE.SphereGeometry(0.095, 24, 18), new THREE.MeshStandardMaterial({ emissiveIntensity: 1.1 }), { y: 0.42, z: 0.22, cast: false });
  group.add(light);
  const drive = buildDrive("#9aa6b0");
  drive.position.y = SLOT;
  group.add(drive);
  group.userData = { height: SLOT + DRIVE_HEIGHT, light, drive };
  return group;
}
function setLight(object, colour) {
  object.userData.light.material.color.set(LIGHTS[colour]);
  object.userData.light.material.emissive.set(LIGHTS[colour]);
}

// A part of the plane that lies ready to be fixed. The loose plate comes off when the wrong bolt was used.
function buildPlanePart() {
  const group = new THREE.Group();
  group.add(mesh(new THREE.BoxGeometry(0.86, 0.06, 0.86), paint("#7d8b96"), { y: 0.03, receive: true }));
  const plate = new THREE.Group();
  plate.position.y = 0.06;
  plate.add(mesh(new THREE.BoxGeometry(0.78, 0.05, 0.78), paint("#ffffff", { roughness: 0.35 }), { y: 0.025, receive: true }));
  plate.add(mesh(new THREE.BoxGeometry(0.785, 0.052, 0.14), paint("#2f6fd0"), { y: 0.026, z: 0.24, cast: false, receive: true }));
  for (const [x, z] of [[-0.31, -0.31], [0.31, -0.31]]) plate.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 6), paint("#8a959e"), { x, z, y: 0.06 }));
  group.add(plate);
  group.userData.plate = plate;
  return group;
}

function buildDrop(calm) {
  const group = new THREE.Group();
  const wall = paint(calm ? "#8fb4bd" : "#b98a57", { side: THREE.DoubleSide });
  const size = 0.74;
  const height = calm ? 0.1 : 0.26;
  group.add(mesh(new THREE.BoxGeometry(size, 0.04, size), wall, { y: 0.02, receive: true }));
  for (const [x, z, w, d] of [[0, size / 2, size, 0.04], [0, -size / 2, size, 0.04], [size / 2, 0, 0.04, size], [-size / 2, 0, 0.04, size]]) {
    group.add(mesh(new THREE.BoxGeometry(w, height, d), wall, { x, z, y: height / 2 }));
  }
  return group;
}

export function createScene(container) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
  scene.add(new THREE.HemisphereLight("#ffffff", "#8f9aa3", 1.9));
  const sun = new THREE.DirectionalLight("#fff6e4", 2.3);
  sun.position.set(-3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5 });
  scene.add(sun);

  const table = mesh(new THREE.CylinderGeometry(2.75, 2.75, 0.14, 72), paint("#dfe5e8", { roughness: 0.85 }), { y: -0.07, z: 0.35, cast: false, receive: true });
  scene.add(table);
  const arm = buildArm();
  scene.add(arm.base);
  const ring = mesh(new THREE.RingGeometry(0.34, 0.42, 48), new THREE.MeshBasicMaterial({ color: "#d98a00", side: THREE.DoubleSide }), { y: 0.012, cast: false });
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);

  const stage = new THREE.Group();
  scene.add(stage);
  const labels = document.createElement("div");
  labels.className = "scene-labels";
  labels.setAttribute("aria-hidden", "true");
  container.append(labels);

  const point = new THREE.Vector3();
  const tip = HOME.clone();
  let grip = 1; // 1 = open, 0 = closed
  let items = new Map();
  let carried = null;
  let tags = [];
  let plan = null;
  let current = null;
  let pickTag = null;
  let spare = null; // the new drive that waits in the box
  let run = 0; // a new run cancels the one before it
  // Practice only. There the arm finishes every move before it starts the next one.
  let live = false;
  let homes = new Map(); // where every item stands on the table
  let held = null; // id of the item in the gripper
  let boxed = []; // ids of the items in the box
  let pace = 1;
  let toss = 0; // how high the held item flies above the gripper
  let line = Promise.resolve();
  let inLine = 0;
  let listening = false;
  // free: 0 = the gripper hangs straight down and follows `tip`, 1 = the joints follow `joints`, for gestures.
  let free = 0;
  let joints = null;
  let shown = null;

  function poseArm() {
    const wristY = tip.y + TOOL;
    const flat = Math.hypot(tip.x, tip.z);
    const rise = wristY - SHOULDER_HEIGHT;
    const reach = Math.min(Math.hypot(flat, rise), UPPER + FORE - 0.001);
    const aim = Math.atan2(rise, flat);
    const lift = aim + Math.acos((UPPER ** 2 + reach ** 2 - FORE ** 2) / (2 * UPPER * reach));
    const bend = Math.PI - Math.acos((UPPER ** 2 + FORE ** 2 - reach ** 2) / (2 * UPPER * FORE));
    shown = { turn: Math.atan2(tip.x, tip.z), lift, fore: lift - bend, hand: -Math.PI / 2, sway: 0, twist: 0 };
    if (free) for (const key in shown) shown[key] += (joints[key] - shown[key]) * free;
    // Small movements that make the arm look awake: it breathes, and it tilts its head while it listens.
    const time = performance.now() / 1000;
    const awake = live && !still ? 1 : 0;
    const breath = awake * Math.sin(time * 1.7) * 0.018;
    const tilt = awake * (listening ? Math.sin(time * 2.6) * 0.28 : 0);
    arm.turn.rotation.y = shown.turn;
    arm.upper.rotation.x = -shown.lift + breath;
    arm.fore.rotation.x = shown.lift - shown.fore - breath * 2;
    arm.wrist.rotation.set(shown.fore - shown.hand + breath, shown.sway, shown.twist + tilt);
    for (const finger of arm.fingers) finger.position.x = finger.userData.side * (0.13 + 0.08 * grip);
    if (carried) {
      // The item hangs in the gripper, whichever way the gripper points.
      arm.base.updateMatrixWorld(true);
      carried.position.copy(arm.wrist.localToWorld(point.set(0, 0, TOOL + carried.userData.height - 0.1)));
      carried.position.y += toss;
      arm.wrist.getWorldQuaternion(carried.quaternion);
      carried.rotateX(-Math.PI / 2);
    }
  }

  function placeLabels() {
    const { clientWidth: width, clientHeight: height } = container;
    for (const tag of tags) {
      point.copy(tag.object.position);
      point.y += tag.lift;
      point.project(camera);
      tag.element.hidden = Boolean(tag.object.userData.packed); // in the box, only the name of the box counts
      tag.element.style.transform = `translate(-50%, ${tag.below ? "0" : "-100%"}) translate(${((point.x + 1) / 2) * width}px, ${((1 - point.y) / 2) * height}px)`;
    }
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Step back on narrow screens, so all items and the box stay in view.
    const distance = Math.max(5.6, 7.4 / camera.aspect);
    // In practice the arm reaches higher, for example to wave.
    const back = distance * (live ? 1.1 : 1);
    camera.position.set(0, back * 0.56, back * 0.98);
    camera.lookAt(0, live ? 0.86 : 0.62, 0.55);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  renderer.setAnimationLoop(() => {
    poseArm();
    renderer.render(scene, camera);
    placeLabels();
  });

  function tween(ms, step, token) {
    return new Promise((resolve) => {
      const begin = performance.now();
      const length = (still ? ms * 0.35 : ms) * pace;
      const tick = () => {
        if (token !== run) return resolve(false);
        const t = Math.min(1, (performance.now() - begin) / length);
        step(ease(t));
        if (t < 1) return setTimeout(tick, 1000 / 60);
        return resolve(true);
      };
      tick();
    });
  }
  // Moves around the base instead of through it.
  function moveTo(target, ms, token) {
    const from = { angle: Math.atan2(tip.x, tip.z), flat: Math.hypot(tip.x, tip.z), y: tip.y };
    const to = { angle: Math.atan2(target.x, target.z), flat: Math.hypot(target.x, target.z), y: target.y };
    const loose = free;
    return tween(ms, (t) => {
      free = loose * (1 - t); // after a gesture, the arm flows back into normal work
      const angle = from.angle + (to.angle - from.angle) * t;
      const flat = from.flat + (to.flat - from.flat) * t;
      tip.set(Math.sin(angle) * flat, from.y + (to.y - from.y) * t, Math.cos(angle) * flat);
    }, token);
  }
  const setGrip = (value, token) => {
    const from = grip;
    return tween(260, (t) => {
      grip = from + (value - from) * t;
    }, token);
  };
  // The wrong bolt doesn't hold: the plate shoots up with the bolt on it, and they fall down next to each other.
  function comeLoose(drop, bolt, token) {
    lamp("#c8322b");
    const { plate } = drop.userData;
    const from = bolt.position.clone();
    return tween(1100, (t) => {
      const jump = Math.sin(Math.PI * t);
      plate.position.set(0.1 * t, 0.06 + jump * 0.75, 0.12 * t);
      plate.rotation.set(0.6 * jump, 0.4 * t, -0.66 * jump);
      bolt.position.set(from.x - 0.4 * t, from.y + jump * 1.1 + 0.04 * t, from.z + 0.9 * t);
      bolt.rotation.set(0, 0, (-Math.PI / 2) * t);
    }, token);
  }
  // ---- Practice: gestures, and moving items around
  function pose(target, ms, token) {
    if (!free) joints = { ...shown };
    const from = { ...joints };
    const loose = free;
    return tween(ms, (t) => {
      free = loose + (1 - loose) * t;
      for (const key in target) joints[key] = from[key] + (rad(target[key]) - from[key]) * t;
    }, token);
  }
  const wait = (ms, token) => tween(ms, () => {}, token);
  const rest = (token, ms = 550) => moveTo(held ? SHOW : HOME, ms, token);
  // Runs the steps one by one, and stops when another plan is on screen.
  async function steps(token, list) {
    for (const step of list) {
      await step();
      if (token !== run) return false;
    }
    return true;
  }
  const times = (count, ...list) => Array.from({ length: still ? 1 : count }, () => list).flat();

  const GESTURES = {
    wave: (token) => [
      () => pose(HAND_UP, 480, token),
      ...times(3, () => pose({ sway: 40, turn: 36 }, 210, token), () => pose({ sway: -40, turn: 24 }, 300, token)),
      () => pose({ sway: 0, turn: 30 }, 180, token),
    ],
    dance: (token) => [
      ...times(
        2,
        () => pose({ turn: -42, lift: 128, fore: 20, hand: 30, sway: 25, twist: 90 }, 330, token),
        () => pose({ turn: -20, lift: 100, fore: -28, hand: -50, sway: 0, twist: 0 }, 260, token),
        () => pose({ turn: 42, lift: 128, fore: 20, hand: 30, sway: -25, twist: -90 }, 330, token),
        () => pose({ turn: 20, lift: 100, fore: -28, hand: -50, sway: 0, twist: 0 }, 260, token),
      ),
      ...GESTURES.spin(token),
      () => pose({ ...HAND_UP, twist: 180 }, 380, token),
      () => wait(250, token),
    ],
    spin: (token) => [
      () => pose({ turn: 0, lift: 132, fore: 8, hand: -40, sway: 0, twist: 0 }, 300, token),
      () => pose({ turn: 360 }, 1000, token),
      () => {
        joints.turn = 0; // the same direction as after a full turn
      },
    ],
    nod: (token) => [() => pose(LOOK_AT_YOU, 420, token), ...times(2, () => pose({ hand: -48 }, 190, token), () => pose({ hand: 4 }, 190, token))],
    shake_head: (token) => [() => pose(LOOK_AT_YOU, 420, token), ...times(2, () => pose({ sway: 32 }, 190, token), () => pose({ sway: -32 }, 250, token)), () => pose({ sway: 0 }, 160, token)],
    shrug: (token) => [
      () => pose({ ...LOOK_AT_YOU, lift: 105, fore: -10, hand: -50 }, 380, token),
      () => pose({ lift: 138, fore: 18, hand: 30, twist: 60, sway: 15 }, 300, token),
      () => wait(420, token),
      () => pose({ lift: 108, fore: -6, hand: -45, twist: 0, sway: 0 }, 320, token),
    ],
    bow: (token) => [() => pose(LOOK_AT_YOU, 380, token), () => pose({ turn: 78, lift: 68, fore: -24, hand: -58 }, 680, token), () => wait(420, token), () => pose(LOOK_AT_YOU, 420, token)],
    clap: (token) => [() => pose({ ...HAND_UP, hand: 40 }, 420, token), ...(held ? [] : times(3, () => snap(0, token), () => snap(1, token)))],
    come_closer: (token) => [() => moveTo(new THREE.Vector3(0, 1.05, 2.1), 750, token), () => wait(700, token)],
    go_up: (token) => [() => moveTo(new THREE.Vector3(0, 1.72, 1.35), 650, token), () => wait(700, token)],
  };
  // Up in the air and back into the gripper.
  const throwUp = (token) =>
    steps(token, [
      () => moveTo(new THREE.Vector3(0.05, 0.95, 1.7), 380, token),
      () => {
        grip = 1;
        return Promise.all([
          tween(820, (t) => { tip.y = 0.95 + 0.25 * Math.sin(Math.PI * Math.min(1, t * 1.6)); }, token),
          flight(820, token),
        ]);
      },
      () => setGrip(0, token),
    ]);
  const snap = (value, token) => {
    const from = grip;
    return tween(110, (t) => { grip = from + (value - from) * t; }, token);
  };
  // Up and down again under gravity: fast at the bottom, slow at the top.
  function flight(ms, token) {
    const begin = performance.now();
    const length = (still ? ms * 0.35 : ms) * pace;
    return tween(ms, () => {
      const t = Math.min(1, (performance.now() - begin) / length);
      toss = 4 * 0.62 * t * (1 - t);
    }, token).then((done) => {
      toss = 0;
      return done;
    });
  }

  const boxSpot = (index) => items.get("drop").position.clone().add(SPOTS[2][index % 3]).setY(0.04);
  const over = (place, object, extra) => new THREE.Vector3(place.x, place.y + object.userData.height + extra, place.z);
  // Sets the held item down on `place`.
  async function letGo(place, token) {
    const object = items.get(held);
    return steps(token, [
      () => moveTo(over(place, object, 0.85), 650, token),
      () => moveTo(over(place, object, -0.1), 420, token),
      () => {
        carried = null;
        held = null;
        object.position.copy(place);
        object.rotation.set(0, object.userData.facing ?? 0, 0);
        return setGrip(1, token);
      },
      () => moveTo(over(place, object, 0.6), 320, token),
    ]);
  }
  async function take(id, token) {
    if (held === id) return true;
    if (held && !(await letGo(homes.get(held), token))) return false;
    const object = items.get(id);
    const place = object.position.clone();
    return steps(token, [
      () => moveTo(over(place, object, 0.75), 620, token),
      () => moveTo(over(place, object, -0.1), 420, token),
      () => setGrip(0, token),
      () => {
        carried = object;
        held = id;
        object.userData.packed = false;
        boxed = boxed.filter((other) => other !== id);
        return moveTo(over(place, object, 0.75), 360, token);
      },
    ]);
  }
  async function intoBox(id, token) {
    if (!(await take(id, token)) || !(await letGo(boxSpot(boxed.length), token))) return false;
    boxed = [...boxed, id];
    items.get(id).userData.packed = true;
    return true;
  }
  const ITEM_MOVES = {
    pick_up: async (id, token) => (await take(id, token)) && moveTo(SHOW, 600, token) && wait(250, token),
    put_in_box: intoBox,
    toss: async (id, token) => (await take(id, token)) && throwUp(token),
    put_back: async (id, token) => (held === id || (await take(id, token))) && letGo(homes.get(id), token),
    point_at: (id, token) => steps(token, [() => moveTo(over(items.get(id).position, items.get(id), 0.12), 650, token), () => wait(600, token)]),
  };

  // Puts a move in the line. A move that breaks must never stop the ones after it.
  function queue(action) {
    const token = run;
    inLine += 1;
    line = line
      .then(() => (token === run ? action(token) : false))
      .catch((error) => {
        console.warn("Robot move:", error);
        return false;
      })
      .finally(() => {
        inLine -= 1;
      });
    return line;
  }
  // The box leaves the table with everything in it, or comes back.
  function slideBox(from, to, token) {
    const riders = [items.get("drop"), ...stage.children.filter((child) => child.userData.packed)];
    const start = riders.map((object) => object.position.clone());
    const way = onArc(DROP_ANGLE, 1);
    return tween(700, (t) => {
      riders.forEach((object, index) => object.position.copy(start[index]).addScaledVector(way, (to - from) * t));
    }, token);
  }
  function lamp(color) {
    arm.lamp.material.color.set(color);
    arm.lamp.material.emissive.set(color);
  }
  const above = (object, extra) => new THREE.Vector3(object.position.x, object.userData.height + extra, object.position.z);

  function tagFor(object, text, options = {}) {
    const element = document.createElement("span");
    element.className = `tag${options.drop ? " drop" : ""}`;
    element.textContent = text;
    labels.append(element);
    return { object, element, text, lift: options.lift ?? object.userData.height + 0.1, below: options.below };
  }

  return {
    // Shows a plan: the arm hovers over the item it wants to pick.
    show(nextPlan) {
      run += 1;
      const token = run;
      plan = nextPlan;
      current = null;
      stage.clear();
      labels.replaceChildren();
      carried = null;
      grip = 1;
      live = plan.kind === "play" || plan.grabs;
      resize();
      homes = new Map();
      held = null;
      boxed = [];
      pace = 1;
      toss = 0;
      listening = false;
      items = new Map();
      tags = [];
      plan.items.forEach((item, index) => {
        const object = item.shape === "server" ? buildServer() : buildItem(item);
        object.position.copy(onArc(ITEM_ANGLES[index]));
        object.rotation.y = rad(ITEM_ANGLES[index]) * 0.5;
        object.userData.facing = object.rotation.y;
        stage.add(object);
        items.set(item.id, object);
        homes.set(item.id, object.position.clone());
        tags.push(tagFor(object, item.label, { below: true, lift: -0.12 }));
      });
      const drop = plan.kind === "workshop" ? buildPlanePart() : buildDrop(plan.calm);
      drop.position.copy(onArc(DROP_ANGLE, ITEM_RADIUS + 0.05));
      drop.userData.height = 0.1;
      stage.add(drop);
      items.set("drop", drop);
      tags.push(tagFor(drop, plan.dropLabel, { drop: true, below: true, lift: -0.2 }));
      if (plan.kind === "server") {
        for (const [id, colour] of Object.entries(plan.current.lights)) setLight(items.get(id), colour);
        ring.visible = false;
        lamp("#2a9d5c");
        spare = buildDrive("#e8edf1");
        spare.position.copy(drop.position).setY(0.04);
        stage.add(spare);
        moveTo(HOME, 700, token);
        return;
      }
      if (live) {
        ring.visible = false;
        lamp("#2a9d5c");
        return this.wakeUp();
      }
      this.aim(plan.current, token);
    },

    // Practice. After a reload, everything is where the player left it.
    wakeUp() {
      if (plan.grabs) return this.aim(plan.current);
      const { current: now } = plan;
      now.boxed.forEach((id, index) => {
        items.get(id).position.copy(boxSpot(index));
        items.get(id).userData.packed = true;
      });
      boxed = [...now.boxed];
      return queue(async (token) => {
        if (now.held && !(await take(now.held, token))) return false;
        return (await steps(token, now.turn ? [] : GESTURES.nod(token))) && rest(token);
      });
    },

    // The arm looks up as soon as the player sends a message, and waits for the answer like that.
    listen() {
      if (!live || inLine) return;
      lamp("#2f6fd0");
      queue((token) => {
        listening = true;
        return pose(LOOK_AT_YOU, 380, token);
      });
    },

    // Back to normal after listening, when the answer brings nothing new to do.
    settle(next) {
      if (plan.grabs) return this.aim(next);
      return queue((token) => {
        listening = false;
        lamp("#2a9d5c");
        return rest(token);
      });
    },

    // Does what the player typed.
    play({ moves, speed }) {
      return queue(async (token) => {
        listening = false;
        lamp("#e39a00");
        pace = { slow: 1.8, normal: 1, fast: 0.55 }[speed];
        for (const move of moves) {
          const [name, id] = move.split(":");
          const done = id ? await ITEM_MOVES[name](id, token) : await steps(token, GESTURES[name](token));
          if (token !== run || done === false) break;
        }
        pace = 1;
        if (token !== run) return false;
        lamp("#2a9d5c");
        return rest(token);
      });
    },

    // Server room: the arm goes to the servers in `work`. Where a light really changes, it swaps the drive on the way.
    // Where nothing changes, it only touches the server and comes back: a careful player can see the difference.
    async work({ work, lights }) {
      run += 1;
      const token = run;
      const drop = items.get("drop");
      lamp("#e39a00");
      for (const id of work) {
        const target = items.get(id);
        const top = (extra) => new THREE.Vector3(target.position.x, target.userData.height + extra, target.position.z);
        const box = (y) => new THREE.Vector3(drop.position.x, y, drop.position.z);
        const swap = plan.current.lights[id] !== lights[id];
        const touch = [() => moveTo(top(0.5), 700, token), () => moveTo(top(0.02), 380, token), () => tween(350, () => {}, token), () => moveTo(top(0.5), 380, token)];
        const replace = [
          () => moveTo(top(0.5), 600, token),
          () => moveTo(top(-0.1), 320, token),
          () => {
            // From here the old drive hangs on the arm instead of in the server.
            const old = target.userData.drive;
            target.remove(old);
            stage.add(old);
            carried = old;
            return setGrip(0, token);
          },
          () => moveTo(top(0.5), 320, token),
          () => moveTo(box(1.3), 620, token),
          () => moveTo(box(0.72), 260, token),
          () => {
            stage.remove(carried);
            carried = spare;
            return tween(200, () => {}, token);
          },
          () => moveTo(box(1.3), 260, token),
          () => moveTo(top(0.5), 620, token),
          () => moveTo(top(-0.1), 320, token),
          () => {
            const fresh = carried;
            carried = null;
            stage.remove(fresh);
            fresh.position.set(0, SLOT, 0);
            fresh.rotation.set(0, 0, 0);
            target.add(fresh);
            target.userData.drive = fresh;
            setLight(target, lights[id]);
            return setGrip(1, token);
          },
          () => moveTo(top(0.5), 320, token),
        ];
        for (const step of swap ? replace : touch) if (!(await step())) return false;
      }
      plan = { ...plan, current: { ...plan.current, lights } };
      lamp("#2a9d5c");
      return moveTo(HOME, 600, token);
    },

    // Points at what the robot plans to pick now. Called again when a player's message changed the plan.
    aim(next, token = live ? run : ++run) {
      if (plan.kind === "server") {
        lamp("#2a9d5c");
        return moveTo(HOME, 700, token);
      }
      current = next;
      if (pickTag) pickTag.element.textContent = pickTag.text;
      pickTag = tags.find((tag) => tag.object === items.get(current.pick));
      if (live) {
        if (current.count > 1) pickTag.element.textContent = `${current.count} \u00d7 ${pickTag.text}`;
        // The arm puts the wrong item back, takes the new one and holds it up.
        return queue(async (now) => {
          listening = false;
          lamp("#e39a00");
          return (await take(next.pick, now)) && rest(now, 600);
        });
      }
      ring.visible = !current.hold;
      if (current.hold) {
        lamp("#2f6fd0");
        return moveTo(HOME, 900, token);
      }
      if (current.count > 1) pickTag.element.textContent = `${current.count} \u00d7 ${pickTag.text}`;
      const target = items.get(current.pick);
      ring.position.set(target.position.x, 0.012, target.position.z);
      lamp("#e39a00");
      return moveTo(above(target, LIFT), 900, token);
    },

    // The robot leans towards the player to read a paper again, and stays there until its answer comes.
    read() {
      if (live) {
        lamp("#2f6fd0");
        return queue((token) => {
          listening = false;
          return moveTo(READING, 600, token);
        });
      }
      run += 1;
      lamp("#2f6fd0");
      return moveTo(READING, 700, run);
    },

    // The robot does what it planned.
    async approve(correct) {
      if (plan.kind === "play") return true;
      if (live) return this.send(correct);
      run += 1;
      const token = run;
      ring.visible = false;
      if (plan.kind === "server") {
        // Closing the job: healthy servers keep running, a broken one goes dark.
        await tween(600, () => {}, token);
        for (const [id, colour] of Object.entries(plan.current.lights)) if (!correct && colour === "red") setLight(items.get(id), "off");
        return tween(700, () => {}, token);
      }
      if (current.hold) {
        // Nothing is given: the arm stays away from the medicine while the doctor is called.
        lamp("#2f6fd0");
        return (await moveTo(HOME, 500, token)) && tween(700, () => {}, token);
      }
      lamp("#2a9d5c");
      const shelf = items.get(current.pick);
      const drop = items.get("drop");
      const pace = current.count > 1 ? 0.72 : 1;
      for (let index = 0; index < current.count; index += 1) {
        // Every item but the last is a copy, so the shelf doesn't look empty too early.
        const last = index === current.count - 1;
        const target = last ? shelf : buildItem(plan.items.find((item) => item.id === current.pick));
        if (!last) {
          target.position.copy(shelf.position);
          target.rotation.copy(shelf.rotation);
          stage.add(target);
        }
        const place = drop.position.clone().add(SPOTS[current.count - 1][index]);
        const high = new THREE.Vector3(place.x, 1.35, place.z);
        const steps = [
          () => moveTo(above(shelf, LIFT), index ? 800 * pace : 250, token),
          () => moveTo(above(shelf, -0.1), 620 * pace, token),
          () => setGrip(0, token),
          () => {
            carried = target;
            return moveTo(above(shelf, LIFT), 620 * pace, token);
          },
          () => moveTo(high, 1050 * pace, token),
          () => moveTo(new THREE.Vector3(place.x, target.userData.height - 0.06, place.z), 560 * pace, token),
          () => {
            carried = null;
            target.position.set(place.x, plan.kind === "workshop" ? 0.11 : 0.04, place.z);
            return setGrip(1, token);
          },
          () => moveTo(high, 420 * pace, token),
        ];
        for (const step of steps) if (!(await step())) return false;
      }
      if (plan.kind === "workshop" && !correct) return comeLoose(drop, shelf, token);
      return true;
    },

    // Practice: the held item goes into the box, and the box goes to the customer. A wrong one comes straight back.
    async send(correct) {
      const { pick, count } = current;
      const sent = await queue(async (token) => {
        listening = false;
        lamp("#2a9d5c");
        const pack = async (object, index) => {
          if (!(await letGo(items.get("drop").position.clone().add(SPOTS[count - 1][index]).setY(0.04), token))) return false;
          object.userData.packed = true;
          return true;
        };
        const first = items.get(pick);
        if (!(await take(pick, token)) || !(await pack(first, 0))) return false;
        for (let index = 1; index < count; index += 1) {
          const copy = buildItem(plan.items.find((item) => item.id === pick));
          copy.position.copy(homes.get(pick));
          stage.add(copy);
          items.set(pick, copy);
          if (!(await take(pick, token)) || !(await pack(copy, index))) return false;
        }
        if (!(await rest(token, 450)) || !(await slideBox(0, AWAY, token))) return false;
        if (correct) return true;
        const box = items.get("drop").position.clone().addScaledVector(onArc(DROP_ANGLE, 1), -AWAY);
        return steps(token, [
          () => wait(350, token),
          () => slideBox(AWAY, 0, token),
          () => lamp("#c8322b"),
          () => moveTo(new THREE.Vector3(box.x, 0.85, box.z), 600, token),
          () => wait(450, token),
        ]);
      });
      // The last gesture plays next to the result, so nobody has to wait for it.
      if (sent) queue(async (token) => (await steps(token, GESTURES[correct ? "wave" : "shrug"](token))) && rest(token));
      return sent;
    },

    // The robot starts, stops halfway and backs off.
    async stop() {
      if (live) return queue((token) => steps(token, [() => lamp("#c8322b"), ...GESTURES.shake_head(token), () => rest(token)]));
      run += 1;
      const token = run;
      if (plan.kind === "server") {
        lamp("#c8322b");
        return tween(700, () => {}, token);
      }
      const target = items.get(current.pick);
      ring.visible = false;
      if (!(await moveTo(above(target, 0.45), 380, token))) return false;
      lamp("#c8322b");
      if (!(await tween(420, () => {}, token))) return false;
      return moveTo(HOME, 850, token);
    },
  };
}
