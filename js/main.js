import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createOffice } from "./office.js";
import { createCharacter } from "./characters.js";
import { createHud } from "./hud.js";
import { pollStatus } from "./status.js";
import { loadStatusUrl } from "./settings.js";
import {
  applyFrame,
  applyProjection,
  officeProjectionFor,
  solveOfficeFrame,
  solveInteriorFocus,
  fitRoomDistance,
} from "./camera.js";
import { ROOM, readSceneHour } from "./office.js";
import { createLife } from "./life.js";
import { createWalker, createWalkControls } from "./walk.js";
import { groundHeight } from "./upstairs.js";

/**
 * Bootstrap: renderer, orbit controls, desk assignment, and the status poll.
 *
 * Desks fill from the front row (the seats nearest the +Z camera) outward
 * from the middle, so occupied chairs stay next to each other. The camera
 * frames that cluster until the user orbits, zooms, or pans. Recenter turns
 * the automatic framing back on.
 */

const canvas = document.querySelector("#view");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 420);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minPolarAngle = 0.08;
controls.maxPolarAngle = 1.78;
controls.minDistance = 2.4;
controls.maxDistance = 96;
controls.screenSpacePanning = false;
controls.zoomSpeed = 0.85;
controls.rotateSpeed = 0.75;
controls.touches.ONE = THREE.TOUCH.ROTATE;
controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;

const slots = createOffice(scene);
const life = createLife(slots);
window.__botOfficeLife = life; // debug hook for headless checks
window.__botOfficeCamera = { camera, controls };
const audience = new THREE.Vector3();

// Front row first (largest Z, nearest the home camera), each row packed
// from its middle seat outward so new bots sit beside the ones already there.
const seatOrder = orderSeats(slots);
const occupied = new Array(slots.length).fill(null);
const byId = new Map();

let autoFrame = true;
let walkMode = false;
let viewFloor = 1;
const walker = createWalker(scene, slots.colliders);
const walkControls = createWalkControls();
let cameraTween = null;
let expandedCover = 0.38;

function orderSeats(deskSlots) {
  const rows = new Map();
  deskSlots.forEach((slot, index) => {
    const key = Math.round(slot.position.z * 2) / 2;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push({ index, x: slot.position.x });
  });
  const keys = [...rows.keys()].sort((a, b) => b - a);
  const order = [];
  for (const key of keys) {
    const row = rows.get(key).slice().sort((a, b) => a.x - b.x);
    const mid = (row.length - 1) >> 1;
    order.push(row[mid].index);
    for (let step = 1; step < row.length; step++) {
      if (mid - step >= 0) order.push(row[mid - step].index);
      if (mid + step < row.length) order.push(row[mid + step].index);
    }
  }
  return order;
}

function artSeat() {
  return slots.findIndex((slot) => slot.art);
}

function regularSeats() {
  return seatOrder.filter((index) => !slots[index].art);
}

function nextFree(bot) {
  if (bot && bot.id === "artist") {
    const art = artSeat();
    if (art >= 0 && occupied[art] == null) return art;
    return -1;
  }
  for (const index of regularSeats()) {
    if (occupied[index] == null) return index;
  }
  return -1;
}

function hasGap() {
  let seenEmpty = false;
  for (const index of regularSeats()) {
    if (occupied[index] == null) seenEmpty = true;
    else if (seenEmpty) return true;
  }
  const art = artSeat();
  if (art < 0) return false;
  const artist = byId.get("artist");
  if (occupied[art] && occupied[art] !== artist) return true;
  if (artist && occupied[art] !== artist) return true;
  return false;
}

function packedPositions(count) {
  const pts = [];
  const n = Math.min(Math.max(count, 0), seatOrder.length);
  for (let i = 0; i < n; i++) pts.push(slots[seatOrder[i]].position);
  if (pts.length === 0 && seatOrder.length) pts.push(slots[seatOrder[0]].position);
  return pts;
}

function currentPositions() {
  const pts = [];
  for (let i = 0; i < occupied.length; i++) {
    if (occupied[i]) pts.push(slots[i].position);
  }
  if (pts.length === 0) return packedPositions(2);
  return pts;
}

