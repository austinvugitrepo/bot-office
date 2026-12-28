import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readSceneHour } from "./office.js";

/**
 * Floating avatar bots. No bodies or limbs — each bot is a minimal 3D
 * reading of its picture, hovering above its chair and looking at its monitor.
 *
 * Frame (Y-up, right-handed). The model group is centered at the origin
 * and its local +Z is the front face (the eyes). The seat root keeps
 * `slot.rotation` (desk yaw; local -Z points straight at that desk's
 * monitor). The hover child yaws by π so model local +Z lies along slot
 * local -Z:
 *
 *   R_y(π) * (0, 0, 1) = (0, 0, -1)
 *
 * Gaze stays level (rotation.x = 0). `audience` remains on
 * `createCharacter` for callers, and is not used to aim the bot.
 *
 * Avatar images that 404 fall back to a hue taken from the bot id and are
 * retried every 15s until the file appears.
 */

const HOVER_Y = 1.18;
const HOVER_Z = -0.04;
const SHADOW_Y = 0.535;
const NAME_Y = 1.72;
const BUBBLE_Y = 2.92;
const GROK_MODEL_URL = "./assets/models/grok-chan.glb";
const GROK_HEIGHT = 1.58;
const GROK_NAME_Y = 1.98;
const GROK_BUBBLE_Y = 3.15;
const GROK_NODES = [
  "Torso", "Head", "Twintail_L", "Twintail_R",
  "Arm_L", "Arm_R", "Forearm_L", "Forearm_R", "Hand_L", "Hand_R",
  "Leg_L", "Leg_R", "Shin_L", "Shin_R",
  "Skirt", "Axe",
];
const AVATAR_RETRY_MS = 15000;

// Upright pill eyes, mirrored across x = 0 on the front (+Z) face.
const EYE_DIR_X = 0.28;
const EYE_DIR_Y = 0.16;
const EYE_DIR_Z = 0.94;
const EYE_PILL = {
  capsuleRadius: 0.044,
  capsuleLength: 0.095,
  widthScale: 0.92,
  depthScale: 0.28,
  tilt: 0,
};

const PUMPKIN_R = 0.35;
const PUMPKIN_LOBES = 8;
const PUMPKIN_AMP = 0.085;
const PUMPKIN_SY = 0.88;

function hueFromId(id) {
  let h = 2166136261;
  const s = String(id || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 360;
}

function fallbackColor(id) {
  return new THREE.Color().setHSL(hueFromId(id) / 360, 0.58, 0.48);
}

function initialsOf(name, id) {
  const parts = String(name || id || "?").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function canvasTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function roundRect(g, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + radius, y);
  g.arcTo(x + w, y, x + w, y + h, radius);
  g.arcTo(x + w, y + h, x, y + h, radius);
  g.arcTo(x, y + h, x, y, radius);
  g.arcTo(x, y, x + w, y, radius);
  g.closePath();
}

function fitText(g, text, maxWidth) {
  let t = text;
  if (g.measureText(t).width <= maxWidth) return t;
  while (t.length > 1 && g.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

function limitTask(task) {
  const clean = String(task || "").replace(/\s+/g, " ").trim();
  if (clean.length <= 72) return clean;
  return `${clean.slice(0, 71).trimEnd()}…`;
}

function measureWrap(text, font, maxWidth) {
  const g = document.createElement("canvas").getContext("2d");
  g.font = font;
  const words = limitTask(text).split(" ").filter(Boolean);
  const lines = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (g.measureText(next).width > maxWidth && cur) {
      lines.push(cur);
      cur = word;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length === 0) lines.push("");
  return lines.slice(0, 3);
}

function makeNameCanvas(name) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, 1024, 256);
  g.fillStyle = "rgba(14, 11, 9, 0.94)";
  roundRect(g, 20, 36, 984, 184, 92);
  g.fill();
  g.fillStyle = "#fffaf4";
  g.font = "bold 124px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(fitText(g, name || "", 900), 512, 132);
  return canvas;
}

function makeBubbleCanvas(task) {
  const font = "bold 84px sans-serif";
  const lines = measureWrap(task, font, 920);
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  const lineH = 104;
  const top = 64;
  const tail = 72;
  canvas.height = top + lines.length * lineH + tail;
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = "rgba(12, 10, 8, 0.94)";
  const bodyH = top + lines.length * lineH + 8;
  roundRect(g, 16, 12, canvas.width - 32, bodyH, 44);
  g.fill();
  g.beginPath();
  g.moveTo(canvas.width / 2 - 30, bodyH + 6);
  g.lineTo(canvas.width / 2 + 30, bodyH + 6);
  g.lineTo(canvas.width / 2, canvas.height - 8);
  g.closePath();
  g.fill();
  g.fillStyle = "#fffaf4";
  g.font = font;
  g.textAlign = "center";
  g.textBaseline = "middle";
  lines.forEach((line, i) => {
    g.fillText(line, canvas.width / 2, top + lineH * 0.45 + i * lineH);
  });
  return canvas;
}

const ACTIVITY_COLORS = {
  couch: "rgba(176, 96, 62, 0.95)",
  coffee: "rgba(128, 80, 44, 0.95)",
  cooler: "rgba(44, 112, 150, 0.95)",
  whiteboard: "rgba(52, 118, 110, 0.95)",
  bookcase: "rgba(112, 78, 140, 0.95)",
  lounge: "rgba(150, 112, 40, 0.95)",
  stroll: "rgba(70, 76, 86, 0.95)",
};

function makeActivityCanvas(text, kind) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 320;
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, 1024, 320);
  g.fillStyle = ACTIVITY_COLORS[kind] || ACTIVITY_COLORS.stroll;
  roundRect(g, 24, 48, 976, 224, 112);
  g.fill();
  g.strokeStyle = "rgba(255, 250, 244, 0.55)";
  g.lineWidth = 10;
  roundRect(g, 24, 48, 976, 224, 112);
  g.stroke();
  g.fillStyle = "#fffaf4";
  g.font = "bold 132px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(fitText(g, text || "", 880), 512, 164);
  return canvas;
}

function makeAwayCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 320;
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, 1024, 320);
  g.fillStyle = "rgba(28, 28, 32, 0.94)";
  roundRect(g, 24, 48, 976, 224, 112);
  g.fill();
  g.fillStyle = "#f4f1eb";
  g.font = "bold 148px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("away", 512, 164);
  return canvas;
}

function makeInitialsCanvas(id, name) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  const hue = hueFromId(id);
  g.fillStyle = `hsl(${hue} 46% 42%)`;
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = "#fffaf4";
  g.font = "bold 220px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(initialsOf(name, id), 256, 274);
  return canvas;
}

function makeBadgeCanvas(image) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  g.drawImage(image, 0, 0, 512, 512);
  g.strokeStyle = "rgba(255, 250, 244, 0.9)";
  g.lineWidth = 28;
  g.beginPath();
  g.arc(256, 256, 242, 0, Math.PI * 2);
  g.stroke();
  return canvas;
}

function makeShadowCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  const grd = g.createRadialGradient(128, 128, 8, 128, 128, 128);
  grd.addColorStop(0, "rgba(0, 0, 0, 0.55)");
  grd.addColorStop(0.45, "rgba(0, 0, 0, 0.28)");
  grd.addColorStop(1, "rgba(0, 0, 0, 0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  return canvas;
}

/**
 * Dominant non-transparent, non-white color. Buckets are 16 levels per
 * channel; the fullest bucket's average wins. Returns null when the
 * picture is empty or only white.
 */
function dominantColor(image) {
  const size = 48;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.drawImage(image, 0, 0, size, size);
  const data = g.getImageData(0, 0, size, size).data;
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 200) continue;
    const r = data[i];
    const gg = data[i + 1];
    const b = data[i + 2];
    if (r > 235 && gg > 235 && b > 235) continue;
    const key = ((r >> 4) << 8) | ((gg >> 4) << 4) | (b >> 4);
    let slot = buckets.get(key);
    if (!slot) {
      slot = { n: 0, r: 0, g: 0, b: 0 };
      buckets.set(key, slot);
    }
    slot.n += 1;
    slot.r += r;
    slot.g += gg;
    slot.b += b;
  }
  let best = null;
  for (const slot of buckets.values()) {
    if (!best || slot.n > best.n) best = slot;
  }
  if (!best) return null;
  // Sampled bytes are sRGB. setRGB without a color space would store them as linear.
  return new THREE.Color().setRGB(
    best.r / best.n / 255,
    best.g / best.n / 255,
    best.b / best.n / 255,
    THREE.SRGBColorSpace,
  );
}

function sprite(canvas, width) {
  const mat = new THREE.SpriteMaterial({
    map: canvasTexture(canvas),
    transparent: true,
    depthWrite: false,
  });
  const s = new THREE.Sprite(mat);
  const aspect = canvas.width / canvas.height;
  s.scale.set(width, width / aspect, 1);
  return s;
}

function replaceSpriteMap(spriteMesh, canvas, width) {
  const prev = spriteMesh.material.map;
  spriteMesh.material.map = canvasTexture(canvas);
  spriteMesh.material.needsUpdate = true;
  const aspect = canvas.width / canvas.height;
  spriteMesh.scale.set(width, width / aspect, 1);
  if (prev) prev.dispose();
}

/**
 * Radial pumpkin shell. `theta` is longitude around Y (0 at +Z);
 * `sinPhi` is 0 at the poles and 1 at the equator, so the ribs fade out
 * before they pinch the crown and the base.
 */
function pumpkinDisplace(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  const nx = x / len;
  const ny = y / len;
  const nz = z / len;
  const sinPhi = Math.hypot(nx, nz);
  const theta = Math.atan2(nx, nz);
  const lobe = Math.cos(PUMPKIN_LOBES * theta);
  const radial = PUMPKIN_R * (1 + PUMPKIN_AMP * lobe * sinPhi);
  return new THREE.Vector3(nx * radial, ny * radial * PUMPKIN_SY, nz * radial);
}

function pumpkinSurface(dir) {
  const n = dir.clone().normalize();
  const point = pumpkinDisplace(n.x, n.y, n.z);
  const axis = Math.abs(n.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const t1 = new THREE.Vector3().crossVectors(axis, n).normalize();
  const t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
  const eps = 0.06;
  const p1 = pumpkinDisplace(
    n.x + t1.x * eps,
    n.y + t1.y * eps,
    n.z + t1.z * eps,
  );
  const p2 = pumpkinDisplace(
    n.x + t2.x * eps,
    n.y + t2.y * eps,
    n.z + t2.z * eps,
  );
  const normal = new THREE.Vector3().subVectors(p1, point).cross(new THREE.Vector3().subVectors(p2, point));
  if (normal.lengthSq() < 1e-8) normal.copy(n);
  else if (normal.dot(n) < 0) normal.negate();
  normal.normalize();
  return { point, normal };
}

/**
 * Upright rounded pill eye in the tangent plane. Local +Y is the long
 * axis (vertical when `tilt` is 0), local +Z is the outward normal.
 * `tilt` rotates the long axis around that normal. `color` defaults to
 * white; Coder passes near-black. The material is pushed onto `materials`
 * so the away-ghost opacity dims the eyes with the body.
 */
function addEyePill(group, materials, {
  point,
  normal,
  capsuleRadius,
  capsuleLength,
  widthScale,
  depthScale,
  tilt = 0,
  gap = 0,
  color = 0xffffff,
}) {
  const geo = new THREE.CapsuleGeometry(capsuleRadius, capsuleLength, 8, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, pos.getX(i) * widthScale);
    pos.setZ(i, pos.getZ(i) * depthScale);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  materials.push(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;

  const n = normal.clone().normalize();
  const up = new THREE.Vector3(0, 1, 0);
  up.addScaledVector(n, -up.dot(n));
  if (up.lengthSq() < 1e-8) up.set(1, 0, 0);
  up.normalize();
  up.applyAxisAngle(n, tilt);
  const xAxis = new THREE.Vector3().crossVectors(up, n).normalize();
  const yAxis = new THREE.Vector3().crossVectors(n, xAxis).normalize();
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, n));

  const halfDepth = capsuleRadius * depthScale;
  mesh.position.copy(point).addScaledVector(n, gap + halfDepth);
  group.add(mesh);
  return mesh;
}

function frontEyeDirs() {
  return [
    new THREE.Vector3(-EYE_DIR_X, EYE_DIR_Y, EYE_DIR_Z),
    new THREE.Vector3(EYE_DIR_X, EYE_DIR_Y, EYE_DIR_Z),
  ];
}

function makeGrok() {
  const group = new THREE.Group();
  group.name = "avatar-grok";
  const materials = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x060606,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
  });
  materials.push(bodyMat);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.35, 36, 28), bodyMat);
  group.add(body);

  // Symmetrical white pills on the front face, centered on x = 0.
  for (const dir of frontEyeDirs()) {
    const normal = dir.clone().normalize();
    const point = normal.clone().multiplyScalar(0.35);
    addEyePill(group, materials, {
      point,
      normal,
      gap: 0.008,
      color: 0xffffff,
      ...EYE_PILL,
    });
  }

  return { group, materials, baseRadius: 0.35 };
}

function makeCoder() {
  const group = new THREE.Group();
  group.name = "avatar-coder";
  const materials = [];

  const geo = new THREE.SphereGeometry(PUMPKIN_R, 40, 30);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const p = pumpkinDisplace(pos.getX(i), pos.getY(i), pos.getZ(i));
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xff6f0f,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
  });
  materials.push(bodyMat);
  group.add(new THREE.Mesh(geo, bodyMat));

  // Stem leaves the upper-left shoulder and bends up-left, the way the
  // cut stem sits in coder.png. The disc caps the open tube end.
  const base = pumpkinDisplace(-0.48, 0.92, 0.22);
  const outward = new THREE.Vector3(base.x, base.y / PUMPKIN_SY, base.z).normalize();
  const p0 = base.clone().addScaledVector(outward, 0.01);
  const p1 = p0.clone().add(new THREE.Vector3(-0.03, 0.036, 0.01));
  const p2 = p0.clone().add(new THREE.Vector3(-0.048, 0.058, 0.014));
  const stemMat = new THREE.MeshStandardMaterial({
    color: 0x363636,
    roughness: 0.85,
    metalness: 0.02,
  });
  materials.push(stemMat);
  const curve = new THREE.CatmullRomCurve3([p0, p1, p2]);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.028, 10, false), stemMat);
  group.add(tube);

  const capMat = new THREE.MeshStandardMaterial({
    color: 0x525252,
    roughness: 0.72,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  materials.push(capMat);
  const cap = new THREE.Mesh(new THREE.CircleGeometry(0.031, 16), capMat);
  const end = new THREE.Vector3().subVectors(p2, p1).normalize();
  cap.position.copy(p2).addScaledVector(end, 0.001);
  cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), end);
  group.add(cap);

  // Matching black pills, upright, just clear of the ribbed shell.
  for (const dir of frontEyeDirs()) {
    const surface = pumpkinSurface(dir);
    addEyePill(group, materials, {
      point: surface.point,
      normal: surface.normal,
      gap: 0.012,
      color: 0xffffff,
      ...EYE_PILL,
    });
  }

  return { group, materials, baseRadius: PUMPKIN_R };
}

function makeGenericOrb(bot) {
  const group = new THREE.Group();
  group.name = "avatar-orb";
  const materials = [];
  const color = fallbackColor(bot.id);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
  });
  materials.push(bodyMat);
  group.add(new THREE.Mesh(new THREE.SphereGeometry(0.34, 36, 28), bodyMat));

  const badgeMat = new THREE.MeshBasicMaterial({
    map: canvasTexture(makeInitialsCanvas(bot.id, bot.name)),
    toneMapped: false,
  });
  materials.push(badgeMat);
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.105, 28), badgeMat);
  // Viewer's right of a +Z-facing orb, just clear of the shell.
  badge.position.set(0.5, 0.05, 0.08);
  group.add(badge);

  function applyAvatarImage(image) {
    const sampled = dominantColor(image);
    if (sampled) bodyMat.color.copy(sampled);
    const prev = badgeMat.map;
    badgeMat.map = canvasTexture(makeBadgeCanvas(image));
    badgeMat.needsUpdate = true;
    if (prev) prev.dispose();
  }

  return { group, materials, baseRadius: 0.34, applyAvatarImage };
}

function glossyBody(color) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
  });
}

// Center the extruded solid, then scale it onto the requested box.
// `uniformXY` keeps the silhouette from stretching when only one axis
// should hit the target (a hex's diameter, a heart's width).
function fitGeometry(geo, width, height, depth, uniformXY) {
  geo.computeBoundingBox();
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  geo.boundingBox.getSize(size);
  geo.boundingBox.getCenter(center);
  geo.translate(-center.x, -center.y, -center.z);
  let sx = width / size.x;
  let sy = height / size.y;
  if (uniformXY) {
    const s = Math.min(sx, sy);
    sx = s;
    sy = s;
  }
  geo.scale(sx, sy, depth / size.z);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function extrudeShape(shape, depth, bevel, curveSegments) {
  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.95,
    bevelSegments: 4,
    bevelOffset: 0,
    curveSegments,
    steps: 1,
  });
}

function shapeFromPoints(pts) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, pts[i].y);
  shape.closePath();
  return shape;
}

// Quadratic fillets. `cut` is the distance along each edge taken by the corner.
function roundedPolygon(points, cut) {
  const shape = new THREE.Shape();
  const n = points.length;
  const corners = [];
  for (let i = 0; i < n; i++) {
    const prev = points[(i + n - 1) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];
    const dPrev = curr.distanceTo(prev);
    const dNext = curr.distanceTo(next);
    const c1 = Math.min(cut, dPrev * 0.42);
    const c2 = Math.min(cut, dNext * 0.42);
    corners.push({
      p1: curr.clone().lerp(prev, c1 / dPrev),
      p2: curr.clone().lerp(next, c2 / dNext),
      curr,
    });
  }
  shape.moveTo(corners[0].p1.x, corners[0].p1.y);
  for (let i = 0; i < n; i++) {
    const c = corners[i];
    const nxt = corners[(i + 1) % n];
    shape.quadraticCurveTo(c.curr.x, c.curr.y, c.p2.x, c.p2.y);
    shape.lineTo(nxt.p1.x, nxt.p1.y);
  }
  shape.closePath();
  return shape;
}

