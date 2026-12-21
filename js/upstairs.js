import * as THREE from "three";

const ROOM = { minX: -12.2, maxX: 12.2, minZ: -9.2, maxZ: 9.2, ceilingY: 12.62 };

/** Walking surface of the second floor. */
export const FLOOR2_Y = 4.55;

/** West-wall stair. Bottom is the south end; the top landing opens onto Floor 2. */
export const STAIR = {
  minX: -11.92,
  maxX: -10.18,
  bottomZ: 7.65,
  topZ: 0.62,
};

const wallMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.94 });
const trimMat = new THREE.MeshStandardMaterial({ color: 0xe6d9c7, roughness: 0.82 });
const wood = new THREE.MeshStandardMaterial({ color: 0xc98f52, roughness: 0.7 });
const woodDark = new THREE.MeshStandardMaterial({ color: 0x624028, roughness: 0.68 });
const woodLight = new THREE.MeshStandardMaterial({ color: 0xddb37e, roughness: 0.74 });
const teal = new THREE.MeshStandardMaterial({ color: 0x3a7d76, roughness: 0.6 });
const glassRail = new THREE.MeshStandardMaterial({
  color: 0xd5eef8,
  transparent: true,
  opacity: 0.28,
  roughness: 0.08,
  metalness: 0.04,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const metal = new THREE.MeshStandardMaterial({ color: 0xc8cdd2, roughness: 0.28, metalness: 0.76 });
const brass = new THREE.MeshStandardMaterial({ color: 0xd8a84e, roughness: 0.3, metalness: 0.78 });
const sofa = new THREE.MeshStandardMaterial({ color: 0xb96c4d, roughness: 0.9 });
const rug = new THREE.MeshStandardMaterial({ color: 0xe6ddd0, roughness: 0.95 });
const leaf = new THREE.MeshStandardMaterial({ color: 0x3b7b44, roughness: 0.78 });
const pot = new THREE.MeshStandardMaterial({ color: 0xebe5da, roughness: 0.42 });
const plastic = new THREE.MeshStandardMaterial({ color: 0x23282e, roughness: 0.46, metalness: 0.14 });
const screen = new THREE.MeshStandardMaterial({
  color: 0x1b2830,
  emissive: 0x3d8f86,
  emissiveIntensity: 0.45,
  roughness: 0.3,
});
const arcade = new THREE.MeshStandardMaterial({ color: 0x3a2a62, roughness: 0.45 });
const arcadeScreen = new THREE.MeshStandardMaterial({
  color: 0x1a1030,
  emissive: 0xff5aa8,
  emissiveIntensity: 0.7,
  roughness: 0.28,
});
const snack = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.4 });
const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.55 });

