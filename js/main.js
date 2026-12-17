import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createOffice } from "./office.js";
import { createCharacter } from "./characters.js";
import { createHud } from "./hud.js";
import { pollStatus } from "./status.js";

/**
 * Bootstrap: renderer, home camera, orbit controls, and the status poll.
 *
 * The home camera sits in the +X / +Y / +Z octant looking at the floor.
 * Distance grows as the aspect gets narrower so the occupied desks stay
 * inside a 1280×800 frame and a 390×844 frame. Characters copy that
 * camera position once (as `audience`) and turn their faces toward it.
 */

const HOME_TARGET = new THREE.Vector3(0.1, 0.9, -0.15);
const HOME_DIR = new THREE.Vector3(0.82, 0.92, 1.02).normalize();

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
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minPolarAngle = 0.28;
// Stay above the horizon so the camera cannot swing through the floor.
controls.maxPolarAngle = Math.PI / 2 - 0.08;
controls.minDistance = 3.5;
controls.maxDistance = 48;
controls.screenSpacePanning = false;
controls.zoomSpeed = 0.85;
controls.rotateSpeed = 0.75;
controls.touches.ONE = THREE.TOUCH.ROTATE;
controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;

const slots = createOffice(scene);
const audience = new THREE.Vector3();

/** World distance that fits the whole desk grid at this aspect. */
function frameDistance(aspect) {
  if (aspect >= 1.15) return 16.2;
  if (aspect >= 0.85) return 19;
  if (aspect >= 0.6) return 25;
  return 32.5;
}

function frameCamera() {
  const aspect = camera.aspect || 1;
  camera.fov = aspect < 0.75 ? 48 : 42;
  camera.updateProjectionMatrix();
  const dist = frameDistance(aspect);
  audience.copy(HOME_TARGET).addScaledVector(HOME_DIR, dist);
  camera.position.copy(audience);
  controls.target.copy(HOME_TARGET);
  controls.update();
}

function resize() {
  const w = window.innerWidth;
  const h = Math.max(window.innerHeight, 1);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
}

resize();
frameCamera();
window.addEventListener("resize", resize);

// Desk assignment is stable: existing ids keep their chair, new ids take
// the lowest free slot. Empty desks stay empty. Past 10 bots, the HUD
// still lists them but they have no chair.
const occupied = new Array(slots.length).fill(null);
const byId = new Map();

function nextFree() {
  return occupied.findIndex((entry) => entry == null);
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
}

function refresh(bot) {
  const character = byId.get(bot.id);
  if (character) character.apply(bot);
}

function despawn(id) {
  if (!byId.has(id)) return;
  const character = byId.get(id);
  byId.delete(id);
  if (!character) return;
  const index = occupied.indexOf(character);
  if (index >= 0) occupied[index] = null;
  scene.remove(character.root);
  character.dispose();
  if (focus && focus.id === id) focus = null;
}

const focusPoint = new THREE.Vector3();
let focus = null;

function focusBot(id) {
  const character = byId.get(id);
  if (!character) return;
  character.focusPoint(focusPoint);
  const fromOffset = camera.position.clone().sub(controls.target);
  const dist = camera.aspect < 0.75 ? 8.4 : 6.6;
  const toOffset = fromOffset.clone().normalize().multiplyScalar(dist);
  focus = {
    id,
    u: 0,
    fromTarget: controls.target.clone(),
    toTarget: focusPoint.clone(),
    fromOffset,
    toOffset,
  };
}

controls.addEventListener("start", () => {
  focus = null;
});

function stepFocus(dt) {
  if (!focus) return;
  focus.u = Math.min(1, focus.u + dt / 0.75);
  const k = focus.u * focus.u * (3 - 2 * focus.u);
  const target = focus.fromTarget.clone().lerp(focus.toTarget, k);
  const offset = focus.fromOffset.clone().lerp(focus.toOffset, k);
  controls.target.copy(target);
  camera.position.copy(target).add(offset);
  if (focus.u >= 1) focus = null;
}

const hud = createHud(focusBot);

pollStatus((bots, diff) => {
  for (const bot of diff.removed) despawn(bot.id);
  for (const bot of diff.added) spawn(bot);
  for (const bot of diff.updated) refresh(bot);
  hud.setBots(bots);
});

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  for (const character of occupied) {
    if (character) character.tick(time, dt);
  }
  stepFocus(dt);
  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
