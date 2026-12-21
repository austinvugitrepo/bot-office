import * as THREE from "three";
import { FLOOR2_Y, FLOOR2_SPOTS, buildUpstairs, floor2Nav } from "./upstairs.js";
import { createCrowd } from "./crowd.js";

/**
 * Bot Office studio and surrounding city (v1.5).
 *
 * Frame (Three.js, Y-up, right-handed):
 *   - Local -Z is "forward". A desk's rotation.y is the yaw a seated bot
 *     copies onto its root so its face points straight at its monitor.
 *   - The home camera sits inside the room near ceiling height and looks
 *     down into the office. Desks are axis-aligned (DESK_YAW = π) so seated
 *     bots face their monitors; each desk is wrapped in a 3-sided cubicle
 *     whose open side is the chair / entry side (local +Z).
 *
 * createOffice(scene) adds the room and returns 11 desk slots:
 *   { position, rotation, monitorScreenMesh, entry, desk }
 * Also attaches slots.tick(time), slots.hangoutSpots, and slots.nav.
 * The 11th slot is Artist's art desk, south of the east column.
 */

const UP = new THREE.Vector3(0, 1, 0);

export const STUDIO_BG = 0x8ecfff;

// Interior room (world units). Floor and ceiling run wall-to-wall.
export const ROOM = {
  minX: -12.2,
  maxX: 12.2,
  minZ: -9.2,
  maxZ: 9.2,
  wallH: 12.8,
  ceilingY: 12.62,
  thickness: 0.2,
};

// Axis-aligned rows with wide aisles between cubicles and around the perimeter.
export const DESK_YAW = Math.PI;
export const COL_X = [-7.4, -3.7, 0, 3.7, 7.4];
export const ROW_Z = [-3.6, 2.4];
// Artist sits on the east column, south of the front row. Same yaw as the
// other desks, so the open side faces the south lane and the door lane at x=0 stays clear.
export const ARTIST_DESK = { x: 7.4, z: 6.3 };
export const SEAT_Z = 0.48; // chair / bot origin in desk-local space (+Z is behind the desktop)
export const CUBICLE_ENTRY_Z = 1.55; // desk-local +Z, just outside the open side

export function deskPositions() {
  const spots = [];
  for (const z of ROW_Z) {
    for (const x of COL_X) spots.push({ x, z });
  }
  spots.push({ x: ARTIST_DESK.x, z: ARTIST_DESK.z });
  return spots;
}

const CUB_HALF_W = 0.9;
const CUB_BACK = -0.94;
const CUB_OPEN = 0.64;
const CUB_H = 1.16;
const CUB_T = 0.055;

const YAW_C = Math.cos(DESK_YAW);
const YAW_S = Math.sin(DESK_YAW);

export function deskLocalToWorld(deskX, deskZ, lx, lz) {
  return {
    x: deskX + lx * YAW_C + lz * YAW_S,
    z: deskZ - lx * YAW_S + lz * YAW_C,
  };
}

// Shared materials
const wood = new THREE.MeshStandardMaterial({ color: 0xc98f52, roughness: 0.7, metalness: 0.03 });
const woodDark = new THREE.MeshStandardMaterial({ color: 0x624028, roughness: 0.68, metalness: 0.04 });
const woodLight = new THREE.MeshStandardMaterial({ color: 0xddb37e, roughness: 0.74, metalness: 0.02 });
const wallMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.94, metalness: 0 });
const trimMat = new THREE.MeshStandardMaterial({ color: 0xe6d9c7, roughness: 0.82, metalness: 0 });
const frameDark = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.55, metalness: 0.25 });
const slatWood = new THREE.MeshStandardMaterial({ color: 0xa66e3c, roughness: 0.72, metalness: 0.03 });
const teal = new THREE.MeshStandardMaterial({ color: 0x3a7d76, roughness: 0.6, metalness: 0.05 });
const tealDark = new THREE.MeshStandardMaterial({ color: 0x265954, roughness: 0.68, metalness: 0.05 });
const deskMatDark = new THREE.MeshStandardMaterial({ color: 0x2a3137, roughness: 0.92, metalness: 0.02 });
const plastic = new THREE.MeshStandardMaterial({ color: 0x23282e, roughness: 0.46, metalness: 0.14 });
const keycapMat = new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.58, metalness: 0.05 });
const metal = new THREE.MeshStandardMaterial({ color: 0xc8cdd2, roughness: 0.28, metalness: 0.76 });
const brass = new THREE.MeshStandardMaterial({ color: 0xd8a84e, roughness: 0.3, metalness: 0.78 });
const leaf = new THREE.MeshStandardMaterial({ color: 0x3b7b44, roughness: 0.78, metalness: 0.02 });
const leafDark = new THREE.MeshStandardMaterial({ color: 0x275830, roughness: 0.82, metalness: 0.02 });
const leafBright = new THREE.MeshStandardMaterial({ color: 0x569652, roughness: 0.76, metalness: 0.02 });
const potTerracotta = new THREE.MeshStandardMaterial({ color: 0xc46738, roughness: 0.72, metalness: 0.04 });
const potCeramic = new THREE.MeshStandardMaterial({ color: 0xebe5da, roughness: 0.42, metalness: 0.04 });
const soilMat = new THREE.MeshStandardMaterial({ color: 0x3f2d21, roughness: 0.96, metalness: 0 });
const blindMat = new THREE.MeshStandardMaterial({ color: 0xf0e7d8, roughness: 0.78, metalness: 0 });
const lampShade = new THREE.MeshStandardMaterial({
  color: 0xfff3dd,
  emissive: 0xffd79a,
  emissiveIntensity: 0.65,
  roughness: 0.42,
  metalness: 0,
});
const warmBulb = new THREE.MeshStandardMaterial({
  color: 0xfff6dd,
  emissive: 0xffcb78,
  emissiveIntensity: 1.5,
  roughness: 0.2,
  metalness: 0,
});
const coolerBody = new THREE.MeshStandardMaterial({ color: 0xf5f2ec, roughness: 0.42, metalness: 0.08 });
const coolerWater = new THREE.MeshStandardMaterial({
  color: 0x7bc2e0,
  emissive: 0x3a84a8,
  emissiveIntensity: 0.28,
  roughness: 0.22,
  metalness: 0.05,
});
const sofaFabric = new THREE.MeshStandardMaterial({ color: 0xb96c4d, roughness: 0.9, metalness: 0 });
const pillowSage = new THREE.MeshStandardMaterial({ color: 0x6f9888, roughness: 0.88, metalness: 0 });
const pillowMustard = new THREE.MeshStandardMaterial({ color: 0xdfb24c, roughness: 0.88, metalness: 0 });
const rackSteel = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.5, metalness: 0.45 });
const rackFace = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.55, metalness: 0.35 });
const espressoMat = new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.35, metalness: 0.4 });
const glassJar = new THREE.MeshStandardMaterial({
  color: 0xe6f2f5,
  roughness: 0.15,
  metalness: 0.1,
  transparent: true,
  opacity: 0.55,
});
const coffeeBean = new THREE.MeshStandardMaterial({ color: 0x452818, roughness: 0.85, metalness: 0 });

const mugPalette = [0xc95a46, 0x3c7d76, 0xdfb045, 0x4b6ea8, 0xe8e2d8, 0x8f5da8].map(
  (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.04 }),
);
const notebookPalette = [0xd65b4a, 0x3d7f78, 0xe0b955, 0x466b9e, 0x7c5c9e].map(
  (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0 }),
);
const tabletBody = new THREE.MeshStandardMaterial({ color: 0x1c2128, roughness: 0.38, metalness: 0.22 });
const tabletScreen = new THREE.MeshStandardMaterial({
  color: 0xf4e7ff,
  emissive: 0xc084fc,
  emissiveIntensity: 0.55,
  roughness: 0.28,
  metalness: 0.04,
});
const stylusMat = new THREE.MeshStandardMaterial({ color: 0x2a2430, roughness: 0.4, metalness: 0.18 });
const paletteWood = new THREE.MeshStandardMaterial({ color: 0xc99562, roughness: 0.7, metalness: 0.02 });
const brushCup = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.42, metalness: 0.04 });
const easelWood = new THREE.MeshStandardMaterial({ color: 0x8d5a32, roughness: 0.68, metalness: 0.03 });
const canvasMat = new THREE.MeshStandardMaterial({ color: 0xf7f1e4, roughness: 0.86, metalness: 0 });
const paintDabs = [0xe23d6f, 0x7c3aed, 0xff7a45, 0x2f9e8f, 0xf2c14e, 0x3d6fd8].map(
  (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.46, metalness: 0.02 }),
);
const stickyMat = new THREE.MeshStandardMaterial({ color: 0xf7e36b, roughness: 0.85, metalness: 0 });
const corkMat = new THREE.MeshStandardMaterial({ color: 0xc4a574, roughness: 0.92, metalness: 0 });
const aluminum = new THREE.MeshStandardMaterial({ color: 0xc5ccd3, roughness: 0.32, metalness: 0.72 });
const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xf6f1e8, roughness: 0.96, metalness: 0 });
const ceilingPanel = new THREE.MeshStandardMaterial({
  color: 0xfff6e4,
  emissive: 0xffe2b0,
  emissiveIntensity: 0.55,
  roughness: 0.4,
  metalness: 0,
});
const doorMat = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.62, metalness: 0.04 });
const cubicleFabrics = [0x6d8f86, 0x8a8174, 0x6e7f96, 0x9a7464, 0x7d8a6a].map(
  (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0 }),
);
const stickyPalette = [0xf7e36b, 0xffb6a3, 0x9ee6c5, 0xb7d8ff, 0xd7c2ff].map(
  (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0 }),
);

const legGeo = new THREE.CylinderGeometry(0.032, 0.038, 0.74, 8);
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

function makeWoodFloorTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  g.fillStyle = "#d4b48c";
  g.fillRect(0, 0, 512, 512);

  const plankH = 32;
  const tones = ["#d8ba93", "#cfa97e", "#dcc09b", "#c9a275", "#d3b289"];
  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  for (let row = 0; row < 512 / plankH; row++) {
    const y = row * plankH;
    let x = -((row * 97) % 160);
    while (x < 512) {
      const w = 130 + ((rand() * 90) | 0);
      g.fillStyle = tones[(rand() * tones.length) | 0];
      g.fillRect(x, y, w, plankH);

      // Subtle horizontal wood grain streaks
      g.fillStyle = "rgba(110, 72, 36, 0.08)";
      for (let i = 0; i < 4; i++) {
        const gy = y + 4 + rand() * (plankH - 8);
        g.fillRect(x + 4, gy, w - 8, 1.5);
      }

      // Plank seams
      g.strokeStyle = "rgba(96, 65, 35, 0.28)";
      g.lineWidth = 1.5;
      g.strokeRect(x + 0.5, y + 0.5, w, plankH);
      x += w;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5.4, 4.1);
  tex.anisotropy = 4;
  return tex;
}

function makeRugTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext("2d");

  // Rich teal woven base
  g.fillStyle = "#2d6963";
  g.fillRect(0, 0, 512, 256);

  // Subtle woven crosshatch
  g.fillStyle = "rgba(255, 255, 255, 0.045)";
  for (let y = 0; y < 256; y += 6) {
    g.fillRect(0, y, 512, 2);
  }
  g.fillStyle = "rgba(0, 0, 0, 0.045)";
  for (let x = 0; x < 512; x += 8) {
    g.fillRect(x, 0, 2, 256);
  }

  // Outer sage border + inner cream pin-stripe
  g.strokeStyle = "#529b91";
  g.lineWidth = 14;
  g.strokeRect(18, 16, 476, 224);

  g.strokeStyle = "#d9d2be";
  g.lineWidth = 3;
  g.strokeRect(32, 28, 448, 200);

  // Subtle geometric diamond motifs along the center strip
  g.strokeStyle = "rgba(217, 210, 190, 0.14)";
  g.lineWidth = 2;
  for (let cx = 76; cx < 460; cx += 60) {
    g.beginPath();
    g.moveTo(cx, 108);
    g.lineTo(cx + 18, 128);
    g.lineTo(cx, 148);
    g.lineTo(cx - 18, 128);
    g.closePath();
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSkyWindowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext("2d");

  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#7ec4ea");
  grad.addColorStop(0.58, "#cbe8f9");
  grad.addColorStop(0.84, "#f4ecdc");
  grad.addColorStop(1, "#c8d8bd");
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);

  // Soft sunlit clouds
  g.fillStyle = "rgba(255, 255, 255, 0.72)";
  const clouds = [
    [90, 62, 56, 16],
    [130, 56, 42, 14],
    [320, 78, 66, 18],
    [365, 72, 46, 14],
    [455, 52, 44, 12],
  ];
  for (const [cx, cy, rx, ry] of clouds) {
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Distant warm city silhouette & trees along the bottom
  g.fillStyle = "rgba(130, 158, 174, 0.42)";
  const bldgs = [
    [24, 170, 34, 86],
    [66, 186, 28, 70],
    [110, 160, 40, 96],
    [195, 178, 36, 78],
    [260, 154, 42, 102],
    [340, 172, 38, 84],
    [418, 166, 44, 90],
  ];
  for (const [bx, by, bw, bh] of bldgs) {
    g.fillRect(bx, by, bw, bh);
  }
  g.fillStyle = "rgba(92, 136, 98, 0.48)";
  for (let tx = 14; tx < 512; tx += 36) {
    g.beginPath();
    g.arc(tx, 236, 18 + (tx % 9), 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeWhiteboardTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext("2d");

  g.fillStyle = "#f9faf8";
  g.fillRect(0, 0, 512, 256);

  // Subtle grid lines
  g.strokeStyle = "rgba(180, 194, 200, 0.25)";
  g.lineWidth = 1;
  for (let x = 32; x < 512; x += 32) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 256);
    g.stroke();
  }

  // Header
  g.fillStyle = "#22303a";
  g.font = "bold 20px sans-serif";
  g.fillText("BOT OFFICE · SPRINT BOARD", 22, 34);
  g.strokeStyle = "#3a7d76";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(22, 44);
  g.lineTo(310, 44);
  g.stroke();

  // Org / flow boxes
  const boxes = [
    [32, 68, 96, 36, "#1f252b", "#ffffff", "GROK"],
    [32, 132, 96, 34, "#ff7b24", "#ffffff", "CODER"],
    [154, 132, 118, 34, "#9d72f5", "#ffffff", "ASST CODER"],
    [154, 68, 118, 36, "#2c7a73", "#ffffff", "LIVE GIST"],
  ];
  for (const [bx, by, bw, bh, fill, fg, label] of boxes) {
    g.fillStyle = fill;
    g.fillRect(bx, by, bw, bh);
    g.fillStyle = fg;
    g.font = "bold 13px sans-serif";
    g.fillText(label, bx + 10, by + 23);
  }

  // Connector lines
  g.strokeStyle = "#4b5a66";
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(80, 104);
  g.lineTo(80, 132);
  g.moveTo(128, 149);
  g.lineTo(154, 149);
  g.moveTo(128, 86);
  g.lineTo(154, 86);
  g.stroke();

  // Colorful sticky notes on right
  const stickies = [
    [318, 66, "#ffe46b"],
    [378, 66, "#9ee6c5"],
    [438, 66, "#ffb6a3"],
    [318, 128, "#b7d8ff"],
    [378, 128, "#ffe46b"],
    [438, 128, "#d7c2ff"],
  ];
  for (const [sx, sy, col] of stickies) {
    g.fillStyle = col;
    g.fillRect(sx, sy, 48, 48);
    g.fillStyle = "rgba(40, 48, 56, 0.45)";
    g.fillRect(sx + 6, sy + 12, 34, 4);
    g.fillRect(sx + 6, sy + 22, 26, 4);
    g.fillRect(sx + 6, sy + 32, 30, 4);
  }

  // Bottom progress bar doodle
  g.fillStyle = "#e3e8eb";
  g.fillRect(32, 198, 240, 18);
  g.fillStyle = "#35a866";
  g.fillRect(32, 198, 212, 18);
  g.fillStyle = "#22303a";
  g.font = "bold 12px sans-serif";
  g.fillText("v1.3 SHIP", 282, 211);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makePosterTexture(variant) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 320;
  const g = canvas.getContext("2d");

  if (variant === 0) {
    // Warm mid-century geometric print
    g.fillStyle = "#f5ece0";
    g.fillRect(0, 0, 256, 320);
    g.fillStyle = "#d96b43";
    g.beginPath();
    g.arc(128, 118, 66, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#2f6a64";
    g.fillRect(42, 178, 172, 92);
    g.fillStyle = "#e8be56";
    g.beginPath();
    g.arc(166, 178, 36, Math.PI, 0);
    g.fill();
  } else {
    // Minimal retro Unix/terminal poster
    g.fillStyle = "#182028";
    g.fillRect(0, 0, 256, 320);
    g.fillStyle = "#38d996";
    g.font = "bold 22px monospace";
    g.fillText("$ uname -a", 24, 62);
    g.fillStyle = "#f2c94c";
    g.fillText("OpenBSD", 24, 108);
    g.fillStyle = "#8fd6e8";
    g.font = "16px monospace";
    g.fillText("cat | grep | awk", 24, 154);
    g.fillStyle = "#ff8552";
    g.fillRect(24, 188, 208, 12);
    g.fillStyle = "#38d996";
    g.fillRect(24, 212, 148, 12);
    g.fillStyle = "#a97efe";
    g.fillRect(24, 236, 180, 12);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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

function buildDeskLamp(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0.77, z);
  parent.add(g);
  addMesh(g, new THREE.CylinderGeometry(0.065, 0.075, 0.02, 10), brass, 0, 0.01, 0, { shadow: false });
  const arm1 = addMesh(g, new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), frameDark, 0, 0.1, -0.02, { shadow: false });
  arm1.rotation.x = -0.25;
  const arm2 = addMesh(g, new THREE.CylinderGeometry(0.011, 0.011, 0.16, 6), frameDark, 0, 0.22, 0.02, { shadow: false });
  arm2.rotation.x = 0.55;
  const shade = addMesh(g, new THREE.ConeGeometry(0.065, 0.09, 10), brass, 0, 0.25, 0.07, { shadow: false });
  shade.rotation.x = 0.3;
  addMesh(g, new THREE.SphereGeometry(0.026, 8, 6), warmBulb, 0, 0.22, 0.075, { shadow: false });
}

function buildDeskMug(parent, x, z, colorIdx) {
  const mat = mugPalette[colorIdx % mugPalette.length];
  addMesh(parent, new THREE.CylinderGeometry(0.042, 0.038, 0.088, 10), mat, x, 0.815, z, { shadow: false });
  addMesh(parent, new THREE.CylinderGeometry(0.034, 0.034, 0.006, 10), coffeeBean, x, 0.858, z, { shadow: false });
}

function buildMiniSucculent(parent, x, z) {
  addMesh(parent, new THREE.CylinderGeometry(0.048, 0.038, 0.075, 8), potCeramic, x, 0.808, z, { shadow: false });
  addMesh(parent, new THREE.SphereGeometry(0.052, 8, 6), leafBright, x, 0.865, z, { shadow: false });
  addMesh(parent, new THREE.SphereGeometry(0.034, 7, 6), leaf, x + 0.025, 0.885, z + 0.015, { shadow: false });
}

function buildArtDesk(desk) {
  // Drawing tablet and stylus, left of the keyboard.
  const tablet = addMesh(desk, new THREE.BoxGeometry(0.28, 0.016, 0.2), tabletBody, -0.46, 0.786, 0.02, { shadow: false });
  tablet.rotation.y = 0.12;
  addMesh(desk, new THREE.BoxGeometry(0.24, 0.004, 0.16), tabletScreen, -0.46, 0.796, 0.02, { shadow: false }).rotation.y = 0.12;
  const stylus = addMesh(desk, new THREE.CylinderGeometry(0.008, 0.008, 0.16, 8), stylusMat, -0.3, 0.792, 0.08, { shadow: false });
  stylus.rotation.z = Math.PI / 2;
  stylus.rotation.y = 0.4;

  // Paint palette with color dabs, and a cup of brushes.
  const palette = addMesh(desk, new THREE.CylinderGeometry(0.11, 0.11, 0.014, 16), paletteWood, 0.42, 0.784, 0.04, { shadow: false });
  palette.scale.z = 0.78;
  const dabs = [[-0.04, -0.03], [0.03, -0.035], [0.05, 0.015], [-0.01, 0.035], [-0.05, 0.02], [0.015, 0.0]];
  dabs.forEach(([dx, dz], i) => {
    addMesh(desk, new THREE.SphereGeometry(0.018, 8, 6), paintDabs[i], 0.42 + dx, 0.796, 0.04 + dz, { shadow: false });
  });
  addMesh(desk, new THREE.CylinderGeometry(0.038, 0.034, 0.07, 10), brushCup, 0.52, 0.812, -0.22, { shadow: false });
  [[-0.012, 0.18, 0], [0.01, -0.12, 2], [0.0, 0.04, 4]].forEach(([bx, tilt, dab]) => {
    const brush = addMesh(desk, new THREE.CylinderGeometry(0.006, 0.005, 0.16, 6), easelWood, 0.52 + bx, 0.9, -0.22, { shadow: false });
    brush.rotation.z = tilt;
    addMesh(desk, new THREE.SphereGeometry(0.012, 6, 5), paintDabs[dab], 0.52 + bx, 0.98, -0.22, { shadow: false });
  });

  // Mini tabletop easel with a small canvas, and a strip of color swatches.
  addMesh(desk, new THREE.BoxGeometry(0.018, 0.22, 0.018), easelWood, -0.5, 0.88, -0.32, { shadow: false });
  addMesh(desk, new THREE.BoxGeometry(0.018, 0.22, 0.018), easelWood, -0.38, 0.88, -0.32, { shadow: false });
  const canvas = addMesh(desk, new THREE.BoxGeometry(0.16, 0.13, 0.012), canvasMat, -0.44, 0.9, -0.3, { shadow: false });
  canvas.rotation.x = -0.18;
  addMesh(desk, new THREE.BoxGeometry(0.07, 0.04, 0.004), paintDabs[1], -0.46, 0.91, -0.292, { shadow: false });
  addMesh(desk, new THREE.BoxGeometry(0.05, 0.03, 0.004), paintDabs[2], -0.41, 0.88, -0.292, { shadow: false });
  for (let i = 0; i < 5; i++) {
    addMesh(desk, new THREE.BoxGeometry(0.034, 0.008, 0.05), paintDabs[i], -0.08 + i * 0.04, 0.782, 0.16, { shadow: false });
  }
}

function buildNotebookStack(parent, x, z, colorIdx) {
  const mat1 = notebookPalette[colorIdx % notebookPalette.length];
  const mat2 = notebookPalette[(colorIdx + 2) % notebookPalette.length];
  const n1 = addMesh(parent, new THREE.BoxGeometry(0.18, 0.022, 0.24), mat1, x, 0.782, z, { shadow: false });
  n1.rotation.y = 0.14;
  const n2 = addMesh(parent, new THREE.BoxGeometry(0.16, 0.018, 0.21), mat2, x + 0.01, 0.802, z - 0.01, { shadow: false });
  n2.rotation.y = -0.18;
  addMesh(parent, new THREE.BoxGeometry(0.065, 0.008, 0.065), stickyMat, x - 0.03, 0.814, z + 0.04, { shadow: false });
}

function buildCubicle(desk, index) {
  const fabric = cubicleFabrics[index % cubicleFabrics.length];
  const cap = index % 2 === 0 ? aluminum : woodLight;
  const post = index % 2 === 0 ? aluminum : woodDark;
  const depth = CUB_OPEN - CUB_BACK;
  const midZ = (CUB_OPEN + CUB_BACK) / 2;
  const sideX = CUB_HALF_W;

  // Three acoustic panels: back + two sides. Local +Z stays open so bots
  // can walk in and out without clipping a partition.
  addMesh(desk, new THREE.BoxGeometry(CUB_HALF_W * 2 + CUB_T, CUB_H, CUB_T), fabric, 0, CUB_H / 2, CUB_BACK);
  addMesh(desk, new THREE.BoxGeometry(CUB_T, CUB_H, depth), fabric, -sideX, CUB_H / 2, midZ);
  addMesh(desk, new THREE.BoxGeometry(CUB_T, CUB_H, depth), fabric, sideX, CUB_H / 2, midZ);

  // Top caps and corner posts
  addMesh(desk, new THREE.BoxGeometry(CUB_HALF_W * 2 + 0.08, 0.045, 0.08), cap, 0, CUB_H + 0.02, CUB_BACK, { shadow: false });
  addMesh(desk, new THREE.BoxGeometry(0.08, 0.045, depth + 0.04), cap, -sideX, CUB_H + 0.02, midZ, { shadow: false });
  addMesh(desk, new THREE.BoxGeometry(0.08, 0.045, depth + 0.04), cap, sideX, CUB_H + 0.02, midZ, { shadow: false });
  const postH = CUB_H + 0.08;
  for (const [px, pz] of [[-sideX, CUB_BACK], [sideX, CUB_BACK], [-sideX, CUB_OPEN], [sideX, CUB_OPEN]]) {
    addMesh(desk, new THREE.CylinderGeometry(0.028, 0.03, postH, 8), post, px, postH / 2, pz, { shadow: false });
  }

  // Cork pinboard + sticky notes on the interior back panel
  addMesh(desk, new THREE.BoxGeometry(1.05, 0.62, 0.018), corkMat, 0.02, 0.78, CUB_BACK + 0.04, { shadow: false });
  const notes = [
    [-0.32, 0.92, 0],
    [-0.08, 0.86, 1],
    [0.18, 0.94, 2],
    [0.36, 0.78, 3],
    [-0.22, 0.64, 4],
    [0.08, 0.6, (index + 1) % 5],
  ];
  for (const [nx, ny, ci] of notes) {
    const note = addMesh(desk, new THREE.BoxGeometry(0.14, 0.14, 0.008), stickyPalette[ci % stickyPalette.length], nx, ny, CUB_BACK + 0.055, { shadow: false });
    note.rotation.z = ((index + ci) % 5 - 2) * 0.04;
  }
}

function buildDesk(parent, x, z, index, art = false) {
  const desk = new THREE.Group();
  desk.position.set(x, 0, z);
  desk.rotation.y = DESK_YAW;
  parent.add(desk);
  buildCubicle(desk, index);

  // Desktop + dark steel/wood legs + modesty rail
  addMesh(desk, new THREE.BoxGeometry(1.36, 0.06, 0.74), wood, 0, 0.74, -0.16);
  const legSpots = [[-0.58, -0.44], [0.58, -0.44], [-0.58, 0.12], [0.58, 0.12]];
  for (const [lx, lz] of legSpots) {
    addMesh(desk, legGeo, woodDark, lx, 0.37, lz);
  }
  addMesh(desk, new THREE.BoxGeometry(1.12, 0.05, 0.04), woodDark, 0, 0.68, -0.42, { shadow: false });

  // Dark wool desk mat
  addMesh(desk, new THREE.BoxGeometry(0.68, 0.008, 0.3), deskMatDark, -0.02, 0.774, -0.04, { shadow: false });

  // Sleek low-profile monitor positioned low enough (top at y = 1.09) so from the
  // elevated +X/+Y/+Z camera every bot's glossy face & white pill eyes stay 100% clear!
  const monitor = new THREE.Group();
  monitor.position.set(0, 0.93, -0.44);
  monitor.rotation.x = -0.22;
  desk.add(monitor);
  addMesh(monitor, new THREE.BoxGeometry(0.68, 0.34, 0.038), plastic, 0, 0, 0);
  const screen = addMesh(
    monitor,
    new THREE.PlaneGeometry(0.62, 0.28),
    screenMaterial(),
    0,
    0,
    0.022,
    { shadow: false },
  );
  // Camera-facing monitor back: dark when the desk is idle, lit with a soft
  // teal glow while its bot is working (the screen itself faces the bot,
  // away from the home camera). Driven by characters.js.
  const backGlowMat = new THREE.MeshStandardMaterial({
    color: 0x1b1f24,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.45,
    metalness: 0.1,
  });
  const backGlow = addMesh(monitor, new THREE.PlaneGeometry(0.6, 0.26), backGlowMat, 0, 0, -0.021, { shadow: false });
  backGlow.rotation.y = Math.PI;
  const screenLight = new THREE.PointLight(0x8ff0e0, 0, 3.2, 1.8);
  screenLight.position.set(0, 0.05, 0.45);
  monitor.add(screenLight);
  addMesh(desk, new THREE.BoxGeometry(0.07, 0.14, 0.05), metal, 0, 0.82, -0.45);
  addMesh(desk, new THREE.BoxGeometry(0.22, 0.018, 0.13), metal, 0, 0.776, -0.43);

  // Mechanical keyboard + mouse
  addMesh(desk, new THREE.BoxGeometry(0.34, 0.018, 0.125), plastic, -0.05, 0.785, -0.03, { shadow: false });
  addMesh(desk, new THREE.BoxGeometry(0.3, 0.01, 0.092), keycapMat, -0.05, 0.796, -0.03, { shadow: false });
  addMesh(desk, new THREE.BoxGeometry(0.068, 0.018, 0.1), plastic, 0.22, 0.785, -0.02, { shadow: false });

  // Varied lived-in personal props per desk. Artist's station uses art tools instead.
  if (art) {
    buildArtDesk(desk);
  } else {
    if (index % 2 === 0) {
      buildDeskLamp(desk, -0.5, -0.34);
    } else {
      buildMiniSucculent(desk, -0.52, -0.34);
    }
    buildDeskMug(desk, 0.48, -0.06, index);
    if (index % 3 !== 1) {
      buildNotebookStack(desk, -0.46, 0.02, index);
    } else {
      buildMiniSucculent(desk, 0.5, -0.34);
    }
  }

  // Chair (seat local Z matches SEAT_Z, which is also the bot's origin)
  addMesh(desk, new THREE.BoxGeometry(0.46, 0.07, 0.46), teal, 0, 0.48, SEAT_Z);
  addMesh(desk, new THREE.BoxGeometry(0.46, 0.5, 0.07), teal, 0, 0.78, SEAT_Z + 0.22);
  addMesh(desk, new THREE.CylinderGeometry(0.04, 0.045, 0.4, 8), metal, 0, 0.24, SEAT_Z);
  addMesh(desk, footGeo, metal, 0, 0.045, SEAT_Z);

  const seat = new THREE.Vector3(0, 0, SEAT_Z);
  seat.applyAxisAngle(UP, DESK_YAW);
  const entryLocal = deskLocalToWorld(x, z, 0, CUBICLE_ENTRY_Z);
  return {
    position: new THREE.Vector3(x, 0, z).add(seat),
    rotation: DESK_YAW,
    monitorScreenMesh: screen,
    monitorBackMesh: backGlow,
    monitorLight: screenLight,
    desk: new THREE.Vector3(x, 0, z),
    entry: new THREE.Vector3(entryLocal.x, 0, entryLocal.z),
    index,
    art,
  };
}

function addFacadeUpperX(parent, width, height, thickness, z, material, openingTop) {
  const sill = 6.3;
  const top = 8.0;
  const mid = (sill + top) / 2;
  const winW = 1.08;
  addMesh(parent, new THREE.BoxGeometry(width, sill - openingTop, thickness), material, 0, (openingTop + sill) / 2, z, { shadow: false });
  addMesh(parent, new THREE.BoxGeometry(width, height - top, thickness), material, 0, (top + height) / 2, z, { shadow: false });
  const centers = [];
  for (let i = -4; i <= 4; i++) if (i !== 0) centers.push(i * 2.35);
  let cursor = -width / 2;
  for (const x of centers) {
    const left = x - winW / 2;
    if (left > cursor) addMesh(parent, new THREE.BoxGeometry(left - cursor, top - sill, thickness), material, (cursor + left) / 2, mid, z, { shadow: false });
    cursor = x + winW / 2;
  }
  if (width / 2 > cursor) addMesh(parent, new THREE.BoxGeometry(width / 2 - cursor, top - sill, thickness), material, (cursor + width / 2) / 2, mid, z, { shadow: false });
}

function addFacadeUpperZ(parent, x, depth, height, thickness, material, openingTop) {
  const sill = 6.3;
  const top = 8.0;
  const mid = (sill + top) / 2;
  const winD = 1.08;
  addMesh(parent, new THREE.BoxGeometry(thickness, sill - openingTop, depth), material, x, (openingTop + sill) / 2, 0, { shadow: false });
  addMesh(parent, new THREE.BoxGeometry(thickness, height - top, depth), material, x, (top + height) / 2, 0, { shadow: false });
  const centers = [];
  for (let i = -3; i <= 3; i++) centers.push(i * 2.2);
  let cursor = -depth / 2;
  for (const z of centers) {
    const near = z - winD / 2;
    if (near > cursor) addMesh(parent, new THREE.BoxGeometry(thickness, top - sill, near - cursor), material, x, mid, (cursor + near) / 2, { shadow: false });
    cursor = z + winD / 2;
  }
  if (depth / 2 > cursor) addMesh(parent, new THREE.BoxGeometry(thickness, top - sill, depth / 2 - cursor), material, x, mid, (cursor + depth / 2) / 2, { shadow: false });
}

function addUpperWindowsX(parent, width, height, thickness, glassMat, openingTop) {
  const sill = 6.3;
  const top = 8.0;
  const mid = (sill + top) / 2;
  const winW = 1.08;
  addMesh(parent, new THREE.BoxGeometry(width, sill - openingTop, thickness), wallMat, 0, (openingTop + sill) / 2, 0);
  addMesh(parent, new THREE.BoxGeometry(width, height - top, thickness), wallMat, 0, (top + height) / 2, 0);
  const centers = [];
  for (let i = -4; i <= 4; i++) if (i !== 0) centers.push(i * 2.35);
  let cursor = -width / 2;
  for (const x of centers) {
    const left = x - winW / 2;
    if (left > cursor) addMesh(parent, new THREE.BoxGeometry(left - cursor, top - sill, thickness), wallMat, (cursor + left) / 2, mid, 0);
    const glass = addMesh(parent, new THREE.BoxGeometry(winW, top - sill - 0.08, 0.03), glassMat, x, mid, 0, { shadow: false });
    glass.renderOrder = 2;
    addMesh(parent, new THREE.BoxGeometry(winW + 0.1, 0.06, thickness + 0.04), frameDark, x, top - 0.02, 0, { shadow: false });
    addMesh(parent, new THREE.BoxGeometry(winW + 0.1, 0.06, thickness + 0.04), frameDark, x, sill + 0.02, 0, { shadow: false });
    cursor = x + winW / 2;
  }
  if (width / 2 > cursor) addMesh(parent, new THREE.BoxGeometry(width / 2 - cursor, top - sill, thickness), wallMat, (cursor + width / 2) / 2, mid, 0);
}

function addUpperWindowsZ(parent, x, depth, height, thickness, glassMat, openingTop) {
  const sill = 6.3;
  const top = 8.0;
  const mid = (sill + top) / 2;
  const winD = 1.08;
  addMesh(parent, new THREE.BoxGeometry(thickness, sill - openingTop, depth), wallMat, x, (openingTop + sill) / 2, 0);
  addMesh(parent, new THREE.BoxGeometry(thickness, height - top, depth), wallMat, x, (top + height) / 2, 0);
  const centers = [];
  for (let i = -3; i <= 3; i++) centers.push(i * 2.2);
  let cursor = -depth / 2;
  for (const z of centers) {
    const near = z - winD / 2;
    if (near > cursor) addMesh(parent, new THREE.BoxGeometry(thickness, top - sill, near - cursor), wallMat, x, mid, (cursor + near) / 2);
    const glass = addMesh(parent, new THREE.BoxGeometry(0.03, top - sill - 0.08, winD), glassMat, x, mid, z, { shadow: false });
    glass.renderOrder = 2;
    cursor = z + winD / 2;
  }
  if (depth / 2 > cursor) addMesh(parent, new THREE.BoxGeometry(thickness, top - sill, depth / 2 - cursor), wallMat, x, mid, (cursor + depth / 2) / 2);
}

function buildWindowWallX(parent, z, width, height, thickness, glassMat, feature = true, inward = 1, doorway = 0) {
  // Wall running along X. `feature` keeps a solid center bay (whiteboard / door).
  // `inward` is +1 when local +Z faces the room (north) and -1 on the south wall.
  const sillH = 0.52;
  const openingTop = Math.min(height - 1.05, 4.28);
  const headerH = height - openingTop;
  const openingBottom = sillH;
  const sideH = openingTop - openingBottom;
  const sideY = openingBottom + sideH / 2;

  addMesh(parent, new THREE.BoxGeometry(width, sillH, thickness), wallMat, 0, sillH / 2, z);
  addUpperWindowsX(parent, width, height, thickness, glassMat, openingTop);
  addMesh(parent, new THREE.BoxGeometry(width + 0.06, 0.08, thickness + 0.06), trimMat, 0, height + 0.04, z, { shadow: false });

  const pierW = 0.72;
  const centerW = feature ? 3.5 : 0.9;
  addMesh(parent, new THREE.BoxGeometry(pierW, sideH, thickness), wallMat, -width / 2 + pierW / 2, sideY, z);
  if (doorway > 0) {
    const jamb = Math.max(0.2, (centerW - doorway) / 2);
    addMesh(parent, new THREE.BoxGeometry(jamb, sideH, thickness), wallMat, -(doorway / 2 + jamb / 2), sideY, z);
    addMesh(parent, new THREE.BoxGeometry(jamb, sideH, thickness), wallMat, doorway / 2 + jamb / 2, sideY, z);
    const headerH = Math.max(0.2, openingTop - 2.55);
    addMesh(parent, new THREE.BoxGeometry(doorway, headerH, thickness), wallMat, 0, 2.55 + headerH / 2, z);
  } else {
    addMesh(parent, new THREE.BoxGeometry(centerW, sideH, thickness), wallMat, 0, sideY, z);
  }
  addMesh(parent, new THREE.BoxGeometry(pierW, sideH, thickness), wallMat, width / 2 - pierW / 2, sideY, z);

  const winW = (width - pierW * 2 - centerW) / 2 - 0.06;
  const winCenters = [-(centerW / 2 + winW / 2 + 0.03), centerW / 2 + winW / 2 + 0.03];
  const glassH = sideH - 0.1;
  for (const wx of winCenters) {
    const glass = addMesh(parent, new THREE.BoxGeometry(winW, glassH, 0.03), glassMat, wx, sideY, z, { shadow: false });
    glass.renderOrder = 2;
    // Projecting sill, head, jambs, and a regular mullion grid
    addMesh(parent, new THREE.BoxGeometry(winW + 0.18, 0.09, thickness + 0.2), woodLight, wx, openingBottom + 0.01, z, { shadow: false });
    addMesh(parent, new THREE.BoxGeometry(winW + 0.12, 0.07, thickness + 0.1), frameDark, wx, openingTop - 0.02, z, { shadow: false });
    for (const mx of [-winW / 2, -winW / 4, 0, winW / 4, winW / 2]) {
      addMesh(parent, new THREE.BoxGeometry(0.05, sideH, thickness + 0.05), frameDark, wx + mx, sideY, z, { shadow: false });
    }
    for (const my of [openingBottom + sideH * 0.33, openingBottom + sideH * 0.66]) {
      addMesh(parent, new THREE.BoxGeometry(winW, 0.045, thickness + 0.04), frameDark, wx, my, z, { shadow: false });
    }
    for (let i = 0; i < 3; i++) {
      addMesh(parent, new THREE.BoxGeometry(winW - 0.12, 0.03, 0.035), blindMat, wx, openingTop - 0.12 - i * 0.06, z + inward * 0.07, { shadow: false });
    }
  }

  if (feature) {
    for (let sx = -1.55; sx <= -0.95; sx += 0.1) {
      addMesh(parent, new THREE.BoxGeometry(0.05, Math.min(height - 0.5, 4.1), 0.045), slatWood, sx, Math.min(height - 0.5, 4.1) / 2, z + inward * (thickness / 2 + 0.02), { shadow: false });
    }
  }
}

function buildWindowWallZ(parent, x, height, depth, thickness, glassMat, inward = 1) {
  const sillH = 0.52;
  const openingTop = Math.min(height - 1.05, 4.28);
  const headerH = height - openingTop;
  const openingBottom = sillH;
  const sideH = openingTop - openingBottom;
  const sideY = openingBottom + sideH / 2;

  addMesh(parent, new THREE.BoxGeometry(thickness, sillH, depth), wallMat, x, sillH / 2, 0);
  addUpperWindowsZ(parent, x, depth, height, thickness, glassMat, openingTop);
  addMesh(parent, new THREE.BoxGeometry(thickness + 0.06, 0.08, depth + 0.06), trimMat, x, height + 0.04, 0, { shadow: false });

  const pierD = 1.45;
  addMesh(parent, new THREE.BoxGeometry(thickness, sideH, pierD), wallMat, x, sideY, -depth / 2 + pierD / 2);
  addMesh(parent, new THREE.BoxGeometry(thickness, sideH, pierD), wallMat, x, sideY, depth / 2 - pierD / 2);

  const glassD = depth - pierD * 2;
  const glassH = sideH - 0.1;
  const glass = addMesh(parent, new THREE.BoxGeometry(0.03, glassH, glassD), glassMat, x, sideY, 0, { shadow: false });
  glass.renderOrder = 2;
  addMesh(parent, new THREE.BoxGeometry(thickness + 0.2, 0.09, glassD + 0.18), woodLight, x, openingBottom + 0.01, 0, { shadow: false });
  addMesh(parent, new THREE.BoxGeometry(thickness + 0.1, 0.07, glassD + 0.12), frameDark, x, openingTop - 0.02, 0, { shadow: false });
  const mullionCount = 6;
  for (let i = 0; i <= mullionCount; i++) {
    const mz = -glassD / 2 + (glassD * i) / mullionCount;
    addMesh(parent, new THREE.BoxGeometry(thickness + 0.05, sideH, 0.05), frameDark, x, sideY, mz, { shadow: false });
  }
  for (const my of [openingBottom + sideH * 0.33, openingBottom + sideH * 0.66]) {
    addMesh(parent, new THREE.BoxGeometry(thickness + 0.04, 0.045, glassD), frameDark, x, my, 0, { shadow: false });
  }
  for (let i = 0; i < 3; i++) {
    addMesh(parent, new THREE.BoxGeometry(0.035, 0.03, glassD - 0.12), blindMat, x + inward * 0.07, openingTop - 0.12 - i * 0.06, 0, { shadow: false });
  }
}

function buildWallDecor(parent) {
  // 1. Framed whiteboard on center north wall
  const wbMat = new THREE.MeshStandardMaterial({ map: makeWhiteboardTexture(), roughness: 0.4, metalness: 0.02 });
  const wb = new THREE.Group();
  wb.position.set(0.35, 1.72, ROOM.minZ + 0.32);
  parent.add(wb);
  addMesh(wb, new THREE.BoxGeometry(2.38, 1.24, 0.04), frameDark, 0, 0, 0, { shadow: false });
  addMesh(wb, new THREE.PlaneGeometry(2.26, 1.12), wbMat, 0, 0, 0.025, { shadow: false });
  // Marker tray + colorful markers
  addMesh(wb, new THREE.BoxGeometry(1.1, 0.03, 0.08), metal, 0, -0.63, 0.04, { shadow: false });
  const markerColors = [0xd64545, 0x2b7cff, 0x22a858, 0x222222];
  markerColors.forEach((col, i) => {
    addMesh(
      wb,
      new THREE.BoxGeometry(0.11, 0.022, 0.022),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 }),
      -0.24 + i * 0.16,
      -0.605,
      0.05,
      { shadow: false },
    );
  });

  // 2. Round analog wall clock on north wall (left of center whiteboard, over slats)
  const clockGroup = new THREE.Group();
  clockGroup.position.set(-1.7, 2.35, ROOM.minZ + 0.34);
  parent.add(clockGroup);
  addMesh(clockGroup, new THREE.CylinderGeometry(0.28, 0.28, 0.05, 24), frameDark, 0, 0, 0, { shadow: false }).rotation.x = Math.PI / 2;
  const dial = addMesh(
    clockGroup,
    new THREE.CircleGeometry(0.24, 24),
    new THREE.MeshStandardMaterial({ color: 0xfbf8f2, roughness: 0.6 }),
    0,
    0,
    0.03,
    { shadow: false },
  );
  dial.receiveShadow = false;
  const hourHand = new THREE.Group();
  hourHand.position.set(0, 0, 0.038);
  addMesh(hourHand, new THREE.BoxGeometry(0.024, 0.12, 0.008), frameDark, 0, 0.05, 0, { shadow: false });
  clockGroup.add(hourHand);

  const minHand = new THREE.Group();
  minHand.position.set(0, 0, 0.044);
  addMesh(minHand, new THREE.BoxGeometry(0.016, 0.17, 0.008), new THREE.MeshStandardMaterial({ color: 0xc95a46 }), 0, 0.075, 0, { shadow: false });
  clockGroup.add(minHand);

  // 3. Framed posters on west wall piers
  const poster0 = new THREE.MeshStandardMaterial({ map: makePosterTexture(0), roughness: 0.6 });
  const poster1 = new THREE.MeshStandardMaterial({ map: makePosterTexture(1), roughness: 0.55 });
  const p1 = new THREE.Group();
  p1.position.set(ROOM.minX + 0.28, 2.05, -5.6);
  p1.rotation.y = Math.PI / 2;
  parent.add(p1);
  addMesh(p1, new THREE.BoxGeometry(0.76, 0.96, 0.04), woodDark, 0, 0, 0, { shadow: false });
  addMesh(p1, new THREE.PlaneGeometry(0.66, 0.84), poster1, 0, 0, 0.024, { shadow: false });

  const p2 = new THREE.Group();
  p2.position.set(ROOM.minX + 0.28, 2.05, 5.4);
  p2.rotation.y = Math.PI / 2;
  parent.add(p2);
  addMesh(p2, new THREE.BoxGeometry(0.76, 0.96, 0.04), woodDark, 0, 0, 0, { shadow: false });
  addMesh(p2, new THREE.PlaneGeometry(0.66, 0.84), poster0, 0, 0, 0.024, { shadow: false });

  // 4. Floating wooden wall shelf on north-east pier
  const shelf = new THREE.Group();
  shelf.position.set(8.6, 2.05, ROOM.minZ + 0.36);
  parent.add(shelf);
  addMesh(shelf, new THREE.BoxGeometry(0.86, 0.05, 0.22), wood, 0, 0, 0, { shadow: false });
  addMesh(shelf, new THREE.BoxGeometry(0.08, 0.2, 0.14), notebookPalette[0], -0.26, 0.125, 0, { shadow: false });
  addMesh(shelf, new THREE.BoxGeometry(0.07, 0.18, 0.14), notebookPalette[1], -0.17, 0.115, 0, { shadow: false });
  addMesh(shelf, new THREE.CylinderGeometry(0.06, 0.05, 0.11, 8), potCeramic, 0.18, 0.08, 0, { shadow: false });
  addMesh(shelf, new THREE.SphereGeometry(0.08, 8, 6), leafBright, 0.18, 0.17, 0, { shadow: false });

  // 5. Extra framed prints on the south wall piers, flanking the door
  const southArt = [
    [-8.6, poster0],
    [8.6, poster1],
  ];
  for (const [sx, mat] of southArt) {
    const frame = new THREE.Group();
    frame.position.set(sx, 2.15, ROOM.maxZ - 0.3);
    frame.rotation.y = Math.PI;
    parent.add(frame);
    addMesh(frame, new THREE.BoxGeometry(0.82, 1.02, 0.04), woodDark, 0, 0, 0, { shadow: false });
    addMesh(frame, new THREE.PlaneGeometry(0.7, 0.88), mat, 0, 0, 0.024, { shadow: false });
  }

  return { hourHand, minHand };
}