function heartShape() {
  const shape = new THREE.Shape();
  const yScale = 1.18;
  shape.moveTo(0, -0.46 * yScale);
  shape.bezierCurveTo(-0.25, -0.46 * yScale, -0.55, -0.04 * yScale, -0.4, 0.16 * yScale);
  shape.bezierCurveTo(-0.32, 0.34 * yScale, -0.14, 0.16 * yScale, 0, 0.04 * yScale);
  shape.bezierCurveTo(0.14, 0.16 * yScale, 0.32, 0.34 * yScale, 0.4, 0.16 * yScale);
  shape.bezierCurveTo(0.55, -0.04 * yScale, 0.25, -0.46 * yScale, 0, -0.46 * yScale);
  return shape;
}

function stadiumPoints(width, height, segments) {
  const radius = height / 2;
  const straight = Math.max(0, width / 2 - radius);
  const pts = [];
  const half = Math.max(8, Math.ceil(segments / 2));
  for (let i = 0; i <= half; i++) {
    const a = -Math.PI / 2 + (i / half) * Math.PI;
    pts.push(new THREE.Vector2(straight + Math.cos(a) * radius, Math.sin(a) * radius));
  }
  for (let i = 1; i <= half; i++) {
    const a = Math.PI / 2 + (i / half) * Math.PI;
    pts.push(new THREE.Vector2(-straight + Math.cos(a) * radius, Math.sin(a) * radius));
  }
  return pts;
}

function superellipsePoints(radius, exponent, segments) {
  const pts = [];
  const power = 2 / exponent;
  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    pts.push(new THREE.Vector2(
      Math.sign(c) * Math.pow(Math.abs(c), power) * radius,
      Math.sign(s) * Math.pow(Math.abs(s), power) * radius,
    ));
  }
  return pts;
}

function pointyHexPoints(radius) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 3;
    pts.push(new THREE.Vector2(Math.cos(a) * radius, Math.sin(a) * radius));
  }
  return pts;
}

function softTrianglePoints(width, height) {
  return [
    new THREE.Vector2(0, height * 0.64),
    new THREE.Vector2(-width / 2, -height * 0.36),
    new THREE.Vector2(width / 2, -height * 0.36),
  ];
}

// Round bottom (hemisphere) and a gentle taper to a soft tip.
// Both poles meet the axis with a horizontal profile tangent, so the
// lathe does not pinch into a cone.
function teardropGeometry() {
  const yBottom = -0.38;
  const yTop = 0.38;
  const radius = 0.31;
  const yBelly = yBottom + radius;
  const pts = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const y = yBottom + (i / steps) * (yTop - yBottom);
    let r;
    if (y <= yBelly) {
      const dy = y - yBelly;
      r = Math.sqrt(Math.max(0, radius * radius - dy * dy));
    } else {
      const u = (y - yBelly) / (yTop - yBelly);
      r = radius * Math.pow(Math.max(0, 1 - u * u), 0.72);
    }
    pts.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(pts, 56);
}

/**
 * Two upright white pills on the +Z surface. Rays start in front of the
 * body; the group is still at the origin, so the hit point is local.
 * `tilt` stays 0 via EYE_PILL, and the pair is mirrored across x = 0.
 */
function addFrontEyes(group, materials, xs, y, tilt = 0, color = 0xffffff) {
  group.updateMatrixWorld(true);
  const placed = [];
  for (const x of xs) {
    const raycaster = new THREE.Raycaster(
      new THREE.Vector3(x, y, 3),
      new THREE.Vector3(0, 0, -1),
      0,
      8,
    );
    const found = raycaster.intersectObject(group, true);
    if (!found.length) {
      placed.push({
        point: new THREE.Vector3(x, y, 0.2),
        normal: new THREE.Vector3(0, 0, 1),
      });
      continue;
    }
    const hit = found[0];
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    if (normal.z < 0) normal.negate();
    const point = group.worldToLocal(hit.point.clone());
    placed.push({ point, normal });
  }
  for (const hit of placed) {
    addEyePill(group, materials, {
      point: hit.point,
      normal: hit.normal,
      gap: 0.008,
      ...EYE_PILL,
      color,
      tilt,
    });
  }
}

// Assistant Coder's snowflake silhouette, traced from its HUD avatar
// (assets/avatars/assistant-coder.png) and centered on the origin.
const SNOWFLAKE_OUTLINE = [
  [-1.75, 237.0], [3.25, 236.75], [7.25, 235.25], [11.5, 231.75], [14.25, 227.0], [15.0, 223.75],
  [15.0, 190.25], [44.5, 207.5], [48.0, 207.75], [50.25, 207.0], [53.0, 204.5], [54.25, 201.5],
  [53.5, 196.75], [51.0, 194.0], [14.75, 173.0], [15.0, 142.75], [65.5, 172.25], [68.0, 173.0],
  [73.0, 172.25], [76.0, 169.75], [77.75, 165.75], [77.0, 160.75], [74.5, 157.75], [15.25, 123.75],
  [15.0, 115.0], [33.25, 111.25], [46.25, 106.5], [57.25, 101.0], [66.0, 95.5], [76.0, 87.75],
  [85.75, 78.25], [92.25, 70.25], [99.0, 74.25], [99.0, 143.5], [100.75, 147.5], [103.75, 150.0],
  [106.25, 150.75], [111.25, 150.0], [114.25, 147.5], [116.0, 143.5], [116.0, 84.0], [142.25, 99.25],
  [142.25, 142.0], [143.5, 145.0], [147.5, 148.0], [151.0, 148.25], [153.25, 147.5], [156.0, 145.0],
  [157.25, 142.0], [157.25, 107.75], [185.0, 124.25], [190.5, 126.0], [196.5, 125.5], [202.0, 122.5],
  [205.5, 118.25], [207.25, 112.75], [206.5, 106.0], [202.0, 99.5], [172.5, 82.25], [200.0, 66.5],
  [202.75, 64.0], [204.0, 61.0], [204.0, 58.5], [203.25, 56.25], [200.75, 53.5], [197.75, 52.25],
  [193.0, 53.0], [157.5, 73.75], [131.25, 58.5], [182.0, 29.0], [184.5, 26.0], [185.25, 23.5],
  [184.5, 18.5], [182.0, 15.5], [178.0, 13.75], [173.0, 14.5], [114.25, 48.75], [107.0, 44.5],
  [111.25, 33.25], [113.5, 24.5], [116.0, 5.25], [115.75, -9.25], [114.25, -20.75], [111.25, -33.25],
  [107.0, -44.5], [114.25, -48.5], [173.0, -14.25], [178.0, -13.5], [182.0, -15.25], [184.5, -18.25],
  [185.25, -20.75], [184.5, -25.75], [182.0, -28.75], [130.75, -58.25], [157.5, -73.75], [193.0, -52.75],
  [197.75, -52.0], [200.75, -53.25], [203.25, -56.0], [204.0, -58.25], [204.0, -60.75], [202.75, -63.75],
  [200.0, -66.25], [172.5, -82.25], [199.5, -97.5], [203.75, -101.0], [206.0, -104.5], [207.25, -109.0],
  [207.0, -114.0], [205.5, -118.0], [202.0, -122.25], [198.5, -124.5], [194.0, -125.75], [189.0, -125.5],
  [185.0, -124.0], [157.5, -107.75], [157.25, -141.75], [156.0, -144.75], [153.25, -147.25], [151.0, -148.0],
  [147.5, -147.75], [143.5, -144.75], [142.25, -141.75], [142.5, -99.25], [116.25, -84.0], [116.0, -143.25],
  [114.25, -147.25], [111.25, -149.75], [108.75, -150.5], [103.75, -149.75], [100.75, -147.25], [99.0, -143.25],
  [99.25, -74.5], [92.25, -70.25], [85.75, -78.25], [76.0, -87.75], [66.0, -95.5], [57.25, -101.0],
  [40.0, -109.0], [27.75, -112.75], [15.25, -115.0], [15.25, -123.5], [74.5, -157.5], [77.0, -160.5],
  [77.75, -165.5], [76.0, -169.5], [73.0, -172.0], [70.5, -172.75], [65.5, -172.0], [15.25, -142.75],
  [15.0, -173.25], [51.0, -193.75], [53.5, -196.5], [54.25, -201.25], [53.0, -204.25], [50.25, -206.75],
  [48.0, -207.5], [44.5, -207.25], [15.25, -190.5], [14.5, -226.25], [13.25, -229.25], [9.75, -233.5],
  [6.25, -235.75], [1.75, -237.0], [-3.25, -236.75], [-7.25, -235.25], [-11.5, -231.75], [-14.25, -227.0],
  [-15.0, -223.75], [-15.0, -190.0], [-44.75, -207.25], [-48.25, -207.5], [-50.5, -206.75], [-53.25, -204.25],
  [-54.5, -201.25], [-53.75, -196.5], [-51.25, -193.75], [-14.75, -173.0], [-15.0, -142.5], [-65.75, -172.0],
  [-68.25, -172.75], [-73.25, -172.0], [-76.25, -169.5], [-78.0, -165.5], [-77.25, -160.5], [-74.75, -157.5],
  [-15.0, -123.5], [-15.0, -115.0], [-33.25, -111.25], [-46.25, -106.5], [-57.25, -101.0], [-66.0, -95.5],
  [-76.0, -87.75], [-85.75, -78.25], [-92.25, -70.25], [-99.25, -74.25], [-99.25, -143.25], [-101.0, -147.25],
  [-104.0, -149.75], [-106.5, -150.5], [-111.5, -149.75], [-114.5, -147.25], [-116.25, -143.25], [-116.25, -84.0],
  [-142.5, -99.25], [-142.5, -141.75], [-143.75, -144.75], [-147.75, -147.75], [-151.25, -148.0], [-153.5, -147.25],
  [-156.25, -144.75], [-157.5, -141.75], [-157.5, -107.75], [-185.25, -124.25], [-190.75, -126.0], [-196.75, -125.5],
  [-202.25, -122.5], [-205.75, -118.25], [-207.5, -112.75], [-206.75, -106.0], [-202.25, -99.5], [-172.25, -82.0],
  [-201.0, -65.75], [-203.5, -63.0], [-204.25, -60.75], [-203.5, -56.0], [-201.0, -53.25], [-198.0, -52.0],
  [-193.25, -52.75], [-157.75, -73.5], [-131.0, -58.25], [-182.25, -28.75], [-184.75, -25.75], [-185.5, -23.25],
  [-184.75, -18.25], [-182.25, -15.25], [-178.25, -13.5], [-173.25, -14.25], [-114.5, -48.5], [-107.0, -44.5],
  [-111.25, -33.25], [-113.5, -24.5], [-116.0, -5.25], [-115.75, 9.25], [-114.25, 20.75], [-111.25, 33.25],
  [-107.0, 44.75], [-114.5, 48.75], [-173.25, 14.5], [-178.25, 13.75], [-182.25, 15.5], [-184.75, 18.5],
  [-185.5, 21.0], [-184.75, 26.0], [-182.25, 29.0], [-131.0, 58.5], [-157.75, 74.0], [-193.25, 53.0],
  [-198.0, 52.25], [-201.0, 53.5], [-203.5, 56.25], [-204.25, 58.5], [-204.25, 61.0], [-203.0, 64.0],
  [-200.25, 66.5], [-172.25, 82.5], [-199.75, 98.0], [-204.0, 101.5], [-206.25, 105.0], [-207.5, 109.5],
  [-207.25, 114.5], [-205.75, 118.5], [-202.25, 122.75], [-198.75, 125.0], [-194.25, 126.25], [-189.25, 126.0],
  [-185.25, 124.5], [-157.75, 108.5], [-157.25, 143.0], [-153.5, 147.5], [-151.25, 148.25], [-147.75, 148.0],
  [-143.75, 145.0], [-142.5, 142.0], [-142.75, 100.0], [-116.5, 84.5], [-116.25, 143.5], [-114.5, 147.5],
  [-111.5, 150.0], [-109.0, 150.75], [-104.0, 150.0], [-101.0, 147.5], [-99.25, 143.5], [-99.5, 75.0],
  [-92.25, 70.5], [-85.75, 78.25], [-76.0, 87.75], [-66.0, 95.5], [-57.25, 101.0], [-40.0, 109.0],
  [-27.75, 112.75], [-15.25, 115.0], [-15.25, 123.75], [-74.75, 157.75], [-77.25, 160.75], [-78.0, 165.75],
  [-76.25, 169.75], [-73.25, 172.25], [-70.75, 173.0], [-65.75, 172.25], [-15.25, 142.75], [-15.0, 173.5],
  [-51.25, 194.0], [-53.75, 196.75], [-54.5, 201.5], [-53.25, 204.5], [-50.5, 207.0], [-48.25, 207.75],
  [-44.75, 207.5], [-15.25, 190.5], [-14.5, 226.25], [-13.25, 229.25], [-9.75, 233.5], [-6.25, 235.75],
];

function snowflakeShape() {
  const scale = 0.34 / 237.5;
  return shapeFromPoints(SNOWFLAKE_OUTLINE.map(([x, y]) => new THREE.Vector2(x * scale, y * scale)));
}

function makeJobHunter() {
  const group = new THREE.Group();
  group.name = "avatar-job-hunter";
  const materials = [];
  const bodyMat = glossyBody(0xf5c418, 0.25, 0.5);
  materials.push(bodyMat);
  const geo = extrudeShape(heartShape(), 0.28, 0.07, 16);
  fitGeometry(geo, 0.68, 0.68, 0.48, true);
  group.add(new THREE.Mesh(geo, bodyMat));
  addFrontEyes(group, materials, [-0.115, 0.115], 0.05);
  return { group, materials, baseRadius: 0.34 };
}

function makeDealsFinder() {
  const group = new THREE.Group();
  group.name = "avatar-deals-finder";
  const materials = [];
  const bodyMat = glossyBody(0x14b8d4, 0.2, 0.6);
  materials.push(bodyMat);
  const geo = extrudeShape(shapeFromPoints(stadiumPoints(0.58, 0.36, 36)), 0.26, 0.055, 2);
  fitGeometry(geo, 0.72, 0.5, 0.44, false);
  group.add(new THREE.Mesh(geo, bodyMat));
  addFrontEyes(group, materials, [-0.12, 0.12], 0.02);
  return { group, materials, baseRadius: 0.34 };
}

function makeGoogleGuy() {
  const group = new THREE.Group();
  group.name = "avatar-google-guy";
  const materials = [];
  const bodyMat = glossyBody(0xf5c418, 0.25, 0.55);
  materials.push(bodyMat);
  const geo = extrudeShape(roundedPolygon(pointyHexPoints(0.34), 0.07), 0.28, 0.05, 8);
  fitGeometry(geo, 0.68, 0.68, 0.46, true);
  group.add(new THREE.Mesh(geo, bodyMat));
  addFrontEyes(group, materials, [-0.1, 0.1], 0.02);
  return { group, materials, baseRadius: 0.34 };
}

function makeTutor() {
  const group = new THREE.Group();
  group.name = "avatar-tutor";
  const materials = [];
  const bodyMat = glossyBody(0x2b7cff, 0.22, 0.55);
  materials.push(bodyMat);
  const geo = extrudeShape(roundedPolygon(softTrianglePoints(0.6, 0.58), 0.11), 0.26, 0.06, 8);
  fitGeometry(geo, 0.68, 0.64, 0.46, false);
  group.add(new THREE.Mesh(geo, bodyMat));
  addFrontEyes(group, materials, [-0.1, 0.1], 0);
  return { group, materials, baseRadius: 0.34 };
}

function makeWriter() {
  const group = new THREE.Group();
  group.name = "avatar-writer";
  const materials = [];
  const bodyMat = glossyBody(0x8b5a2b, 0.35, 0.35);
  materials.push(bodyMat);
  // Four leaves in a diamond plus a small center so the clover reads
  // from the side as well as the front. Scaled to a 0.68 silhouette.
  const fit = 0.34 / (0.21 + 0.135);
  const radius = 0.21 * fit;
  const offset = 0.135 * fit;
  const leaf = new THREE.SphereGeometry(radius, 32, 24);
  for (const [x, y] of [[0, offset], [0, -offset], [-offset, 0], [offset, 0]]) {
    const mesh = new THREE.Mesh(leaf, bodyMat);
    mesh.position.set(x, y, 0);
    group.add(mesh);
  }
  group.add(new THREE.Mesh(new THREE.SphereGeometry(0.128 * fit, 24, 18), bodyMat));
  addFrontEyes(group, materials, [-0.105, 0.105], 0.02);
  return { group, materials, baseRadius: 0.34 };
}

function makeDoomscroller() {
  const group = new THREE.Group();
  group.name = "avatar-doomscroller";
  const materials = [];
  const bodyMat = glossyBody(0x22b55b, 0.22, 0.6);
  materials.push(bodyMat);
  const geo = teardropGeometry();
  fitGeometry(geo, 0.62, 0.76, 0.62, false);
  group.add(new THREE.Mesh(geo, bodyMat));
  addFrontEyes(group, materials, [-0.1, 0.1], -0.07);
  return { group, materials, baseRadius: 0.34 };
}

function makeSystemAdmin() {
  const group = new THREE.Group();
  group.name = "avatar-system-admin";
  const materials = [];
  const bodyMat = glossyBody(0xd9269d, 0.22, 0.6);
  materials.push(bodyMat);
  const geo = extrudeShape(shapeFromPoints(superellipsePoints(0.3, 4.4, 64)), 0.3, 0.055, 2);
  fitGeometry(geo, 0.64, 0.64, 0.52, true);
  group.add(new THREE.Mesh(geo, bodyMat));
  addFrontEyes(group, materials, [-0.11, 0.11], 0.02);
  return { group, materials, baseRadius: 0.34 };
}