function viewportOpts() {
  const width = window.innerWidth;
  const height = Math.max(window.innerHeight, 1);
  let sheetCover = 0;
  // Match the bottom-sheet breakpoint in css/style.css.
  if (width <= 720) {
    const hudEl = document.getElementById("hud");
    if (hudEl && !hudEl.classList.contains("collapsed") && hudEl.querySelector(".bot")) {
      const rect = hudEl.getBoundingClientRect();
      if (rect.height > 80) expandedCover = Math.min(0.62, rect.height / height);
    }
    sheetCover = expandedCover;
  }
  return { width, height, sheetCover };
}

// v1.2: the default / Recenter view frames the whole contained office.
function frameTo(_positions) {
  const solution = solveOfficeFrame(viewportOpts(), null, viewFloor);
  applyFrame(camera, controls, solution);
  audience.copy(camera.position);
  updateZoomLimit();
}

function updateZoomLimit() {
  const fit = fitRoomDistance(viewportOpts());
  controls.maxDistance = Math.max(controls.minDistance + 0.6, fit);
}

function clampAxis(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// Free camera: keep the target over the neighborhood and the camera above
// the ground, without locking zoom inside the office.
function clampTarget() {
  const t = controls.target;
  t.x = clampAxis(t.x, -48, 48);
  t.z = clampAxis(t.z, -48, 48);
  t.y = clampAxis(t.y, 0.2, 48);
  camera.position.y = Math.max(0.55, camera.position.y);
}

function cameraInsideOffice() {
  const p = camera.position;
  return p.x > ROOM.minX - 0.4 && p.x < ROOM.maxX + 0.4
    && p.z > ROOM.minZ - 0.4 && p.z < ROOM.maxZ + 0.4
    && p.y < ROOM.wallH + 1.4;
}

function updateCutaway() {
  const austinY = walkMode ? walker.position.y : 0;
  if (walkMode && austinY > 2.2) viewFloor = 2;
  else if (walkMode) viewFloor = 1;
  slots.setView?.({ floor: viewFloor, walk: walkMode, austinY });
  hud?.setFloor(viewFloor);
  for (const character of occupied) {
    if (!character) continue;
    const upstairsBot = character.root.position.y > 2.2;
    character.root.visible = walkMode || viewFloor === 2 || !upstairsBot;
  }
}

function setFloor(floor) {
  if (walkMode) setWalkMode(false);
  viewFloor = floor === 2 ? 2 : 1;
  autoFrame = true;
  focus = null;
  cameraTween = null;
  frameTo(currentPositions());
  updateCutaway();
}

function beginTween(solution, duration = 0.9) {
  cameraTween = {
    start: performance.now(),
    duration: duration * 1000,
    fromPos: camera.position.clone(),
    toPos: solution.position.clone(),
    fromTarget: controls.target.clone(),
    toTarget: solution.target.clone(),
    fov: solution.fov,
  };
  applyProjection(camera, solution);
}

function stepTween() {
  if (!cameraTween) return;
  const u = Math.min(1, (performance.now() - cameraTween.start) / cameraTween.duration);
  const k = u * u * (3 - 2 * u);
  camera.position.lerpVectors(cameraTween.fromPos, cameraTween.toPos, k);
  controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, k);
  if (u >= 1) cameraTween = null;
}

function resize() {
  const w = window.innerWidth;
  const h = Math.max(window.innerHeight, 1);
  camera.aspect = w / h;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  if (autoFrame && !walkMode) frameTo(currentPositions());
  else if (!walkMode) applyProjection(camera, officeProjectionFor(viewportOpts()));
  updateZoomLimit();
}

function spawn(bot) {
  if (byId.has(bot.id)) return;
  const index = nextFree(bot);
  if (index < 0) {
    byId.set(bot.id, null);
    return;
  }
  const character = createCharacter(bot, slots[index], audience);
  scene.add(character.root);
  occupied[index] = character;
  byId.set(bot.id, character);
  life.add(bot.id, character, slots[index], index, bot.state, index);
}