function buildServerRack(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);

  // Steel cabinet
  addMesh(g, new THREE.BoxGeometry(0.76, 1.92, 0.68), rackSteel, 0, 0.96, 0);
  // 5 rack-mounted server blades on front (+Z)
  const leds = [];
  const ledColors = [0x22e58b, 0x38d0ff, 0xffb830, 0x22e58b, 0x38d0ff];
  for (let i = 0; i < 5; i++) {
    const by = 0.34 + i * 0.33;
    addMesh(g, new THREE.BoxGeometry(0.66, 0.24, 0.04), rackFace, 0, by, 0.33, { shadow: false });
    // Vent slots
    for (let v = 0; v < 4; v++) {
      addMesh(g, new THREE.BoxGeometry(0.28, 0.022, 0.01), rackSteel, -0.12, by - 0.05 + v * 0.036, 0.355, { shadow: false });
    }
    // Status LEDs
    for (let l = 0; l < 3; l++) {
      const col = ledColors[(i + l) % ledColors.length];
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      });
      addMesh(g, new THREE.BoxGeometry(0.032, 0.032, 0.016), mat, 0.14 + l * 0.06, by + 0.02, 0.356, { shadow: false });
      leds.push({ mat, phase: i * 1.3 + l * 2.1, speed: 2.2 + ((i + l) % 3) * 1.4 });
    }
  }
  return leds;
}