function makeAssistantCoder() {
  const group = new THREE.Group();
  group.name = "avatar-assistant-coder";
  const materials = [];
  // Blue snowflake, matching the app profile (avatarShape snowflake, avatarColor blue).
  const bodyMat = glossyBody(0x2b7cff, 0.22, 0.55);
  materials.push(bodyMat);
  const geo = extrudeShape(snowflakeShape(), 0.26, 0.012, 4);
  fitGeometry(geo, 0.7, 0.7, 0.42, true);
  group.add(new THREE.Mesh(geo, bodyMat));
  // Eyes sit on the solid central hub.
  addFrontEyes(group, materials, [-0.075, 0.075], 0.0);
  return { group, materials, baseRadius: 0.35 };
}

function makeArtist() {
  const group = new THREE.Group();
  group.name = "avatar-artist";
  const materials = [];

  // Same glossy sphere and eye placement as Grok, in Artist's purple.
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x7c3aed,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
  });
  materials.push(bodyMat);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.35, 36, 28), bodyMat);
  group.add(body);

  for (const dir of frontEyeDirs()) {
    const normal = dir.clone().normalize();
    const point = normal.clone().multiplyScalar(0.35);
    addEyePill(group, materials, {
      point,
      normal,
      gap: 0.008,
      color: 0xffffff,
      ...EYE_PILL,
    });
  }

  return { group, materials, baseRadius: 0.35 };
}

const MODELS = {
  grok: makeGrok,
  coder: makeCoder,
  "job-hunter": makeJobHunter,
  "deals-finder": makeDealsFinder,
  "google-guy": makeGoogleGuy,
  tutor: makeTutor,
  writer: makeWriter,
  doomscroller: makeDoomscroller,
  "system-admin": makeSystemAdmin,
  "assistant-coder": makeAssistantCoder,
  artist: makeArtist,
};

function buildModel(bot) {
  const make = MODELS[bot.id] || makeGenericOrb;
  return make(bot);
}

async function loadImage(url) {
  const bust = `${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`;
  const res = await fetch(bust, { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  return createImageBitmap(blob);
}

const screenTint = new THREE.Color();

function setScreen(screenMat, mode, time, phase) {
  if (!screenMat) return;
  if (mode === "working") {
    // Busy scrolling code with a lively emissive pulse and a slow hue drift.
    const flick = 1.25 + 0.35 * Math.sin(time * 9 + phase) + 0.15 * Math.sin(time * 23 + phase * 2);
    screenTint.setHSL((0.46 + 0.08 * Math.sin(time * 0.7 + phase)) % 1, 0.75, 0.7);
    screenMat.color.setHex(0xf2fffb);
    screenMat.emissive.copy(screenTint);
    screenMat.emissiveIntensity = flick;
    if (screenMat.map) {
      screenMat.map.offset.y = (time * (0.35 + 0.2 * Math.max(0, Math.sin(time * 0.9 + phase))) + phase) % 1;
    }
  } else if (mode === "idle") {
    screenMat.color.setHex(0x1c2826);
    screenMat.emissive.setHex(0x102220);
    screenMat.emissiveIntensity = 0.05;
  } else {
    screenMat.color.setHex(0x070809);
    screenMat.emissive.setHex(0x000000);
    screenMat.emissiveIntensity = 0;
  }
}

function disposeTree(root) {
  const geos = new Set();
  const mats = new Set();
  root.traverse((obj) => {
    if (obj.geometry && !geos.has(obj.geometry)) {
      geos.add(obj.geometry);
      obj.geometry.dispose();
    }
    if (!obj.material) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of list) {
      if (mats.has(mat)) continue;
      mats.add(mat);
      mat.map?.dispose();
      mat.alphaMap?.dispose();
      mat.dispose();
    }
  });
}

function findNamedNode(root, name) {
  const want = name.toLowerCase();
  let found = null;
  root.traverse((obj) => {
    if (!found && obj.name && obj.name.toLowerCase() === want) found = obj;
  });
  return found;
}


// The rebuilt VRoid model is a single skinned character with its origin under
// the pelvis. Keep the older rigid-model behavior as a fallback.
const grokSmooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function grokBasis(direction, secondary) {
  const a = direction.clone().normalize();
  const b = secondary.clone().addScaledVector(a, -secondary.dot(a));
  if (b.lengthSq() < 1e-8) {
    b.set(0, 0, 1).addScaledVector(a, -a.z);
    if (b.lengthSq() < 1e-8) b.set(1, 0, 0).addScaledVector(a, -a.x);
  }
  b.normalize();
  const c = new THREE.Vector3().crossVectors(a, b).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b, c));
}

function orientGrokBone(bone, restDirection, restSecondary, direction, secondary) {
  const rest = grokBasis(restDirection, restSecondary);
  const desired = grokBasis(direction, secondary);
  const world = desired.multiply(rest.invert());
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parent.invert().multiply(world));
  bone.updateMatrixWorld(true);
}

function setGrokWorldQuaternion(obj, quaternion) {
  const parent = obj.parent.getWorldQuaternion(new THREE.Quaternion());
  obj.quaternion.copy(parent.invert().multiply(quaternion));
  obj.updateMatrixWorld(true);
}

// Two-bone IK places the palm at a target while keeping the elbow bent down
// and slightly outward. All target and direction vectors are in world space.
function solveGrokArm(rig, side, target, pole, palm, fingers) {
  const sign = side === "L" ? 1 : -1;
  const arm = rig.nodes["Arm_" + side].node;
  const fore = rig.nodes["Forearm_" + side].node;
  const hand = rig.nodes["Hand_" + side].node;
  arm.updateWorldMatrix(true, true);
  const shoulder = arm.getWorldPosition(new THREE.Vector3());
  const elbowNow = fore.getWorldPosition(new THREE.Vector3());
  const handNow = hand.getWorldPosition(new THREE.Vector3());
  const l1 = shoulder.distanceTo(elbowNow);
  const l2 = elbowNow.distanceTo(handNow);
  const dir = target.clone().sub(shoulder);
  let distance = dir.length();
  if (distance < 1e-6) return;
  dir.divideScalar(distance);
  distance = THREE.MathUtils.clamp(distance, Math.abs(l1 - l2) + 0.001, l1 + l2 - 0.002);
  const along = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (bend.lengthSq() < 1e-8) bend.set(0, -1, 0).addScaledVector(dir, dir.y);
  bend.normalize();
  const elbow = shoulder.clone().addScaledVector(dir, along).addScaledVector(bend, height);
  const end = shoulder.clone().addScaledVector(dir, distance);

  const restPalm = new THREE.Vector3(-sign * 0.864, -0.503, 0).normalize();
  const upperRest = rig.nodes["Forearm_" + side].position.clone().normalize();
  const foreRest = rig.nodes["Hand_" + side].position.clone().normalize();
  const frame = rig.model.getWorldQuaternion(new THREE.Quaternion());
  const inward = new THREE.Vector3(-sign, 0, 0).applyQuaternion(frame);
  const upperPalm = inward.clone().lerp(palm, 0.35).normalize();
  orientGrokBone(arm, upperRest, restPalm, elbow.clone().sub(shoulder), upperPalm);
  const forePalm = rig.model.userData.v5Clean && rig.naturalForearmTwist
    ? inward.clone().lerp(new THREE.Vector3(0, -1, 0), 0.25).normalize()
    : palm;
  orientGrokBone(fore, foreRest, restPalm, end.clone().sub(elbow), forePalm);
  const handRest = rig.model.userData.v5Clean
    ? (side === "L" ? new THREE.Vector3(-0.03, -1, 0.03) : new THREE.Vector3(-0.06, 0.37, 0.93)).normalize()
    : foreRest;
  orientGrokBone(hand, handRest, restPalm, fingers, palm);
}

// A single skirt bone cannot cover bent thighs and also stay in front of the
// chair back. Build a seated morph: the front drapes over the lap, while the
// back and sides gather onto the seat and fall beside it.
function prepareGrokSeatedSkirt(model, nodes) {
  const morphs = [];
  const skirt = nodes.Skirt?.node;
  const body = nodes.Body?.node || skirt?.parent;
  if (!skirt || !body) return morphs;
  const seen = new Set();
  model.traverse((obj) => {
    if (!obj.isSkinnedMesh || seen.has(obj.geometry)) return;
    const si = obj.skeleton.bones.indexOf(skirt);
    if (si < 0) return;
    const geo = obj.geometry;
    const indices = geo.attributes.skinIndex;
    const weights = geo.attributes.skinWeight;
    const pos = geo.attributes.position;
    if (!indices || !weights || !pos) return;
    let hasSkirt = false;
    for (let i = 0; i < pos.count && !hasSkirt; i++) {
      for (let k = 0; k < 4; k++) {
        if (indices.getComponent(i, k) === si && weights.getComponent(i, k) > 0) {
          hasSkirt = true;
          break;
        }
      }
    }
    if (!hasSkirt) return;
    seen.add(geo);
    const delta = new Float32Array(pos.count * 3);
    const waist = 0.956;
    for (let i = 0; i < pos.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) {
        if (indices.getComponent(i, k) === si) w += weights.getComponent(i, k);
      }
      if (w <= 0) continue;
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const down = Math.max(0, waist - y);
      const radius = Math.hypot(x, z) || 1;
      const front = z / radius;
      const side = x < 0 ? -1 : 1;

      // Front panel travels forward over the thighs, then drops past the knees.
      const lapLength = 0.34;
      let fy, fz;
      if (down <= lapLength) {
        fz = z + down * 0.92;
        const top = 0.955 - down * 0.30;
        fy = THREE.MathUtils.lerp(y, top, grokSmooth(0, 0.12, down));
      } else {
        const extra = down - lapLength;
        fz = z * 0.65 + lapLength * 0.92 + Math.min(extra, 0.12) * 0.45;
        fy = 0.955 - lapLength * 0.30 - extra * 0.82;
      }
      const fx = x * (0.78 + 0.10 * grokSmooth(0.1, 0.5, down));

      // Back panel: compress the rear flare and spread the lower fabric out
      // beside the chair instead of letting it pass through the backrest.
      const gather = grokSmooth(0.0, 0.22, down);
      const bx = x + side * 0.10 * gather * (1 - Math.abs(front) * 0.35);
      const bz = z < 0 ? THREE.MathUtils.lerp(z, -0.10 - 0.20 * Math.abs(z), gather) : z;
      let by = y;
      if (down > 0.12) {
        // The fabric directly behind the hips rests on the cushion; farther
        // to the sides it can hang down over the seat edges.
        const outer = grokSmooth(0.20, 0.32, Math.abs(bx));
        const onSeat = Math.max(y, 0.785 - 0.015 * grokSmooth(0.3, 0.8, down));
        const beside = Math.max(y, 0.80 - (down - 0.12) * 0.65);
        by = THREE.MathUtils.lerp(onSeat, beside, outer);
      }
      const bzSide = bz + 0.16 * gather * grokSmooth(0.18, 0.34, Math.abs(bx));

      const blend = grokSmooth(-0.65, 0.35, front);
      const tx = THREE.MathUtils.lerp(bx, fx, blend);
      const ty = THREE.MathUtils.lerp(by, fy, blend);
      const tz = THREE.MathUtils.lerp(bzSide, fz, blend);
      const influence = grokSmooth(0, 0.06, down) * (model.userData.v5Clean ? w : 1);
      delta[i * 3] = (tx - x) * influence;
      delta[i * 3 + 1] = (ty - y) * influence;
      delta[i * 3 + 2] = (tz - z) * influence;
    }
    const attr = new THREE.Float32BufferAttribute(delta, 3);
    attr.name = "GrokSeatedSkirt";
    geo.morphAttributes.position = [attr];
    geo.morphTargetsRelative = true;

    const normal = geo.attributes.normal;
    if (normal) {
      const seated = geo.clone();
      const sp = seated.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        sp.setXYZ(i, pos.getX(i) + delta[i * 3], pos.getY(i) + delta[i * 3 + 1], pos.getZ(i) + delta[i * 3 + 2]);
      }
      seated.morphAttributes = {};
      seated.computeVertexNormals();
      const nd = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        nd[i * 3] = seated.attributes.normal.getX(i) - normal.getX(i);
        nd[i * 3 + 1] = seated.attributes.normal.getY(i) - normal.getY(i);
        nd[i * 3 + 2] = seated.attributes.normal.getZ(i) - normal.getZ(i);
      }
      geo.morphAttributes.normal = [new THREE.Float32BufferAttribute(nd, 3)];
      seated.dispose();
    }
  });
  model.traverse((obj) => {
    if (obj.isSkinnedMesh && obj.geometry.morphAttributes.position?.[0]?.name === "GrokSeatedSkirt") {
      obj.updateMorphTargets();
      morphs.push(obj);
    }
  });
  return morphs;
}

// Keep the painted anime palette readable under the bright desk monitor and
// the dim night office. Three.js samples only the red channel of toon ramps,
// so colored shadow bands are applied here.
function styleGrokHsrMaterial(mat, key, nightUniform) {
  const metal = key === "metal_gold" || key === "metal_obsidianaxe";
  let shadow = "vec3(0.48, 0.46, 0.62)";
  let middle = "vec3(0.76, 0.73, 0.82)";
  let mode = 0;
  if (key === "face_skin" || key === "body_skin") {
    shadow = "vec3(0.86, 0.64, 0.60)";
    middle = "vec3(0.95, 0.84, 0.80)";
    mode = 1;
  } else if (key.startsWith("face_")) {
    mode = 2;
  } else if (key === "hair_blonde") {
    shadow = "vec3(0.66, 0.49, 0.40)";
    middle = "vec3(0.85, 0.72, 0.59)";
  } else if (key === "cloth_gothicblack") {
    shadow = "vec3(0.65, 0.62, 0.78)";
    middle = "vec3(1.0, 0.96, 1.10)";
    mode = 3;
  } else if (key === "cloth_crimson") {
    shadow = "vec3(0.62, 0.48, 0.60)";
    middle = "vec3(0.88, 0.76, 0.82)";
    mode = 4;
  } else if (key === "cloth_stocking") {
    mode = 3;
  }

  let body;
  if (metal) {
    const gold = key === "metal_gold";
    body = [
      "vec3 reflected = reflect(-hsrView, hsrNormal);",
      "float band = reflected.y * 0.65 + reflected.x * 0.45 - reflected.z * 0.25;",
      "float broad = smoothstep(-0.15, 0.05, band) * (1.0 - smoothstep(0.32, 0.52, band));",
      "float strip = smoothstep(0.62, 0.70, band) * (1.0 - smoothstep(0.82, 0.94, band));",
      "float spec = pow(max(dot(hsrNormal, hsrHalf), 0.0), 48.0);",
      gold
        ? "vec3 styled = hsrBase * (0.48 + 0.65 * broad + 0.30 * hsrMid) + vec3(1.0, 0.79, 0.38) * (0.65 * strip + 0.65 * spec) + vec3(0.65, 0.40, 0.12) * hsrRim * 0.45;"
        : "vec3 styled = hsrBase * 1.2 + vec3(0.006, 0.007, 0.014) + vec3(0.018, 0.020, 0.040) * broad + vec3(0.16, 0.15, 0.23) * strip + vec3(0.30, 0.27, 0.25) * spec + vec3(0.30, 0.23, 0.20) * hsrRim * 0.30;",
      "styled = mix(styled, min(outgoingLight, styled * 1.25 + 0.03), 0.12);"
    ].join("\n");
  } else {
    const lit = mode === 3 ? "1.35, 1.30, 1.45" : mode === 4 ? "1.25, 1.15, 1.15" : "1.0, 1.0, 1.0";
    body = [
      "vec3 shade = mix(" + shadow + ", " + middle + ", hsrMid);",
      "shade = mix(shade, vec3(" + lit + "), hsrLight);",
      "vec3 styled = hsrBase * shade;",
      mode === 2 ? "styled = hsrBase;" : "",
      mode === 3 ? "styled += vec3(0.006, 0.005, 0.010) * (0.45 + 0.55 * hsrLight);" : "",
      mode === 0 || mode === 3 || mode === 4 ? "styled += vec3(1.0, 0.76, 0.55) * hsrRim * 0.075;" : ""
    ].join("\n");
  }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.hsrNight = nightUniform;
    shader.fragmentShader = "uniform float hsrNight;\n" + shader.fragmentShader;
    const code = [
      "vec3 hsrNormal = normalize(normal);",
      "vec3 hsrView = normalize(vViewPosition);",
      "vec3 hsrKey = normalize(vec3(-0.38, 0.65, 0.78));",
      "vec3 hsrHalf = normalize(hsrKey + hsrView);",
      "float hsrDot = dot(hsrNormal, hsrKey);",
      "float hsrMid = smoothstep(" + (mode === 1 ? "-0.65, -0.59" : "-0.40, -0.34") + ", hsrDot);",
      "float hsrLight = smoothstep(" + (mode === 1 ? "-0.20, -0.14" : "0.30, 0.36") + ", hsrDot);",
      "float hsrRim = smoothstep(0.68, 0.90, 1.0 - abs(dot(hsrNormal, hsrView)));",
      "vec3 hsrBase = diffuseColor.rgb;",
      body,
      "vec3 hsrTint = mix(vec3(1.0), " + (mode === 2 ? "vec3(0.98, 0.97, 1.0)" : "vec3(0.91, 0.90, 1.0)") + ", hsrNight);",
      "outgoingLight = styled * hsrTint * mix(1.0, " + (mode === 2 ? "0.96" : "0.86") + ", hsrNight);",
      "#include <opaque_fragment>"
    ].join("\n");
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", code);
  };
  mat.customProgramCacheKey = () => "grok-hsr-" + key;
  // Preserve the painted colors instead of letting ACES desaturate them.
  mat.toneMapped = false;
  mat.needsUpdate = true;
}