function addMesh(parent, geometry, material, x, y, z, shadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

export function onStair(x, z) {
  return x >= STAIR.minX && x <= STAIR.maxX && z <= STAIR.bottomZ && z >= STAIR.topZ;
}

export function stairHeight(z) {
  const t = (STAIR.bottomZ - z) / (STAIR.bottomZ - STAIR.topZ);
  return Math.max(0, Math.min(1, t)) * FLOOR2_Y;
}

export function inStairHole(x, z) {
  return x >= STAIR.minX - 0.05 && x <= STAIR.maxX + 0.15 && z <= STAIR.bottomZ && z >= STAIR.topZ + 0.15;
}

/**
 * Ground height for Austin. `currentY` keeps him on the floor he is already on
 * when he walks under the mezzanine.
 */
export function groundHeight(x, z, currentY) {
  if (onStair(x, z)) return stairHeight(z);
  // Mid-stair height is still below the slab, so stepping off the run
  // returns to Floor 1. Floor 2 height is kept only once Austin is up.
  if (currentY >= FLOOR2_Y - 0.28) return FLOOR2_Y;
  return 0;
}

export function upstairsColliders() {
  const boxes = [];
  // Stair side rails. The south end stays open so Austin can step on from Floor 1.
  boxes.push({ minX: STAIR.minX - 0.12, maxX: STAIR.minX + 0.08, minZ: STAIR.topZ, maxZ: STAIR.bottomZ, y0: 0, y1: FLOOR2_Y + 1.1 });
  boxes.push({ minX: STAIR.maxX - 0.08, maxX: STAIR.maxX + 0.16, minZ: STAIR.topZ + 0.4, maxZ: STAIR.bottomZ, y0: 0, y1: FLOOR2_Y + 1.1 });
  // Floor 2 hole rails, open only at the top landing.
  boxes.push({ minX: STAIR.maxX - 0.06, maxX: STAIR.maxX + 0.14, minZ: STAIR.topZ + 0.35, maxZ: STAIR.bottomZ + 0.1, y0: FLOOR2_Y, y1: FLOOR2_Y + 1.1 });
  boxes.push({ minX: STAIR.minX - 0.1, maxX: STAIR.maxX + 0.1, minZ: STAIR.bottomZ - 0.08, maxZ: STAIR.bottomZ + 0.12, y0: FLOOR2_Y, y1: FLOOR2_Y + 1.1 });

  // Boss room walls, with an open doorway on the south side.
  const y0 = FLOOR2_Y;
  const y1 = FLOOR2_Y + 3.15;
  const minX = 3.55;
  const maxX = 11.75;
  const minZ = -8.75;
  const maxZ = -3.35;
  const doorX = 7.55;
  const doorW = 1.7;
  boxes.push({ minX, maxX: doorX - doorW / 2, minZ: maxZ - 0.1, maxZ: maxZ + 0.1, y0, y1 });
  boxes.push({ minX: doorX + doorW / 2, maxX, minZ: maxZ - 0.1, maxZ: maxZ + 0.1, y0, y1 });
  boxes.push({ minX: minX - 0.1, maxX: minX + 0.1, minZ, maxZ, y0, y1 });
  boxes.push({ minX: maxX - 0.1, maxX: maxX + 0.1, minZ, maxZ, y0, y1 });
  boxes.push({ minX, maxX, minZ: minZ - 0.1, maxZ: minZ + 0.1, y0, y1 });
  // South mezzanine rail.
  boxes.push({ minX: -1.9, maxX: 6.7, minZ: 8.42, maxZ: 8.68, y0: FLOOR2_Y, y1: FLOOR2_Y + 1.1 });
  return boxes;
}

function plant(parent, x, y, z, scale = 1) {
  addMesh(parent, new THREE.CylinderGeometry(0.12, 0.1, 0.22, 8), pot, x, y + 0.11, z, false);
  const crown = addMesh(parent, new THREE.SphereGeometry(0.2, 8, 6), leaf, x, y + 0.38, z);
  crown.scale.setScalar(scale);
}

function poster(parent, file, x, y, z) {
  const frame = new THREE.Group();
  frame.position.set(x, y, z);
  parent.add(frame);
  // 3:4 portrait. The image plane matches that ratio, so the poster is not stretched.
  addMesh(frame, new THREE.BoxGeometry(1.02, 1.34, 0.045), frameMat, 0, 0, 0, false);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0 });
  const image = addMesh(frame, new THREE.PlaneGeometry(0.9, 1.2), mat, 0, 0, 0.028, false);
  new THREE.TextureLoader().load(`assets/posters/${file}`, (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    mat.map = tex;
    mat.needsUpdate = true;
  });
  return image;
}

function plaque(parent, x, y, z) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext("2d");
  g.fillStyle = "#3a2a22";
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = "#f4e2b8";
  g.font = "700 42px Segoe UI, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("BOSS — AUSTIN", 256, 66);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
  addMesh(parent, new THREE.PlaneGeometry(1.35, 0.34), mat, x, y, z, false);
}