function buildCoffeeBar(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = Math.PI / 2; // faces +X into the room
  parent.add(g);

  // Walnut cabinet + light wood countertop, widened into a kitchenette run
  addMesh(g, new THREE.BoxGeometry(2.7, 0.84, 0.62), woodDark, 0.2, 0.42, 0);
  addMesh(g, new THREE.BoxGeometry(2.82, 0.06, 0.68), woodLight, 0.2, 0.87, 0.02);
  // Cabinet door seam + brass handles
  addMesh(g, new THREE.BoxGeometry(0.015, 0.72, 0.02), frameDark, 0, 0.42, 0.28, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.025, 0.14, 0.03), brass, -0.08, 0.52, 0.29, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.025, 0.14, 0.03), brass, 0.08, 0.52, 0.29, { shadow: false });

  // Matte-black espresso machine
  addMesh(g, new THREE.BoxGeometry(0.42, 0.38, 0.34), espressoMat, -0.34, 1.09, -0.04);
  addMesh(g, new THREE.BoxGeometry(0.36, 0.08, 0.12), metal, -0.34, 1.22, 0.1, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.38, 0.03, 0.16), metal, -0.34, 0.915, 0.14, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.032, 0.03, 0.065, 8), mugPalette[4], -0.34, 0.96, 0.14, { shadow: false });

  // Stacked mugs + glass coffee bean jar
  addMesh(g, new THREE.CylinderGeometry(0.045, 0.042, 0.09, 10), mugPalette[0], 0.16, 0.945, 0.05, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.045, 0.042, 0.09, 10), mugPalette[1], 0.28, 0.945, 0.05, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.045, 0.042, 0.09, 10), mugPalette[2], 0.22, 1.035, 0.05, { shadow: false });

  addMesh(g, new THREE.CylinderGeometry(0.085, 0.085, 0.22, 12), glassJar, 0.54, 1.01, -0.04, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.072, 0.072, 0.13, 10), coffeeBean, 0.54, 0.97, -0.04, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.09, 0.09, 0.025, 12), woodDark, 0.54, 1.13, -0.04, { shadow: false });

  // Kettle, cups, snack jars, and a mini-fridge at the end of the run
  addMesh(g, new THREE.CylinderGeometry(0.09, 0.11, 0.16, 12), metal, 0.86, 0.98, 0.02, { shadow: false });
  addMesh(g, new THREE.TorusGeometry(0.07, 0.012, 6, 10), metal, 0.98, 1.02, 0.02, { shadow: false }).rotation.y = Math.PI / 2;
  addMesh(g, new THREE.CylinderGeometry(0.04, 0.036, 0.08, 10), mugPalette[3], 1.12, 0.94, 0.12, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.04, 0.036, 0.08, 10), mugPalette[5], 1.22, 0.94, 0.02, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.07, 0.07, 0.18, 10), glassJar, 1.05, 0.99, -0.16, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.055, 0.055, 0.1, 8), coffeeBean, 1.05, 0.96, -0.16, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.52, 0.78, 0.5), coolerBody, 1.72, 0.39, 0);
  addMesh(g, new THREE.BoxGeometry(0.46, 0.02, 0.02), metal, 1.72, 0.62, 0.26, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.08, 0.03, 0.03), brass, 1.86, 0.48, 0.26, { shadow: false });

  // Steam anchor just above the espresso cup (returned in world space).
  const anchor = new THREE.Object3D();
  anchor.position.set(-0.34, 1.02, 0.14);
  g.add(anchor);
  return anchor;
}

function buildLoungeNook(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);

  // Small round cream accent rug
  const r = addMesh(
    g,
    new THREE.CylinderGeometry(1.85, 1.85, 0.015, 28),
    new THREE.MeshStandardMaterial({ color: 0xe6ddd0, roughness: 0.95 }),
    -0.35,
    0.01,
    0,
    { shadow: false },
  );
  r.receiveShadow = true;

  // Wider terracotta sofa facing -X (toward the office)
  const sofa = new THREE.Group();
  sofa.position.set(0.42, 0, 0);
  g.add(sofa);
  addMesh(sofa, new THREE.BoxGeometry(0.86, 0.24, 2.35), sofaFabric, 0, 0.28, 0);
  addMesh(sofa, new THREE.BoxGeometry(0.18, 0.5, 2.35), sofaFabric, 0.32, 0.6, 0);
  addMesh(sofa, new THREE.BoxGeometry(0.86, 0.34, 0.16), sofaFabric, 0, 0.46, -1.1);
  addMesh(sofa, new THREE.BoxGeometry(0.86, 0.34, 0.16), sofaFabric, 0, 0.46, 1.1);
  for (const [lx, lz] of [[-0.28, -0.66], [0.28, -0.66], [-0.28, 0.66], [0.28, 0.66]]) {
    addMesh(sofa, new THREE.CylinderGeometry(0.025, 0.018, 0.18, 6), woodDark, lx, 0.09, lz);
  }
  // Throw pillows
  const p1 = addMesh(sofa, new THREE.BoxGeometry(0.14, 0.26, 0.3), pillowSage, 0.12, 0.52, -0.44, { shadow: false });
  p1.rotation.z = 0.22;
  const p2 = addMesh(sofa, new THREE.BoxGeometry(0.14, 0.26, 0.3), pillowMustard, 0.12, 0.52, 0.42, { shadow: false });
  p2.rotation.z = 0.18;

  // Low round coffee table + mug + notebook
  addMesh(g, new THREE.CylinderGeometry(0.52, 0.52, 0.045, 18), wood, -0.72, 0.34, 0);
  for (const [tx, tz] of [[-0.26, -0.26], [0.26, -0.26], [-0.26, 0.26], [0.26, 0.26]]) {
    addMesh(g, new THREE.CylinderGeometry(0.02, 0.016, 0.32, 6), woodDark, -0.72 + tx, 0.16, tz);
  }
  addMesh(g, new THREE.BoxGeometry(0.22, 0.016, 0.28), notebookPalette[3], -0.8, 0.372, -0.08, { shadow: false }).rotation.y = 0.3;
  addMesh(g, new THREE.BoxGeometry(0.18, 0.03, 0.24), notebookPalette[1], -0.58, 0.378, 0.1, { shadow: false }).rotation.y = -0.4;
  addMesh(g, new THREE.CylinderGeometry(0.04, 0.036, 0.08, 10), mugPalette[4], -0.5, 0.405, -0.16, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.04, 0.036, 0.08, 10), mugPalette[2], -0.92, 0.405, 0.16, { shadow: false });

  // Two lounge chairs flanking the coffee table, kept east of the walk lane
  for (const [cx, cz, yaw] of [[-1.15, -0.95, 0.7], [-1.15, 1.0, -0.65]]) {
    const chair = new THREE.Group();
    chair.position.set(cx, 0, cz);
    chair.rotation.y = yaw;
    g.add(chair);
    addMesh(chair, new THREE.BoxGeometry(0.62, 0.16, 0.62), pillowSage, 0, 0.34, 0);
    addMesh(chair, new THREE.BoxGeometry(0.62, 0.42, 0.12), pillowSage, 0, 0.58, -0.26);
    addMesh(chair, new THREE.CylinderGeometry(0.03, 0.03, 0.28, 6), woodDark, 0, 0.14, 0);
  }
}

function buildLushPlant(parent, x, z, scale, ceramic = false) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  parent.add(g);

  const pot = ceramic ? potCeramic : potTerracotta;
  addMesh(g, new THREE.CylinderGeometry(0.2, 0.15, 0.36, 12), pot, 0, 0.18, 0);
  addMesh(g, new THREE.CylinderGeometry(0.185, 0.185, 0.02, 12), soilMat, 0, 0.355, 0, { shadow: false });

  // Multi-stem woody branches + layered broad leaves
  const stems = [
    [0, 0.56, 0, 0, 0],
    [-0.08, 0.52, 0.06, 0.28, -0.22],
    [0.09, 0.54, -0.05, -0.24, 0.25],
  ];
  for (const [sx, sy, sz, rx, rz] of stems) {
    const st = addMesh(g, new THREE.CylinderGeometry(0.018, 0.024, 0.44, 6), woodDark, sx, sy, sz);
    st.rotation.set(rx, 0, rz);
  }
  const foliage = [
    [0, 0.86, 0, 0.26, leaf],
    [-0.2, 0.74, 0.14, 0.19, leafDark],
    [0.2, 0.78, -0.1, 0.2, leafBright],
    [0.14, 0.96, 0.12, 0.16, leaf],
    [-0.14, 0.92, -0.12, 0.17, leafBright],
    [0.02, 0.66, 0.2, 0.15, leafDark],
  ];
  for (const [fx, fy, fz, r, mat] of foliage) {
    const lf = addMesh(g, new THREE.SphereGeometry(r, 10, 8), mat, fx, fy, fz);
    lf.scale.set(1.1, 0.72, 1.1);
  }
}

function buildBookshelf(parent, x, z, yaw = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  parent.add(g);
  addMesh(g, new THREE.BoxGeometry(0.06, 1.92, 0.38), woodDark, -0.78, 0.96, 0);
  addMesh(g, new THREE.BoxGeometry(0.06, 1.92, 0.38), woodDark, 0.78, 0.96, 0);
  addMesh(g, new THREE.BoxGeometry(1.62, 1.92, 0.04), woodDark, 0, 0.96, -0.17);
  addMesh(g, new THREE.BoxGeometry(1.62, 0.06, 0.38), woodDark, 0, 1.92, 0);
  const colors = [0xc45b4a, 0x3d7f78, 0xe2c56a, 0x4a6fa5, 0xd8d2c8, 0x8a5a3a];
  const shelfYs = [0.08, 0.52, 0.96, 1.4, 1.84];
  shelfYs.forEach((y, row) => {
    addMesh(g, new THREE.BoxGeometry(1.48, 0.04, 0.34), wood, 0, y, 0);
    if (row === shelfYs.length - 1) return;
    let bx = -0.62;
    for (let i = 0; i < 7; i++) {
      const binder = i === 2 || i === 5;
      const h = binder ? 0.32 : 0.26 + ((i + row) % 3) * 0.04;
      const mat = new THREE.MeshStandardMaterial({
        color: colors[(i + row * 2) % colors.length],
        roughness: 0.68,
      });
      addMesh(g, new THREE.BoxGeometry(binder ? 0.08 : 0.1, h, 0.2), mat, bx, y + 0.02 + h / 2, 0.02);
      bx += binder ? 0.16 : 0.2;
    }
  });
  addMesh(g, new THREE.CylinderGeometry(0.09, 0.075, 0.14, 10), potCeramic, -0.36, 2.02, 0, { shadow: false });
  addMesh(g, new THREE.SphereGeometry(0.13, 9, 7), leafBright, -0.36, 2.14, 0, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.16, 0.12, 0.16), brass, 0.42, 2.02, 0.02, { shadow: false });
}

function buildCooler(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = Math.PI / 2;
  parent.add(g);
  addMesh(g, new THREE.BoxGeometry(0.38, 0.88, 0.38), coolerBody, 0, 0.44, 0);
  addMesh(g, new THREE.CylinderGeometry(0.115, 0.125, 0.3, 12), coolerWater, 0, 1.03, 0);
  addMesh(g, new THREE.BoxGeometry(0.12, 0.09, 0.04), teal, 0, 0.64, 0.195, { shadow: false });
}

function buildLamp(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);
  const ceiling = FLOOR2_Y - 0.18;
  const shadeY = 2.18;
  const rodH = Math.max(0.4, ceiling - shadeY);
  addMesh(g, new THREE.CylinderGeometry(0.018, 0.018, rodH, 8), frameDark, 0, shadeY + rodH / 2, 0, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.34, 0.22, 0.19, 14), lampShade, 0, shadeY, 0, { shadow: false });
  const bulb = new THREE.PointLight(0xffcb92, 14, 10, 2);
  bulb.position.set(0, shadeY - 0.1, 0);
  g.add(bulb);
}

function buildCeiling(parent) {
  const ceiling = new THREE.Group();
  ceiling.name = "ceilingCutaway";
  parent.add(ceiling);
  const w = ROOM.maxX - ROOM.minX;
  const d = ROOM.maxZ - ROOM.minZ;
  const cx = (ROOM.minX + ROOM.maxX) / 2;
  const cz = (ROOM.minZ + ROOM.maxZ) / 2;
  const y = ROOM.ceilingY;
  const slab = addMesh(ceiling, new THREE.BoxGeometry(w + 0.2, 0.12, d + 0.2), ceilingMat, cx, y + 0.06, cz, { shadow: false });
  slab.receiveShadow = true;
  slab.castShadow = false;

  // Recessed warm light panels so the interior reads as a finished ceiling.
  const panels = [
    [-8.4, -6.3], [-4.2, -6.3], [0, -6.3], [4.2, -6.3], [8.4, -6.3],
    [-8.4, -1.5], [-4.2, -1.5], [0, -1.5], [4.2, -1.5], [8.4, -1.5],
    [-8.4, 3.4], [-2.8, 3.4], [2.8, 3.4], [8.4, 3.4],
    [-4.2, 6.6], [4.2, 6.6],
  ];
  for (const [px, pz] of panels) {
    addMesh(ceiling, new THREE.BoxGeometry(1.55, 0.04, 0.72), ceilingPanel, px, y - 0.03, pz, { shadow: false });
    const light = new THREE.PointLight(0xffe6c4, 6.5, 9, 2);
    light.position.set(px, y - 0.28, pz);
    parent.add(light);
  }

  // Simple coffered trim along the ceiling edge
  addMesh(ceiling, new THREE.BoxGeometry(w - 0.2, 0.06, 0.08), trimMat, cx, y - 0.08, ROOM.minZ + 0.28, { shadow: false });
  addMesh(ceiling, new THREE.BoxGeometry(w - 0.2, 0.06, 0.08), trimMat, cx, y - 0.08, ROOM.maxZ - 0.28, { shadow: false });
  addMesh(ceiling, new THREE.BoxGeometry(0.08, 0.06, d - 0.2), trimMat, ROOM.minX + 0.28, y - 0.08, cz, { shadow: false });
  addMesh(ceiling, new THREE.BoxGeometry(0.08, 0.06, d - 0.2), trimMat, ROOM.maxX - 0.28, y - 0.08, cz, { shadow: false });
  return ceiling;
}

function buildSouthDoor(parent) {
  const g = new THREE.Group();
  g.position.set(0, 0, ROOM.maxZ - 0.28);
  parent.add(g);
  addMesh(g, new THREE.BoxGeometry(2.35, 0.08, 0.1), woodLight, 0, 2.52, 0, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.08, 2.55, 0.1), woodLight, -1.16, 1.28, 0, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.08, 2.55, 0.1), woodLight, 1.16, 1.28, 0, { shadow: false });
  const left = new THREE.Group();
  left.position.set(-1.1, 0, 0);
  g.add(left);
  addMesh(left, new THREE.BoxGeometry(1.05, 2.4, 0.07), doorMat, 0.52, 1.22, 0);
  addMesh(left, new THREE.SphereGeometry(0.04, 8, 6), brass, 0.92, 1.15, -0.05, { shadow: false });
  const right = new THREE.Group();
  right.position.set(1.1, 0, 0);
  g.add(right);
  addMesh(right, new THREE.BoxGeometry(1.05, 2.4, 0.07), doorMat, -0.52, 1.22, 0);
  addMesh(right, new THREE.SphereGeometry(0.04, 8, 6), brass, -0.92, 1.15, -0.05, { shadow: false });
  return { left, right };
}

function buildEastDecor(parent) {
  const poster0 = new THREE.MeshStandardMaterial({ map: makePosterTexture(0), roughness: 0.6 });
  const poster1 = new THREE.MeshStandardMaterial({ map: makePosterTexture(1), roughness: 0.55 });
  const p1 = new THREE.Group();
  p1.position.set(ROOM.maxX - 0.28, 2.05, -5.5);
  p1.rotation.y = -Math.PI / 2;
  parent.add(p1);
  addMesh(p1, new THREE.BoxGeometry(0.76, 0.96, 0.04), woodDark, 0, 0, 0, { shadow: false });
  addMesh(p1, new THREE.PlaneGeometry(0.66, 0.84), poster0, 0, 0, 0.024, { shadow: false });

  const p2 = new THREE.Group();
  p2.position.set(ROOM.maxX - 0.28, 2.05, 5.3);
  p2.rotation.y = -Math.PI / 2;
  parent.add(p2);
  addMesh(p2, new THREE.BoxGeometry(0.76, 0.96, 0.04), woodDark, 0, 0, 0, { shadow: false });
  addMesh(p2, new THREE.PlaneGeometry(0.66, 0.84), poster1, 0, 0, 0.024, { shadow: false });
}

function buildSteam(parent, anchor) {
  anchor.updateWorldMatrix(true, false);
  const origin = new THREE.Vector3();
  anchor.getWorldPosition(origin);
  const puffs = [];
  for (let i = 0; i < 5; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfff6ea,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), mat);
    puff.position.copy(origin);
    parent.add(puff);
    puffs.push({ mesh: puff, mat, offset: i / 5, drift: i * 1.7 });
  }
  return { origin, puffs };
}

function tickSteam(steam, time) {
  if (!steam) return;
  for (const p of steam.puffs) {
    const u = (time * 0.32 + p.offset) % 1;
    p.mesh.position.set(
      steam.origin.x + Math.sin(time * 1.6 + p.drift) * 0.035 * u,
      steam.origin.y + u * 0.55,
      steam.origin.z + Math.cos(time * 1.3 + p.drift) * 0.03 * u,
    );
    const fade = Math.sin(Math.PI * u);
    p.mat.opacity = 0.42 * fade;
    p.mesh.scale.setScalar(0.6 + u * 1.3);
  }
}