// Fit the seated lower body to the desk chair. Corrections are measured in
// the posed character space and converted back through the skinning matrices.
function fitGrokToDesk(rig, root) {
  root.updateMatrixWorld(true);
  const model = rig.model;
  const seen = new Set();
  const corrections = [];
  const v = new THREE.Vector3();
  const rootInverse = root.matrixWorld.clone().invert();

  model.traverse((obj) => {
    if (!obj.isSkinnedMesh || seen.has(obj.geometry)) return;
    const geo = obj.geometry;
    const pos = geo.attributes.position;
    const si = geo.attributes.skinIndex;
    const sw = geo.attributes.skinWeight;
    if (!pos || !si || !sw) return;
    seen.add(geo);

    const bones = obj.skeleton.bones.map((bone, i) =>
      new THREE.Matrix4().multiplyMatrices(obj.matrixWorld, obj.bindMatrixInverse)
        .multiply(bone.matrixWorld).multiply(obj.skeleton.boneInverses[i]).multiply(obj.bindMatrix));
    const delta = new Float32Array(pos.count * 3);
    let changed = false;

    for (let i = 0; i < pos.count; i++) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k;
      const bone = obj.skeleton.bones[si.getComponent(i, best)].name;
      const skirt = bone === "Skirt";
      const lower = skirt || bone === "Body" || bone.startsWith("Leg_") || bone.startsWith("Shin_");
      if (!lower) continue;

      obj.getVertexPosition(i, v).applyMatrix4(obj.matrixWorld).applyMatrix4(rootInverse);
      const x = -v.x, y = v.y, z = -v.z;
      let nx = x, ny = y, nz = z;

      if (skirt) {
        // Drape the lower skirt around the front and sides of the cushion.
        // Use the rest-pose angle so both fabric layers follow the same shape.
        const ox = pos.getX(i), oy = pos.getY(i), oz = pos.getZ(i);
        const down = Math.max(0, 0.956 - oy);
        const angle = Math.atan2(ox, oz);
        const wrapped = angle * (2.05 / Math.PI);
        const cs = Math.cos(wrapped), sn = Math.sin(wrapped);
        const materialName = obj.material && obj.material.name;
        const layer = materialName === "Cloth_Crimson" ? -0.014 : materialName === "Metal_Gold" ? 0.005 : 0;
        const spread = grokSmooth(0.30, 0.80, down);
        const rx = 0.285 + 0.055 * spread + layer;
        const front = 0.455 + 0.055 * spread + layer;
        const outerX = rx * sn;
        const outerZ = 0.035 + (cs >= 0 ? front - 0.035 : 0.16) * cs;

        // Start spreading below the hips, reaching the chair edges before
        // the fabric drops to the height of the cushion.
        const drape = grokSmooth(0.10, 0.34, down);
        nx = THREE.MathUtils.lerp(x, outerX, drape);
        nz = THREE.MathUtils.lerp(z, outerZ, drape);

        // Keep the upper lap above the cushion and below the desk.
        const upper = 1 - grokSmooth(0.30, 0.40, down);
        if (ny < 0.535 && upper > 0) {
          ny = THREE.MathUtils.lerp(ny, 0.535, upper);
        }
        // Let the lower fabric fall smoothly from the lap and seat edges.
        if (down > 0.30) {
          const fallY = 0.555 - (down - 0.30) * 0.78;
          ny = THREE.MathUtils.lerp(ny, fallY, grokSmooth(0.30, 0.43, down));
        }
        // Separate the lining from the outer fabric across the lap as well.
        if (layer !== 0) {
          const lap = grokSmooth(0.04, 0.16, down) * (1 - drape);
          nx += Math.sin(angle) * layer * lap;
          nz += Math.cos(angle) * layer * lap;
          ny += layer * lap;
        }
      } else {
        // The cushion occupies |x| <= .23, y = .445..515, z = -.23..23.
        // Rest the underside of the hips and the back bow on its surface.
        const sideWeight = 1 - grokSmooth(0.232, 0.29, Math.abs(x));
        const frontWeight = 1 - grokSmooth(0.232, 0.285, z);
        const backWeight = grokSmooth(-0.29, -0.23, z);
        const seatWeight = sideWeight * frontWeight * backWeight;
        if (seatWeight > 0) {
          const floor = 0.522;
          const start = 0.565;
          if (ny < start) {
            const depth = start - ny;
            const range = start - floor;
            const lifted = floor + range * Math.exp(-depth / range);
            ny = THREE.MathUtils.lerp(ny, lifted, seatWeight);
          }
        }
      }

      if (model.userData.v5Clean && bone.startsWith("Shin_") && ny < 0.025) {
        // Keep the seated shoes on top of the floor.
        ny = 0.004 + 0.021 * Math.exp((ny - 0.025) / 0.021);
      }

      // Keep the rear of the dress in front of the chair back.
      if (nz < -0.165 && ny > 0.51) {
        const w = 1 - grokSmooth(0.23, 0.29, Math.abs(nx));
        const target = -0.165 + (nz + 0.165) * 0.15;
        nz = THREE.MathUtils.lerp(nz, Math.max(nz, target), w);
      }

      // The lap passes underneath the desk top rather than through it.
      if (skirt && nz > 0.25 && ny > 0.685 && Math.abs(nx) < 0.68) {
        ny = 0.685 + (ny - 0.685) * 0.15;
      }

      if (Math.abs(nx - x) + Math.abs(ny - y) + Math.abs(nz - z) < 1e-6) continue;
      const blended = new THREE.Matrix4();
      blended.elements.fill(0);
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k);
        if (!w) continue;
        const e = bones[si.getComponent(i, k)].elements;
        for (let j = 0; j < 16; j++) blended.elements[j] += e[j] * w;
      }
      const linear = new THREE.Matrix3().setFromMatrix4(blended);
      if (Math.abs(linear.determinant()) < 1e-10) continue;
      const worldDelta = new THREE.Vector3(-(nx - x), ny - y, -(nz - z))
        .applyMatrix3(new THREE.Matrix3().setFromMatrix4(root.matrixWorld));
      worldDelta.applyMatrix3(linear.invert());
      delta[i * 3] = worldDelta.x;
      delta[i * 3 + 1] = worldDelta.y;
      delta[i * 3 + 2] = worldDelta.z;
      changed = true;
    }

    if (!changed) return;
    if (!geo.morphAttributes.position) {
      const zero = new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3), 3);
      zero.name = "GrokSeatedSkirt";
      geo.morphAttributes.position = [zero];
      geo.morphTargetsRelative = true;
    }
    // All morph targets must have matching attributes for Three.js.
    if (geo.morphAttributes.normal) {
      geo.morphAttributes.normal.push(new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3), 3));
    }
    const attr = new THREE.Float32BufferAttribute(delta, 3);
    attr.name = "GrokDeskClearance";
    geo.morphAttributes.position.push(attr);
    obj.updateMorphTargets();
  });

  model.traverse((obj) => {
    if (obj.isSkinnedMesh && obj.geometry.morphAttributes.position?.[1]?.name === "GrokDeskClearance") {
      obj.updateMorphTargets();
      obj.morphTargetInfluences[0] = 1;
      obj.morphTargetInfluences[1] = 1;
      corrections.push(obj);
    }
  });
  rig.deskCorrections = corrections;
}

// Bell sleeves hang below the forearms. Lift their lower fabric above the
// desk and keyboard while preserving the hands' typing motion.
function clearGrokSleeves(rig, root, active) {
  if (!rig.sleeveCorrections) {
    if (!active) return;
    rig.sleeveCorrections = [];
    const seen = new Set();
    rig.model.traverse((obj) => {
      if (!obj.isSkinnedMesh || seen.has(obj.geometry)) return;
      const geo = obj.geometry;
      const mat = obj.material;
      if (!mat || Array.isArray(mat) || !(mat.name.startsWith("Cloth_") || mat.name === "Metal_Gold" || (rig.model.userData.v5Clean && mat.name === "Body_Skin"))) return;
      const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
      if (!si || !sw) return;
      const list = [];
      for (let i = 0; i < si.count; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) {
          const name = obj.skeleton.bones[si.getComponent(i, k)].name;
          if (name.startsWith("Arm_") || name.startsWith("Forearm_")) w += sw.getComponent(i, k);
        }
        if (w > 0.5) list.push(i);
      }
      if (!list.length) return;
      seen.add(geo);
      const count = geo.attributes.position.count;
      if (!geo.morphAttributes.position) {
        const zero = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
        zero.name = "GrokSeatedSkirt";
        geo.morphAttributes.position = [zero];
        geo.morphTargetsRelative = true;
      }
      // v5-clean stores the dress and sleeves in one mesh. Keep their
      // corrective morphs separate and preserve the active seated pose.
      const separate = geo.morphAttributes.position[1]?.name === "GrokDeskClearance";
      const morphIndex = separate ? 2 : 1;
      const previous = obj.morphTargetInfluences?.slice() || [];
      if (geo.morphAttributes.position.length === morphIndex) {
        const attr = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
        attr.name = "GrokSleeveClearance";
        attr.setUsage(THREE.DynamicDrawUsage);
        geo.morphAttributes.position.push(attr);
        if (geo.morphAttributes.normal) {
          geo.morphAttributes.normal.push(new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
        }
      }
      obj.updateMorphTargets();
      previous.forEach((value, i) => { obj.morphTargetInfluences[i] = value; });
      rig.sleeveCorrections.push({ obj, list, morphIndex });
    });
  }

  root.updateMatrixWorld(true);
  const rootInverse = root.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  for (const { obj, list, morphIndex } of rig.sleeveCorrections) {
    const attr = obj.geometry.morphAttributes.position[morphIndex];
    obj.morphTargetInfluences[morphIndex] = 0;
    if (!active) continue;
    const si = obj.geometry.attributes.skinIndex;
    const sw = obj.geometry.attributes.skinWeight;
    const bones = obj.skeleton.bones.map((bone, i) =>
      new THREE.Matrix4().multiplyMatrices(obj.matrixWorld, obj.bindMatrixInverse)
        .multiply(bone.matrixWorld).multiply(obj.skeleton.boneInverses[i]).multiply(obj.bindMatrix));
    const blended = new THREE.Matrix4();
    const linear = new THREE.Matrix3();

    for (const i of list) {
      attr.setXYZ(i, 0, 0, 0);
      obj.getVertexPosition(i, v).applyMatrix4(obj.matrixWorld).applyMatrix4(rootInverse);
      const x = -v.x, y = v.y, z = -v.z;
      if (Math.abs(x) > 0.70 || z < 0.20 || y < 0.64) continue;

      // Desk top: .77; desk mat: .778; keyboard and keys: up to .801.
      const keyboard = grokSmooth(-0.15, -0.12, x) * (1 - grokSmooth(0.22, 0.25, x)) *
        grokSmooth(0.42, 0.448, z) * (1 - grokSmooth(0.573, 0.60, z));
      const floor = THREE.MathUtils.lerp(0.786, 0.810, keyboard);
      const weight = grokSmooth(0.20, 0.27, z);
      const start = floor + 0.025;
      if (y >= start || weight <= 0) continue;
      const lifted = floor + 0.025 * Math.exp(-(start - y) / 0.025);
      const dy = (lifted - y) * weight;

      blended.elements.fill(0);
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k);
        if (!w) continue;
        const e = bones[si.getComponent(i, k)].elements;
        for (let j = 0; j < 16; j++) blended.elements[j] += e[j] * w;
      }
      linear.setFromMatrix4(blended);
      if (Math.abs(linear.determinant()) < 1e-10) continue;
      const d = new THREE.Vector3(0, dy, 0).applyMatrix3(linear.invert());
      attr.setXYZ(i, d.x, d.y, d.z);
    }
    attr.needsUpdate = true;
    obj.morphTargetInfluences[morphIndex] = 1;
  }
}

