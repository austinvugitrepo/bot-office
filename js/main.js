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
  solveStreetFrame,
  solveInteriorFocus,
  fitRoomDistance,
} from "./camera.js";
import { ROOM } from "./office.js";
import { createLife } from "./life.js";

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
controls.maxPolarAngle = 1.42;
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
let streetView = false;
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

function nextFree() {
  for (const index of seatOrder) {
    if (occupied[index] == null) return index;
  }
  return -1;
}

function hasGap() {
  let seenEmpty = false;
  for (const index of seatOrder) {
    if (occupied[index] == null) seenEmpty = true;
    else if (seenEmpty) return true;
  }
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
  const solution = solveOfficeFrame(viewportOpts());
  applyFrame(camera, controls, solution);
  audience.copy(camera.position);
  updateZoomLimit();
}

function updateZoomLimit() {
  const fit = streetView ? 22 : fitRoomDistance(viewportOpts());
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
  t.y = streetView ? clampAxis(t.y, 1.2, 3.8) : clampAxis(t.y, 0.2, 8);
  camera.position.y = streetView
    ? clampAxis(camera.position.y, 1.45, 2.05)
    : Math.max(0.55, camera.position.y);
}

function cameraInsideOffice() {
  const p = camera.position;
  return p.x > ROOM.minX - 0.4 && p.x < ROOM.maxX + 0.4
    && p.z > ROOM.minZ - 0.4 && p.z < ROOM.maxZ + 0.4
    && p.y < ROOM.wallH + 1.4;
}

function updateCutaway() {
  if (!slots.setCutaway) return;
  if (streetView) {
    slots.setCutaway(false);
    return;
  }
  const dist = camera.position.distanceTo(controls.target);
  const closeOverhead = camera.position.y > 5.5 && dist < 28
    && Math.hypot(controls.target.x, controls.target.z) < 16;
  slots.setCutaway(cameraInsideOffice() || closeOverhead);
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
  if (autoFrame && !streetView) frameTo(currentPositions());
  else if (streetView && !cameraTween) applyProjection(camera, solveStreetFrame(viewportOpts()));
  else applyProjection(camera, officeProjectionFor(viewportOpts()));
  updateZoomLimit();
}

function spawn(bot) {
  if (byId.has(bot.id)) return;
  const index = nextFree();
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
  const seated = bots.slice(0, seatOrder.length);
  const want = new Map();
  seated.forEach((bot, i) => want.set(bot.id, seatOrder[i]));

  for (const [id, character] of [...byId.entries()]) {
    const slot = want.get(id);
    if (slot == null) {
      despawn(id);
      continue;
    }
    const index = character ? occupied.indexOf(character) : -1;
    if (index !== slot) despawn(id);
  }
  for (const bot of seated) {
    if (!byId.has(bot.id)) spawn(bot);
    else refresh(bot);
  }
  for (const bot of bots.slice(seatOrder.length)) {
    if (byId.get(bot.id)) despawn(bot.id);
    if (!byId.has(bot.id)) byId.set(bot.id, null);
  }
  for (const bot of seated) life.setState(bot.id, bot.state);
}

const focusPoint = new THREE.Vector3();
let focus = null;

function focusBot(id) {
  const character = byId.get(id);
  if (!character) return;
  if (streetView) {
    streetView = false;
    applyStreetControls(false);
    hud.setStreetView(false);
  }
  autoFrame = false;
  focus = null;
  cameraTween = null;
  const index = occupied.indexOf(character);
  const anchor = index >= 0 ? slots[index].position : focusPoint;
  character.focusPoint(anchor);
  anchor.y = Math.max(0.6, anchor.y - 0.5);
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

function applyStreetControls(on) {
  if (on) {
    controls.minPolarAngle = 1.22;
    controls.maxPolarAngle = 1.82;
    controls.minDistance = 4.5;
    controls.maxDistance = 22;
  } else {
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = 1.42;
    controls.minDistance = 2.4;
    controls.maxDistance = 96;
  }
}

function setStreetView(on) {
  streetView = on;
  autoFrame = false;
  focus = null;
  applyStreetControls(on);
  const solution = on ? solveStreetFrame(viewportOpts()) : solveOfficeFrame(viewportOpts());
  beginTween(solution, 0.95);
  if (!on) autoFrame = true;
  hud.setStreetView(on);
  updateZoomLimit();
}

function toggleStreetView() {
  setStreetView(!streetView);
}

function recenter() {
  if (streetView) {
    setStreetView(false);
    return;
  }
  autoFrame = true;
  focus = null;
  cameraTween = null;
  applyStreetControls(false);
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
  onStreetView: toggleStreetView,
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
window.addEventListener("resize", resize);

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  slots.tick?.(time);
  life.update(dt);
  for (const character of occupied) {
    if (character) character.tick(time, dt);
  }
  stepFocus(dt);
  controls.update();
  stepTween();
  // Residual orbit damping must not drag the default / Recenter view off
  // the overhead office frame after the user taps Recenter.
  if (autoFrame && !focus && !streetView && !cameraTween) frameTo(currentPositions());
  if (!cameraTween) clampTarget();
  updateCutaway();
  renderer.render(scene, camera);
}

window.__botOfficeCamera.streetView = () => streetView;
window.__botOfficeCamera.pose = (px, py, pz, tx, ty, tz) => {
  autoFrame = false;
  streetView = false;
  focus = null;
  cameraTween = null;
  applyStreetControls(false);
  hud.setStreetView(false);
  camera.position.set(px, py, pz);
  controls.target.set(tx, ty, tz);
  controls.update();
  updateCutaway();
};

requestAnimationFrame(animate);