function addLights(scene) {
  const hemi = new THREE.HemisphereLight(0xe7f6ff, 0xd7c39a, 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1d2, 3.15);
  sun.position.set(18, 28, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.camera.left = -32;
  sun.shadow.camera.right = 32;
  sun.shadow.camera.top = 32;
  sun.shadow.camera.bottom = -32;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0.4, -0.2);
  scene.add(sun);
  scene.add(sun.target);

  // Subtle cool rim light so all 10 glossy bot avatars pop with crisp highlights
  const rim = new THREE.DirectionalLight(0xd9efff, 0.65);
  rim.position.set(-7, 6.5, -5);
  scene.add(rim);
  return { hemi, sun, rim };
}

function buildHuddleTable(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);
  addMesh(g, new THREE.CylinderGeometry(0.78, 0.78, 0.06, 20), wood, 0, 0.74, 0);
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.1, 0.7, 10), woodDark, 0, 0.37, 0);
  addMesh(g, new THREE.CylinderGeometry(0.32, 0.34, 0.04, 12), metal, 0, 0.03, 0);
  addMesh(g, new THREE.BoxGeometry(0.28, 0.02, 0.36), notebookPalette[2], 0.12, 0.78, -0.08, { shadow: false }).rotation.y = 0.4;
  addMesh(g, new THREE.CylinderGeometry(0.04, 0.036, 0.08, 10), mugPalette[1], -0.22, 0.81, 0.16, { shadow: false });
  const seats = [
    [0, 1.15, Math.PI],
    [0, -1.15, 0],
    [1.15, 0, -Math.PI / 2],
    [-1.15, 0, Math.PI / 2],
  ];
  for (const [cx, cz, yaw] of seats) {
    const chair = new THREE.Group();
    chair.position.set(cx, 0, cz);
    chair.rotation.y = yaw;
    g.add(chair);
    addMesh(chair, new THREE.BoxGeometry(0.42, 0.06, 0.42), teal, 0, 0.46, 0);
    addMesh(chair, new THREE.BoxGeometry(0.42, 0.38, 0.06), tealDark, 0, 0.68, 0.2);
    addMesh(chair, new THREE.CylinderGeometry(0.03, 0.035, 0.4, 8), metal, 0, 0.22, 0);
  }
}

function buildPrinterNook(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);
  addMesh(g, new THREE.BoxGeometry(1.15, 0.92, 0.52), woodDark, 0, 0.46, 0);
  addMesh(g, new THREE.BoxGeometry(1.22, 0.05, 0.56), woodLight, 0, 0.94, 0);
  addMesh(g, new THREE.BoxGeometry(0.62, 0.28, 0.42), coolerBody, -0.18, 1.1, 0.02);
  addMesh(g, new THREE.BoxGeometry(0.5, 0.04, 0.28), plastic, -0.18, 1.26, 0.04, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.18, 0.02, 0.12), keycapMat, -0.18, 1.16, 0.2, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.28, 0.36, 0.22), notebookPalette[3], 0.38, 1.14, 0, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.28, 0.36, 0.22), notebookPalette[0], 0.38, 1.14, 0.24, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.9, 0.02, 0.02), frameDark, 0, 0.62, 0.27, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.08, 0.03, 0.03), brass, 0.28, 0.5, 0.28, { shadow: false });
}

function buildFloorLamp(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);
  addMesh(g, new THREE.CylinderGeometry(0.16, 0.18, 0.04, 12), brass, 0, 0.02, 0);
  addMesh(g, new THREE.CylinderGeometry(0.018, 0.022, 1.55, 8), frameDark, 0, 0.8, 0);
  addMesh(g, new THREE.CylinderGeometry(0.22, 0.28, 0.28, 14), lampShade, 0, 1.62, 0, { shadow: false });
  const bulb = new THREE.PointLight(0xffd2a0, 8, 6.5, 2);
  bulb.position.set(0, 1.5, 0);
  g.add(bulb);
}

function buildFloorPlanter(parent, x, z, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  parent.add(g);
  addMesh(g, new THREE.BoxGeometry(0.72, 0.32, 0.34), potCeramic, 0, 0.16, 0);
  addMesh(g, new THREE.BoxGeometry(0.64, 0.03, 0.26), soilMat, 0, 0.32, 0, { shadow: false });
  addMesh(g, new THREE.SphereGeometry(0.16, 8, 6), leaf, -0.16, 0.48, 0).scale.set(1.1, 0.7, 1);
  addMesh(g, new THREE.SphereGeometry(0.18, 8, 6), leafBright, 0.08, 0.52, 0.02).scale.set(1.15, 0.72, 1);
  addMesh(g, new THREE.SphereGeometry(0.14, 8, 6), leafDark, 0.24, 0.46, -0.02).scale.set(1.05, 0.68, 1);
}

function makeFacadeTexture(base, lit, dark, accent) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 512);
  // Ground-floor storefront band.
  g.fillStyle = accent || "#3d4c5c";
  g.fillRect(0, 430, 256, 82);
  g.fillStyle = lit;
  g.fillRect(18, 448, 96, 48);
  g.fillRect(142, 448, 96, 48);
  g.fillStyle = "rgba(255,255,255,0.28)";
  g.fillRect(22, 452, 40, 18);
  g.fillRect(146, 452, 40, 18);
  // Upper floors: readable window grid with sills and mullions.
  for (let row = 0; row < 7; row++) {
    const y = 28 + row * 56;
    g.fillStyle = "rgba(40, 36, 32, 0.16)";
    g.fillRect(0, y + 46, 256, 4);
    for (let col = 0; col < 4; col++) {
      const x = 16 + col * 60;
      const on = ((row * 3 + col * 5 + base.length) % 4) !== 0;
      g.fillStyle = "#2c333c";
      g.fillRect(x - 2, y - 2, 40, 40);
      g.fillStyle = on ? lit : dark;
      g.fillRect(x, y, 36, 36);
      g.fillStyle = "rgba(255,255,255,0.22)";
      g.fillRect(x + 3, y + 3, 14, 12);
      g.fillStyle = "#2c333c";
      g.fillRect(x + 17, y, 2, 36);
      g.fillRect(x, y + 17, 36, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

function skyStops(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h < 5 || h >= 21) {
    return ["#071428", "#0c2344", "#16345c", "#1d3f68"];
  }
  if (h < 7.2) {
    const t = (h - 5) / 2.2;
    return t < 0.55
      ? ["#3d5f9a", "#e7a07a", "#f3c39a", "#ffe1c4"]
      : ["#4f8fd0", "#f0b48a", "#f7d2b0", "#fff1de"];
  }
  if (h < 16.6) {
    return ["#1c78d4", "#4aa3ea", "#9fd4f8", "#e7f6ff"];
  }
  if (h < 19.2) {
    return ["#3a4f8c", "#e08962", "#f0b27a", "#ffd7b0"];
  }
  return ["#1a2748", "#c46a62", "#e7a07a", "#f0c2a0"];
}

function makeSkyDomeTexture(hour = 13) {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  const stops = skyStops(hour);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, stops[0]);
  grad.addColorStop(0.38, stops[1]);
  grad.addColorStop(0.72, stops[2]);
  grad.addColorStop(1, stops[3]);
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function readSceneHour() {
  const raw = new URLSearchParams(window.location.search).get("hour");
  if (raw != null && raw !== "") {
    const n = Number(raw);
    if (Number.isFinite(n)) return Math.min(24, Math.max(0, n)) % 24;
  }
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
}

function daylightAmount(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 7.5 && h <= 16.8) return 1;
  if (h > 16.8 && h < 20.2) return Math.max(0, 1 - (h - 16.8) / 3.4);
  if (h > 5.2 && h < 7.5) return Math.max(0, (h - 5.2) / 2.3);
  return 0;
}

function addExteriorTree(parent, x, z, scale, tone) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  parent.add(g);
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.12, 0.7, 6), woodDark, 0, 0.35, 0, { shadow: false });
  const crown = tone === 1 ? leafBright : tone === 2 ? leafDark : leaf;
  addMesh(g, new THREE.SphereGeometry(0.72, 8, 6), crown, 0, 1.15, 0, { shadow: false }).scale.set(1.15, 0.95, 1.15);
  addMesh(g, new THREE.SphereGeometry(0.48, 8, 6), leafBright, 0.28, 1.38, 0.1, { shadow: false });
  addMesh(g, new THREE.SphereGeometry(0.42, 7, 6), leafDark, -0.26, 1.05, -0.12, { shadow: false });
}

function addExteriorBush(parent, x, z, scale) {
  const bush = addMesh(parent, new THREE.SphereGeometry(0.38, 8, 6), leaf, x, 0.28 * scale, z, { shadow: false });
  bush.scale.set(scale * 1.3, scale * 0.7, scale * 1.15);
}

const facadeShell = new THREE.MeshStandardMaterial({ color: 0xe7e1d6, roughness: 0.78, metalness: 0.04 });
const roofMat = new THREE.MeshStandardMaterial({ color: 0x6d7278, roughness: 0.82, metalness: 0.08 });
const awningMat = new THREE.MeshStandardMaterial({ color: 0x2f6f68, roughness: 0.62, metalness: 0.04 });

/** Outer shell, cornice, entrance, and roof. Roof and ceiling hide for the interior cutaway. */
function buildBuildingShell(scene) {
  const shell = new THREE.Group();
  shell.name = "buildingShell";
  scene.add(shell);

  const w = ROOM.maxX - ROOM.minX;
  const d = ROOM.maxZ - ROOM.minZ;
  const h = ROOM.wallH;
  const out = 0.08;

  // Outer cladding frames the large windows without covering the glass.
  const sillH = 0.52;
  const openingTop = Math.min(h - 1.05, 4.28);
  const headerH = h - openingTop;
  const sideH = openingTop - sillH;
  const sideY = sillH + sideH / 2;
  const skin = 0.06;
  const pierW = 0.72;
  const centerW = 3.5;
  const winW = (w - pierW * 2 - centerW) / 2 - 0.06;
  const winCenters = [-(centerW / 2 + winW / 2 + 0.03), centerW / 2 + winW / 2 + 0.03];
  for (const zFace of [ROOM.minZ - skin / 2, ROOM.maxZ + skin / 2]) {
    const southFace = zFace > 0;
    addMesh(shell, new THREE.BoxGeometry(w + 0.16, sillH, skin), facadeShell, 0, sillH / 2, zFace, { shadow: false });
    addFacadeUpperX(shell, w + 0.16, h, skin, zFace, facadeShell, openingTop);
    addMesh(shell, new THREE.BoxGeometry(pierW, sideH, skin), facadeShell, -w / 2 + pierW / 2, sideY, zFace, { shadow: false });
    if (southFace) {
      const doorW = 2.2;
      const jamb = (centerW - doorW) / 2;
      addMesh(shell, new THREE.BoxGeometry(jamb, sideH, skin), facadeShell, -(doorW / 2 + jamb / 2), sideY, zFace, { shadow: false });
      addMesh(shell, new THREE.BoxGeometry(jamb, sideH, skin), facadeShell, doorW / 2 + jamb / 2, sideY, zFace, { shadow: false });
      addMesh(shell, new THREE.BoxGeometry(doorW, Math.max(0.2, openingTop - 2.55), skin), facadeShell, 0, 2.55 + Math.max(0.2, openingTop - 2.55) / 2, zFace, { shadow: false });
    } else {
      addMesh(shell, new THREE.BoxGeometry(centerW, sideH, skin), facadeShell, 0, sideY, zFace, { shadow: false });
    }
    addMesh(shell, new THREE.BoxGeometry(pierW, sideH, skin), facadeShell, w / 2 - pierW / 2, sideY, zFace, { shadow: false });
    for (const wx of winCenters) {
      addMesh(shell, new THREE.BoxGeometry(winW + 0.22, 0.1, skin + 0.08), trimMat, wx, sillH, zFace, { shadow: false });
      addMesh(shell, new THREE.BoxGeometry(winW + 0.16, 0.08, skin + 0.06), trimMat, wx, openingTop, zFace, { shadow: false });
    }
  }
  const pierD = 1.45;
  const glassD = d - pierD * 2;
  for (const xFace of [ROOM.minX - skin / 2, ROOM.maxX + skin / 2]) {
    addMesh(shell, new THREE.BoxGeometry(skin, sillH, d + 0.16), facadeShell, xFace, sillH / 2, 0, { shadow: false });
    addFacadeUpperZ(shell, xFace, d + 0.16, h, skin, facadeShell, openingTop);
    addMesh(shell, new THREE.BoxGeometry(skin, sideH, pierD), facadeShell, xFace, sideY, -d / 2 + pierD / 2, { shadow: false });
    addMesh(shell, new THREE.BoxGeometry(skin, sideH, pierD), facadeShell, xFace, sideY, d / 2 - pierD / 2, { shadow: false });
    addMesh(shell, new THREE.BoxGeometry(skin + 0.08, 0.1, glassD + 0.22), trimMat, xFace, sillH, 0, { shadow: false });
    addMesh(shell, new THREE.BoxGeometry(skin + 0.06, 0.08, glassD + 0.16), trimMat, xFace, openingTop, 0, { shadow: false });
  }

  // Base plinth so the exterior reads as a finished ground floor.
  addMesh(shell, new THREE.BoxGeometry(w + 0.42, 0.28, 0.12), trimMat, 0, 0.14, ROOM.minZ - out, { shadow: false });
  addMesh(shell, new THREE.BoxGeometry(w + 0.42, 0.28, 0.12), trimMat, 0, 0.14, ROOM.maxZ + out, { shadow: false });
  addMesh(shell, new THREE.BoxGeometry(0.12, 0.28, d + 0.42), trimMat, ROOM.minX - out, 0.14, 0, { shadow: false });
  addMesh(shell, new THREE.BoxGeometry(0.12, 0.28, d + 0.42), trimMat, ROOM.maxX + out, 0.14, 0, { shadow: false });

  // Corner pilasters and a mid-height trim band.
  for (const [px, pz] of [[ROOM.minX, ROOM.minZ], [ROOM.minX, ROOM.maxZ], [ROOM.maxX, ROOM.minZ], [ROOM.maxX, ROOM.maxZ]]) {
    addMesh(shell, new THREE.BoxGeometry(0.38, h, 0.38), trimMat, px, h / 2, pz, { shadow: false });
  }
  addMesh(shell, new THREE.BoxGeometry(w + 0.2, 0.12, 0.08), trimMat, 0, 4.72, ROOM.minZ - out, { shadow: false });
  addMesh(shell, new THREE.BoxGeometry(w + 0.2, 0.12, 0.08), trimMat, 0, 4.72, ROOM.maxZ + out, { shadow: false });
  addMesh(shell, new THREE.BoxGeometry(0.08, 0.12, d + 0.2), trimMat, ROOM.minX - out, 4.72, 0, { shadow: false });
  addMesh(shell, new THREE.BoxGeometry(0.08, 0.12, d + 0.2), trimMat, ROOM.maxX + out, 4.72, 0, { shadow: false });

  // Upper-floor windows so the street facade stays finished above the big openings.
  const upperGlass = new THREE.MeshStandardMaterial({
    color: 0xb9d7ea,
    roughness: 0.18,
    metalness: 0.08,
    transparent: true,
    opacity: 0.55,
  });
  for (const zFace of [ROOM.minZ - 0.05, ROOM.maxZ + 0.05]) {
    for (let i = -4; i <= 4; i++) {
      if (i === 0) continue;
      addMesh(shell, new THREE.BoxGeometry(1.28, 1.7, 0.06), frameDark, i * 2.35, 7.15, zFace, { shadow: false });
      addMesh(shell, new THREE.BoxGeometry(1.08, 1.5, 0.05), upperGlass, i * 2.35, 7.15, zFace + Math.sign(zFace) * 0.02, { shadow: false });
      addMesh(shell, new THREE.BoxGeometry(1.28, 0.08, 0.08), trimMat, i * 2.35, 6.22, zFace, { shadow: false });
    }
  }
  for (const xFace of [ROOM.minX - 0.05, ROOM.maxX + 0.05]) {
    for (let i = -3; i <= 3; i++) {
      addMesh(shell, new THREE.BoxGeometry(0.06, 1.7, 1.28), frameDark, xFace, 7.15, i * 2.2, { shadow: false });
      addMesh(shell, new THREE.BoxGeometry(0.05, 1.5, 1.08), upperGlass, xFace + Math.sign(xFace) * 0.02, 7.15, i * 2.2, { shadow: false });
      addMesh(shell, new THREE.BoxGeometry(0.08, 0.08, 1.28), trimMat, xFace, 6.22, i * 2.2, { shadow: false });
    }
  }

  const roof = new THREE.Group();
  roof.name = "roofShell";
  shell.add(roof);
  // Cornice / roofline hides with the roof during the interior cutaway.
  addMesh(roof, new THREE.BoxGeometry(w + 0.7, 0.22, d + 0.7), trimMat, 0, h + 0.08, 0, { shadow: false });

  // South entrance, doors, and awning.
  const entry = new THREE.Group();
  entry.position.set(0, 0, ROOM.maxZ + 0.12);
  shell.add(entry);
  addMesh(entry, new THREE.BoxGeometry(0.16, 2.7, 0.12), facadeShell, -1.18, 1.4, 0, { shadow: false });
  addMesh(entry, new THREE.BoxGeometry(0.16, 2.7, 0.12), facadeShell, 1.18, 1.4, 0, { shadow: false });
  addMesh(entry, new THREE.BoxGeometry(2.5, 0.18, 0.12), facadeShell, 0, 2.62, 0, { shadow: false });
  const doorL = new THREE.Group();
  doorL.position.set(-1.08, 0, 0.08);
  entry.add(doorL);
  addMesh(doorL, new THREE.BoxGeometry(1.02, 2.4, 0.07), doorMat, 0.51, 1.22, 0, { shadow: false });
  addMesh(doorL, new THREE.SphereGeometry(0.045, 8, 6), brass, 0.9, 1.15, 0.05, { shadow: false });
  const doorR = new THREE.Group();
  doorR.position.set(1.08, 0, 0.08);
  entry.add(doorR);
  addMesh(doorR, new THREE.BoxGeometry(1.02, 2.4, 0.07), doorMat, -0.51, 1.22, 0, { shadow: false });
  addMesh(doorR, new THREE.SphereGeometry(0.045, 8, 6), brass, -0.9, 1.15, 0.05, { shadow: false });
  entry.userData.doors = { left: doorL, right: doorR };
  addMesh(entry, new THREE.BoxGeometry(3.1, 0.08, 1.35), awningMat, 0, 2.72, 0.7, { shadow: false });
  addMesh(entry, new THREE.BoxGeometry(3.1, 0.16, 0.08), awningMat, 0, 2.62, 1.34, { shadow: false });
  addMesh(entry, new THREE.BoxGeometry(2.6, 0.08, 1.5), trimMat, 0, 0.04, 0.85, { shadow: false });

  addMesh(roof, new THREE.BoxGeometry(w + 0.35, 0.18, d + 0.35), roofMat, 0, h + 0.28, 0, { shadow: false });
  // Parapet
  addMesh(roof, new THREE.BoxGeometry(w + 0.55, 0.42, 0.16), facadeShell, 0, h + 0.52, ROOM.minZ - 0.12, { shadow: false });
  addMesh(roof, new THREE.BoxGeometry(w + 0.55, 0.42, 0.16), facadeShell, 0, h + 0.52, ROOM.maxZ + 0.12, { shadow: false });
  addMesh(roof, new THREE.BoxGeometry(0.16, 0.42, d + 0.55), facadeShell, ROOM.minX - 0.12, h + 0.52, 0, { shadow: false });
  addMesh(roof, new THREE.BoxGeometry(0.16, 0.42, d + 0.55), facadeShell, ROOM.maxX + 0.12, h + 0.52, 0, { shadow: false });
  // HVAC and skylight
  addMesh(roof, new THREE.BoxGeometry(1.6, 0.7, 1.15), metal, -4.2, h + 0.72, -2.2, { shadow: false });
  addMesh(roof, new THREE.BoxGeometry(1.3, 0.55, 1.0), rackSteel, -2.3, h + 0.64, -2.1, { shadow: false });
  addMesh(roof, new THREE.BoxGeometry(1.8, 0.62, 1.2), metal, 4.6, h + 0.68, 1.8, { shadow: false });
  addMesh(roof, new THREE.CylinderGeometry(0.28, 0.28, 0.7, 10), metal, 6.4, h + 0.72, -3.4, { shadow: false });
  const skyMat = new THREE.MeshStandardMaterial({
    color: 0xb9e4ff,
    emissive: 0x8ec8ef,
    emissiveIntensity: 0.35,
    roughness: 0.2,
    metalness: 0.05,
    transparent: true,
    opacity: 0.72,
  });
  addMesh(roof, new THREE.BoxGeometry(2.4, 0.08, 1.6), skyMat, 0.4, h + 0.4, 0.2, { shadow: false });
  addMesh(roof, new THREE.BoxGeometry(2.55, 0.1, 0.08), frameDark, 0.4, h + 0.46, -0.62, { shadow: false });
  addMesh(roof, new THREE.BoxGeometry(2.55, 0.1, 0.08), frameDark, 0.4, h + 0.46, 1.02, { shadow: false });

  return { shell, roof, doors: entry.userData.doors };
}