// v5-clean was exported from Blender with rotated bone axes and reversed
// left/right labels. Rebuild an equivalent rest rig in the animation pipeline's
// axes, preserving the approved mesh and its bind pose.
function adaptGrokV5Clean(model) {
  const armL = findNamedNode(model, "Arm_L");
  const armR = findNamedNode(model, "Arm_R");
  if (!armL || !armR || !findNamedNode(model, "Armature")) return false;
  model.updateMatrixWorld(true);
  const modelInverse = model.matrixWorld.clone().invert();
  const inModel = (obj) => obj.getWorldPosition(new THREE.Vector3()).applyMatrix4(modelInverse);
  if (inModel(armL).x >= inModel(armR).x) return false;

  const original = new Map();
  model.traverse((obj) => original.set(obj, obj.matrixWorld.clone()));
  const bones = {};
  model.traverse((obj) => {
    if (!obj.isBone) return;
    if (/_[LR]$/.test(obj.name)) {
      obj.userData.sourceName = obj.name;
      obj.name = obj.name.replace(/_([LR])$/, (_, side) => side === "L" ? "_R" : "_L");
    }
    bones[obj.name] = obj;
  });

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const joints = {
    Arm_R: V(-0.155, 1.27, 0),
    Forearm_R: V(-0.235, 1.10, 0.015),
    Hand_R: V(-0.345, 1.005, 0.135),
    Arm_L: V(0.115, 1.26, -0.01),
    Forearm_L: V(0.185, 1.10, -0.025),
    Hand_L: V(0.265, 0.935, -0.025),
    Leg_L: V(0.03, 0.90, 0.015),
    Shin_L: V(0.0, 0.52, 0.20),
    Leg_R: V(-0.085, 0.90, -0.005),
    Shin_R: V(-0.065, 0.48, -0.10),
  };

  const axe = bones.Axe;
  if (axe && bones.Hand_R) {
    // The approved preview holds the axe in her anatomical right hand.
    bones.Hand_R.add(axe);
    joints.Axe = V(-0.35, 0.03, 0.22);
  }

  const modelQ = model.getWorldQuaternion(new THREE.Quaternion());
  model.updateMatrixWorld(true);
  const visit = (obj) => {
    if (obj !== model) {
      let target;
      if (obj.isBone) {
        const localPos = joints[obj.name] || new THREE.Vector3().setFromMatrixPosition(original.get(obj)).applyMatrix4(modelInverse);
        target = new THREE.Matrix4().compose(localPos.clone().applyMatrix4(model.matrixWorld), modelQ, V(1, 1, 1));
      } else {
        target = original.get(obj).clone();
      }
      const local = obj.parent.matrixWorld.clone().invert().multiply(target);
      local.decompose(obj.position, obj.quaternion, obj.scale);
      obj.updateMatrixWorld(true);
    }
    for (const child of obj.children) visit(child);
  };
  visit(model);

  if (axe) {
    // Put the axe origin at the bottom tip, with its handle along local +Y.
    for (const child of axe.children) {
      child.position.set(0, 1.03, 0);
      child.quaternion.identity();
      child.scale.set(1, 1, 1);
    }
  }
  model.updateMatrixWorld(true);

  const skeletons = new Set();
  model.traverse((obj) => { if (obj.isSkinnedMesh) skeletons.add(obj.skeleton); });
  for (const skeleton of skeletons) {
    skeleton.bones.forEach((bone, i) => {
      const bind = original.get(bone).clone().multiply(skeleton.boneInverses[i]);
      skeleton.boneInverses[i] = bone.matrixWorld.clone().invert().multiply(bind);
    });
  }

  const interpolate = (y, points) => {
    if (y <= points[0][0]) return points[0].slice(1);
    for (let k = 1; k < points.length; k++) {
      if (y <= points[k][0]) {
        const a = points[k - 1], b = points[k];
        const t = (y - a[0]) / (b[0] - a[0]);
        return a.slice(1).map((v, i) => THREE.MathUtils.lerp(v, b[i + 1], t));
      }
    }
    return points[points.length - 1].slice(1);
  };
  const segment = (p, a, b) => {
    const ab = b.clone().sub(a);
    const t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
    return p.distanceTo(a.clone().addScaledVector(ab, t));
  };
  const frontLeg = [[0, -0.05, 0.30], [0.12, -0.035, 0.27], [0.25, -0.055, 0.25], [0.40, -0.055, 0.23], [0.52, 0, 0.20], [0.65, 0, 0.13], [0.78, 0.025, 0.08], [0.92, 0.03, 0.01]];
  const backLeg = [[0, -0.035, -0.17], [0.12, -0.035, -0.18], [0.30, -0.075, -0.15], [0.48, -0.065, -0.10], [0.65, -0.055, -0.035], [0.78, -0.075, -0.01], [0.92, -0.085, 0]];
  const frontRadius = [[0, 0.065], [0.12, 0.055], [0.30, 0.065], [0.50, 0.075], [0.65, 0.085], [0.80, 0.10], [0.90, 0.09]];
  const backRadius = [[0, 0.06], [0.12, 0.055], [0.30, 0.06], [0.50, 0.065], [0.65, 0.07], [0.80, 0.075], [0.90, 0.08]];

  // The exported body assigned most of the legs and lower sleeves to Skirt.
  // Reassign those regions to the limbs, blending smoothly across each joint.
  model.traverse((obj) => {
    if (!obj.isSkinnedMesh || obj.material?.name !== "Body_Skin") return;
    const geo = obj.geometry;
    const pos = geo.attributes.position;
    const boneIndex = Object.fromEntries(obj.skeleton.bones.map((bone, i) => [bone.name, i]));
    const count = pos.count;
    const nb = obj.skeleton.bones.length;
    let weights = new Float32Array(count * nb);
    const add = (i, name, w) => {
      if (w > 0 && boneIndex[name] !== undefined) weights[i * nb + boneIndex[name]] += w;
    };
    const arms = {
      R: [joints.Arm_R, joints.Forearm_R, joints.Hand_R, V(-0.35, 1.05, 0.30)],
      L: [joints.Arm_L, joints.Forearm_L, joints.Hand_L, V(0.32, 0.82, 0)],
    };
    const p = V(0, 0, 0);
    for (let i = 0; i < count; i++) {
      p.fromBufferAttribute(pos, i);
      const { x, y, z } = p;
      let remaining = 1;

      for (const side of ["L", "R"]) {
        const a = arms[side];
        const distances = [segment(p, a[0], a[1]), segment(p, a[1], a[2]), segment(p, a[2], a[3])];
        let w = 1 - grokSmooth(0.075, 0.13, Math.min(...distances));
        if (side === "R") {
          w *= grokSmooth(0.13, 0.18, -x) * grokSmooth(0.91, 0.96, y);
        } else {
          w *= grokSmooth(0.105, 0.15, x) * grokSmooth(0.79, 0.84, y) * (1 - grokSmooth(0.07, 0.12, z));
        }
        w = Math.min(w, remaining);
        if (w <= 0) continue;
        const handDist = p.distanceTo(a[2]);
        const elbowDist = p.distanceTo(a[1]);
        let hand = 0, fore = 0;
        if (side === "R") {
          hand = grokSmooth(0.09, 0.17, z) * grokSmooth(0.27, 0.32, -x);
          fore = Math.max(grokSmooth(0.20, 0.26, -x), 1 - grokSmooth(1.06, 1.13, y));
        } else {
          hand = (1 - grokSmooth(0.91, 0.96, y)) * grokSmooth(0.23, 0.28, x);
          fore = 1 - grokSmooth(1.06, 1.14, y);
        }
        fore = Math.max(fore, hand);
        add(i, "Hand_" + side, w * hand);
        add(i, "Forearm_" + side, w * (fore - hand));
        add(i, "Arm_" + side, w * (1 - fore));
        remaining -= w;
      }

      if (y < 0.95 && remaining > 0) {
        const legs = [];
        for (const side of ["L", "R"]) {
          const [cx, cz] = interpolate(y, side === "L" ? frontLeg : backLeg);
          const r = interpolate(y, side === "L" ? frontRadius : backRadius)[0];
          const axisZ = y < 0.13 ? THREE.MathUtils.clamp(z, side === "L" ? 0.22 : -0.24, side === "L" ? 0.40 : -0.08) : cz;
          const d = Math.hypot((x - cx) / r, (z - axisZ) / (r * 1.15));
          legs.push({ side, d, w: (1 - grokSmooth(0.85, 1.25, d)) * (1 - grokSmooth(0.86, 0.95, y)) });
        }
        legs.sort((a, b) => a.d - b.d);
        const leg = legs[0];
        const w = Math.min(remaining, leg.w);
        const knee = leg.side === "L" ? 0.52 : 0.48;
        const shin = 1 - grokSmooth(knee - 0.05, knee + 0.05, y);
        add(i, "Shin_" + leg.side, w * shin);
        add(i, "Leg_" + leg.side, w * (1 - shin));
        remaining -= w;
      }

      const upper = grokSmooth(0.93, 1.00, y);
      const torso = grokSmooth(0.97, 1.12, y);
      add(i, "Skirt", remaining * (1 - upper));
      add(i, "Body", remaining * upper * (1 - torso));
      add(i, "Torso", remaining * upper * torso);
    }

    // Smooth across UV seams so adjacent vertices deform together.
    const welded = new Map();
    const ids = new Int32Array(count);
    for (let i = 0; i < count; i++) {
      const key = Math.round(pos.getX(i) * 100000) + "," + Math.round(pos.getY(i) * 100000) + "," + Math.round(pos.getZ(i) * 100000);
      if (!welded.has(key)) welded.set(key, welded.size);
      ids[i] = welded.get(key);
    }
    const wn = welded.size;
    const neighbors = Array.from({ length: wn }, () => new Set());
    const index = geo.index;
    if (index) {
      for (let k = 0; k < index.count; k += 3) {
        const tri = [ids[index.getX(k)], ids[index.getX(k + 1)], ids[index.getX(k + 2)]];
        for (let a = 0; a < 3; a++) {
          const b = tri[(a + 1) % 3];
          if (tri[a] !== b) {
            neighbors[tri[a]].add(b);
            neighbors[b].add(tri[a]);
          }
        }
      }
    }
    let current = new Float32Array(wn * nb);
    for (let i = 0; i < count; i++) {
      for (let b = 0; b < nb; b++) current[ids[i] * nb + b] = weights[i * nb + b];
    }
    for (let iteration = 0; iteration < 2; iteration++) {
      const next = new Float32Array(current.length);
      for (let i = 0; i < wn; i++) {
        const ns = neighbors[i];
        const n = ns.size;
        for (let b = 0; b < nb; b++) {
          let sum = 0;
          for (const j of ns) sum += current[j * nb + b];
          next[i * nb + b] = n ? current[i * nb + b] * 0.6 + 0.4 * sum / n : current[i * nb + b];
        }
      }
      current = next;
    }

    // The exported sleeves are fused to the skirt where they rest against it.
    // Give each side of that seam a single influence and remove the small
    // bridging triangles so raising an arm cannot pull the skirt upward.
    const armBones = ["L", "R"].map((side) =>
      ["Arm_", "Forearm_", "Hand_"].map((part) => boneIndex[part + side]).filter((b) => b !== undefined));
    const weldedY = new Float32Array(wn);
    for (let i = 0; i < count; i++) weldedY[ids[i]] = pos.getY(i);
    const armWeight = (i, side) => armBones[side].reduce((sum, b) => sum + current[i * nb + b], 0);
    let labels = new Uint8Array(wn);
    for (let i = 0; i < wn; i++) {
      const l = armWeight(i, 0), r = armWeight(i, 1);
      if (l >= 0.5) labels[i] = 1;
      else if (r >= 0.5) labels[i] = 2;
    }
    for (let iteration = 0; iteration < 3; iteration++) {
      const next = labels.slice();
      for (let i = 0; i < wn; i++) {
        const votes = [0, 0, 0];
        votes[labels[i]] += 2;
        for (const j of neighbors[i]) votes[labels[j]]++;
        let best = labels[i];
        for (let k = 0; k < 3; k++) if (votes[k] > votes[best]) best = k;
        next[i] = best;
      }
      labels = next;
    }
    for (let i = 0; i < wn; i++) {
      const separation = 1 - grokSmooth(1.08, 1.18, weldedY[i]);
      if (separation <= 0) continue;
      const off = i * nb;
      const label = labels[i];
      const target = new Float32Array(nb);
      if (label > 0) {
        const side = label - 1;
        const total = armWeight(i, side);
        if (total > 1e-6) {
          for (const b of armBones[side]) target[b] = current[off + b] / total;
        } else {
          // A neighboring sleeve vertex may have no original arm influence.
          const sideName = side === 0 ? "L" : "R";
          target[boneIndex[(weldedY[i] < 1.10 ? "Forearm_" : "Arm_") + sideName]] = 1;
        }
      } else {
        let removed = 0;
        for (let b = 0; b < nb; b++) target[b] = current[off + b];
        for (const side of armBones) {
          for (const b of side) {
            removed += target[b];
            target[b] = 0;
          }
        }
        const upper = grokSmooth(0.93, 1.00, weldedY[i]);
        const torso = grokSmooth(0.97, 1.12, weldedY[i]);
        target[boneIndex.Skirt] += removed * (1 - upper);
        target[boneIndex.Body] += removed * upper * (1 - torso);
        target[boneIndex.Torso] += removed * upper * torso;
      }
      for (let b = 0; b < nb; b++) {
        current[off + b] = THREE.MathUtils.lerp(current[off + b], target[b], separation);
      }
    }
    if (index) {
      const kept = [];
      for (let k = 0; k < index.count; k += 3) {
        const a = index.getX(k), b = index.getX(k + 1), c = index.getX(k + 2);
        const la = labels[ids[a]], lb = labels[ids[b]], lc = labels[ids[c]];
        const height = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
        if (height < 1.12 && (la !== lb || la !== lc)) continue;
        kept.push(a, b, c);
      }
      if (kept.length !== index.count) geo.setIndex(kept);
    }

    const si = new Uint16Array(count * 4);
    const sw = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const entries = [];
      for (let b = 0; b < nb; b++) {
        const w = current[ids[i] * nb + b];
        if (w > 1e-5) entries.push([b, w]);
      }
      entries.sort((a, b) => b[1] - a[1]);
      const top = entries.slice(0, 4);
      const total = top.reduce((sum, e) => sum + e[1], 0) || 1;
      top.forEach(([b, w], k) => {
        si[i * 4 + k] = b;
        sw[i * 4 + k] = w / total;
      });
    }
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  });

  model.userData.v5Clean = true;
  return true;
}

function prepareGrokModel(source) {
  const model = source;
  adaptGrokV5Clean(model);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);
  const height = Math.max(size.y, 0.001);
  const scale = THREE.MathUtils.clamp(GROK_HEIGHT / height, 0.35, 3.2);
  model.scale.multiplyScalar(scale);
  model.updateMatrixWorld(true);
  box.setFromObject(model);
  const center = new THREE.Vector3();
  box.getCenter(center);
  let skinned = false;
  model.traverse((obj) => { if (obj.isSkinnedMesh) skinned = true; });
  const anatomicalRoot = skinned ? findNamedNode(model, "Root") : null;
  if (anatomicalRoot) {
    // The wide axe makes the overall bounding box asymmetric. Center the
    // character on her skeleton so she sits in the middle of the chair.
    const origin = anatomicalRoot.getWorldPosition(new THREE.Vector3());
    if (model.userData.v5Clean) {
      const body = findNamedNode(model, "Body");
      if (body) origin.x = body.getWorldPosition(new THREE.Vector3()).x;
    }
    model.position.x -= origin.x;
    model.position.z -= origin.z;
  } else {
    model.position.x -= center.x;
    model.position.z -= center.z;
  }
  model.position.y -= box.min.y;
  model.updateMatrixWorld(true);

  const makeToonRamp = (steps) => {
    const data = new Uint8Array(steps.length * 4);
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      const r = Array.isArray(s) ? s[0] : s;
      const g = Array.isArray(s) ? s[1] : s;
      const b = Array.isArray(s) ? s[2] : s;
      data[i * 4] = r;
      data[i * 4 + 1] = g;
      data[i * 4 + 2] = b;
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  };
  // Radiant mostly-unshadowed ramp for eyes, warm-peach shadow band for anime skin,
  // and crisp 3-step HSR ramps for hair and gothic cloth.
  const hsrEyeRamp = makeToonRamp([240, 250, 255]);
  const hsrSkinRamp = makeToonRamp([[235, 210, 204], [248, 236, 232], [255, 255, 255]]);
  const hsrBodyRamp = makeToonRamp([158, 212, 255]);
  const hsrDarkRamp = makeToonRamp([138, 198, 255]);
  const HSR_EYE_NAMES = new Set(["face_eyeiris", "face_eyewhite", "face_eyehighlight"]);
  const HSR_SKIN_NAMES = new Set(["face_skin", "body_skin"]);
  const HSR_FACE_NAMES = new Set(["face_eyelash", "face_brow"]);
  const HSR_BODY_NAMES = new Set(["hair_blonde", "cloth_crimson", "cloth_whitelace", "cloth_stocking"]);
  const HSR_DARK_NAMES = new Set(["cloth_gothicblack"]);
  const HSR_METAL_NAMES = new Set(["metal_gold", "metal_obsidianaxe"]);

  const toHsrToon = (mat, gradientMap, emissiveIntensity) => {
    const toon = new THREE.MeshToonMaterial({
      name: mat.name || "",
      color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
      map: mat.map || null,
      alphaMap: mat.alphaMap || null,
      normalMap: mat.normalMap || null,
      normalScale: mat.normalScale ? mat.normalScale.clone() : new THREE.Vector2(1, 1),
      gradientMap,
      transparent: !!mat.transparent,
      opacity: mat.opacity ?? 1,
      alphaTest: mat.alphaTest || 0,
      side: mat.side ?? THREE.FrontSide,
      vertexColors: !!mat.vertexColors,
      depthWrite: mat.depthWrite ?? true,
      depthTest: mat.depthTest ?? true,
    });
    if (toon.map) {
      toon.emissive.setHex(0xffffff);
      toon.emissiveMap = toon.map;
      toon.emissiveIntensity = emissiveIntensity;
    } else if (toon.color) {
      toon.emissive.copy(toon.color);
      toon.emissiveIntensity = emissiveIntensity;
    }
    toon.needsUpdate = true;
    mat.dispose();
    return toon;
  };

  let hasHsrMaterials = false;
  const materials = [];
  const upgraded = new Map();
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    if (obj.geometry && !obj.geometry.getAttribute("normal")) obj.geometry.computeVertexNormals();
    const isArr = Array.isArray(obj.material);
    const list = isArr ? obj.material : [obj.material];
    const nextList = list.map((origMat) => {
      if (!origMat) return origMat;
      if (upgraded.has(origMat)) return upgraded.get(origMat);
      let mat = origMat;
      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.needsUpdate = true;
      }
      const key = (mat.name || "").toLowerCase();
      if (HSR_EYE_NAMES.has(key)) {
        hasHsrMaterials = true;
        mat = toHsrToon(mat, hsrEyeRamp, 0.52);
      } else if (HSR_SKIN_NAMES.has(key)) {
        hasHsrMaterials = true;
        mat = toHsrToon(mat, hsrSkinRamp, key === "face_skin" ? 0.22 : 0.14);
      } else if (HSR_FACE_NAMES.has(key)) {
        hasHsrMaterials = true;
        mat = toHsrToon(mat, hsrEyeRamp, 0.18);
      } else if (HSR_BODY_NAMES.has(key)) {
        hasHsrMaterials = true;
        mat = toHsrToon(mat, hsrBodyRamp, 0.10);
      } else if (HSR_DARK_NAMES.has(key)) {
        hasHsrMaterials = true;
        mat = toHsrToon(mat, hsrDarkRamp, 0.16);
      } else if (HSR_METAL_NAMES.has(key)) {
        hasHsrMaterials = true;
        if ("envMapIntensity" in mat) mat.envMapIntensity = Math.max(mat.envMapIntensity || 1, 1.85);
        if (mat.color && mat.emissive) {
          const isObsidian = key.includes("obsidian");
          if (mat.map) {
            mat.emissive.setHex(0xffffff);
            mat.emissiveMap = mat.map;
          } else {
            mat.emissive.copy(mat.color);
          }
          mat.emissiveIntensity = isObsidian ? 0.14 : 0.08;
        }
        mat.needsUpdate = true;
      } else {
        if ("envMapIntensity" in mat) mat.envMapIntensity = Math.max(mat.envMapIntensity || 1, 1.2);
        // A little fill keeps the black dress, gold emblems, and blonde hair
        // readable under the office night lights without washing them out.
        if (mat.color && mat.emissive) {
          const hasEmissive = mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.001;
          if (!hasEmissive) {
            if (mat.map) {
              mat.emissive.setHex(0xffffff);
              mat.emissiveMap = mat.map;
              mat.emissiveIntensity = 0.08;
            } else {
              const lum = mat.color.r * 0.3 + mat.color.g * 0.5 + mat.color.b * 0.2;
              if (lum < 0.18) {
                mat.emissive.copy(mat.color);
                mat.emissiveIntensity = 0.16;
              } else if (lum > 0.55) {
                mat.emissive.copy(mat.color);
                mat.emissiveIntensity = 0.05;
              }
            }
          }
        }
        mat.needsUpdate = true;
      }
      upgraded.set(origMat, mat);
      materials.push(mat);
      return mat;
    });
    obj.material = isArr ? nextList : nextList[0];
  });
  if (hasHsrMaterials) {
    const nightUniform = { value: 0 };
    for (const mat of materials) {
      const key = (mat.name || "").toLowerCase();
      if (HSR_EYE_NAMES.has(key) || HSR_SKIN_NAMES.has(key) || HSR_FACE_NAMES.has(key) ||
          HSR_BODY_NAMES.has(key) || HSR_DARK_NAMES.has(key) || HSR_METAL_NAMES.has(key)) {
        styleGrokHsrMaterial(mat, key, nightUniform);
      }
    }
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      if (list.some((mat) => mat && mat.name && mat.name.startsWith("Face_"))) {
        obj.receiveShadow = false;
        obj.castShadow = false;
      }
    });
    const updateNight = () => {
      const hour = readSceneHour();
      const day = grokSmooth(5.5, 7.5, hour) * (1 - grokSmooth(16.8, 19.5, hour));
      nightUniform.value = 1 - day;
    };
    updateNight();
    model.userData.updateHsrLighting = updateNight;
  }
  if (hasHsrMaterials) {
    // Subtle warm rim-light fill so hair, shoulders, and obsidian dress pop cleanly.
    const rim = new THREE.PointLight(0xfff1dc, 0.42, 3.0, 2);
    rim.position.set(0.35 / Math.max(model.scale.x, 0.001), 1.48 / Math.max(model.scale.y, 0.001), -0.65 / Math.max(model.scale.z, 0.001));
    model.add(rim);
  }

  const nodes = {};
  for (const name of GROK_NODES) {
    const node = findNamedNode(model, name);
    if (!node) continue;
    nodes[name] = {
      node,
      parent: node.parent,
      position: node.position.clone(),
      rotation: node.rotation.clone(),
      scale: node.scale.clone(),
    };
  }
  let axePark = null;
  if (nodes.Axe) {
    // Measure the axe's local bounding box so we can stand it neatly on the
    // floor beside Grok's desk while she types instead of clipping the monitor.
    const axeObj = nodes.Axe.node;
    const savedParent = axeObj.parent;
    const savedPos = axeObj.position.clone();
    const savedRot = axeObj.rotation.clone();
    const savedScale = axeObj.scale.clone();
    model.add(axeObj);
    axeObj.position.set(0, 0, 0);
    axeObj.rotation.set(0, 0, 0);
    axeObj.scale.copy(savedScale);
    model.updateMatrixWorld(true);
    const axeBox = new THREE.Box3().setFromObject(axeObj);
    const sy = Math.max(model.scale.y, 0.001);
    const sx = Math.max(model.scale.x, 0.001);
    const sz = Math.max(model.scale.z, 0.001);
    const floorLift = Number.isFinite(axeBox.min.y) ? -axeBox.min.y / sy : 0;
    axePark = {
      position: new THREE.Vector3(0.54 / sx, floorLift, -0.06 / sz),
      rotation: new THREE.Euler(0.06, 0.35, -0.1),
    };
    if (savedParent) savedParent.add(axeObj);
    axeObj.position.copy(savedPos);
    axeObj.rotation.copy(savedRot);
    axeObj.scale.copy(savedScale);
    model.updateMatrixWorld(true);
  }
  let hipY = GROK_HEIGHT * 0.52;
  const hip = nodes.Leg_L || nodes.Leg_R;
  if (hip) {
    const hipWorld = new THREE.Vector3();
    hip.node.getWorldPosition(hipWorld);
    if (hipWorld.y > 0.2) hipY = hipWorld.y;
  }
  const articulated = !!(skinned && nodes.Arm_L && nodes.Arm_R && nodes.Forearm_L &&
    nodes.Forearm_R && nodes.Hand_L && nodes.Hand_R && nodes.Leg_L && nodes.Leg_R &&
    nodes.Shin_L && nodes.Shin_R && nodes.Skirt);
  const rig = { model, materials, nodes, hipY, axePark, articulated };
  if (articulated) {
    rig.seatedMorphs = prepareGrokSeatedSkirt(model, nodes);
    // Only the soles determine standing/walking ground contact. Cache those
    // vertices because Three.js otherwise retains the initial skinned bounds.
    rig.soles = [];
    model.traverse((obj) => {
      if (!obj.isSkinnedMesh) return;
      const pos = obj.geometry.attributes.position;
      const list = [];
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) < 0.16) {
          if (model.userData.v5Clean) {
            const si = obj.geometry.attributes.skinIndex, sw = obj.geometry.attributes.skinWeight;
            let foot = 0;
            for (let k = 0; k < 4; k++) {
              if (obj.skeleton.bones[si.getComponent(i, k)].name.startsWith("Shin_")) foot += sw.getComponent(i, k);
            }
            if (foot < 0.5) continue;
          }
          list.push(i);
        }
      }
      if (list.length) rig.soles.push({ obj, list });
      obj.frustumCulled = false;
    });
  }
  return rig;
}

