import * as THREE from "three";

/**
 * Cutaway open-plan office.
 *
 * Frame (Three.js, Y-up, right-handed):
 *   - Local -Z is "forward". A desk's rotation.y is the yaw a seated bot
 *     copies onto its root so its torso faces the monitor.
 *   - rotation.y = 0 points local -Z at world -Z (the north wall).
 *   - The home camera lives in +X/+Y/+Z, so desks yaw a little toward +X
 *     and their screens (which face the sitter, mostly +Z) stay visible.
 *
 * createOffice(scene) adds the room and returns 10 desk slots:
 *   { position: Vector3 (chair, on the floor), rotation: yaw, monitorScreenMesh }
 * slots[0..4] are the back row, west to east; slots[5..9] the front row.
 */

const UP = new THREE.Vector3(0, 1, 0);

// Tunable layout. Coder: nudge these, not the individual mesh coordinates.
const DESK_YAW = -0.38;
const COL_X = [-4.6, -2.3, 0, 2.3, 4.6];
const ROW_Z = [-2.05, 1.5];
const SEAT_Z = 0.5; // chair / bot origin in desk-local space (+Z is behind the desktop)

const wood = new THREE.MeshStandardMaterial({ color: 0xc48a4c, roughness: 0.78, metalness: 0.02 });
const woodDark = new THREE.MeshStandardMaterial({ color: 0x6e4b30, roughness: 0.74, metalness: 0.04 });
const beige = new THREE.MeshStandardMaterial({ color: 0xe6d3bc, roughness: 0.94, metalness: 0 });
const wallMat = new THREE.MeshStandardMaterial({ color: 0xf4efe8, roughness: 0.96, metalness: 0 });
const trimMat = new THREE.MeshStandardMaterial({ color: 0xe7d9c8, roughness: 0.85, metalness: 0 });
const teal = new THREE.MeshStandardMaterial({ color: 0x3d7f78, roughness: 0.62, metalness: 0.04 });
const tealDark = new THREE.MeshStandardMaterial({ color: 0x2c645e, roughness: 0.7, metalness: 0.04 });
const leaf = new THREE.MeshStandardMaterial({ color: 0x3e7a46, roughness: 0.82, metalness: 0 });
const leafDark = new THREE.MeshStandardMaterial({ color: 0x2c5a34, roughness: 0.84, metalness: 0 });
const potMat = new THREE.MeshStandardMaterial({ color: 0xc46a3a, roughness: 0.72, metalness: 0.05 });
const rugMat = new THREE.MeshStandardMaterial({ color: 0x2f6a64, roughness: 0.96, metalness: 0 });
const rugBand = new THREE.MeshStandardMaterial({ color: 0x4e978e, roughness: 0.96, metalness: 0 });
const plastic = new THREE.MeshStandardMaterial({ color: 0x23282d, roughness: 0.5, metalness: 0.12 });
const metal = new THREE.MeshStandardMaterial({ color: 0xc5c9ce, roughness: 0.32, metalness: 0.72 });
const skyPane = new THREE.MeshStandardMaterial({
  color: 0xd7f1ff,
  emissive: 0xc5e8ff,
  emissiveIntensity: 0.9,
  roughness: 0.35,
  metalness: 0,
});
const lampShade = new THREE.MeshStandardMaterial({
  color: 0xfff3dd,
  emissive: 0xffe2b0,
  emissiveIntensity: 0.55,
  roughness: 0.45,
  metalness: 0,
});
const coolerBody = new THREE.MeshStandardMaterial({ color: 0xf7f4ef, roughness: 0.45, metalness: 0.08 });
const coolerWater = new THREE.MeshStandardMaterial({
  color: 0x7eb8d4,
  emissive: 0x3a7ea0,
  emissiveIntensity: 0.25,
  roughness: 0.25,
  metalness: 0.05,
});

const legGeo = new THREE.CylinderGeometry(0.035, 0.04, 0.74, 8);
const footGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.045, 12);

let codeTexture = null;

function makeCodeTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  g.fillStyle = "#10211f";
  g.fillRect(0, 0, 128, 256);
  const colors = ["#b7fff0", "#f0e2b8", "#f4faf7", "#8fd6b0"];
  let seed = 11;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let y = 8; y < 256; y += 6 + ((rand() * 5) | 0)) {
    g.fillStyle = colors[(rand() * colors.length) | 0];
    g.fillRect(8 + rand() * 12, y, 24 + rand() * 84, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function screenMaterial() {
  if (!codeTexture) codeTexture = makeCodeTexture();
  const map = codeTexture.clone();
  map.needsUpdate = true;
  // Off until a bot sits down and starts working. characters.js drives these.
  return new THREE.MeshStandardMaterial({
    color: 0x080a0c,
    map,
    emissive: 0x000000,
    emissiveMap: map,
    emissiveIntensity: 0,
    roughness: 0.4,
    metalness: 0,
  });
}

function addMesh(parent, geometry, material, x, y, z, { shadow = true } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

function buildDesk(parent, x, z) {
  const desk = new THREE.Group();
  desk.position.set(x, 0, z);
  desk.rotation.y = DESK_YAW;
  parent.add(desk);

  addMesh(desk, new THREE.BoxGeometry(1.32, 0.06, 0.7), wood, 0, 0.74, -0.16);
  const legSpots = [[-0.56, -0.42], [0.56, -0.42], [-0.56, 0.1], [0.56, 0.1]];
  for (const [lx, lz] of legSpots) {
    addMesh(desk, legGeo, woodDark, lx, 0.37, lz);
  }

  // Monitor. The glowing plane faces +Z (toward the chair) and tips back
  // so a high camera in +Z still sees the screen, not just the top edge.
  // Monitor group faces the chair (+Z) and yaws toward +X so the home
  // camera (in the +X/+Z octant) sees the screen, not the bezel edge.
  const monitor = new THREE.Group();
  monitor.position.set(0, 1.05, -0.48);
  monitor.rotation.x = -0.32;
  monitor.rotation.y = 0.5;
  desk.add(monitor);
  addMesh(monitor, new THREE.BoxGeometry(0.78, 0.5, 0.045), plastic, 0, 0, 0);
  const screen = addMesh(
    monitor,
    new THREE.PlaneGeometry(0.68, 0.4),
    screenMaterial(),
    0,
    0,
    0.03,
    { shadow: false },
  );
  addMesh(desk, new THREE.BoxGeometry(0.08, 0.18, 0.06), plastic, 0, 0.82, -0.46);
  addMesh(desk, new THREE.BoxGeometry(0.22, 0.02, 0.14), plastic, 0, 0.775, -0.44);

  addMesh(desk, new THREE.BoxGeometry(0.36, 0.02, 0.14), plastic, 0, 0.785, -0.02);
  addMesh(desk, new THREE.BoxGeometry(0.32, 0.012, 0.1), metal, 0, 0.8, -0.02, { shadow: false });
  addMesh(desk, new THREE.BoxGeometry(0.1, 0.012, 0.08), tealDark, 0.28, 0.78, 0.02, { shadow: false });

  // Chair. Seat local Z matches SEAT_Z, which is also the bot's origin.
  addMesh(desk, new THREE.BoxGeometry(0.46, 0.07, 0.46), teal, 0, 0.48, SEAT_Z);
  addMesh(desk, new THREE.BoxGeometry(0.46, 0.52, 0.07), teal, 0, 0.8, SEAT_Z + 0.22);
  addMesh(desk, new THREE.CylinderGeometry(0.04, 0.045, 0.4, 8), metal, 0, 0.24, SEAT_Z);
  addMesh(desk, footGeo, metal, 0, 0.045, SEAT_Z);

  const seat = new THREE.Vector3(0, 0, SEAT_Z);
  seat.applyAxisAngle(UP, DESK_YAW);
  return {
    position: new THREE.Vector3(x, 0, z).add(seat),
    rotation: DESK_YAW,
    monitorScreenMesh: screen,
  };
}

function buildWindowWallX(parent, z, yMid, width, height, thickness) {
  // A wall running along X, with a wide opening and an emissive sky pane in it.
  const sillH = 0.72;
  const headerH = 0.42;
  const openingBottom = sillH;
  const openingTop = height - headerH;
  const pierW = 1.15;
  addMesh(parent, new THREE.BoxGeometry(width, sillH, thickness), wallMat, 0, sillH / 2, z);
  addMesh(parent, new THREE.BoxGeometry(width, headerH, thickness), wallMat, 0, height - headerH / 2, z);
  const sideH = openingTop - openingBottom;
  const sideY = openingBottom + sideH / 2;
  addMesh(parent, new THREE.BoxGeometry(pierW, sideH, thickness), wallMat, -width / 2 + pierW / 2, sideY, z);
  addMesh(parent, new THREE.BoxGeometry(pierW, sideH, thickness), wallMat, width / 2 - pierW / 2, sideY, z);
  addMesh(parent, new THREE.BoxGeometry(0.08, sideH, thickness + 0.02), trimMat, 0, sideY, z);
  const glassW = width - pierW * 2 - 0.2;
  const glassH = sideH - 0.16;
  addMesh(
    parent,
    new THREE.BoxGeometry(glassW, glassH, 0.04),
    skyPane,
    0,
    sideY,
    z,
    { shadow: false },
  );
  // Sky just outside the glass, so the opening reads as outdoors.
  addMesh(
    parent,
    new THREE.BoxGeometry(glassW + 0.4, glassH + 0.4, 0.02),
    skyPane,
    0,
    sideY,
    z - 0.2,
    { shadow: false },
  );
}

function buildWindowWallZ(parent, x, yHeight, depth, thickness) {
  const sillH = 0.72;
  const headerH = 0.42;
  const openingBottom = sillH;
  const openingTop = yHeight - headerH;
  const pierD = 1.05;
  addMesh(parent, new THREE.BoxGeometry(thickness, sillH, depth), wallMat, x, sillH / 2, 0);
  addMesh(parent, new THREE.BoxGeometry(thickness, headerH, depth), wallMat, x, yHeight - headerH / 2, 0);
  const sideH = openingTop - openingBottom;
  const sideY = openingBottom + sideH / 2;
  addMesh(parent, new THREE.BoxGeometry(thickness, sideH, pierD), wallMat, x, sideY, -depth / 2 + pierD / 2);
  addMesh(parent, new THREE.BoxGeometry(thickness, sideH, pierD), wallMat, x, sideY, depth / 2 - pierD / 2);
  const glassD = depth - pierD * 2 - 0.16;
  const glassH = sideH - 0.16;
  addMesh(parent, new THREE.BoxGeometry(0.04, glassH, glassD), skyPane, x, sideY, 0, { shadow: false });
  addMesh(
    parent,
    new THREE.BoxGeometry(0.02, glassH + 0.3, glassD + 0.3),
    skyPane,
    x - 0.16,
    sideY,
    0,
    { shadow: false },
  );
}

function buildPlant(parent, x, z, scale) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  parent.add(g);
  addMesh(g, new THREE.CylinderGeometry(0.16, 0.13, 0.28, 10), potMat, 0, 0.16, 0);
  addMesh(g, new THREE.SphereGeometry(0.28, 10, 8), leaf, 0, 0.52, 0);
  addMesh(g, new THREE.SphereGeometry(0.18, 8, 7), leafDark, 0.16, 0.66, 0.06);
  addMesh(g, new THREE.SphereGeometry(0.14, 8, 7), leaf, -0.14, 0.6, -0.04);
}

function buildBookshelf(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);
  // Open case facing +Z (into the room). Books sit in front of the back panel.
  addMesh(g, new THREE.BoxGeometry(0.06, 1.5, 0.32), woodDark, -0.55, 0.75, 0);
  addMesh(g, new THREE.BoxGeometry(0.06, 1.5, 0.32), woodDark, 0.55, 0.75, 0);
  addMesh(g, new THREE.BoxGeometry(1.16, 1.5, 0.04), woodDark, 0, 0.75, -0.14);
  addMesh(g, new THREE.BoxGeometry(1.16, 0.06, 0.32), woodDark, 0, 1.5, 0);
  const colors = [0xc45b4a, 0x3d7f78, 0xe2c56a, 0x4a6fa5, 0xd8d2c8, 0x8a5a3a];
  const shelfYs = [0.08, 0.5, 0.92, 1.32];
  shelfYs.forEach((y, row) => {
    addMesh(g, new THREE.BoxGeometry(1.04, 0.04, 0.28), wood, 0, y, 0);
    if (row === shelfYs.length - 1) return;
    let bx = -0.4;
    for (let i = 0; i < 5; i++) {
      const h = 0.28 + ((i + row) % 3) * 0.04;
      const mat = new THREE.MeshStandardMaterial({
        color: colors[(i + row * 2) % colors.length],
        roughness: 0.68,
      });
      addMesh(g, new THREE.BoxGeometry(0.1, h, 0.18), mat, bx, y + 0.02 + h / 2, 0.02);
      bx += 0.2;
    }
  });
}

function buildCooler(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);
  addMesh(g, new THREE.BoxGeometry(0.38, 0.85, 0.36), coolerBody, 0, 0.5, 0);
  addMesh(g, new THREE.CylinderGeometry(0.11, 0.12, 0.28, 10), coolerWater, 0, 1.05, 0);
  addMesh(g, new THREE.BoxGeometry(0.1, 0.08, 0.04), teal, 0, 0.62, 0.19, { shadow: false });
}