const carGlass = new THREE.MeshStandardMaterial({ color: 0x9ec7de, roughness: 0.18, metalness: 0.2 });
const carWheel = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.7, metalness: 0.1 });
const carBodyGeo = new THREE.BoxGeometry(1.7, 0.42, 0.78);
const carCabinGeo = new THREE.BoxGeometry(0.9, 0.34, 0.7);
const carGlassGeo = new THREE.BoxGeometry(0.72, 0.22, 0.66);
const carWheelGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.12, 8);
const carPaints = new Map();

function carPaint(color) {
  let mat = carPaints.get(color);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.28 });
    carPaints.set(color, mat);
  }
  return mat;
}

function addCar(parent, x, z, yaw, color) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  parent.add(g);
  const body = carPaint(color);
  addMesh(g, carBodyGeo, body, 0, 0.42, 0, { shadow: false });
  addMesh(g, carCabinGeo, body, -0.08, 0.74, 0, { shadow: false });
  addMesh(g, carGlassGeo, carGlass, -0.06, 0.76, 0, { shadow: false });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe7a8, emissiveIntensity: 0.35, roughness: 0.35 });
  addMesh(g, new THREE.BoxGeometry(0.08, 0.1, 0.16), lamp, 0.86, 0.46, 0.24, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.08, 0.1, 0.16), lamp, 0.86, 0.46, -0.24, { shadow: false });
  for (const [wx, wz] of [[-0.52, 0.4], [0.52, 0.4], [-0.52, -0.4], [0.52, -0.4]]) {
    const tire = addMesh(g, carWheelGeo, carWheel, wx, 0.16, wz, { shadow: false });
    tire.rotation.x = Math.PI / 2;
  }
  return g;
}

function addStreetlight(parent, x, z) {
  addMesh(parent, new THREE.CylinderGeometry(0.05, 0.07, 3.2, 6), frameDark, x, 1.6, z, { shadow: false });
  addMesh(parent, new THREE.BoxGeometry(0.7, 0.06, 0.06), frameDark, x + 0.28, 3.15, z, { shadow: false });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff4d2, emissive: 0xffe2a0, emissiveIntensity: 0.15, roughness: 0.4 });
  addMesh(parent, new THREE.BoxGeometry(0.22, 0.1, 0.16), lamp, x + 0.58, 3.08, z, { shadow: false });
  const glow = new THREE.PointLight(0xffd7a0, 0, 12, 2);
  glow.position.set(x + 0.58, 2.9, z);
  parent.add(glow);
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(2.3, 18),
    new THREE.MeshBasicMaterial({ color: 0xffd7a0, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(x + 0.35, 0.02, z);
  parent.add(pool);
  return { lamp, glow, pool };
}

function addTrafficSignal(parent, x, z, yaw) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  parent.add(g);
  addMesh(g, new THREE.CylinderGeometry(0.045, 0.055, 2.6, 6), frameDark, 0, 1.3, 0, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.22, 0.62, 0.18), frameDark, 0, 2.55, 0, { shadow: false });
  const red = new THREE.MeshStandardMaterial({ color: 0xff4a3a, emissive: 0xff2a1a, emissiveIntensity: 0.8, roughness: 0.4 });
  const amber = new THREE.MeshStandardMaterial({ color: 0xffc14a, emissive: 0xcc8a10, emissiveIntensity: 0.25, roughness: 0.4 });
  const green = new THREE.MeshStandardMaterial({ color: 0x3dcc6a, emissive: 0x1a8a3a, emissiveIntensity: 0.35, roughness: 0.4 });
  addMesh(g, new THREE.SphereGeometry(0.055, 8, 6), red, 0, 2.72, 0.1, { shadow: false });
  addMesh(g, new THREE.SphereGeometry(0.055, 8, 6), amber, 0, 2.55, 0.1, { shadow: false });
  addMesh(g, new THREE.SphereGeometry(0.055, 8, 6), green, 0, 2.38, 0.1, { shadow: false });
}

function addBench(parent, x, z, yaw) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  parent.add(g);
  addMesh(g, new THREE.BoxGeometry(1.15, 0.06, 0.38), wood, 0, 0.38, 0, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(1.15, 0.32, 0.06), wood, 0, 0.56, -0.16, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.06, 0.36, 0.32), frameDark, -0.46, 0.18, 0, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.06, 0.36, 0.32), frameDark, 0.46, 0.18, 0, { shadow: false });
}

/**
 * Detailed exterior kept strictly outside the enclosed window walls.
 * Nothing in this group is placed inside the room volume.
 */