function buildStairs(parent) {
  const steps = 18;
  const run = STAIR.bottomZ - STAIR.topZ;
  const rise = FLOOR2_Y / steps;
  const depth = run / steps;
  const cx = (STAIR.minX + STAIR.maxX) / 2;
  const width = STAIR.maxX - STAIR.minX;
  for (let i = 0; i < steps; i++) {
    const z = STAIR.bottomZ - (i + 0.5) * depth;
    const y = (i + 0.5) * rise;
    addMesh(parent, new THREE.BoxGeometry(width, rise, depth + 0.01), woodLight, cx, y, z);
  }
  // Side stringers and a handrail.
  addMesh(parent, new THREE.BoxGeometry(0.08, 0.9, run), woodDark, STAIR.minX, FLOOR2_Y * 0.55, (STAIR.bottomZ + STAIR.topZ) / 2, false);
  addMesh(parent, new THREE.BoxGeometry(0.08, 0.9, run), woodDark, STAIR.maxX, FLOOR2_Y * 0.55, (STAIR.bottomZ + STAIR.topZ) / 2, false);
}

function buildSlab(parent) {
  const y = FLOOR2_Y;
  const thick = 0.16;
  const minX = ROOM.minX + 0.22;
  const maxX = ROOM.maxX - 0.22;
  const minZ = ROOM.minZ + 0.22;
  const maxZ = ROOM.maxZ - 0.22;
  // Slab pieces leave a stair well on the west side.
  const eastW = maxX - (STAIR.maxX + 0.12);
  addMesh(parent, new THREE.BoxGeometry(eastW, thick, maxZ - minZ), wood, (STAIR.maxX + 0.12 + maxX) / 2, y - thick / 2, (minZ + maxZ) / 2);
  const westW = STAIR.minX - minX;
  if (westW > 0.05) {
    addMesh(parent, new THREE.BoxGeometry(westW, thick, maxZ - minZ), wood, (minX + STAIR.minX) / 2, y - thick / 2, (minZ + maxZ) / 2);
  }
  const northD = STAIR.topZ - minZ;
  addMesh(parent, new THREE.BoxGeometry(STAIR.maxX - STAIR.minX + 0.12, thick, northD), wood, (STAIR.minX + STAIR.maxX) / 2, y - thick / 2, minZ + northD / 2);
  const southD = maxZ - STAIR.bottomZ;
  addMesh(parent, new THREE.BoxGeometry(STAIR.maxX - STAIR.minX + 0.12, thick, southD), wood, (STAIR.minX + STAIR.maxX) / 2, y - thick / 2, STAIR.bottomZ + southD / 2);

  // Mezzanine rail overlooking Floor 1, along the stair well and the south lip.
  addMesh(parent, new THREE.BoxGeometry(0.04, 0.72, STAIR.bottomZ - STAIR.topZ), glassRail, STAIR.maxX + 0.08, y + 0.46, (STAIR.bottomZ + STAIR.topZ) / 2, false);
  addMesh(parent, new THREE.BoxGeometry(0.06, 0.05, STAIR.bottomZ - STAIR.topZ), woodDark, STAIR.maxX + 0.08, y + 0.84, (STAIR.bottomZ + STAIR.topZ) / 2, false);
  addMesh(parent, new THREE.BoxGeometry(8.4, 0.72, 0.04), glassRail, 2.4, y + 0.46, 8.55, false);
  addMesh(parent, new THREE.BoxGeometry(8.4, 0.05, 0.06), woodDark, 2.4, y + 0.84, 8.55, false);
}

function deskPod(parent, x, z) {
  const y = FLOOR2_Y;
  addMesh(parent, new THREE.BoxGeometry(1.35, 0.06, 0.7), wood, x, y + 0.74, z);
  addMesh(parent, new THREE.BoxGeometry(0.08, 0.7, 0.08), woodDark, x - 0.55, y + 0.35, z - 0.22);
  addMesh(parent, new THREE.BoxGeometry(0.08, 0.7, 0.08), woodDark, x + 0.55, y + 0.35, z - 0.22);
  addMesh(parent, new THREE.BoxGeometry(0.62, 0.36, 0.04), plastic, x, y + 1.02, z - 0.22, false);
  addMesh(parent, new THREE.PlaneGeometry(0.54, 0.28), screen, x, y + 1.02, z - 0.19, false);
  addMesh(parent, new THREE.BoxGeometry(0.42, 0.08, 0.42), teal, x, y + 0.46, z + 0.55);
}

