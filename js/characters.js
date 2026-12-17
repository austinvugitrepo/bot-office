import * as THREE from "three";

/**
 * Floating avatar bots. No bodies, limbs, or faces — each bot is a minimal
 * 3D reading of its picture, hovering above its chair.
 *
 * Frame (Y-up, right-handed). The model group is centered at the origin
 * and its local +Z faces the viewer. The seat root keeps `slot.rotation`
 * (desk yaw, local -Z toward the monitor). A child yaw on top of that
 * turns local +Z toward `audience`:
 *
 *   total = atan2(dx, dz)          // +Z at yaw θ is (sin θ, 0, cos θ)
 *   childYaw = total - slot.rotation
 *
 * Euler order YXZ applies that yaw first, then a negative X pitch so the
 * +Z face tilts up toward the home camera (it sits above the floor).
 * Positive X would pitch the face down and hide the shine marks.
 *
 * Avatar images that 404 fall back to a hue taken from the bot id and are
 * retried every 15s until the file appears.
 */

const HOVER_Y = 1.18;
const HOVER_Z = -0.04;
const SHADOW_Y = 0.535;
const FACE_PITCH = -0.18;
const NAME_Y = 1.72;
const BUBBLE_Y = 2.28;
const AVATAR_RETRY_MS = 15000;

const GROK_TILT = 32 * Math.PI / 180;
const CODER_TILT = 28 * Math.PI / 180;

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
 * Flattened capsule lying in the tangent plane. Local +Y is the long
 * axis, local +Z is the outward normal. `tilt` rotates the long axis
 * around that normal; positive is CCW when the normal points at the viewer,
 * which leans the top toward -X (screen left).
 */