function buildExterior(scene) {
  const exterior = new THREE.Group();
  exterior.name = "exterior";
  scene.add(exterior);

  const skyMat = new THREE.MeshBasicMaterial({ map: makeSkyDomeTexture(13), side: THREE.BackSide, fog: false, depthWrite: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(210, 28, 18), skyMat);
  sky.renderOrder = -2;
  exterior.add(sky);

  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(7.2, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff4c2, toneMapped: false }),
  );
  const sunGlow = new THREE.Mesh(
    new THREE.SphereGeometry(12.4, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.38, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }),
  );
  sun.name = "skySun";
  sun.add(sunGlow);
  exterior.add(sun);

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(5.4, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0xf7f3e4, toneMapped: false }),
  );
  const moonGlow = new THREE.Mesh(
    new THREE.SphereGeometry(8.2, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xd9e6ff, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }),
  );
  moon.name = "skyMoon";
  moon.add(moonGlow);
  exterior.add(moon);

  const starCount = 420;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = 180;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = Math.abs(r * Math.cos(phi)) * 0.92 + 8;
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xf7fbff, size: 1.7, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
  );
  exterior.add(stars);

  const grass = new THREE.MeshStandardMaterial({ color: 0x5ea34c, roughness: 0.95, metalness: 0 });
  const paving = new THREE.MeshStandardMaterial({ color: 0xcfc6b6, roughness: 0.92, metalness: 0 });
  const lawn = addMesh(exterior, new THREE.BoxGeometry(220, 0.2, 220), paving, 0, -0.28, 0, { shadow: false });
  lawn.receiveShadow = true;

  const pathMat = new THREE.MeshStandardMaterial({ color: 0xe4dccf, roughness: 0.9, metalness: 0 });
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.88, metalness: 0.04 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xd5cdc0, roughness: 0.8, metalness: 0.02 });
  const laneMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.7, metalness: 0 });
  const crossMat = new THREE.MeshStandardMaterial({ color: 0xf7f4ec, roughness: 0.72, metalness: 0 });
  const blockMat = new THREE.MeshStandardMaterial({ color: 0xd8d0c2, roughness: 0.9, metalness: 0 });

  const roadGeoX = new THREE.BoxGeometry(118, 0.05, 6.4);
  const roadGeoZ = new THREE.BoxGeometry(6.4, 0.05, 118);
  const walkGeoX = new THREE.BoxGeometry(118, 0.05, 2.2);
  const walkGeoZ = new THREE.BoxGeometry(2.2, 0.05, 118);
  const dashX = new THREE.BoxGeometry(1.2, 0.02, 0.12);
  const dashZ = new THREE.BoxGeometry(0.12, 0.02, 1.2);

  function addRoadX(z) {
    addMesh(exterior, roadGeoX, roadMat, 0, -0.15, z, { shadow: false });
    addMesh(exterior, walkGeoX, pathMat, 0, -0.14, z - 4.3, { shadow: false });
    addMesh(exterior, walkGeoX, pathMat, 0, -0.14, z + 4.3, { shadow: false });
    addMesh(exterior, new THREE.BoxGeometry(118, 0.1, 0.16), curbMat, 0, -0.1, z - 3.28, { shadow: false });
    addMesh(exterior, new THREE.BoxGeometry(118, 0.1, 0.16), curbMat, 0, -0.1, z + 3.28, { shadow: false });
    for (let x = -52; x <= 52; x += 3.1) {
      if (Math.abs(Math.abs(x) - 17.8) < 4.2 || Math.abs(Math.abs(x) - 36) < 4.2) continue;
      addMesh(exterior, dashX, laneMat, x, -0.12, z, { shadow: false });
    }
  }
  function addRoadZ(x) {
    addMesh(exterior, roadGeoZ, roadMat, x, -0.15, 0, { shadow: false });
    addMesh(exterior, walkGeoZ, pathMat, x - 4.3, -0.14, 0, { shadow: false });
    addMesh(exterior, walkGeoZ, pathMat, x + 4.3, -0.14, 0, { shadow: false });
    addMesh(exterior, new THREE.BoxGeometry(0.16, 0.1, 118), curbMat, x - 3.28, -0.1, 0, { shadow: false });
    addMesh(exterior, new THREE.BoxGeometry(0.16, 0.1, 118), curbMat, x + 3.28, -0.1, 0, { shadow: false });
    for (let z = -52; z <= 52; z += 3.1) {
      if (Math.abs(Math.abs(z) - 14.8) < 4.2 || Math.abs(Math.abs(z) - 34) < 4.2) continue;
      addMesh(exterior, dashZ, laneMat, x, -0.12, z, { shadow: false });
    }
  }

  // Streets wrapping the Bot Office block and the neighboring blocks.
  const roadZ = 14.8;
  const roadX = 17.8;
  const farZ = 34;
  const farX = 36;
  for (const z of [-farZ, -roadZ, roadZ, farZ]) addRoadX(z);
  for (const x of [-farX, -roadX, roadX, farX]) addRoadZ(x);

  const intersections = [];
  for (const x of [-farX, -roadX, roadX, farX]) {
    for (const z of [-farZ, -roadZ, roadZ, farZ]) intersections.push([x, z]);
  }
  for (const [cx, cz] of intersections) {
    addMesh(exterior, new THREE.BoxGeometry(6.5, 0.045, 6.5), roadMat, cx, -0.145, cz, { shadow: false });
    for (let i = -2; i <= 2; i++) {
      addMesh(exterior, new THREE.BoxGeometry(0.26, 0.025, 1.7), crossMat, cx + i * 0.46, -0.115, cz - 4.15, { shadow: false });
      addMesh(exterior, new THREE.BoxGeometry(0.26, 0.025, 1.7), crossMat, cx + i * 0.46, -0.115, cz + 4.15, { shadow: false });
      addMesh(exterior, new THREE.BoxGeometry(1.7, 0.025, 0.26), crossMat, cx - 4.15, -0.115, cz + i * 0.46, { shadow: false });
      addMesh(exterior, new THREE.BoxGeometry(1.7, 0.025, 0.26), crossMat, cx + 4.15, -0.115, cz + i * 0.46, { shadow: false });
    }
  }

  // Sidewalk pads stay inside the curbs so the street grid reads as continuous roads.
  const blocks = [
    [-26.6, -24.4, 8.2, 8.0], [0, -24.4, 24.2, 8.0], [26.6, -24.4, 8.2, 8.0],
    [-26.6, 0, 8.2, 18.2], [26.6, 0, 8.2, 18.2],
    [-26.6, 24.4, 8.2, 8.0], [0, 24.4, 24.2, 8.0], [26.6, 24.4, 8.2, 8.0],
    [-46.2, -24.4, 8.4, 8.0], [-46.2, 0, 8.4, 18.2], [-46.2, 24.4, 8.4, 8.0],
    [46.2, -24.4, 8.4, 8.0], [46.2, 0, 8.4, 18.2], [46.2, 24.4, 8.4, 8.0],
    [-26.6, -44.2, 8.2, 8.0], [0, -44.2, 24.2, 8.0], [26.6, -44.2, 8.2, 8.0],
    [-26.6, 44.2, 8.2, 8.0], [0, 44.2, 24.2, 8.0], [26.6, 44.2, 8.2, 8.0],
  ];
  for (const [bx, bz, bw, bd] of blocks) {
    addMesh(exterior, new THREE.BoxGeometry(bw, 0.05, bd), blockMat, bx, -0.14, bz, { shadow: false });
  }

  const facades = [
    makeFacadeTexture("#c4b29a", "#f3e2b0", "#5a4636", "#6d5340"),
    makeFacadeTexture("#8ea0ae", "#e7f4ff", "#2c4254", "#3d5568"),
    makeFacadeTexture("#d7c3a4", "#fff1c8", "#6a5138", "#8a6844"),
    makeFacadeTexture("#b7c2b4", "#f7f0c8", "#3d4a42", "#4e5d52"),
    makeFacadeTexture("#c9a898", "#ffe6c4", "#5c4036", "#7a5346"),
    makeFacadeTexture("#9aabba", "#dcecff", "#314353", "#456078"),
  ];
  const facadeMats = facades.map((map) => new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    roughness: 0.72,
    metalness: 0.04,
    emissive: 0xffc98a,
    emissiveMap: map,
    emissiveIntensity: 0.04,
  }));
  const roofCaps = [
    new THREE.MeshStandardMaterial({ color: 0x5c6168, roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: 0x6d5a4c, roughness: 0.86 }),
    new THREE.MeshStandardMaterial({ color: 0x4e5962, roughness: 0.82 }),
  ];
  const buildings = [
    [-8.0, -24.4, 6.2, 11.5, 5.6], [0.2, -24.5, 6.4, 15.2, 5.8], [8.2, -24.3, 6.0, 9.4, 5.6],
    [-8.0, 24.4, 6.2, 13.4, 5.6], [0.3, 24.3, 6.2, 10.2, 5.6], [8.1, 24.5, 6.4, 16.0, 5.8],
    [-26.6, -6.0, 5.8, 14.6, 5.6], [-26.5, 1.2, 5.6, 9.6, 5.4], [-26.6, 7.6, 5.8, 12.2, 5.6],
    [26.6, -6.4, 5.8, 12.8, 5.6], [26.5, 0.8, 6.0, 17.4, 5.8], [26.6, 7.8, 5.6, 10.4, 5.4],
    [-8.4, -44.0, 6.6, 18.0, 6.2], [0.0, -44.2, 7.0, 13.2, 6.4], [8.6, -43.8, 6.2, 20.4, 6.0],
    [-8.2, 44.1, 6.4, 15.6, 6.2], [0.3, 43.8, 6.8, 11.4, 6.0], [8.4, 44.2, 6.2, 17.8, 6.2],
    [-46.0, -6.4, 6.4, 16.2, 6.2], [-45.8, 1.6, 6.0, 11.0, 5.8], [-46.2, 8.8, 6.6, 14.4, 6.0],
    [46.1, -6.8, 6.2, 13.6, 6.0], [45.8, 1.2, 6.6, 18.8, 6.4], [46.2, 8.8, 6.0, 10.8, 5.8],
    [-45.6, -24.2, 6.8, 12.4, 6.2], [-45.8, 24.4, 6.4, 15.0, 6.0],
    [45.8, -24.4, 6.6, 17.2, 6.2], [46.0, 24.2, 6.2, 11.6, 6.0],
  ];
  const storeGlass = new THREE.MeshStandardMaterial({ color: 0xb7d7ea, roughness: 0.22, metalness: 0.12 });
  const awningMats = [0xc45b4a, 0x2f6f68, 0xd8a84e, 0x3d5f8a, 0x8a4f6d].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.68 }),
  );
  buildings.forEach((b, i) => {
    const [bx, bz, bw, bh, bd] = b;
    if (bw < 1) return;
    const mat = facadeMats[i % facadeMats.length];
    addMesh(exterior, new THREE.BoxGeometry(bw, bh, bd), mat, bx, bh / 2 - 0.16, bz, { shadow: false });
    const faceZ = bz > 0 ? -1 : 1;
    const faceX = bx > 0 ? -1 : 1;
    const useZ = Math.abs(bz) >= Math.abs(bx);
    const sx = useZ ? bx : bx + faceX * (bw / 2 + 0.04);
    const sz = useZ ? bz + faceZ * (bd / 2 + 0.04) : bz;
    addMesh(exterior, new THREE.BoxGeometry(useZ ? bw * 0.72 : 0.06, 1.35, useZ ? 0.06 : bd * 0.72), storeGlass, sx, 0.85, sz, { shadow: false });
    addMesh(
      exterior,
      new THREE.BoxGeometry(useZ ? bw * 0.78 : 0.7, 0.08, useZ ? 0.7 : bd * 0.78),
      awningMats[i % awningMats.length],
      useZ ? bx : bx + faceX * (bw / 2 + 0.38),
      1.7,
      useZ ? bz + faceZ * (bd / 2 + 0.38) : bz,
      { shadow: false },
    );
    addMesh(exterior, new THREE.BoxGeometry(bw + 0.16, 0.22, bd + 0.16), roofCaps[i % roofCaps.length], bx, bh - 0.02, bz, { shadow: false });
    if (i % 2 === 0) {
      addMesh(exterior, new THREE.BoxGeometry(bw * 0.52, 1.15, bd * 0.52), mat, bx, bh + 0.42, bz, { shadow: false });
    }
    if (i % 3 === 0) {
      addMesh(exterior, new THREE.BoxGeometry(1.15, 0.55, 0.82), metal, bx - bw * 0.18, bh + 0.32, bz, { shadow: false });
      addMesh(exterior, new THREE.BoxGeometry(0.82, 0.42, 0.62), rackSteel, bx + bw * 0.16, bh + 0.24, bz + 0.25, { shadow: false });
    } else if (i % 3 === 1) {
      addMesh(exterior, new THREE.CylinderGeometry(0.045, 0.045, 2.4, 6), metal, bx, bh + 1.2, bz, { shadow: false });
      addMesh(exterior, new THREE.BoxGeometry(0.9, 0.06, 0.06), metal, bx, bh + 2.2, bz, { shadow: false });
    } else {
      addMesh(exterior, new THREE.CylinderGeometry(0.62, 0.68, 1.05, 10), woodLight, bx, bh + 0.78, bz, { shadow: false });
      addMesh(exterior, new THREE.ConeGeometry(0.74, 0.4, 10), frameDark, bx, bh + 1.46, bz, { shadow: false });
    }
  });

  // Corner parks and a plaza, with grass, paths, trees, and benches.
  const parks = [[-26.6, -24.4], [26.6, 24.4], [-26.6, 24.4]];
  for (const [px, pz] of parks) {
    addMesh(exterior, new THREE.BoxGeometry(7.6, 0.05, 7.4), grass, px, -0.11, pz, { shadow: false });
    addMesh(exterior, new THREE.BoxGeometry(1.1, 0.03, 6.6), pathMat, px, -0.08, pz, { shadow: false });
    addMesh(exterior, new THREE.BoxGeometry(6.6, 0.03, 1.1), pathMat, px, -0.08, pz, { shadow: false });
    addBench(exterior, px, pz - 2.4, 0);
    addBench(exterior, px + 2.5, pz, Math.PI / 2);
    addExteriorTree(exterior, px - 3.2, pz - 3.0, 1.25, 0);
    addExteriorTree(exterior, px + 3.0, pz + 2.8, 1.15, 1);
    addExteriorTree(exterior, px - 2.6, pz + 3.1, 1.05, 2);
    addExteriorBush(exterior, px + 3.2, pz - 2.6, 1.05);
    addExteriorBush(exterior, px - 3.4, pz + 1.4, 0.95);
  }

  // Sidewalk trees sit on the building side; streetlights sit nearer the curb.
  // Alternating X/Z keeps every canopy clear of poles, signals, and walls.
  const trees = [
    [-11.6, -10.38, 0.8, 0], [-6.5, -10.38, 0.82, 1], [6.5, -10.38, 0.8, 2], [11.6, -10.38, 0.82, 0],
    [-11.6, 10.38, 0.82, 1], [-6.5, 10.38, 0.8, 2], [6.5, 10.38, 0.84, 0], [11.6, 10.38, 0.8, 1],
    [-13.22, -4.7, 0.78, 2], [-13.22, 4.7, 0.8, 0], [13.22, -4.7, 0.78, 1], [13.22, 4.7, 0.8, 2],
    [-31.6, -11.5, 1.02, 1], [31.6, 11.5, 1.06, 2], [-11.5, -31.4, 0.98, 0], [11.5, 31.4, 1.04, 1],
  ];
  for (const [tx, tz, sc, tone] of trees) addExteriorTree(exterior, tx, tz, sc, tone);

  const bushes = [
    [-3.15, -10.32, 0.62], [3.15, 10.32, 0.64], [-12.85, 8.15, 0.62], [12.85, -8.15, 0.64],
  ];
  for (const [bx, bz, sc] of bushes) addExteriorBush(exterior, bx, bz, sc);

  // Streetlights alternate with the sidewalk trees and stay off the entrance.
  const streetLamps = [];
  for (const [lx, lz] of [
    [-13.55, -11.38], [-9.05, -11.38], [9.05, -11.38], [13.55, -11.38],
    [-13.55, 11.38], [-9.05, 11.38], [9.05, 11.38], [13.55, 11.38],
    [-14.22, -7.55], [-14.22, 0], [-14.22, 7.55],
    [14.22, -7.55], [14.22, 0], [14.22, 7.55],
  ]) {
    streetLamps.push(addStreetlight(exterior, lx, lz));
  }
  addTrafficSignal(exterior, -15.2, -12.2, 0.4);
  addTrafficSignal(exterior, 15.2, -12.2, -0.4);
  addTrafficSignal(exterior, -15.2, 12.2, 2.6);
  addTrafficSignal(exterior, 15.2, 12.2, -2.6);
  const signMat = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.55 });
  addMesh(exterior, new THREE.CylinderGeometry(0.035, 0.035, 1.8, 6), frameDark, 2.8, 0.9, 10.7, { shadow: false });
  addMesh(exterior, new THREE.BoxGeometry(0.7, 0.42, 0.04), signMat, 2.8, 1.7, 10.7, { shadow: false });

  // Car length runs along local +X, and local +X is the front bumper.
  // Right-hand lanes sit 1.6m off each road centerline, clear of the dashes and curbs.
  const parked = [
    [-8.5, 13.2, Math.PI, 0xc45b4a], [-3.6, 13.2, Math.PI, 0x3d6f9a],
    [6.2, 13.2, Math.PI, 0xe8e2d4], [9.4, -13.2, 0, 0x2f6f68],
    [-19.4, -3.2, -Math.PI / 2, 0xd8a84e], [16.2, 4.4, -Math.PI / 2, 0x6d5a8a],
  ];
  for (const [cx, cz, yaw, color] of parked) addCar(exterior, cx, cz, yaw, color);

  const movers = [
    { mesh: addCar(exterior, -6, 16.4, 0, 0x3a7d76), axis: "x", min: -14, max: 14, fixed: 16.4, speed: 3.2, dir: 1 },
    { mesh: addCar(exterior, 8, -16.4, Math.PI, 0xc46a3a), axis: "x", min: -14, max: 14, fixed: -16.4, speed: 2.7, dir: -1 },
    { mesh: addCar(exterior, 16.2, -4, -Math.PI / 2, 0x4d6f9c), axis: "z", min: -10, max: 10, fixed: 16.2, speed: 2.9, dir: 1 },
    { mesh: addCar(exterior, -16.2, 3, Math.PI / 2, 0xd9c27a), axis: "z", min: -10, max: 10, fixed: -16.2, speed: 3.1, dir: -1 },
  ];

  const cloudMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
  });
  const cloudGeo = new THREE.SphereGeometry(1, 10, 8);
  const clouds = [
    [-42, 30, -58, 5.2], [-16, 34, -64, 5.8], [18, 31, -60, 5.4], [44, 33, -46, 4.8],
    [-54, 32, 2, 5.5], [56, 30, -12, 5.6], [-26, 35, 62, 5.0], [28, 32, 64, 5.9],
    [-6, 37, -34, 4.4], [34, 34, 32, 4.8], [-32, 29, 30, 4.6], [10, 36, 16, 4.2],
    [-62, 31, -26, 4.7], [64, 33, 20, 5.0],
  ];
  for (const [cx, cy, cz, s] of clouds) {
    const puffs = [
      [0, 0, 0, 1.05, 0.78, 0.92],
      [0.62, -0.08, 0.12, 0.78, 0.62, 0.7],
      [-0.58, -0.04, -0.1, 0.72, 0.58, 0.66],
      [0.18, 0.28, -0.16, 0.64, 0.52, 0.58],
      [-0.16, 0.18, 0.28, 0.58, 0.48, 0.54],
    ];
    for (const [ox, oy, oz, sx, sy, sz] of puffs) {
      const puff = addMesh(exterior, cloudGeo, cloudMat, cx + ox * s, cy + oy * s, cz + oz * s, { shadow: false });
      puff.scale.set(s * sx, s * sy, s * sz);
    }
  }

  const colliders = buildings
    .filter((b) => b[2] >= 1)
    .map(([bx, bz, bw, , bd]) => ({
      minX: bx - bw / 2 - 0.15,
      maxX: bx + bw / 2 + 0.15,
      minZ: bz - bd / 2 - 0.15,
      maxZ: bz + bd / 2 + 0.15,
    }));

  return { movers, colliders, streetLamps, facadeMats, sky, skyMat, sun, moon, stars, cloudMat };
}

/**
 * Hangout spots for bots that are not working. (x, z) is where the bot's
 * root stands (same meaning as a desk slot's chair position), y lifts the
 * root when the bot sits on furniture, and yaw follows the desk convention
 * (the bot's face points along root local -Z).
 *
 * v1.4 lanes sit outside the axis-aligned cubicle footprints: north lane
 * z ~ -6.85, middle aisle z ~ -0.35, south lane z ~ 4.85, west strip
 * x ~ -9.85, east strip x ~ 9.85.
 */
const FACE_PX = Math.PI / 2; // face +X
const FACE_NX = -Math.PI / 2; // face -X
const FACE_NZ = 0; // face -Z
const FACE_PZ = Math.PI; // face +Z

export const HANGOUT_SPOTS = [
  // Wider sofa on the south-east lounge, faces -X. Cushion top y = 0.40.
  { id: "couch-a", kind: "couch", label: "on the couch", x: 11.02, y: 0.1, z: 6.0, yaw: FACE_NX - 0.18 },
  { id: "couch-b", kind: "couch", label: "on the couch", x: 11.02, y: 0.1, z: 6.9, yaw: FACE_NX + 0.18 },
  // Kitchenette on the west wall.
  { id: "coffee-a", kind: "coffee", label: "getting coffee", x: -9.45, y: 0, z: -2.45, yaw: FACE_NX },
  { id: "coffee-b", kind: "coffee", label: "coffee chat", x: -9.4, y: 0, z: -3.35, yaw: FACE_NX + 0.4 },
  // Water cooler moved to the east wall so the west stair stays clear.
  { id: "cooler-a", kind: "cooler", label: "water cooler", x: 10.35, y: 0, z: 1.15, yaw: FACE_PX - 0.35 },
  { id: "cooler-b", kind: "cooler", label: "water cooler", x: 10.3, y: 0, z: 2.05, yaw: FACE_PX + 0.4 },
  // Sprint whiteboard on the north wall, south of the solid center bay.
  { id: "whiteboard-a", kind: "whiteboard", label: "sprint board", x: -0.25, y: 0, z: -6.55, yaw: FACE_NZ + 0.1 },
  { id: "whiteboard-b", kind: "whiteboard", label: "sprint board", x: 0.95, y: 0, z: -6.55, yaw: FACE_NZ - 0.1 },
  // Bookcase on the north-east wall.
  { id: "bookcase-a", kind: "bookcase", label: "bookcase", x: 7.55, y: 0, z: -6.55, yaw: FACE_NZ - 0.28 },
  { id: "bookcase-b", kind: "bookcase", label: "bookcase", x: 8.7, y: 0, z: -6.55, yaw: FACE_NZ + 0.24 },
  // Lounge coffee table, west of the sofa and south of the south lane.
  { id: "lounge-a", kind: "lounge", label: "chatting", x: 9.05, y: 0, z: 5.2, yaw: FACE_PX + 0.25 },
  { id: "lounge-b", kind: "lounge", label: "chatting", x: 9.05, y: 0, z: 7.9, yaw: FACE_PX - 0.3 },
];