function buildLamp(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);
  addMesh(g, new THREE.CylinderGeometry(0.02, 0.02, 0.85, 8), metal, 0, 2.45, 0, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.36, 0.22, 0.2, 14), lampShade, 0, 1.98, 0, { shadow: false });
  const bulb = new THREE.PointLight(0xffc48a, 18, 8.5, 2);
  bulb.position.set(0, 1.9, 0);
  g.add(bulb);
}

function addLights(scene) {
  const hemi = new THREE.HemisphereLight(0xfff6ea, 0xcbb892, 0.85);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
  sun.position.set(7.5, 12, 6.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 32;
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0.4, -0.2);
  scene.add(sun);
  scene.add(sun.target);
}

/**
 * @param {THREE.Scene} scene
 * @returns {{ position: THREE.Vector3, rotation: number, monitorScreenMesh: THREE.Mesh }[]}
 */
export function createOffice(scene) {
  scene.background = new THREE.Color(0xb7d4e4);

  const room = new THREE.Group();
  room.name = "office";
  scene.add(room);

  // Exterior ground so the cutaway isn't floating in the sky color.
  const yard = addMesh(
    room,
    new THREE.BoxGeometry(60, 0.2, 60),
    new THREE.MeshStandardMaterial({ color: 0xc9d3c2, roughness: 1, metalness: 0 }),
    0,
    -0.22,
    0,
    { shadow: false },
  );
  yard.receiveShadow = true;

  const floor = addMesh(room, new THREE.BoxGeometry(14.8, 0.16, 10.6), beige, 0, -0.08, -0.25);
  floor.castShadow = false;

  // North (-Z) and west (-X) walls. South and east stay open toward the camera.
  const north = new THREE.Group();
  north.position.set(0, 0, -5.5);
  room.add(north);
  buildWindowWallX(north, 0, 0, 14.8, 2.8, 0.14);

  const west = new THREE.Group();
  west.position.set(-7.35, 0, -0.25);
  room.add(west);
  buildWindowWallZ(west, 0, 2.8, 10.6, 0.14);

  // Baseboards.
  addMesh(room, new THREE.BoxGeometry(14.8, 0.08, 0.06), trimMat, 0, 0.04, -5.42, { shadow: false });
  addMesh(room, new THREE.BoxGeometry(0.06, 0.08, 10.4), trimMat, -7.26, 0.04, -0.25, { shadow: false });

  const rug = addMesh(room, new THREE.BoxGeometry(11.4, 0.02, 6.3), rugMat, 0, 0.012, -0.25, { shadow: false });
  rug.receiveShadow = true;
  addMesh(room, new THREE.BoxGeometry(10.6, 0.015, 0.12), rugBand, 0, 0.025, -3.25, { shadow: false });
  addMesh(room, new THREE.BoxGeometry(10.6, 0.015, 0.12), rugBand, 0, 0.025, 2.75, { shadow: false });

  const slots = [];
  for (const z of ROW_Z) {
    for (const x of COL_X) {
      slots.push(buildDesk(room, x, z));
    }
  }

  buildPlant(room, -6.35, 4.15, 1.15);
  buildPlant(room, 6.35, 4.0, 0.95);
  buildPlant(room, 6.45, -4.55, 1.05);
  buildPlant(room, -6.4, -3.6, 0.8);
  buildBookshelf(room, 5.55, -4.85);
  buildCooler(room, -6.55, 2.15);
  buildLamp(room, -2.3, -0.3);
  buildLamp(room, 2.5, -0.3);

  addLights(scene);
  return slots;
}