function refresh(bot) {
  const character = byId.get(bot.id);
  if (character) character.apply(bot);
  life.setState(bot.id, bot.state);
}

function despawn(id) {
  if (!byId.has(id)) return;
  const character = byId.get(id);
  byId.delete(id);
  if (!character) return;
  life.remove(id);
  const index = occupied.indexOf(character);
  if (index >= 0) occupied[index] = null;
  scene.remove(character.root);
  character.dispose();
  if (focus && focus.id === id) focus = null;
}

/**
 * Pull seated bots back into a contiguous front-row block. characters.js
 * binds a bot to its slot at creation and has no move API, so a bot that
 * is on the wrong chair is disposed and created again on the free seat.
 */
function compact(bots) {
  const artist = bots.find((bot) => bot.id === "artist") || null;
  const others = bots.filter((bot) => bot.id !== "artist");
  const regular = regularSeats();
  const seated = others.slice(0, regular.length);
  const want = new Map();
  seated.forEach((bot, i) => want.set(bot.id, regular[i]));
  const art = artSeat();
  if (artist && art >= 0) want.set(artist.id, art);

  for (const [id, character] of [...byId.entries()]) {
    const slot = want.get(id);
    if (slot == null) {
      despawn(id);
      continue;
    }
    const index = character ? occupied.indexOf(character) : -1;
    if (index !== slot) despawn(id);
  }
  const roster = artist ? seated.concat([artist]) : seated;
  for (const bot of roster) {
    if (!byId.has(bot.id)) spawn(bot);
    else refresh(bot);
  }
  for (const bot of others.slice(regular.length)) {
    if (byId.get(bot.id)) despawn(bot.id);
    if (!byId.has(bot.id)) byId.set(bot.id, null);
  }
  for (const bot of roster) life.setState(bot.id, bot.state);
}

const focusPoint = new THREE.Vector3();
let focus = null;

function focusBot(id) {
  const character = byId.get(id);
  if (!character) return;
  if (walkMode) setWalkMode(false);
  autoFrame = false;
  focus = null;
  cameraTween = null;
  const index = occupied.indexOf(character);
  const anchor = index >= 0 ? slots[index].position.clone() : focusPoint;
  character.focusPoint(anchor);
  if (character.root.position.y > 2.2) {
    viewFloor = 2;
    anchor.y = character.root.position.y + 0.7;
  } else {
    viewFloor = 1;
    anchor.y = Math.max(0.6, anchor.y - 0.5);
  }
  const fromOffset = camera.position.clone().sub(controls.target);
  const direction = fromOffset.lengthSq() > 0.25 ? fromOffset : null;
  const solution = solveInteriorFocus(anchor, viewportOpts(), direction);
  applyProjection(camera, officeProjectionFor(viewportOpts()));
  focus = {
    id,
    u: 0,
    fromTarget: controls.target.clone(),
    toTarget: solution.target.clone(),
    fromOffset,
    toOffset: solution.position.clone().sub(solution.target),
  };
}