function addShinePill(group, materials, { point, normal, capsuleRadius, capsuleLength, widthScale, depthScale, tilt, gap }) {
  const geo = new THREE.CapsuleGeometry(capsuleRadius, capsuleLength, 8, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, pos.getX(i) * widthScale);
    pos.setZ(i, pos.getZ(i) * depthScale);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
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

function sphereShine(group, materials, dir, size, tilt) {
  const normal = dir.clone().normalize();
  const point = normal.clone().multiplyScalar(0.35);
  addShinePill(group, materials, {
    point,
    normal,
    tilt,
    gap: 0.008,
    ...size,
  });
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

  // Upper-right of the +Z face. The second mark sits further up-right.
  sphereShine(group, materials, new THREE.Vector3(0.26, 0.34, 0.90), {
    capsuleRadius: 0.048,
    capsuleLength: 0.105,
    widthScale: 0.92,
    depthScale: 0.28,
  }, GROK_TILT);
  sphereShine(group, materials, new THREE.Vector3(0.50, 0.58, 0.64), {
    capsuleRadius: 0.032,
    capsuleLength: 0.072,
    widthScale: 0.70,
    depthScale: 0.28,
  }, GROK_TILT);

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
    roughness: 0.42,
    metalness: 0.02,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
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

  const shine = [
    { dir: new THREE.Vector3(0.20, 0.30, 0.93), capsuleRadius: 0.05, capsuleLength: 0.092, widthScale: 0.9, depthScale: 0.3 },
    { dir: new THREE.Vector3(0.46, 0.52, 0.70), capsuleRadius: 0.033, capsuleLength: 0.066, widthScale: 0.68, depthScale: 0.3 },
  ];
  for (const spec of shine) {
    const surface = pumpkinSurface(spec.dir);
    addShinePill(group, materials, {
      point: surface.point,
      normal: surface.normal,
      tilt: CODER_TILT,
      gap: 0.016,
      capsuleRadius: spec.capsuleRadius,
      capsuleLength: spec.capsuleLength,
      widthScale: spec.widthScale,
      depthScale: spec.depthScale,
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
    roughness: 0.18,
    metalness: 0,
    clearcoat: 0.7,
    clearcoatRoughness: 0.2,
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

const MODELS = { grok: makeGrok, coder: makeCoder };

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

/**
 * Child yaw that points the model's local +Z at `audience`, on top of the
 * seat yaw the root already carries. See the file header for the basis.
 */
function yawTowardAudience(seatYaw, seat, audience) {
  const dx = audience.x - seat.x;
  const dz = audience.z - seat.z;
  const total = Math.atan2(dx, dz);
  let delta = total - seatYaw;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function setScreen(screenMat, mode, time, phase) {
  if (!screenMat) return;
  if (mode === "working") {
    const flick = 0.75 + 0.25 * Math.sin(time * 11 + phase);
    screenMat.color.setHex(0xecfff9);
    screenMat.emissive.setHex(flick > 0.9 ? 0xd4fff8 : 0x8ee6da);
    screenMat.emissiveIntensity = flick;
    if (screenMat.map) screenMat.map.offset.y = (time * 0.22 + phase) % 1;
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

/**
 * @param {object} bot status.json entry
 * @param {{ position: THREE.Vector3, rotation: number, monitorScreenMesh: THREE.Mesh }} slot
 * @param {THREE.Vector3} audience home camera position; local +Z turns toward it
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
  hover.rotation.y = yawTowardAudience(slot.rotation, slot.position, audience);
  hover.rotation.x = FACE_PITCH;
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

  // Tags ride the hover (so they bob with the bot) but cancel its face
  // pitch, leaving them upright. Local Y is seat height minus HOVER_Y:
  // the name sits at 1.72 and the bubble at 2.28 plus a per-bot stagger.
  const labels = new THREE.Group();
  labels.rotation.x = -FACE_PITCH;
  hover.add(labels);

  const nameSprite = sprite(makeNameCanvas(bot.name), 1.62);
  nameSprite.position.set(0, NAME_Y - HOVER_Y, 0);
  nameSprite.userData.name = bot.name || "";
  labels.add(nameSprite);

  const bubbleStagger = (hueFromId(bot.id) % 3) * 0.14;
  const bubbleBaseY = BUBBLE_Y + bubbleStagger - HOVER_Y;
  const bubble = sprite(makeBubbleCanvas(bot.task), 2.05);
  bubble.position.set(0, bubbleBaseY, 0);
  bubble.visible = false;
  labels.add(bubble);

  const away = sprite(makeAwayCanvas(), 0.92);
  away.position.set(0.62, 0.16, 0);
  away.visible = false;
  labels.add(away);

  const screenMat = slot.monitorScreenMesh ? slot.monitorScreenMesh.material : null;
  const phase = (hueFromId(bot.id) / 360) * Math.PI * 2;

  let state = "idle";
  let task = bot.task || "";
  let ghost = false;
  let disposed = false;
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

  function apply(next) {
    state = next.state || "idle";
    const awayNow = state === "away";
    setGhost(awayNow);
    away.visible = awayNow;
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

  function step(time) {
    let speed = 1.6;
    let amp = 0.03;
    if (state === "working") {
      speed = 3.6;
      amp = 0.055;
    } else if (state === "away") {
      speed = 0.7;
      amp = 0.014;
    }
    const wave = Math.sin(time * speed + phase);
    hover.position.y = HOVER_Y + wave * amp;

    if (state === "working") {
      const stretch = 1 + wave * 0.08;
      const lateral = 1 / Math.sqrt(stretch);
      model.group.scale.set(lateral, stretch, lateral);
      model.group.rotation.z = Math.sin(time * 2.2 + phase) * 0.1;
      model.group.rotation.x = Math.sin(time * 1.7 + phase) * 0.045;
    } else {
      model.group.scale.set(1, 1, 1);
      model.group.rotation.set(0, 0, 0);
    }

    const upness = amp > 0 ? (wave + 1) / 2 : 0;
    shadow.scale.setScalar(1.05 - upness * 0.24);
    shadowMat.opacity = (state === "away" ? 0.22 : 0.7) * (1 - upness * 0.38);
    if (state === "working") {
      bubble.position.y = bubbleBaseY + Math.sin(time * 2.2 + phase) * 0.03;
    } else {
      bubble.position.y = bubbleBaseY;
    }
    setScreen(screenMat, state, time, phase);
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
    focusPoint(out) {
      hover.getWorldPosition(out);
      return out;
    },
    dispose() {
      disposed = true;
      window.clearTimeout(retryTimer);
      setScreen(screenMat, "away", 0, phase);
      disposeTree(root);
    },
  };
}