function restoreGrokNodes(nodes) {
  for (const rest of Object.values(nodes)) {
    if (rest.parent && rest.node.parent !== rest.parent) {
      rest.parent.add(rest.node);
    }
    rest.node.position.copy(rest.position);
    rest.node.rotation.copy(rest.rotation);
    if (rest.scale) rest.node.scale.copy(rest.scale);
  }
}

function poseNode(nodes, name, rx, ry, rz, py = 0) {
  const rest = nodes[name];
  if (!rest) return false;
  rest.node.rotation.set(rest.rotation.x + rx, rest.rotation.y + ry, rest.rotation.z + rz);
  rest.node.position.set(rest.position.x, rest.position.y + py, rest.position.z);
  return true;
}

async function grokModelExists() {
  // The manifest is always present, so a missing .glb never 404s in the console.
  try {
    const res = await fetch("./assets/models/manifest.json", { cache: "no-store" });
    if (!res.ok) return false;
    const data = await res.json();
    return data.grok === true;
  } catch {
    return false;
  }
}

function loadGrokModel() {
  return fetch(GROK_MODEL_URL, { cache: "no-store" }).then((res) => {
    if (!res.ok) throw new Error("grok model unavailable");
    return res.arrayBuffer();
  }).then((buffer) => new Promise((resolve, reject) => {
    new GLTFLoader().parse(buffer, "", (gltf) => resolve(gltf.scene), reject);
  }));
}

/**
 * @param {object} bot status.json entry
 * @param {{ position: THREE.Vector3, rotation: number, monitorScreenMesh: THREE.Mesh }} slot
 * @param {THREE.Vector3} audience kept for API compatibility; the bot faces its monitor
 */