function buildBossRoom(parent) {
  const y = FLOOR2_Y;
  const minX = 3.55;
  const maxX = 11.75;
  const minZ = -8.75;
  const maxZ = -3.35;
  const h = 3.15;
  const doorX = 7.55;
  const doorW = 1.7;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  addMesh(parent, new THREE.BoxGeometry(doorX - doorW / 2 - minX, h, 0.12), wallMat, (minX + doorX - doorW / 2) / 2, y + h / 2, maxZ);
  addMesh(parent, new THREE.BoxGeometry(maxX - (doorX + doorW / 2), h, 0.12), wallMat, (maxX + doorX + doorW / 2) / 2, y + h / 2, maxZ);
  addMesh(parent, new THREE.BoxGeometry(doorW + 0.16, 0.12, 0.14), trimMat, doorX, y + 2.45, maxZ, false);
  addMesh(parent, new THREE.BoxGeometry(0.12, h, maxZ - minZ), wallMat, minX, y + h / 2, cz);
  addMesh(parent, new THREE.BoxGeometry(0.12, h, maxZ - minZ), wallMat, maxX, y + h / 2, cz);
  addMesh(parent, new THREE.BoxGeometry(maxX - minX, h, 0.12), wallMat, cx, y + h / 2, minZ);
  plaque(parent, doorX, y + 2.72, maxZ + 0.08);

  // Executive desk, chair, and three monitors.
  addMesh(parent, new THREE.BoxGeometry(2.3, 0.08, 0.95), woodDark, 7.6, y + 0.76, -6.55);
  addMesh(parent, new THREE.BoxGeometry(0.1, 0.72, 0.1), woodDark, 6.65, y + 0.36, -6.85);
  addMesh(parent, new THREE.BoxGeometry(0.1, 0.72, 0.1), woodDark, 8.55, y + 0.36, -6.85);
  for (const mx of [6.95, 7.6, 8.25]) {
    addMesh(parent, new THREE.BoxGeometry(0.58, 0.36, 0.04), plastic, mx, y + 1.12, -6.9, false);
    addMesh(parent, new THREE.PlaneGeometry(0.5, 0.28), screen, mx, y + 1.12, -6.87, false);
  }
  addMesh(parent, new THREE.BoxGeometry(0.62, 0.12, 0.62), sofa, 7.6, y + 0.5, -5.7);
  addMesh(parent, new THREE.BoxGeometry(0.62, 0.7, 0.1), sofa, 7.6, y + 0.86, -5.42);
  addMesh(parent, new THREE.CylinderGeometry(1.15, 1.15, 0.02, 20), rug, 7.6, y + 0.02, -6.2, false);

  // Bookshelves and plants.
  addMesh(parent, new THREE.BoxGeometry(1.5, 1.8, 0.36), woodDark, 4.55, y + 0.9, -8.35);
  addMesh(parent, new THREE.BoxGeometry(1.5, 1.8, 0.36), woodDark, 10.7, y + 0.9, -8.35);
  plant(parent, 4.3, y, -4.0, 1.05);
  plant(parent, 10.9, y, -4.05, 1.0);

  const light = new THREE.PointLight(0xffd7a4, 16, 9, 1.6);
  light.position.set(7.6, y + 2.7, -6.2);
  parent.add(light);

  poster(parent, "puffy.jpg", 5.15, y + 1.85, minZ + 0.08);
  poster(parent, "freebsd.jpg", 6.75, y + 1.85, minZ + 0.08);
  poster(parent, "linux.jpg", 8.35, y + 1.85, minZ + 0.08);
  poster(parent, "gnu.jpg", 9.95, y + 1.85, minZ + 0.08);
}