function buildNav(slots) {
  const nodes = {
    wb0: [-9.85, -6.85],
    wb1: [-7.4, -6.85],
    wb2: [-3.7, -6.85],
    wb3: [0, -6.85],
    wb4: [3.7, -6.85],
    wb5: [7.4, -6.85],
    wb6: [8.9, -6.85],
    wm0: [-9.85, -0.35],
    wm1: [-7.4, -0.35],
    wm2: [-3.7, -0.35],
    wm3: [0, -0.35],
    wm4: [3.7, -0.35],
    wm5: [7.4, -0.35],
    wm6: [8.9, -0.35],
    wf0: [-9.85, 4.85],
    wf1: [-7.4, 4.85],
    wf2: [-3.7, 4.85],
    wf3: [0, 4.85],
    wf4: [3.7, 4.85],
    wf5: [7.4, 4.85],
    wf6: [8.9, 4.85],
  };
  const edges = [
    ["wb0", "wb1"], ["wb1", "wb2"], ["wb2", "wb3"], ["wb3", "wb4"], ["wb4", "wb5"], ["wb5", "wb6"],
    ["wm0", "wm1"], ["wm1", "wm2"], ["wm2", "wm3"], ["wm3", "wm4"], ["wm4", "wm5"], ["wm5", "wm6"],
    ["wf0", "wf1"], ["wf1", "wf2"], ["wf2", "wf3"], ["wf3", "wf4"], ["wf4", "wf5"], ["wf5", "wf6"],
    ["wb0", "wm0"], ["wm0", "wf0"],
    ["wb6", "wm6"], ["wm6", "wf6"],
    ["wb3", "wm3"], ["wm3", "wf3"],
  ];
  const backLane = ["wb1", "wb2", "wb3", "wb4", "wb5"];
  const midLane = ["wm1", "wm2", "wm3", "wm4", "wm5"];
  slots.forEach((slot, i) => {
    const id = `e${i}`;
    nodes[id] = [slot.entry.x, slot.entry.z];
    if (i < 5) {
      // Back-row entries open north; step straight onto the north lane.
      edges.push([id, backLane[i]]);
    } else if (i < 10) {
      // Front-row entries open north onto the middle aisle.
      edges.push([id, midLane[i - 5]]);
    } else {
      // Artist's cubicle opens north onto the south lane.
      edges.push([id, "wf5"]);
    }
  });
  nodes["couch-a"] = [11.02, 6.0];
  nodes["couch-b"] = [11.02, 6.9];
  nodes.le = [10.35, 5.2];
  nodes.ls = [9.05, 5.2];
  nodes["coffee-a"] = [-9.45, -2.45];
  nodes["coffee-b"] = [-9.4, -3.35];
  nodes["cooler-a"] = [10.35, 1.15];
  nodes["cooler-b"] = [10.3, 2.05];
  nodes["whiteboard-a"] = [-0.25, -6.55];
  nodes["whiteboard-b"] = [0.95, -6.55];
  nodes["bookcase-a"] = [7.55, -6.55];
  nodes["bookcase-b"] = [8.7, -6.55];
  nodes["lounge-a"] = [9.05, 5.2];
  nodes["lounge-b"] = [9.05, 7.9];
  edges.push(
    ["couch-a", "le"], ["couch-b", "le"], ["le", "ls"], ["ls", "wf6"],
    ["couch-a", "couch-b"],
    ["coffee-a", "wm0"],
    ["coffee-b", "wm0"], ["coffee-b", "coffee-a"],
    ["cooler-a", "wm6"], ["cooler-a", "wf6"],
    ["cooler-b", "wf6"], ["cooler-b", "cooler-a"],
    ["whiteboard-a", "wb3"], ["whiteboard-b", "wb3"],
    ["bookcase-a", "wb5"], ["bookcase-b", "wb6"],
    ["lounge-a", "ls"], ["lounge-b", "lounge-a"],
  );
  const spotLinks = {
    "couch-a": ["couch-a"],
    "couch-b": ["couch-b"],
    "coffee-a": ["coffee-a"],
    "coffee-b": ["coffee-b"],
    "cooler-a": ["cooler-a"],
    "cooler-b": ["cooler-b"],
    "whiteboard-a": ["whiteboard-a"],
    "whiteboard-b": ["whiteboard-b"],
    "bookcase-a": ["bookcase-a"],
    "bookcase-b": ["bookcase-b"],
    "lounge-a": ["lounge-a"],
    "lounge-b": ["lounge-b"],
  };
  return { nodes, edges, spotLinks };
}

/**
 * @param {THREE.Scene} scene
 * @returns {{ position: THREE.Vector3, rotation: number, monitorScreenMesh: THREE.Mesh }[]}
 */
export function createOffice(scene) {
  // Interior ceiling view: the backdrop matches the ceiling so any stray
  // pixel still reads as inside the room rather than a dark exterior void.
  scene.background = new THREE.Color(STUDIO_BG);
  scene.fog = null;

  const room = new THREE.Group();
  room.name = "office";
  scene.add(room);

  const roomW = ROOM.maxX - ROOM.minX;
  const roomD = ROOM.maxZ - ROOM.minZ;
  const roomCX = (ROOM.minX + ROOM.maxX) / 2;
  const roomCZ = (ROOM.minZ + ROOM.maxZ) / 2;
  const wallH = ROOM.wallH;
  const thick = ROOM.thickness;

  // Warm hardwood plank floor running wall-to-wall
  const floorMat = new THREE.MeshStandardMaterial({
    map: makeWoodFloorTexture(),
    roughness: 0.62,
    metalness: 0.04,
  });
  const floor = addMesh(room, new THREE.BoxGeometry(roomW, 0.16, roomD), floorMat, roomCX, -0.08, roomCZ);
  floor.castShadow = false;

  // Clear glass so the 3D exterior reads through the enlarged windows.
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xd5eef8,
    transparent: true,
    opacity: 0.16,
    roughness: 0.06,
    metalness: 0.04,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // All four full interior walls
  const northZ = ROOM.minZ + thick / 2;
  const southZ = ROOM.maxZ - thick / 2;
  const westX = ROOM.minX + thick / 2;
  const eastX = ROOM.maxX - thick / 2;

  const north = new THREE.Group();
  north.position.set(roomCX, 0, northZ);
  room.add(north);
  buildWindowWallX(north, 0, roomW, wallH, thick, glassMat, true, 1);

  const south = new THREE.Group();
  south.position.set(roomCX, 0, southZ);
  room.add(south);
  buildWindowWallX(south, 0, roomW, wallH, thick, glassMat, true, -1, 2.2);

  const west = new THREE.Group();
  west.position.set(westX, 0, roomCZ);
  room.add(west);
  buildWindowWallZ(west, 0, wallH, roomD, thick, glassMat, 1);

  const east = new THREE.Group();
  east.position.set(eastX, 0, roomCZ);
  room.add(east);
  buildWindowWallZ(east, 0, wallH, roomD, thick, glassMat, -1);

  const shell = buildBuildingShell(scene);
  const exterior = buildExterior(scene);
  const movers = exterior.movers || [];
  const upstairs = buildUpstairs(scene);
  const crowd = createCrowd(scene);

  // Baseboards on all four walls
  addMesh(room, new THREE.BoxGeometry(roomW - 0.2, 0.11, 0.06), trimMat, roomCX, 0.055, ROOM.minZ + thick + 0.02, { shadow: false });
  addMesh(room, new THREE.BoxGeometry(roomW - 0.2, 0.11, 0.06), trimMat, roomCX, 0.055, ROOM.maxZ - thick - 0.02, { shadow: false });
  addMesh(room, new THREE.BoxGeometry(0.06, 0.11, roomD - 0.2), trimMat, ROOM.minX + thick + 0.02, 0.055, roomCZ, { shadow: false });
  addMesh(room, new THREE.BoxGeometry(0.06, 0.11, roomD - 0.2), trimMat, ROOM.maxX - thick - 0.02, 0.055, roomCZ, { shadow: false });

  const ceiling = buildCeiling(room);
  const interiorDoors = buildSouthDoor(room);
  buildEastDecor(room);

  // Carpet runs nearly wall-to-wall, with a narrow hardwood border at the baseboards.
  const rugMat = new THREE.MeshStandardMaterial({
    map: makeRugTexture(),
    roughness: 0.94,
    metalness: 0,
  });
  const rug = addMesh(room, new THREE.BoxGeometry(roomW - 1.15, 0.02, roomD - 1.15), rugMat, roomCX, 0.012, roomCZ, { shadow: false });
  rug.receiveShadow = true;

  // 10 cubicle workstations, plus Artist's art desk on the south-east.
  const slots = [];
  let idx = 0;
  for (const z of ROW_Z) {
    for (const x of COL_X) {
      slots.push(buildDesk(room, x, z, idx++));
    }
  }
  slots.push(buildDesk(room, ARTIST_DESK.x, ARTIST_DESK.z, idx++, true));

  // Wall decor (whiteboard, analog clock, framed posters, floating shelf)
  const clockHands = buildWallDecor(room);

  // Perimeter office zones, kept off the cubicle rows and walk lanes
  const serverLeds = buildServerRack(room, -10.7, -8.35);
  const steamAnchor = buildCoffeeBar(room, -11.15, -2.85);
  const steam = buildSteam(room, steamAnchor);
  buildCooler(room, 11.15, 1.55);
  buildBookshelf(room, 8.35, -8.72);
  buildBookshelf(room, -8.5, 8.68, Math.PI);
  buildLoungeNook(room, 10.6, 6.45);
  buildHuddleTable(room, -3.1, 6.7);
  buildPrinterNook(room, 5.6, 7.85);
  buildFloorLamp(room, 11.35, 4.55);

  // Tall corner plants, floor planters, and shelf greenery
  buildLushPlant(room, -8.85, 7.55, 1.15, false);
  buildLushPlant(room, 10.9, -7.9, 1.15, true);
  buildLushPlant(room, -10.8, -7.7, 1.05, false);
  buildLushPlant(room, 10.85, 8.15, 0.95, true);
  buildLushPlant(room, 3.9, -8.35, 0.82, false);
  buildFloorPlanter(room, -6.2, 8.15, 1.05);
  buildFloorPlanter(room, 1.6, -8.2, 0.95);
  buildFloorPlanter(room, -8.7, 5.15, 0.9);

  // Overhead warm pendant lamps along the middle aisle
  buildLamp(room, -4.4, -0.35);
  buildLamp(room, 0, -0.35);
  buildLamp(room, 4.4, -0.35);

  const lights = addLights(scene);
  const nightFill = new THREE.PointLight(0xffc48a, 0, 36, 1.35);
  nightFill.position.set(0, 3.6, 2.4);
  scene.add(nightFill);
  let skyHour = -1;
  const applyHour = (hour) => {
    const day = daylightAmount(hour);
    const night = 1 - day;
    if (Math.abs(hour - skyHour) > 0.01) {
      skyHour = hour;
      const next = makeSkyDomeTexture(hour);
      exterior.skyMat.map?.dispose();
      exterior.skyMat.map = next;
      exterior.skyMat.needsUpdate = true;
      const zenith = skyStops(hour)[0];
      scene.background = new THREE.Color(zenith);
    }
    const sunAngle = ((hour - 6) / 12) * Math.PI;
    const sunUp = Math.sin(sunAngle);
    exterior.sun.position.set(Math.cos(sunAngle) * 78, Math.max(-8, sunUp * 62), 18);
    exterior.sun.visible = sunUp > -0.08;
    exterior.sun.material.color.set(hour < 7.4 || hour > 16.8 ? 0xffc27a : 0xfff1b0);
    const moonAngle = ((hour - 18) / 12) * Math.PI;
    const moonUp = Math.sin(moonAngle);
    exterior.moon.position.set(Math.cos(moonAngle) * 74, Math.max(-6, moonUp * 58), -16);
    exterior.moon.visible = moonUp > -0.05 && night > 0.15;
    exterior.stars.material.opacity = Math.min(0.95, night * 1.15);
    exterior.stars.visible = night > 0.2;
    exterior.cloudMat.opacity = 0.35 + day * 0.61;
    lights.hemi.intensity = 0.28 + day * 0.9;
    lights.hemi.color.set(night > 0.55 ? 0x8aa4d8 : 0xe7f6ff);
    lights.sun.intensity = 0.15 + day * 3.0;
    lights.sun.color.set(hour < 7.5 || hour > 16.8 ? 0xffc48a : 0xfff1d2);
    lights.sun.position.copy(exterior.sun.position);
    lights.rim.intensity = 0.18 + day * 0.47;
    for (const lamp of exterior.streetLamps) {
      lamp.lamp.emissiveIntensity = 0.12 + night * 1.8;
      lamp.glow.intensity = night * 8.4;
      lamp.pool.material.opacity = night * 0.34;
    }
    for (const mat of exterior.facadeMats) {
      mat.emissiveIntensity = 0.04 + night * 0.95;
    }
    nightFill.intensity = night * 34;
    ceilingPanel.emissiveIntensity = 0.5 + night * 1.35;
    lampShade.emissiveIntensity = 0.55 + night * 1.05;
    scene.traverse((obj) => {
      if (obj.isPointLight && obj !== nightFill && Math.abs(obj.position.x) < 13 && Math.abs(obj.position.z) < 10 && obj.position.y > 1.2) {
        if (obj.userData.dayIntensity == null) obj.userData.dayIntensity = obj.intensity;
        obj.intensity = obj.userData.dayIntensity * (0.9 + night * 1.15);
      }
    });
    if (glassMat) {
      glassMat.emissive = glassMat.emissive || new THREE.Color(0x000000);
      glassMat.emissive.set(night > 0.35 ? 0xffc98a : 0x000000);
      glassMat.emissiveIntensity = night * 0.55;
      glassMat.opacity = 0.16 - night * 0.04;
    }
  };
  applyHour(readSceneHour());

  // Subtle ambient animation hook (blinking server rack LEDs + wall clock hands)
  let lastTick = 0;
  slots.tick = (time) => {
    const dt = lastTick ? Math.min(0.05, Math.max(0, time - lastTick)) : 0.016;
    lastTick = time;
    for (const led of serverLeds) {
      const pulse = Math.sin(time * led.speed + led.phase);
      led.mat.emissiveIntensity = pulse > 0.15 ? 1.6 : 0.25;
    }
    clockHands.minHand.rotation.z = -time * 0.04;
    clockHands.hourHand.rotation.z = -1.8 - time * 0.0033;
    tickSteam(steam, time);
    for (const car of movers) {
      if (car.axis === "x") {
        car.mesh.position.x += car.dir * car.speed * dt;
        car.mesh.position.z = car.fixed;
        if (car.mesh.position.x > car.max) car.mesh.position.x = car.min;
        if (car.mesh.position.x < car.min) car.mesh.position.x = car.max;
      } else {
        car.mesh.position.z += car.dir * car.speed * dt;
        car.mesh.position.x = car.fixed;
        if (car.mesh.position.z > car.max) car.mesh.position.z = car.min;
        if (car.mesh.position.z < car.min) car.mesh.position.z = car.max;
      }
    }
    crowd.update(dt);
    applyHour(readSceneHour());
    if (exterior.stars.visible) {
      const night = 1 - daylightAmount(readSceneHour());
      exterior.stars.material.opacity = Math.min(0.95, night * (0.78 + 0.2 * Math.sin(time * 2.3)));
    }
  };

  slots.setDoors = (open) => {
    const swing = open ? 1.15 : 0;
    interiorDoors.left.rotation.y = swing;
    interiorDoors.right.rotation.y = -swing;
    shell.doors.left.rotation.y = -swing;
    shell.doors.right.rotation.y = swing;
  };

  // Open door leaves swing into the follow-camera path. Hide the leaves while
  // walking through the entrance so they cannot cover Austin.
  slots.setDoorLeavesVisible = (visible) => {
    interiorDoors.left.visible = visible;
    interiorDoors.right.visible = visible;
    shell.doors.left.visible = visible;
    shell.doors.right.visible = visible;
  };

  slots.setCutaway = (hidden) => {
    ceiling.visible = !hidden;
    shell.roof.visible = !hidden;
  };
  slots.setView = ({ floor = 1, walk = false, austinY = 0 } = {}) => {
    const onUpper = walk && austinY > 2.2;
    shell.roof.visible = !(walk || floor === 2 || floor === 1);
    ceiling.visible = !(walk || floor === 2);
    upstairs.floor2.visible = walk || floor === 2;
    upstairs.stairs.visible = true;
    upstairs.ceiling.visible = floor === 2 ? false : !onUpper;
    if (walk && !onUpper) {
      // Floor 1 walk keeps the mezzanine overhead, and hides the roof.
      shell.roof.visible = false;
      ceiling.visible = false;
      upstairs.floor2.visible = true;
      upstairs.ceiling.visible = false;
    }
    if (onUpper) {
      shell.roof.visible = false;
      ceiling.visible = false;
      upstairs.ceiling.visible = false;
    }
    if (!walk && floor === 1) {
      upstairs.floor2.visible = false;
      shell.roof.visible = false;
      ceiling.visible = false;
    }
    if (!walk && floor === 2) {
      upstairs.floor2.visible = true;
      shell.roof.visible = false;
      ceiling.visible = false;
      upstairs.ceiling.visible = false;
    }
  };

  slots.colliders = exterior.colliders;
  slots.hangoutSpots = HANGOUT_SPOTS.concat(FLOOR2_SPOTS).map((spot) => ({ ...spot }));
  const nav = buildNav(slots);
  const upper = floor2Nav();
  Object.assign(nav.nodes, upper.nodes);
  nav.edges.push(...upper.edges);
  Object.assign(nav.spotLinks, upper.spotLinks);
  slots.nav = nav;
  slots.room = ROOM;
  slots.floor2Y = FLOOR2_Y;

  return slots;
}