export function createCharacter(bot, slot, audience) {
  const root = new THREE.Group();
  root.position.copy(slot.position);
  root.rotation.y = slot.rotation;
  root.name = `bot-${bot.id}`;

  const model = buildModel(bot);
  const hover = new THREE.Group();
  hover.position.set(0, HOVER_Y, HOVER_Z);
  hover.rotation.order = "YXZ";
  // Model +Z along slot -Z: straight at this desk's monitor, level gaze.
  // `audience` is unused on purpose so existing callers keep the same signature.
  void audience;
  hover.rotation.y = Math.PI;
  hover.rotation.x = 0;
  hover.add(model.group);
  root.add(hover);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: canvasTexture(makeShadowCanvas()),
    transparent: true,
    depthWrite: false,
    opacity: 0.7,
    toneMapped: false,
  });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(model.baseRadius * 1.2, 40), shadowMat);
  // CircleGeometry lies in XY facing +Z. -90° X turns the normal to +Y.
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, SHADOW_Y, HOVER_Z);
  root.add(shadow);

  // Tags ride the hover so they bob with the bot. Gaze is level, so the
  // label group stays upright. Local Y is seat height minus HOVER_Y:
  // the name sits at 1.72 and the bubble at 2.92 plus a per-bot stagger,
  // high enough that a multi-line working bubble clears the name tag.
  const labels = new THREE.Group();
  labels.rotation.x = 0;
  hover.add(labels);

  const nameSprite = sprite(makeNameCanvas(bot.name), 1.62);
  nameSprite.position.set(0, NAME_Y - HOVER_Y, 0);
  nameSprite.userData.name = bot.name || "";
  labels.add(nameSprite);

  const bubbleStagger = (hueFromId(bot.id) % 3) * 0.14;
  let bubbleBaseY = BUBBLE_Y + bubbleStagger - HOVER_Y;
  const bubble = sprite(makeBubbleCanvas(bot.task), 2.05);
  bubble.position.set(0, bubbleBaseY, 0);
  bubble.visible = false;
  labels.add(bubble);

  const away = sprite(makeAwayCanvas(), 0.92);
  // Activity pill sits just above the name tag so it never covers the name.
  away.position.set(0, NAME_Y - HOVER_Y + 0.4, 0);
  away.visible = false;
  labels.add(away);

  let screenGlow = null;
  let mug = null;
  // Tiny coffee mug held while hanging out at the coffee bar.
  mug = new THREE.Group();
  const mugBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.065, 0.13, 12),
    new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.35, metalness: 0.04 }),
  );
  const mugTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.01, 12),
    new THREE.MeshStandardMaterial({ color: 0x4a2a18, roughness: 0.6 }),
  );
  mugTop.position.y = 0.066;
  const mugHandle = new THREE.Mesh(
    new THREE.TorusGeometry(0.04, 0.012, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.35 }),
  );
  mugHandle.position.x = 0.085;
  mug.add(mugBody, mugTop, mugHandle);
  mug.position.set(0.36, -0.2, 0.2);
  mug.visible = false;
  model.group.add(mug);

  const backMesh = slot.monitorBackMesh || null;
  const backMat = backMesh ? backMesh.material : null;
  const monitorLight = slot.monitorLight || null;
  const screenMesh = slot.monitorScreenMesh || null;
  const screenMat = screenMesh ? screenMesh.material : null;
  if (screenMesh && screenMesh.parent) {
    // Soft glow spilling from an active monitor.
    screenGlow = new THREE.PointLight(0x9ff5e6, 0, 2.4, 2);
    screenGlow.position.copy(screenMesh.position);
    screenGlow.position.z += 0.25;
    screenMesh.parent.add(screenGlow);
  }
  const phase = (hueFromId(bot.id) / 360) * Math.PI * 2;

  let state = "idle";
  // Life pose driven by main.js: mode "desk" | "dwell" | "walk".
  const life = { mode: "desk", kind: "desk", seated: false, walkPhase: 0 };

  let activityText = "";
  let task = bot.task || "";
  let ghost = false;
  let disposed = false;
  let grokRig = null;

  function placeLabels(nameY, bubbleY) {
    nameSprite.position.y = nameY - hover.position.y;
    bubble.position.y = bubbleY + bubbleStagger - hover.position.y;
    away.position.y = nameY - hover.position.y + 0.4;
  }

  function mountGrok(rig) {
    if (disposed) return;
    grokRig = rig;
    while (model.group.children.length) model.group.remove(model.group.children[0]);
    model.group.add(rig.model);
    // Attach a properly scaled coffee mug to Grok-chan's left hand/forearm
    // socket so it tracks her holding/sipping motion without clipping.
    const mugHost = rig.nodes.Hand_L?.node || rig.nodes.Forearm_L?.node || rig.nodes.Arm_L?.node || rig.model;
    rig.model.updateMatrixWorld(true);
    const hostWorldScale = new THREE.Vector3(1, 1, 1);
    mugHost.getWorldScale(hostWorldScale);
    const invScale = (rig.articulated ? 0.46 : 0.56) / Math.max(hostWorldScale.y, 0.001);
    mug.scale.setScalar(invScale);
    mugHost.add(mug);
    if (rig.nodes.Hand_L) {
      mug.position.set(0, -0.02 / Math.max(hostWorldScale.y, 0.001), 0.05 / Math.max(hostWorldScale.z, 0.001));
    } else if (mugHost !== rig.model) {
      const hostBox = new THREE.Box3().setFromObject(mugHost);
      const palmWorld = new THREE.Vector3(
        (hostBox.min.x + hostBox.max.x) * 0.5,
        hostBox.min.y + 0.03,
        (hostBox.min.z + hostBox.max.z) * 0.5 + 0.04,
      );
      mugHost.worldToLocal(palmWorld);
      mug.position.copy(palmWorld);
    } else {
      mug.position.set(0.24, 0.88, 0.18);
    }
    mug.rotation.set(0, 0, 0);
    if (rig.articulated) {
      mug.name = "coffee-mug";
      for (const part of [mugBody, mugHandle]) {
        part.material.emissive.setHex(0xf4efe6);
        part.material.emissiveIntensity = 0.35;
      }
      // Smoother porcelain cup, sized to the VRoid hand.
      mugBody.geometry.dispose();
      mugBody.geometry = new THREE.CylinderGeometry(0.075, 0.065, 0.13, 24);
      mugTop.geometry.dispose();
      mugTop.geometry = new THREE.CylinderGeometry(0.064, 0.064, 0.01, 24);
      mugHandle.geometry.dispose();
      mugHandle.geometry = new THREE.TorusGeometry(0.04, 0.012, 8, 20);
    }
    model.materials.length = 0;
    model.materials.push(...rig.materials);
    shadow.scale.setScalar(1.35);
    hover.position.set(0, 0, 0);
    bubbleBaseY = GROK_BUBBLE_Y + bubbleStagger;
    placeLabels(GROK_NAME_Y, GROK_BUBBLE_Y);
  }

  function groundGrok(minLocalY) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(grokRig.model);
    const localMin = box.min.y - root.position.y;
    hover.position.y += minLocalY - localMin;
  }

  if (bot.id === "grok") {
    grokModelExists().then((exists) => {
      if (!exists || disposed) return null;
      return loadGrokModel();
    }).then((scene) => {
      if (!scene || disposed) return;
      mountGrok(prepareGrokModel(scene));
    }).catch(() => {
      // Missing or unreadable model: keep the sphere placeholder and stay quiet.
    });
  }
  let retryTimer = 0;
  let avatarUrl = "";

  function setGhost(next) {
    if (next === ghost) return;
    ghost = next;
    for (const mat of model.materials) {
      mat.opacity = next ? 0.32 : 1;
      mat.transparent = next;
      mat.depthWrite = !next;
      mat.needsUpdate = true;
    }
  }

  function watchAvatar(url) {
    window.clearTimeout(retryTimer);
    avatarUrl = url;
    const attempt = () => {
      if (disposed || avatarUrl !== url) return;
      loadImage(url).then((image) => {
        if (disposed || avatarUrl !== url) {
          image.close?.();
          return;
        }
        model.applyAvatarImage(image);
        image.close?.();
      }).catch(() => {
        if (disposed || avatarUrl !== url) return;
        retryTimer = window.setTimeout(attempt, AVATAR_RETRY_MS);
      });
    };
    attempt();
  }

  function refreshPill() {
    // Idle / away bots stay full opacity and lively. Floating activity
    // pills are reserved for working bots' task bubbles only.
    setGhost(false);
    away.visible = false;
  }

  function apply(next) {
    state = next.state || "idle";
    refreshPill();
    bubble.visible = state === "working";
    nameSprite.visible = true;

    if ((next.name || "") !== nameSprite.userData.name) {
      nameSprite.userData.name = next.name || "";
      replaceSpriteMap(nameSprite, makeNameCanvas(next.name), 1.62);
    }

    if ((next.task || "") !== task) {
      task = next.task || "";
      replaceSpriteMap(bubble, makeBubbleCanvas(task), 2.05);
    }

    if (model.applyAvatarImage) {
      const url = next.avatar || `assets/avatars/${next.id || bot.id}.png`;
      if (url !== avatarUrl) watchAvatar(url);
    }
    setScreen(screenMat, state, 0, phase);
  }

  function deskShadow() {
    shadow.position.y = SHADOW_Y;
  }


  function animateArticulatedGrok(time, sitting, working, bodyBob) {
    const rig = grokRig;
    rig.model.userData.updateHsrLighting?.();
    const nodes = rig.nodes;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const walking = life.mode === "walk";
    const coffee = life.mode === "dwell" && life.kind === "coffee";
    const sway = Math.sin(time * 0.85 + phase);

    // Correct the VRoid A-pose: bring the upper arms inward so they hang
    // naturally beside the skirt. Keep the axe-side arm slightly farther out.
    const v5 = !!rig.model.userData.v5Clean;
    const relaxedArms = !v5 && !sitting && !coffee && !(life.mode === "dwell" && life.kind === "stretch");
    if (relaxedArms) {
      const chatting = life.mode === "dwell" && (life.kind === "chat" || life.kind === "cooler");
      nodes.Arm_L.node.rotation.z -= chatting ? 0.24 : 0.22;
      nodes.Arm_R.node.rotation.z += 0.16;
      nodes.Forearm_L.node.rotation.z -= chatting ? 0.02 : 0.04;
      nodes.Forearm_R.node.rotation.z += 0.02;
    }

    if (walking) {
      // Bend each knee mainly while that leg swings forward, with a softer,
      // slightly shorter stride that stays inside the skirt.
      const p = life.walkPhase;
      for (const [side, offset] of [["L", 0], ["R", Math.PI]]) {
        const q = p + offset;
        const forward = Math.sin(q);
        const swing = Math.max(0, Math.cos(q));
        const knee = 0.06 + 0.62 * swing * swing;
        const strideScale = v5 ? 0.72 : 1;
        poseNode(nodes, "Leg_" + side, (-0.36 * forward - 0.10 * swing) * strideScale, 0, 0);
        poseNode(nodes, "Shin_" + side, knee * strideScale, 0, 0);
      }
      const lag = Math.sin(p - 0.8);
      poseNode(nodes, "Twintail_L", 0.12 + 0.10 * Math.sin(2 * p - 0.7), 0, 0.04 + lag * 0.09);
      poseNode(nodes, "Twintail_R", 0.12 + 0.10 * Math.sin(2 * p - 0.9), 0, -0.04 + lag * 0.09);
      poseNode(nodes, "Skirt", 0.025 + lag * 0.045, -Math.sin(p) * 0.035, lag * 0.035);
      poseNode(nodes, "Forearm_L", -0.22 - 0.22 * Math.max(0, Math.sin(p)), 0, -0.04);
      poseNode(nodes, "Forearm_R", -0.18 - 0.12 * Math.max(0, -Math.sin(p)), 0, 0.02);
    } else if (!sitting) {
      // Gentle contrapposto without lifting either foot noticeably.
      poseNode(nodes, "Leg_L", -0.015 - 0.018 * (1 + sway), 0, -0.018);
      poseNode(nodes, "Leg_R", -0.015 - 0.018 * (1 - sway), 0, 0.018);
      poseNode(nodes, "Shin_L", 0.025 + 0.025 * (1 + sway), 0, 0);
      poseNode(nodes, "Shin_R", 0.025 + 0.025 * (1 - sway), 0, 0);
      nodes.Torso.node.scale.set(1, 1 + Math.sin(time * 1.65 + phase) * 0.006, 1);
    }

    for (const mesh of rig.seatedMorphs) mesh.morphTargetInfluences[0] = sitting ? 1 : 0;
    if (rig.deskCorrections) {
      for (const mesh of rig.deskCorrections) {
        mesh.morphTargetInfluences[0] = sitting ? 1 : 0;
        mesh.morphTargetInfluences[1] = sitting && life.mode === "desk" ? 1 : 0;
      }
    }

    hover.position.x = 0;
    hover.position.z = 0;
    if (sitting) {
      // Hip joint sits just above the cushion; moving slightly forward keeps
      // the back, bow, and twintails clear of the chair back.
      const hipTarget = life.seated ? 0.385 : 0.595;
      const thigh = life.seated ? -1.48 : -1.255;
      poseNode(nodes, "Leg_L", thigh, 0.025, 0.015);
      poseNode(nodes, "Leg_R", thigh, -0.025, -0.015);
      poseNode(nodes, "Shin_L", -thigh + (life.seated ? 0.10 : 0), 0, 0);
      poseNode(nodes, "Shin_R", -thigh + (life.seated ? 0.10 : 0), 0, 0);
      poseNode(nodes, "Skirt", 0, 0, 0);
      model.group.rotation.set(0, 0, 0);
      hover.position.y = hipTarget - rig.hipY;
      // hover is rotated by PI, so its local +Z points toward the desk.
      hover.position.z = life.seated ? 0 : (v5 ? -0.095 : -0.065);
      if (working) {
        nodes.Torso.node.rotation.x += v5 ? 0.18 : 0.12;
        nodes.Torso.node.rotation.y *= 0.35;
        nodes.Torso.node.rotation.z *= 0.35;
      }
      // Sweep the long twintails a little forward and outward, away from the
      // chair back.
      nodes.Twintail_L.node.rotation.x -= 0.10;
      nodes.Twintail_R.node.rotation.x -= 0.10;
    }

    if (v5) {
      // The approved mesh is modeled mid-stride. Bring both legs under her
      // hips before applying the standing, walking, or seated animation.
      for (const side of ["L", "R"]) {
        const leg = nodes["Leg_" + side];
        const shin = nodes["Shin_" + side];
        const upper = shin.position;
        const lower = side === "L" ? V(-0.035, -0.40, 0.075) : V(0.030, -0.36, -0.085);
        const upperAngle = Math.atan2(-upper.z, -upper.y);
        const lowerAngle = Math.atan2(-lower.z, -lower.y);
        const upperRoll = Math.atan2(upper.x, -upper.y);
        leg.node.rotation.x -= upperAngle;
        leg.node.rotation.z -= upperRoll;
        shin.node.rotation.x += upperAngle - lowerAngle;
        shin.node.rotation.z += upperRoll - Math.atan2(lower.x, -lower.y);
      }
    }

    root.updateMatrixWorld(true);

    const frameQuat = () => {
      const q = root.getWorldQuaternion(new THREE.Quaternion());
      return q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI));
    };
    let frame = frameQuat();
    const point = (x, y, z) => root.localToWorld(V(-x, y, -z));
    const direction = (x, y, z) => V(x, y, z).applyQuaternion(frame).normalize();

    if (!sitting) {
      // Ground on the actual deformed soles, excluding the axe and coffee mug.
      let minY = Infinity;
      const v = new THREE.Vector3();
      for (const { obj, list } of rig.soles) {
        for (const i of list) {
          obj.getVertexPosition(i, v);
          v.applyMatrix4(obj.matrixWorld);
          if (v.y < minY) minY = v.y;
        }
      }
      if (Number.isFinite(minY)) {
        hover.position.y += root.position.y - minY;
      }
      root.updateMatrixWorld(true);
    }

    if (v5 && !sitting && !(life.mode === "dwell" && life.kind === "stretch")) {
      // Relax both arms beside the skirt while retaining the walking swing.
      for (const side of (coffee ? ["R"] : ["L", "R"])) {
        const sign = side === "L" ? 1 : -1;
        const swing = walking ? Math.sin(life.walkPhase) * (side === "L" ? 0.055 : -0.035) : Math.sin(time * 1.05 + phase) * 0.006;
        const shoulder = nodes["Arm_" + side].node.getWorldPosition(V(0, 0, 0));
        const target = shoulder.clone().add(V(sign * (side === "R" ? 0.145 : 0.115), -0.310, (side === "R" ? 0.015 : 0.065) + swing).applyQuaternion(frame));
        solveGrokArm(rig, side, target, direction(sign * 0.35, -0.15, -1),
          direction(-sign, 0, 0), direction(sign * 0.08, -1, 0.18));
      }
    }

    let sip = 0;
    if (coffee) {
      const sipPhase = (time * 0.19 + phase / (Math.PI * 2)) % 1;
      const sipRaw = sipPhase < 0.34 ? Math.sin((sipPhase / 0.34) * Math.PI) : 0;
      sip = sipRaw * sipRaw * (3 - 2 * sipRaw);
    }

    if (sitting) {
      const cycle = (time * 0.28 + phase / (Math.PI * 2)) % 1;
      // Smoothly blend between lively typing bursts and reading pauses.
      const burst = working
        ? 1 - 0.82 * grokSmooth(0.66, 0.74, cycle) * (1 - grokSmooth(0.94, 1, cycle))
        : 0;
      for (const side of ["L", "R"]) {
        const sign = side === "L" ? 1 : -1;
        const offset = side === "L" ? 0 : Math.PI;
        const tap = (0.5 + 0.5 * Math.sin(time * 12.5 + phase + offset)) * burst;
        const drift = Math.sin(time * 3.1 + phase + offset) * 0.009 * burst;
        let target;
        if (life.seated) {
          target = point(sign * 0.12, 0.47, 0.25);
        } else {
          // Keyboard center is x=0.05, z=0.51 in character coordinates;
          // key tops are at y=0.801. Put palms over the near half of the keys.
          target = point(0.05 + sign * 0.078 + drift, (v5 ? 0.825 : 0.824) + tap * 0.018, (v5 ? 0.420 : 0.465) + Math.cos(time * 6.2 + offset) * 0.006 * burst);
        }
        const fingers = v5
          ? direction(-sign * 0.08, -0.04 + tap * 0.12, 1)
          : direction(-sign * 0.12, -0.16 + tap * 0.20, 1);
        const palm = direction(-sign * 0.10, -1, 0);
        solveGrokArm(rig, side, target, life.seated ? direction(sign * 0.65, -1, -0.35) : direction(sign * 1.0, -0.30, -0.20), palm, fingers);
      }
    }

    if (coffee) {
      const head = nodes.Head.node;
      head.updateWorldMatrix(true, false);
      // Mouth position relative to the head pivot, in model units.
      const mouth = head.localToWorld(v5 ? V(0, -0.014, 0.088) : V(0, 0.078, 0.116));
      const tilt = -0.36 * sip;
      const mugQuat = frame.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), tilt));

      const holdCenter = point(0.105 + sway * 0.006, 1.075 + hover.position.y + Math.sin(time * 1.65 + phase) * 0.004, 0.235);
      // At the peak, the near rim of the cup meets her lips.
      const rimOffset = V(0, 0.030, -0.034).applyQuaternion(mugQuat);
      const sipCenter = mouth.clone().sub(rimOffset).add(V(0, v5 ? -0.012 : -0.002, v5 ? 0.035 : 0.018).applyQuaternion(frame));
      const center = holdCenter.lerp(sipCenter, sip);

      // The handle points toward her left hand; the palm rests against it.
      const handleDir = V(1, 0, 0).applyQuaternion(mugQuat);
      const palm = handleDir.clone().negate();
      const fingers = v5
        ? direction(-0.25 - 0.25 * sip, 0.35 - 0.30 * sip, 0.90).normalize()
        : direction(0.10, -0.10 + 0.15 * sip, 1);
      const palmOffset = v5 ? fingers.clone().multiplyScalar(0.047) : V(0, 0, 0);
      const gripDistance = v5 ? 0.070 + 0.012 * (1 - sip) : 0.080;
      // Keep the wide left cuff behind the cup while she holds it.
      const cuffClearance = v5 ? V(0, 0.008, 0.042).multiplyScalar(1 - sip).applyQuaternion(frame) : V(0, 0, 0);
      const handTarget = center.clone().addScaledVector(handleDir, gripDistance).sub(palmOffset).sub(cuffClearance);
      rig.naturalForearmTwist = v5;
      solveGrokArm(rig, "L", handTarget,
        v5 ? direction(0.65, -1, 0.15) : direction(0.85 + 0.45 * sip, -1 + 0.25 * sip, -0.15),
        palm, fingers);
      rig.naturalForearmTwist = false;

      const hand = nodes.Hand_L.node;
      hand.updateWorldMatrix(true, false);
      const actualHand = hand.getWorldPosition(new THREE.Vector3());
      const attachedCenter = actualHand.add(palmOffset).addScaledVector(handleDir, -gripDistance).add(cuffClearance);
      mug.position.copy(hand.worldToLocal(attachedCenter));
      setGrokWorldQuaternion(mug, mugQuat);
    }

    if (nodes.Axe) {
      const axe = nodes.Axe.node;
      const parked = axe.parent === rig.model;
      if (parked) {
        // Stand upright beside the chair, with the broad blade turned along
        // the cubicle so it clears both the desk and the divider.
        const atDesk = life.mode === "desk";
        const x = atDesk ? 0.74 : -0.62;
        const z = atDesk ? -0.16 : 0;
        const yaw = atDesk ? Math.PI / 2 : 0.35;
        const q = frame.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)));
        axe.position.copy(axe.parent.worldToLocal(point(x, 0, z)));
        setGrokWorldQuaternion(axe, q);
      } else {
        // Keep a relaxed, nearly upright grip while the arm swings.
        const hand = nodes.Hand_R.node;
        const palmWorld = hand.getWorldPosition(new THREE.Vector3());
        const swing = walking ? Math.sin(life.walkPhase) * 0.07 : Math.sin(time * 1.05 + phase) * 0.025;
        const tilt = new THREE.Euler(-0.10 + swing, 0.18, 0.10, "XYZ");
        const q = frame.clone().multiply(new THREE.Quaternion().setFromEuler(tilt));
        setGrokWorldQuaternion(axe, q);
        const scale = axe.getWorldScale(new THREE.Vector3());
        const grip = V(0, v5 ? 0.98 : -rig.nodes.Axe.position.y, 0).multiply(scale).applyQuaternion(q);
        const origin = palmWorld.clone().sub(grip);
        if (v5) {
          const handQ = hand.getWorldQuaternion(new THREE.Quaternion());
          origin.addScaledVector(V(-0.007, 0.038, 0.095).applyQuaternion(handQ), scale.x);
        }
        // Slide the handle slightly through the grip if its tip would touch
        // the floor, keeping the axe upright and the character grounded.
        const clearance = root.position.y + 0.025;
        if (origin.y < clearance) {
          const axis = V(0, 1, 0).applyQuaternion(q);
          origin.addScaledVector(axis, (clearance - origin.y) / Math.max(axis.y, 0.5));
        }
        axe.position.copy(axe.parent.worldToLocal(origin));
        axe.updateMatrixWorld(true);
      }
    }
    root.updateMatrixWorld(true);
    if (sitting && life.mode === "desk" && !rig.deskCorrections) fitGrokToDesk(rig, root);
    clearGrokSleeves(rig, root, sitting && life.mode === "desk");
  }

  function step(time, dt) {
    const working = state === "working" && life.mode === "desk";
    let bob = 0;
    let sx = 1;
    let sy = 1;
    let rx = 0;
    let ry = 0;
    let rz = 0;
    let lift = 0;

    if (life.mode === "walk") {
      // Cute rhythmic hop-stroll: arc up on every hop, squash on landing,
      // lean forward into the direction of travel.
      const hop = Math.abs(Math.sin(life.walkPhase));
      lift = hop * 0.26;
      sy = 1 + (hop - 0.45) * 0.16;
      sx = 1 / Math.sqrt(sy);
      rx = 0.16;
      rz = Math.sin(life.walkPhase) * 0.08;
    } else if (working) {
      // Typing bursts (fast bob + squash) alternating with reading pauses.
      const cycle = (time * 0.23 + phase / (Math.PI * 2)) % 1;
      const burst = cycle < 0.68 ? 1 : 0.18;
      const typeSpeed = 11 + 3 * Math.sin(phase);
      const tap = Math.sin(time * typeSpeed + phase);
      bob = tap * 0.05 * burst + Math.sin(time * 1.6 + phase) * 0.02;
      const stretch = 1 + tap * 0.07 * burst;
      sy = stretch;
      sx = 1 / Math.sqrt(stretch);
      // Forward focus lean toward the monitor (local -Z of root = model... hover flips).
      rx = -(0.1 + 0.05 * burst) + Math.sin(time * 1.9 + phase) * 0.03;
      // Side-to-side scan as if reading across the screen / glancing at notes.
      ry = Math.sin(time * 0.85 + phase) * 0.26 + Math.sin(time * 2.3 + phase * 1.7) * 0.06 * burst;
      rz = Math.sin(time * 2.6 + phase) * 0.07 * burst;
      // Periodic "aha!" hop and a brief happy swivel, staggered per bot.
      const period = 6.5 + (phase % 1.7);
      const t = (time + phase * 1.3) % period;
      if (t < 0.55) {
        const u = t / 0.55;
        lift = Math.sin(Math.PI * u) * 0.3;
        rz += Math.sin(Math.PI * 2 * u) * 0.18;
      }
      const t2 = (time + phase * 2.1 + 3.1) % (period + 2.3);
      if (t2 < 0.9) {
        const u = t2 / 0.9;
        ry += Math.sin(Math.PI * u) * 0.55 * (phase > Math.PI ? 1 : -1);
      }
    } else if (life.mode === "dwell") {
      const k = life.kind;
      if (k === "couch") {
        // Relaxed lean-back sway, cozy bob, occasional look-around.
        bob = Math.sin(time * 1.1 + phase) * 0.035;
        rx = 0.16 + Math.sin(time * 0.8 + phase) * 0.05;
        rz = Math.sin(time * 0.7 + phase) * 0.09;
        ry = Math.sin(time * 0.35 + phase) * 0.3;
      } else if (k === "coffee") {
        // Bouncy sipping / chatting bob.
        const b = Math.abs(Math.sin(time * 2.4 + phase));
        lift = b * 0.09;
        rx = 0.08 + Math.max(0, Math.sin(time * 1.2 + phase)) * 0.16;
        ry = Math.sin(time * 0.9 + phase) * 0.22;
      } else if (k === "cooler") {
        lift = Math.abs(Math.sin(time * 2.0 + phase)) * 0.07;
        ry = Math.sin(time * 1.3 + phase) * 0.38;
        rz = Math.sin(time * 1.3 + phase) * 0.06;
      } else if (k === "whiteboard") {
        // Nodding and pondering tilt, looking up at the board.
        rx = -0.2 + Math.sin(time * 1.5 + phase) * 0.07;
        rz = 0.12 + Math.sin(time * 0.6 + phase) * 0.1;
        bob = Math.sin(time * 1.2 + phase) * 0.025;
      } else if (k === "bookcase") {
        // Curious lean / tilt browsing the shelves.
        rz = Math.sin(time * 0.55 + phase) * 0.24;
        rx = -0.08 + Math.sin(time * 1.1 + phase) * 0.05;
        ry = Math.sin(time * 0.4 + phase) * 0.18;
        bob = Math.sin(time * 1.4 + phase) * 0.03;
      } else if (k === "stretch") {
        const wave = Math.sin(time * 1.4 + phase);
        sy = 1.08 + wave * 0.08;
        sx = 1 / Math.sqrt(sy);
        rx = -0.12 + wave * 0.06;
        lift = Math.max(0, wave) * 0.08;
      } else if (k === "chat") {
        ry = Math.sin(time * 1.6 + phase) * 0.42;
        rx = Math.sin(time * 2.2 + phase) * 0.08;
        bob = Math.sin(time * 1.3 + phase) * 0.03;
      } else if (k === "bounce") {
        lift = Math.abs(Math.sin(time * 3.1 + phase)) * 0.16;
        rz = Math.sin(time * 3.1 + phase) * 0.12;
        sy = 1 + Math.sin(time * 3.1 + phase) * 0.06;
      } else if (k === "snack") {
        const b = Math.abs(Math.sin(time * 2.6 + phase));
        lift = b * 0.08;
        rx = 0.1 + Math.max(0, Math.sin(time * 1.4 + phase)) * 0.18;
        ry = Math.sin(time * 0.8 + phase) * 0.2;
      } else if (k === "arcade") {
        ry = Math.sin(time * 4.2 + phase) * 0.16;
        rx = -0.08 + Math.sin(time * 5.1 + phase) * 0.05;
        lift = Math.abs(Math.sin(time * 3.4 + phase)) * 0.07;
      } else if (k === "rail") {
        rx = -0.16 + Math.sin(time * 0.7 + phase) * 0.04;
        ry = Math.sin(time * 0.45 + phase) * 0.28;
        bob = Math.sin(time * 1.1 + phase) * 0.02;
      } else {
        // Lounge: cheerful idle bounce and look-around.
        lift = Math.abs(Math.sin(time * 2.2 + phase)) * 0.1;
        ry = Math.sin(time * 0.7 + phase) * 0.4;
        rz = Math.sin(time * 1.8 + phase) * 0.05;
      }
    } else {
      bob = Math.sin(time * 1.6 + phase) * 0.03;
    }

    if (grokRig) {
      restoreGrokNodes(grokRig.nodes);
      const sitting = life.mode === "desk" || life.seated;
      const breathe = Math.sin(time * 1.65 + phase) * 0.01;
      const sway = Math.sin(time * 0.85 + phase);
      let bodyBob = breathe;
      let bodyYaw = 0;
      let bodyPitch = 0;
      let bodyRoll = 0;
      const nodes = grokRig.nodes;
      const hasLimbs = !!(nodes.Leg_L || nodes.Leg_R || nodes.Arm_L || nodes.Arm_R);
      const parkAxe = () => {
        if (!nodes.Axe || !grokRig.axePark) return;
        const axeObj = nodes.Axe.node;
        if (axeObj.parent !== grokRig.model) grokRig.model.add(axeObj);
        axeObj.position.copy(grokRig.axePark.position);
        axeObj.rotation.copy(grokRig.axePark.rotation);
      };
      mug.rotation.set(0, 0, 0);

      if (life.mode === "walk") {
        // Fluid anime stride: opposite arm/leg swing, trailing knee bend,
        // subtle torso counter-twist, and trailing twintail/skirt lag.
        const stride = Math.sin(life.walkPhase);
        const swing = Math.sin(life.walkPhase + Math.PI);
        const lag = Math.sin(life.walkPhase - 0.55);
        poseNode(nodes, "Leg_L", stride * 0.52, 0, 0);
        poseNode(nodes, "Leg_R", swing * 0.52, 0, 0);
        poseNode(nodes, "Shin_L", Math.max(0, -stride) * 0.48, 0, 0);
        poseNode(nodes, "Shin_R", Math.max(0, -swing) * 0.48, 0, 0);
        poseNode(nodes, "Torso", 0.05, -stride * 0.09, stride * 0.03);
        poseNode(nodes, "Arm_L", swing * 0.44, 0, 0.03);
        poseNode(nodes, "Arm_R", stride * 0.28, 0, -0.03);
        poseNode(nodes, "Forearm_L", -0.24 - Math.max(0, -swing) * 0.26, 0, 0);
        poseNode(nodes, "Forearm_R", -0.2 - Math.max(0, -stride) * 0.14, 0, 0);
        poseNode(nodes, "Twintail_L", 0.1 + Math.abs(lag) * 0.18, 0, 0.1 + lag * 0.12);
        poseNode(nodes, "Twintail_R", 0.1 + Math.abs(lag) * 0.18, 0, -0.1 + lag * 0.12);
        poseNode(nodes, "Skirt", lag * 0.07, -stride * 0.04, lag * 0.045);
        poseNode(nodes, "Head", 0.03, stride * 0.06, -stride * 0.02);
        bodyBob = Math.abs(stride) * 0.034;
        bodyPitch = nodes.Torso ? 0.02 : 0.045;
      } else if (working) {
        // Expressive typing bursts alternating with brief reading/thinking pauses.
        const cycle = (time * 0.28 + phase / (Math.PI * 2)) % 1;
        const burst = cycle < 0.72 ? 1 : 0.2;
        const typeSpeed = 12.5;
        const tapL = Math.sin(time * typeSpeed + phase) * 0.16 * burst;
        const tapR = Math.sin(time * typeSpeed + phase + Math.PI * 0.85) * 0.16 * burst;
        const lean = 0.09 + 0.05 * burst + Math.sin(time * 2.1 + phase) * 0.02;
        const glance = Math.sin(time * 0.9 + phase) * 0.22 + Math.sin(time * 2.4 + phase) * 0.05 * burst;
        const nod = Math.sin(time * 3.2 + phase) * 0.045 * burst;
        if (nodes.Torso) {
          poseNode(nodes, "Torso", lean, Math.sin(time * 0.7 + phase) * 0.05, Math.sin(time * 2.2 + phase) * 0.025 * burst);
        } else {
          bodyPitch = lean * 0.7;
        }
        poseNode(nodes, "Head", -0.06 + nod, glance, Math.sin(time * 1.1 + phase) * 0.04);
        // In +Z-forward right-handed space, Arm_L (+X) reaches INWARD toward
        // the keyboard with negative ry/rz, and Arm_R (-X) with positive ry/rz.
        if (nodes.Forearm_L || nodes.Forearm_R) {
          poseNode(nodes, "Arm_L", -0.58 + tapL * 0.32, -0.22, -0.14);
          poseNode(nodes, "Arm_R", -0.58 + tapR * 0.32, 0.22, 0.14);
          poseNode(nodes, "Forearm_L", -0.86 + tapL * 1.1, -0.18, 0);
          poseNode(nodes, "Forearm_R", -0.86 + tapR * 1.1, 0.18, 0);
        } else {
          poseNode(nodes, "Arm_L", -0.92 + tapL, -0.26, -0.18);
          poseNode(nodes, "Arm_R", -0.92 + tapR, 0.26, 0.18);
        }
        poseNode(nodes, "Twintail_L", 0.05 + Math.abs(tapL) * 0.25, 0, 0.08 + Math.sin(time * 2.2 + phase) * 0.07 * burst);
        poseNode(nodes, "Twintail_R", 0.05 + Math.abs(tapR) * 0.25, 0, -0.08 + Math.sin(time * 2.2 + phase + 0.6) * 0.07 * burst);
        poseNode(nodes, "Skirt", 0.02, 0, Math.sin(time * 1.4 + phase) * 0.03);
        parkAxe();
      } else if (life.mode === "dwell" && life.kind === "coffee") {
        // Real coffee holding & sipping cycle with mug anchored to Hand_L/Forearm_L.
        const sipPhase = (time * 0.19 + phase / (Math.PI * 2)) % 1;
        const sipRaw = sipPhase < 0.34 ? Math.sin((sipPhase / 0.34) * Math.PI) : 0;
        const sip = sipRaw * sipRaw * (3 - 2 * sipRaw);
        const holdArmX = nodes.Forearm_L ? -0.45 - sip * 0.48 : -0.78 - sip * 0.52;
        const holdForearmX = -0.88 - sip * 0.48;
        poseNode(nodes, "Torso", 0.02 + breathe * 1.5 - sip * 0.03, sway * 0.05, sway * 0.025);
        poseNode(nodes, "Head", 0.04 + sip * 0.12, Math.sin(time * 0.55 + phase) * 0.16 * (1 - sip * 0.7), sway * 0.03);
        poseNode(nodes, "Arm_L", holdArmX, -(0.22 + sip * 0.16), -0.08);
        poseNode(nodes, "Forearm_L", holdForearmX, -(0.18 + sip * 0.14), 0);
        poseNode(nodes, "Arm_R", 0.04 + Math.sin(time * 1.1 + phase) * 0.04, 0, -0.04);
        poseNode(nodes, "Forearm_R", -0.22, 0, 0);
        poseNode(nodes, "Twintail_L", 0.03 + sip * 0.05, 0, 0.06 + Math.sin(time * 1.2 + phase) * 0.05);
        poseNode(nodes, "Twintail_R", 0.03 + sip * 0.05, 0, -0.06 + Math.sin(time * 1.2 + phase + 0.5) * 0.05);
        poseNode(nodes, "Skirt", Math.sin(time * 1.0 + phase) * 0.03, 0, sway * 0.03);
        // Counter-pitch mug slightly so coffee stays level while holding and tilts naturally on sip.
        mug.rotation.set(-(holdArmX + (nodes.Forearm_L ? holdForearmX : 0)) - sip * 0.28, 0, 0);
        parkAxe();
      } else if (life.mode === "dwell" && life.kind === "couch") {
        // Cozy relaxed lean-back on the lounge couch.
        const look = Math.sin(time * 0.35 + phase) * 0.26;
        poseNode(nodes, "Torso", -0.14 + breathe * 1.4, look * 0.18, sway * 0.03);
        poseNode(nodes, "Head", 0.06 + Math.sin(time * 0.7 + phase) * 0.03, look, sway * 0.04);
        poseNode(nodes, "Arm_L", -0.32, 0.12, 0.14);
        poseNode(nodes, "Arm_R", -0.32, -0.12, -0.14);
        poseNode(nodes, "Forearm_L", -0.58, 0.14, 0);
        poseNode(nodes, "Forearm_R", -0.58, -0.14, 0);
        poseNode(nodes, "Twintail_L", 0.06, 0, 0.1 + Math.sin(time * 0.9 + phase) * 0.04);
        poseNode(nodes, "Twintail_R", 0.06, 0, -0.1 + Math.sin(time * 0.9 + phase + 0.5) * 0.04);
        poseNode(nodes, "Skirt", -0.04, 0, sway * 0.02);
        parkAxe();
      } else if (life.mode === "dwell" && (life.kind === "chat" || life.kind === "cooler")) {
        // Animated conversational gestures, nodding, and shifting weight.
        const gL = Math.max(0, Math.sin(time * 2.1 + phase));
        const gR = Math.max(0, Math.sin(time * 2.1 + phase + Math.PI));
        poseNode(nodes, "Torso", 0.03 + breathe, Math.sin(time * 1.1 + phase) * 0.1, sway * 0.035);
        poseNode(nodes, "Head", Math.sin(time * 2.6 + phase) * 0.08, Math.sin(time * 1.3 + phase) * 0.28, sway * 0.05);
        poseNode(nodes, "Arm_L", -0.38 - gL * 0.34, 0.16, 0.06);
        poseNode(nodes, "Forearm_L", -0.65 - gL * 0.42, 0.14, 0);
        poseNode(nodes, "Arm_R", -0.12 - gR * 0.24, -0.08, -0.05);
        poseNode(nodes, "Forearm_R", -0.35 - gR * 0.3, -0.08, 0);
        poseNode(nodes, "Twintail_L", 0.04 + gL * 0.08, 0, 0.08 + Math.sin(time * 1.8 + phase) * 0.07);
        poseNode(nodes, "Twintail_R", 0.04 + gR * 0.08, 0, -0.08 + Math.sin(time * 1.8 + phase + 0.5) * 0.07);
        poseNode(nodes, "Skirt", Math.sin(time * 1.5 + phase) * 0.04, 0, sway * 0.035);
      } else if (life.mode === "dwell" && (life.kind === "whiteboard" || life.kind === "bookcase")) {
        // Thoughtful pondering pose: hand near chin, head tilted up scanning.
        poseNode(nodes, "Torso", -0.03 + breathe, Math.sin(time * 0.45 + phase) * 0.08, 0.03);
        poseNode(nodes, "Head", -0.14 + Math.sin(time * 1.1 + phase) * 0.05, Math.sin(time * 0.55 + phase) * 0.22, 0.08);
        poseNode(nodes, "Arm_L", -0.68, -0.26, -0.1);
        poseNode(nodes, "Forearm_L", -1.18 + Math.sin(time * 1.4 + phase) * 0.06, -0.24, 0);
        poseNode(nodes, "Arm_R", 0.02, 0, -0.04);
        poseNode(nodes, "Forearm_R", -0.22, 0, 0);
        poseNode(nodes, "Twintail_L", 0.03, 0, 0.07 + Math.sin(time * 1.1 + phase) * 0.04);
        poseNode(nodes, "Twintail_R", 0.03, 0, -0.07 + Math.sin(time * 1.1 + phase + 0.5) * 0.04);
        poseNode(nodes, "Skirt", 0.02, 0, sway * 0.025);
      } else if (life.mode === "dwell" && life.kind === "stretch") {
        // Full-body overhead stretch cycle.
        const reach = 0.5 + 0.5 * Math.sin(time * 1.35 + phase);
        poseNode(nodes, "Torso", -0.12 * reach, 0, sway * 0.04);
        poseNode(nodes, "Head", -0.16 * reach, sway * 0.1, 0);
        poseNode(nodes, "Arm_L", -0.2 - reach * 2.15, 0.08, 0.18 * reach);
        poseNode(nodes, "Arm_R", -0.2 - reach * 2.15, -0.08, -0.18 * reach);
        poseNode(nodes, "Forearm_L", -0.25 - reach * 0.25, 0, 0);
        poseNode(nodes, "Forearm_R", -0.25 - reach * 0.25, 0, 0);
        poseNode(nodes, "Twintail_L", 0.12 * reach, 0, 0.12 + 0.12 * reach);
        poseNode(nodes, "Twintail_R", 0.12 * reach, 0, -0.12 - 0.12 * reach);
        poseNode(nodes, "Skirt", -0.04 * reach, 0, 0);
        bodyBob = reach * 0.045;
        parkAxe();
      } else if (life.mode === "dwell" && life.kind === "arcade") {
        // Energetic arcade cabinet button-mashing.
        const mashL = Math.sin(time * 14 + phase) * 0.16;
        const mashR = Math.sin(time * 14 + phase + Math.PI) * 0.16;
        poseNode(nodes, "Torso", 0.12, Math.sin(time * 3.8 + phase) * 0.08, Math.sin(time * 4.5 + phase) * 0.04);
        poseNode(nodes, "Head", -0.05 + Math.sin(time * 5.2 + phase) * 0.05, Math.sin(time * 3.2 + phase) * 0.12, 0);
        poseNode(nodes, "Arm_L", -0.62 + mashL * 0.4, 0.1, 0.05);
        poseNode(nodes, "Arm_R", -0.62 + mashR * 0.4, -0.1, -0.05);
        poseNode(nodes, "Forearm_L", -0.88 + mashL, 0.08, 0);
        poseNode(nodes, "Forearm_R", -0.88 + mashR, -0.08, 0);
        poseNode(nodes, "Twintail_L", 0.08 + Math.abs(mashL) * 0.3, 0, 0.1 + mashL * 0.2);
        poseNode(nodes, "Twintail_R", 0.08 + Math.abs(mashR) * 0.3, 0, -0.1 + mashR * 0.2);
        bodyBob = Math.abs(Math.sin(time * 3.4 + phase)) * 0.03;
        parkAxe();
      } else if (life.mode === "dwell" && life.kind === "snack") {
        // Cheerful snacking motion.
        const bite = Math.max(0, Math.sin(time * 2.2 + phase));
        poseNode(nodes, "Torso", 0.03 + breathe, sway * 0.06, sway * 0.03);
        poseNode(nodes, "Head", 0.06 + bite * 0.08, Math.sin(time * 0.9 + phase) * 0.16, 0);
        poseNode(nodes, "Arm_L", -0.5 - bite * 0.48, -0.24, -0.08);
        poseNode(nodes, "Forearm_L", -0.85 - bite * 0.45, -0.22, 0);
        poseNode(nodes, "Arm_R", 0.03, 0, -0.04);
        poseNode(nodes, "Forearm_R", -0.2, 0, 0);
        poseNode(nodes, "Twintail_L", 0.04, 0, 0.08 + bite * 0.06);
        poseNode(nodes, "Twintail_R", 0.04, 0, -0.08 - bite * 0.06);
        parkAxe();
      } else if (life.mode === "dwell" && life.kind === "rail") {
        // Peering out over the mezzanine railing.
        const scan = Math.sin(time * 0.45 + phase) * 0.32;
        poseNode(nodes, "Torso", 0.14 + breathe, scan * 0.2, 0);
        poseNode(nodes, "Head", 0.08, scan, 0);
        poseNode(nodes, "Arm_L", -0.45, 0.06, 0.08);
        poseNode(nodes, "Arm_R", -0.35, -0.06, -0.08);
        poseNode(nodes, "Forearm_L", -0.65, 0.08, 0);
        poseNode(nodes, "Forearm_R", -0.5, -0.08, 0);
        poseNode(nodes, "Twintail_L", 0.06, 0, 0.08 + Math.sin(time * 1.1 + phase) * 0.05);
        poseNode(nodes, "Twintail_R", 0.06, 0, -0.08 + Math.sin(time * 1.1 + phase + 0.5) * 0.05);
      } else {
        // Natural relaxed idle: breathing, subtle weight shift, soft arms, organic head turns.
        const look = Math.sin(time * 0.42 + phase) * 0.26 + Math.sin(time * 1.15 + phase) * 0.04;
        poseNode(nodes, "Torso", breathe * 1.8, sway * 0.06, sway * 0.03);
        poseNode(nodes, "Head", Math.sin(time * 0.85 + phase) * 0.045, look, sway * 0.035);
        poseNode(nodes, "Arm_L", 0.03 + Math.sin(time * 1.05 + phase) * 0.045, 0.04, 0.02);
        poseNode(nodes, "Arm_R", 0.03 + Math.sin(time * 1.05 + phase + 0.45) * 0.04, -0.04, -0.02);
        poseNode(nodes, "Forearm_L", -0.18 - Math.sin(time * 1.05 + phase) * 0.04, 0.05, 0);
        poseNode(nodes, "Forearm_R", -0.18 - Math.sin(time * 1.05 + phase + 0.45) * 0.04, -0.05, 0);
        poseNode(nodes, "Twintail_L", 0.03, 0, 0.07 + Math.sin(time * 1.25 + phase) * 0.065);
        poseNode(nodes, "Twintail_R", 0.03, 0, -0.07 + Math.sin(time * 1.25 + phase + 0.55) * 0.065);
        poseNode(nodes, "Skirt", Math.sin(time * 1.0 + phase) * 0.035, 0, sway * 0.035);
        bodyYaw = look * 0.14;
        bodyRoll = nodes.Torso ? 0 : sway * 0.02;
      }

      if (sitting) {
        // Swing the legs forward and bend knees if Shin sub-joints are present.
        if (nodes.Shin_L || nodes.Shin_R) {
          poseNode(nodes, "Leg_L", -1.32, 0.04, 0.02);
          poseNode(nodes, "Leg_R", -1.32, -0.04, -0.02);
          poseNode(nodes, "Shin_L", 1.32, 0, 0);
          poseNode(nodes, "Shin_R", 1.32, 0, 0);
        } else {
          poseNode(nodes, "Leg_L", -1.15, 0.04, 0.02);
          poseNode(nodes, "Leg_R", -1.15, -0.04, -0.02);
        }
        const support = life.seated ? 0.3 : 0.5;
        hover.position.y = support - grokRig.hipY;
      } else {
        hover.position.y = bodyBob;
      }
      if (!hasLimbs) {
        bodyBob += Math.sin(time * 2.1 + phase) * 0.01;
        if (!sitting) hover.position.y = bodyBob;
      }
      model.group.scale.set(1, 1, 1);
      model.group.rotation.set(bodyPitch, bodyYaw, bodyRoll);
      if (grokRig.articulated) {
        animateArticulatedGrok(time, sitting, working, bodyBob);
      } else {
        groundGrok(life.seated ? 0.3 : 0);
        if (!sitting) hover.position.y += Math.max(0, bodyBob);
      }
      placeLabels(GROK_NAME_Y, GROK_BUBBLE_Y);
      bubbleBaseY = GROK_BUBBLE_Y + bubbleStagger - hover.position.y;
      shadow.position.y = life.seated ? 0.32 : 0.03;
      shadow.scale.setScalar(sitting ? 1.15 : 1.35);
      shadowMat.opacity = 0.55;
      mug.visible = life.mode === "dwell" && life.kind === "coffee";
    } else {
    const baseY = life.seated ? HOVER_Y - 0.42 : HOVER_Y;
    hover.position.y = baseY + bob + lift;
    model.group.scale.set(sx, sy, sx);
    model.group.rotation.set(rx, ry, rz);
    mug.visible = life.mode === "dwell" && life.kind === "coffee";
    }

    if (!grokRig) {
      // Shadow follows the floor / cushion under the bot.
      shadow.position.y = life.seated ? 0.415 : life.mode === "desk" ? SHADOW_Y : 0.03;
      const air = Math.min(1, lift / 0.3);
      shadow.scale.setScalar((life.mode === "desk" ? 1.05 : 0.95) - air * 0.25);
      shadowMat.opacity = 0.7 * (1 - air * 0.4);
    }

    bubble.position.y = working ? bubbleBaseY + Math.sin(time * 2.2 + phase) * 0.03 : bubbleBaseY;

    const screenMode = working ? "working" : "idle";
    setScreen(screenMat, screenMode, time, phase);
    if (screenGlow) screenGlow.intensity = 0;
    if (backMat) {
      if (working) {
        const pulse = 1.5 + 0.45 * Math.sin(time * 6 + phase) + 0.2 * Math.sin(time * 17 + phase);
        backMat.color.setHex(0x1d4a46);
        backMat.emissive.setHSL((0.47 + 0.06 * Math.sin(time * 0.8 + phase)) % 1, 0.8, 0.55);
        backMat.emissiveIntensity = pulse;
      } else {
        backMat.color.setHex(0x1b1f24);
        backMat.emissive.setHex(0x000000);
        backMat.emissiveIntensity = 0;
      }
    }
    if (monitorLight) {
      monitorLight.intensity = working ? 2.2 + 0.7 * Math.sin(time * 6 + phase) : 0;
    }
  }

  apply(bot);

  return {
    id: bot.id,
    root,
    get state() { return state; },
    apply,
    tick(time, dt) {
      step(time, dt);
    },
    /** Called by the life controller in main.js. */
    setLife(mode, kind, seated) {
      life.mode = mode;
      life.kind = kind || mode;
      life.seated = !!seated;
      refreshPill();
    },
    setWalkPhase(v) {
      life.walkPhase = v;
    },
    setActivity(text, kind) {
      // v1.3: idle hangout / stroll pills are intentionally not shown.
      // Keep the API so life.js can still report activity internally.
      const next = text || "";
      activityText = next;
      void kind;
      away.visible = false;
    },
    get deskSlot() {
      return slot;
    },
    focusPoint(out) {
      hover.getWorldPosition(out);
      if (grokRig) out.y += life.mode === "desk" || life.seated ? 0.95 : 1.15;
      return out;
    },
    dispose() {
      disposed = true;
      window.clearTimeout(retryTimer);
      setScreen(screenMat, "away", 0, phase);
      if (screenGlow) {
        screenGlow.intensity = 0;
        screenGlow.parent?.remove(screenGlow);
      }
      disposeTree(root);
    },
  };
}