function setWalkMode(on) {
  walkMode = on;
  autoFrame = false;
  focus = null;
  cameraTween = null;
  walker.setActive(on);
  walkControls.setVisible(on);
  walkControls.resetLook();
  controls.enabled = !on;
  slots.setDoors?.(false);
  slots.setDoorLeavesVisible?.(true);
  hud.setWalk(on);
  if (!on) {
    autoFrame = true;
    frameTo(currentPositions());
  } else {
    camera.fov = window.innerWidth <= 720 ? 68 : 58;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  updateZoomLimit();
}

function toggleWalk() {
  setWalkMode(!walkMode);
}

function recenter() {
  if (walkMode) {
    setWalkMode(false);
    return;
  }
  autoFrame = true;
  focus = null;
  cameraTween = null;
  frameTo(currentPositions());
}

controls.addEventListener("start", () => {
  autoFrame = false;
  focus = null;
  cameraTween = null;
});

function stepFocus(dt) {
  if (!focus) return;
  focus.u = Math.min(1, focus.u + dt / 0.75);
  const k = focus.u * focus.u * (3 - 2 * focus.u);
  const nextTarget = focus.fromTarget.clone().lerp(focus.toTarget, k);
  const offset = focus.fromOffset.clone().lerp(focus.toOffset, k);
  controls.target.copy(nextTarget);
  camera.position.copy(nextTarget).add(offset);
  if (focus.u >= 1) focus = null;
}

let subscription;
const hud = createHud({
  onFocus: focusBot,
  onRecenter: recenter,
  onWalk: toggleWalk,
  onFloor: setFloor,
  onStatusUrlChange() {
    subscription?.refresh();
  },
});

function onStatus(bots, diff, meta) {
  for (const bot of diff.removed) despawn(bot.id);
  const gap = hasGap();
  hud.setBots(bots);
  hud.setSource(meta);
  const rosterChanged = diff.added.length > 0 || diff.removed.length > 0;
  if (autoFrame && rosterChanged) {
    const n = Math.min(bots.length, seatOrder.length);
    frameTo(n > 0 ? packedPositions(n) : currentPositions());
  }
  if (gap) compact(bots);
  else {
    for (const bot of diff.added) spawn(bot);
    for (const bot of diff.updated) refresh(bot);
  }
}

let gotStatus = false;
subscription = pollStatus((bots, diff, meta) => {
  onStatus(bots, diff, meta);
  if (!gotStatus) {
    gotStatus = true;
    life.finishInitial();
  }
}, loadStatusUrl);
// If the first status payload is slow, still place bots after a short grace period.
window.setTimeout(() => {
  gotStatus = true;
  life.finishInitial();
}, 8000);

resize();
updateCutaway();
window.addEventListener("resize", resize);

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const rawDt = Math.min(clock.getDelta(), 0.25);
  const dt = Math.min(rawDt, 0.05);
  const time = clock.elapsedTime;
  slots.tick?.(time);
  life.update(dt);
  if (walkMode) {
    const input = walkControls.sample();
    walker.update(rawDt, input);
    slots.setDoors?.(walker.nearDoor());
    slots.setDoorLeavesVisible?.(!walker.nearDoor());
    walker.followCamera(camera, controls, input);
  }
  for (const character of occupied) {
    if (character) character.tick(time, dt);
  }
  stepFocus(dt);
  controls.update();
  if (walkMode) walker.followCamera(camera, controls, walkControls.sample());
  stepTween();
  // Residual orbit damping must not drag the default / Recenter view off
  // the overhead office frame after the user taps Recenter.
  if (autoFrame && !focus && !walkMode && !cameraTween) frameTo(currentPositions());
  if (!cameraTween && !walkMode) clampTarget();
  updateCutaway();
  renderer.render(scene, camera);
}

window.__botOfficeCamera.walkMode = () => walkMode;
window.__botOfficeCamera.austin = () => ({ x: walker.position.x, y: walker.position.y, z: walker.position.z, inside: walker.insideOffice() });
window.__botOfficeCamera.placeAustin = (x, z, yHint = 0) => {
  if (!walkMode) setWalkMode(true);
  walker.position.x = x;
  walker.position.z = z;
  walker.position.y = groundHeight(x, z, yHint);
};
window.__botOfficeCamera.floor = () => viewFloor;
window.__botOfficeCamera.setFloor = (floor) => setFloor(floor);
window.__botOfficeCamera.sky = () => {
  const sun = scene.getObjectByName("skySun");
  const moon = scene.getObjectByName("skyMoon");
  return {
    hour: readSceneHour(),
    sun: sun ? { x: sun.position.x, y: sun.position.y, z: sun.position.z, visible: sun.visible } : null,
    moon: moon ? { x: moon.position.x, y: moon.position.y, z: moon.position.z, visible: moon.visible } : null,
  };
};
window.__botOfficeCamera.pose = (px, py, pz, tx, ty, tz) => {
  autoFrame = false;
  if (walkMode) setWalkMode(false);
  focus = null;
  cameraTween = null;
  camera.position.set(px, py, pz);
  controls.target.set(tx, ty, tz);
  controls.update();
  if (!walkMode) viewFloor = ty > 3.2 || py > 9.2 ? 2 : 1;
  updateCutaway();
};

requestAnimationFrame(animate);