function buildLounge(parent) {
  const y = FLOOR2_Y;
  addMesh(parent, new THREE.CylinderGeometry(1.7, 1.7, 0.02, 22), rug, 8.6, y + 0.02, 5.6, false);
  addMesh(parent, new THREE.BoxGeometry(2.2, 0.28, 0.85), sofa, 8.6, y + 0.32, 6.55);
  addMesh(parent, new THREE.BoxGeometry(2.2, 0.55, 0.16), sofa, 8.6, y + 0.62, 6.95);
  addMesh(parent, new THREE.CylinderGeometry(0.55, 0.55, 0.06, 16), wood, 8.6, y + 0.4, 5.35);
  addMesh(parent, new THREE.CylinderGeometry(0.08, 0.1, 0.36, 8), woodDark, 8.6, y + 0.18, 5.35);
}

function buildCafe(parent) {
  const y = FLOOR2_Y;
  addMesh(parent, new THREE.BoxGeometry(2.4, 0.9, 0.62), woodDark, -2.4, y + 0.45, -7.9);
  addMesh(parent, new THREE.BoxGeometry(2.5, 0.06, 0.7), woodLight, -2.4, y + 0.93, -7.9);
  addMesh(parent, new THREE.BoxGeometry(0.42, 0.36, 0.34), plastic, -3.1, y + 1.14, -7.9);
  addMesh(parent, new THREE.BoxGeometry(0.28, 0.22, 0.22), snack, -1.7, y + 1.08, -7.85, false);
  addMesh(parent, new THREE.CylinderGeometry(0.05, 0.045, 0.1, 8), snack, -2.2, y + 1.02, -7.7, false);
}

function buildArcade(parent) {
  const y = FLOOR2_Y;
  for (const [x, z] of [[-7.6, 6.4], [-6.3, 6.4]]) {
    addMesh(parent, new THREE.BoxGeometry(0.85, 1.7, 0.7), arcade, x, y + 0.85, z);
    addMesh(parent, new THREE.PlaneGeometry(0.62, 0.42), arcadeScreen, x, y + 1.15, z + 0.36, false);
  }
}

function buildBoard(parent) {
  const y = FLOOR2_Y;
  addMesh(parent, new THREE.BoxGeometry(1.8, 1.05, 0.06), trimMat, -0.4, y + 1.45, -5.15, false);
  addMesh(parent, new THREE.BoxGeometry(1.62, 0.88, 0.03), snack, -0.4, y + 1.45, -5.11, false);
}

function buildPods(parent) {
  for (const x of [-6.6, -3.4, -0.2, 2.6]) deskPod(parent, x, -6.5);
}

function buildLights(parent) {
  const y = FLOOR2_Y;
  for (const [x, z] of [[-4, -2], [2, -2], [-4, 3.2], [2.4, 3.4], [8.2, 2.2]]) {
    const lamp = new THREE.PointLight(0xffe0b8, 10, 8, 1.7);
    lamp.position.set(x, y + 2.8, z);
    parent.add(lamp);
    addMesh(parent, new THREE.CylinderGeometry(0.16, 0.22, 0.08, 10), trimMat, x, y + 3.15, z, false);
  }
}

export const FLOOR2_SPOTS = [
  { id: "f2-couch-a", kind: "couch", label: "lounging upstairs", x: 8.15, y: FLOOR2_Y + 0.12, z: 6.45, yaw: Math.PI },
  { id: "f2-couch-b", kind: "couch", label: "lounging upstairs", x: 9.05, y: FLOOR2_Y + 0.12, z: 6.45, yaw: Math.PI },
  { id: "f2-coffee", kind: "coffee", label: "sipping coffee", x: -2.3, y: FLOOR2_Y, z: -7.15, yaw: Math.PI },
  { id: "f2-snack", kind: "snack", label: "grabbing a snack", x: -1.5, y: FLOOR2_Y, z: -7.1, yaw: Math.PI },
  { id: "f2-arcade", kind: "arcade", label: "playing arcade", x: -6.9, y: FLOOR2_Y, z: 5.55, yaw: 0 },
  { id: "f2-chat", kind: "chat", label: "chatting upstairs", x: 1.2, y: FLOOR2_Y, z: 2.4, yaw: -0.6 },
  { id: "f2-rail", kind: "rail", label: "at the mezzanine", x: -9.4, y: FLOOR2_Y, z: 3.4, yaw: Math.PI / 2 },
  { id: "f2-board", kind: "whiteboard", label: "upstairs whiteboard", x: -0.4, y: FLOOR2_Y, z: -4.6, yaw: Math.PI },
  { id: "f2-stretch", kind: "stretch", label: "stretching", x: 4.6, y: FLOOR2_Y, z: 1.6, yaw: 0.4 },
  { id: "f2-bounce", kind: "bounce", label: "taking a break", x: -3.2, y: FLOOR2_Y, z: 4.6, yaw: -0.3 },
];

export function floor2Nav() {
  const y = FLOOR2_Y;
  const nodes = {
    s0: [-11.05, 8.15, 0],
    s1: [-11.05, 6.2, stairHeight(6.2)],
    s2: [-11.05, 4.4, stairHeight(4.4)],
    s3: [-11.05, 2.6, stairHeight(2.6)],
    s4: [-11.05, 1.1, stairHeight(1.1)],
    s5: [-11.05, 0.15, y],
    u0: [-8.6, 0.2, y],
    u1: [-4.2, 0.4, y],
    u2: [0.2, 0.4, y],
    u3: [4.2, 0.6, y],
    u4: [8.4, 1.4, y],
    u5: [-8.4, 4.6, y],
    u6: [-3.4, 4.8, y],
    u7: [2.2, 4.4, y],
    u8: [-2.2, -4.4, y],
    u9: [7.55, -2.7, y],
    u10: [7.55, -4.6, y],
  };
  const edges = [
    ["wf0", "s0"], ["s0", "s1"], ["s1", "s2"], ["s2", "s3"], ["s3", "s4"], ["s4", "s5"],
    ["s5", "u0"], ["u0", "u1"], ["u1", "u2"], ["u2", "u3"], ["u3", "u4"],
    ["u0", "u5"], ["u5", "u6"], ["u6", "u7"], ["u1", "u6"], ["u2", "u7"],
    ["u1", "u8"], ["u3", "u9"], ["u9", "u10"],
  ];
  const spotLinks = {
    "f2-couch-a": ["u4"],
    "f2-couch-b": ["u4"],
    "f2-coffee": ["u8"],
    "f2-snack": ["u8"],
    "f2-arcade": ["u5"],
    "f2-chat": ["u7"],
    "f2-rail": ["u5"],
    "f2-board": ["u8"],
    "f2-stretch": ["u3"],
    "f2-bounce": ["u6"],
  };
  for (const spot of FLOOR2_SPOTS) nodes[spot.id] = [spot.x, spot.z, spot.y];
  return { nodes, edges, spotLinks };
}

export function buildUpstairs(scene) {
  const floor2 = new THREE.Group();
  floor2.name = "floor2";
  scene.add(floor2);
  const stairs = new THREE.Group();
  stairs.name = "stairs";
  scene.add(stairs);

  buildStairs(stairs);
  buildSlab(floor2);
  buildPods(floor2);
  buildLounge(floor2);
  buildCafe(floor2);
  buildArcade(floor2);
  buildBoard(floor2);
  buildBossRoom(floor2);
  buildLights(floor2);
  plant(floor2, -8.8, FLOOR2_Y, -7.6, 1.1);
  plant(floor2, 10.6, FLOOR2_Y, 7.4, 1.0);
  plant(floor2, 2.8, FLOOR2_Y, 7.6, 0.95);

  const ceiling = new THREE.Group();
  ceiling.name = "floor2Ceiling";
  floor2.add(ceiling);
  addMesh(
    ceiling,
    new THREE.BoxGeometry(ROOM.maxX - ROOM.minX - 0.3, 0.08, ROOM.maxZ - ROOM.minZ - 0.3),
    trimMat,
    0,
    ROOM.ceilingY - 0.08,
    0,
    false,
  );

  return { floor2, stairs, ceiling };
}
