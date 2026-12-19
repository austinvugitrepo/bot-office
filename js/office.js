import * as THREE from "three";

/**
 * Enclosed interior studio office (v1.3).
 *
 * Frame (Three.js, Y-up, right-handed):
 *   - Local -Z is "forward". A desk's rotation.y is the yaw a seated bot
 *     copies onto its root so its face points straight at its monitor.
 *   - The home camera sits inside the room near ceiling height and looks
 *     down into the office. Desks keep DESK_YAW so seated bots face their
 *     monitors; each desk is wrapped in a 3-sided cubicle whose open side
 *     is the chair / entry side (local +Z).
 *
 * createOffice(scene) adds the room and returns 10 desk slots:
 *   { position, rotation, monitorScreenMesh, entry, desk }
 * Also attaches slots.tick(time), slots.hangoutSpots, and slots.nav.
 */

const UP = new THREE.Vector3(0, 1, 0);

export const STUDIO_BG = 0xf3eee6;

// Interior room (world units). Floor and ceiling run wall-to-wall.
export const ROOM = {
  minX: -8.7,
  maxX: 8.7,
  minZ: -6.55,
  maxZ: 6.15,
  wallH: 7.42,
  ceilingY: 7.32,
  thickness: 0.18,
};

// Tunable layout. Wider spacing than v1.2 so each desk can hold a cubicle
// with a walk gap between neighboring partitions.
export const DESK_YAW = -Math.PI + 0.42;
export const COL_X = [-4.9, -2.45, 0, 2.45, 4.9];
export const ROW_Z = [-2.35, 1.65];
export const SEAT_Z = 0.48; // chair / bot origin in desk-local space (+Z is behind the desktop)
export const CUBICLE_ENTRY_Z = 1.55; // desk-local +Z, just outside the open side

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
  tex.repeat.set(3.8, 2.8);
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

function buildDesk(parent, x, z, index) {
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

  // Varied lived-in personal props per desk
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
  };
}

function buildWindowWallX(parent, z, width, height, thickness, skyMat, feature = true) {
  // Wall running along X. `feature` keeps a solid center bay (whiteboard / door).
  const sillH = 0.78;
  const openingTop = Math.min(height - 1.42, 3.46);
  const headerH = height - openingTop;
  const openingBottom = sillH;
  const sideH = openingTop - openingBottom;
  const sideY = openingBottom + sideH / 2;

  // Full bottom sill wall and top header wall
  addMesh(parent, new THREE.BoxGeometry(width, sillH, thickness), wallMat, 0, sillH / 2, z);
  addMesh(parent, new THREE.BoxGeometry(width, headerH, thickness), wallMat, 0, height - headerH / 2, z);
  // Top cap molding
  addMesh(parent, new THREE.BoxGeometry(width + 0.06, 0.08, thickness + 0.06), trimMat, 0, height + 0.04, z, { shadow: false });

  // Solid piers: left edge, optional center feature, right edge
  const pierW = 1.25;
  const centerW = feature ? 4.4 : 1.15;
  addMesh(parent, new THREE.BoxGeometry(pierW, sideH, thickness), wallMat, -width / 2 + pierW / 2, sideY, z);
  addMesh(parent, new THREE.BoxGeometry(centerW, sideH, thickness), wallMat, 0, sideY, z);
  addMesh(parent, new THREE.BoxGeometry(pierW, sideH, thickness), wallMat, width / 2 - pierW / 2, sideY, z);

  // Two sunlit windows flanking the center bay
  const winW = (width - pierW * 2 - centerW) / 2 - 0.08;
  const winCenters = [-(centerW / 2 + winW / 2 + 0.04), centerW / 2 + winW / 2 + 0.04];
  const glassH = sideH - 0.14;
  for (const wx of winCenters) {
    // Painted outdoor sky/horizon pane
    addMesh(parent, new THREE.BoxGeometry(winW, glassH, 0.04), skyMat, wx, sideY, z - 0.04, { shadow: false });
    // Dark frame surround + vertical & horizontal mullions
    addMesh(parent, new THREE.BoxGeometry(winW + 0.08, 0.07, thickness + 0.08), woodLight, wx, openingBottom + 0.02, z + 0.03, { shadow: false });
    addMesh(parent, new THREE.BoxGeometry(winW + 0.06, 0.05, thickness + 0.04), frameDark, wx, openingTop - 0.02, z, { shadow: false });
    for (const mx of [-winW / 2, -winW / 6, winW / 6, winW / 2]) {
      addMesh(parent, new THREE.BoxGeometry(0.05, sideH, thickness + 0.03), frameDark, wx + mx, sideY, z, { shadow: false });
    }
    addMesh(parent, new THREE.BoxGeometry(winW, 0.04, thickness + 0.02), frameDark, wx, openingBottom + sideH * 0.36, z, { shadow: false });
    // Partially raised horizontal slatted blinds at top of window
    for (let i = 0; i < 4; i++) {
      addMesh(parent, new THREE.BoxGeometry(winW - 0.1, 0.035, 0.04), blindMat, wx, openingTop - 0.1 - i * 0.065, z + 0.05, { shadow: false });
    }
  }

  // Acoustic wood slat accent beside the center feature bay
  if (feature) {
    for (let sx = -1.92; sx <= -1.28; sx += 0.11) {
      addMesh(parent, new THREE.BoxGeometry(0.055, Math.min(height - 0.4, 3.4), 0.045), slatWood, sx, Math.min(height - 0.4, 3.4) / 2, z + thickness / 2 + 0.02, { shadow: false });
    }
  }
}

function buildWindowWallZ(parent, x, height, depth, thickness, skyMat) {
  const sillH = 0.78;
  const openingTop = Math.min(height - 1.42, 3.46);
  const headerH = height - openingTop;
  const openingBottom = sillH;
  const sideH = openingTop - openingBottom;
  const sideY = openingBottom + sideH / 2;

  addMesh(parent, new THREE.BoxGeometry(thickness, sillH, depth), wallMat, x, sillH / 2, 0);
  addMesh(parent, new THREE.BoxGeometry(thickness, headerH, depth), wallMat, x, height - headerH / 2, 0);
  addMesh(parent, new THREE.BoxGeometry(thickness + 0.06, 0.08, depth + 0.06), trimMat, x, height + 0.04, 0, { shadow: false });

  // Solid front/back piers with a large panoramic window in the middle
  const pierD = 2.35;
  addMesh(parent, new THREE.BoxGeometry(thickness, sideH, pierD), wallMat, x, sideY, -depth / 2 + pierD / 2);
  addMesh(parent, new THREE.BoxGeometry(thickness, sideH, pierD), wallMat, x, sideY, depth / 2 - pierD / 2);

  const glassD = depth - pierD * 2;
  const glassH = sideH - 0.14;
  addMesh(parent, new THREE.BoxGeometry(0.04, glassH, glassD), skyMat, x - 0.04, sideY, 0, { shadow: false });
  addMesh(parent, new THREE.BoxGeometry(thickness + 0.08, 0.07, glassD + 0.08), woodLight, x + 0.03, openingBottom + 0.02, 0, { shadow: false });
  addMesh(parent, new THREE.BoxGeometry(thickness + 0.04, 0.05, glassD + 0.06), frameDark, x, openingTop - 0.02, 0, { shadow: false });
  for (const mz of [-glassD / 2, -glassD / 6, glassD / 6, glassD / 2]) {
    addMesh(parent, new THREE.BoxGeometry(thickness + 0.03, sideH, 0.05), frameDark, x, sideY, mz, { shadow: false });
  }
  for (let i = 0; i < 4; i++) {
    addMesh(parent, new THREE.BoxGeometry(0.04, 0.035, glassD - 0.1), blindMat, x + 0.05, openingTop - 0.1 - i * 0.065, 0, { shadow: false });
  }
}

function buildWallDecor(parent) {
  // 1. Framed whiteboard on center north wall
  const wbMat = new THREE.MeshStandardMaterial({ map: makeWhiteboardTexture(), roughness: 0.4, metalness: 0.02 });
  const wb = new THREE.Group();
  wb.position.set(0.35, 1.62, -6.28);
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
  clockGroup.position.set(-1.58, 2.12, -6.26);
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
  p1.position.set(-8.42, 1.78, -4.55);
  p1.rotation.y = Math.PI / 2;
  parent.add(p1);
  addMesh(p1, new THREE.BoxGeometry(0.76, 0.96, 0.04), woodDark, 0, 0, 0, { shadow: false });
  addMesh(p1, new THREE.PlaneGeometry(0.66, 0.84), poster1, 0, 0, 0.024, { shadow: false });

  const p2 = new THREE.Group();
  p2.position.set(-8.42, 1.78, 3.95);
  p2.rotation.y = Math.PI / 2;
  parent.add(p2);
  addMesh(p2, new THREE.BoxGeometry(0.76, 0.96, 0.04), woodDark, 0, 0, 0, { shadow: false });
  addMesh(p2, new THREE.PlaneGeometry(0.66, 0.84), poster0, 0, 0, 0.024, { shadow: false });

  // 4. Floating wooden wall shelf on north-east pier
  const shelf = new THREE.Group();
  shelf.position.set(7.55, 1.82, -6.22);
  parent.add(shelf);
  addMesh(shelf, new THREE.BoxGeometry(0.86, 0.05, 0.22), wood, 0, 0, 0, { shadow: false });
  addMesh(shelf, new THREE.BoxGeometry(0.08, 0.2, 0.14), notebookPalette[0], -0.26, 0.125, 0, { shadow: false });
  addMesh(shelf, new THREE.BoxGeometry(0.07, 0.18, 0.14), notebookPalette[1], -0.17, 0.115, 0, { shadow: false });
  addMesh(shelf, new THREE.CylinderGeometry(0.06, 0.05, 0.11, 8), potCeramic, 0.18, 0.08, 0, { shadow: false });
  addMesh(shelf, new THREE.SphereGeometry(0.08, 8, 6), leafBright, 0.18, 0.17, 0, { shadow: false });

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

  // Walnut cabinet + light wood countertop
  addMesh(g, new THREE.BoxGeometry(1.56, 0.84, 0.56), woodDark, 0, 0.42, 0);
  addMesh(g, new THREE.BoxGeometry(1.64, 0.06, 0.62), woodLight, 0, 0.87, 0.02);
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
    new THREE.CylinderGeometry(1.15, 1.15, 0.015, 24),
    new THREE.MeshStandardMaterial({ color: 0xe6ddd0, roughness: 0.95 }),
    -0.2,
    0.01,
    0,
    { shadow: false },
  );
  r.receiveShadow = true;

  // Compact modern terracotta loveseat facing -X (toward the office)
  const sofa = new THREE.Group();
  sofa.position.set(0.32, 0, 0);
  g.add(sofa);
  addMesh(sofa, new THREE.BoxGeometry(0.76, 0.24, 1.56), sofaFabric, 0, 0.28, 0);
  addMesh(sofa, new THREE.BoxGeometry(0.18, 0.48, 1.56), sofaFabric, 0.29, 0.58, 0);
  addMesh(sofa, new THREE.BoxGeometry(0.76, 0.34, 0.16), sofaFabric, 0, 0.46, -0.7);
  addMesh(sofa, new THREE.BoxGeometry(0.76, 0.34, 0.16), sofaFabric, 0, 0.46, 0.7);
  for (const [lx, lz] of [[-0.28, -0.66], [0.28, -0.66], [-0.28, 0.66], [0.28, 0.66]]) {
    addMesh(sofa, new THREE.CylinderGeometry(0.025, 0.018, 0.18, 6), woodDark, lx, 0.09, lz);
  }
  // Throw pillows
  const p1 = addMesh(sofa, new THREE.BoxGeometry(0.14, 0.26, 0.3), pillowSage, 0.12, 0.52, -0.44, { shadow: false });
  p1.rotation.z = 0.22;
  const p2 = addMesh(sofa, new THREE.BoxGeometry(0.14, 0.26, 0.3), pillowMustard, 0.12, 0.52, 0.42, { shadow: false });
  p2.rotation.z = 0.18;

  // Low round coffee table + mug + notebook
  addMesh(g, new THREE.CylinderGeometry(0.42, 0.42, 0.045, 18), wood, -0.58, 0.34, 0);
  for (const [tx, tz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) {
    addMesh(g, new THREE.CylinderGeometry(0.02, 0.016, 0.32, 6), woodDark, -0.58 + tx, 0.16, tz);
  }
  addMesh(g, new THREE.BoxGeometry(0.2, 0.016, 0.26), notebookPalette[3], -0.64, 0.372, -0.06, { shadow: false }).rotation.y = 0.3;
  addMesh(g, new THREE.CylinderGeometry(0.04, 0.036, 0.08, 10), mugPalette[4], -0.44, 0.405, 0.12, { shadow: false });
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

function buildBookshelf(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);
  addMesh(g, new THREE.BoxGeometry(0.06, 1.62, 0.34), woodDark, -0.58, 0.81, 0);
  addMesh(g, new THREE.BoxGeometry(0.06, 1.62, 0.34), woodDark, 0.58, 0.81, 0);
  addMesh(g, new THREE.BoxGeometry(1.22, 1.62, 0.04), woodDark, 0, 0.81, -0.15);
  addMesh(g, new THREE.BoxGeometry(1.22, 0.06, 0.34), woodDark, 0, 1.62, 0);
  const colors = [0xc45b4a, 0x3d7f78, 0xe2c56a, 0x4a6fa5, 0xd8d2c8, 0x8a5a3a];
  const shelfYs = [0.08, 0.52, 0.96, 1.38];
  shelfYs.forEach((y, row) => {
    addMesh(g, new THREE.BoxGeometry(1.1, 0.04, 0.3), wood, 0, y, 0);
    if (row === shelfYs.length - 1) return;
    let bx = -0.42;
    for (let i = 0; i < 5; i++) {
      const h = 0.28 + ((i + row) % 3) * 0.04;
      const mat = new THREE.MeshStandardMaterial({
        color: colors[(i + row * 2) % colors.length],
        roughness: 0.68,
      });
      addMesh(g, new THREE.BoxGeometry(0.1, h, 0.18), mat, bx, y + 0.02 + h / 2, 0.02);
      bx += 0.21;
    }
  });
  // Top planter on bookshelf
  addMesh(g, new THREE.CylinderGeometry(0.09, 0.075, 0.14, 10), potCeramic, -0.26, 1.72, 0, { shadow: false });
  addMesh(g, new THREE.SphereGeometry(0.13, 9, 7), leafBright, -0.26, 1.84, 0, { shadow: false });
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
  const ceiling = ROOM.ceilingY - 0.04;
  const shadeY = 2.18;
  const rodH = Math.max(0.4, ceiling - shadeY);
  addMesh(g, new THREE.CylinderGeometry(0.018, 0.018, rodH, 8), frameDark, 0, shadeY + rodH / 2, 0, { shadow: false });
  addMesh(g, new THREE.CylinderGeometry(0.34, 0.22, 0.19, 14), lampShade, 0, shadeY, 0, { shadow: false });
  const bulb = new THREE.PointLight(0xffcb92, 14, 10, 2);
  bulb.position.set(0, shadeY - 0.1, 0);
  g.add(bulb);
}

function buildCeiling(parent) {
  const w = ROOM.maxX - ROOM.minX;
  const d = ROOM.maxZ - ROOM.minZ;
  const cx = (ROOM.minX + ROOM.maxX) / 2;
  const cz = (ROOM.minZ + ROOM.maxZ) / 2;
  const y = ROOM.ceilingY;
  const slab = addMesh(parent, new THREE.BoxGeometry(w + 0.2, 0.12, d + 0.2), ceilingMat, cx, y + 0.06, cz, { shadow: false });
  slab.receiveShadow = true;
  slab.castShadow = false;

  // Recessed warm light panels so the interior reads as a finished ceiling.
  const panels = [
    [-4.2, -3.2], [0, -3.2], [4.2, -3.2],
    [-4.2, 1.4], [0, 1.4], [4.2, 1.4],
  ];
  for (const [px, pz] of panels) {
    addMesh(parent, new THREE.BoxGeometry(1.55, 0.04, 0.72), ceilingPanel, px, y - 0.03, pz, { shadow: false });
    const light = new THREE.PointLight(0xffe6c4, 6.5, 9, 2);
    light.position.set(px, y - 0.28, pz);
    parent.add(light);
  }

  // Simple coffered trim along the ceiling edge
  addMesh(parent, new THREE.BoxGeometry(w - 0.2, 0.06, 0.08), trimMat, cx, y - 0.08, ROOM.minZ + 0.28, { shadow: false });
  addMesh(parent, new THREE.BoxGeometry(w - 0.2, 0.06, 0.08), trimMat, cx, y - 0.08, ROOM.maxZ - 0.28, { shadow: false });
  addMesh(parent, new THREE.BoxGeometry(0.08, 0.06, d - 0.2), trimMat, ROOM.minX + 0.28, y - 0.08, cz, { shadow: false });
  addMesh(parent, new THREE.BoxGeometry(0.08, 0.06, d - 0.2), trimMat, ROOM.maxX - 0.28, y - 0.08, cz, { shadow: false });
}

function buildSouthDoor(parent) {
  const g = new THREE.Group();
  g.position.set(0, 0, ROOM.maxZ - 0.2);
  parent.add(g);
  addMesh(g, new THREE.BoxGeometry(1.15, 2.35, 0.08), doorMat, 0, 1.18, 0);
  addMesh(g, new THREE.BoxGeometry(1.28, 0.08, 0.1), woodLight, 0, 2.4, 0, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.08, 2.42, 0.1), woodLight, -0.62, 1.21, 0, { shadow: false });
  addMesh(g, new THREE.BoxGeometry(0.08, 2.42, 0.1), woodLight, 0.62, 1.21, 0, { shadow: false });
  addMesh(g, new THREE.SphereGeometry(0.045, 10, 8), brass, 0.42, 1.12, -0.06, { shadow: false });
}

function buildEastDecor(parent) {
  const poster0 = new THREE.MeshStandardMaterial({ map: makePosterTexture(0), roughness: 0.6 });
  const poster1 = new THREE.MeshStandardMaterial({ map: makePosterTexture(1), roughness: 0.55 });
  const p1 = new THREE.Group();
  p1.position.set(8.42, 1.78, -4.4);
  p1.rotation.y = -Math.PI / 2;
  parent.add(p1);
  addMesh(p1, new THREE.BoxGeometry(0.76, 0.96, 0.04), woodDark, 0, 0, 0, { shadow: false });
  addMesh(p1, new THREE.PlaneGeometry(0.66, 0.84), poster0, 0, 0, 0.024, { shadow: false });

  const p2 = new THREE.Group();
  p2.position.set(8.42, 1.78, 3.7);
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
  const hemi = new THREE.HemisphereLight(0xf6f9ff, 0xc9b089, 0.92);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe7c4, 2.5);
  sun.position.set(8, 12.5, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 34;
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0.4, -0.2);
  scene.add(sun);
  scene.add(sun.target);

  // Subtle cool rim light so all 10 glossy bot avatars pop with crisp highlights
  const rim = new THREE.DirectionalLight(0xd9efff, 0.65);
  rim.position.set(-7, 6.5, -5);
  scene.add(rim);
}

/**
 * Hangout spots for bots that are not working. (x, z) is where the bot's
 * root stands (same meaning as a desk slot's chair position), y lifts the
 * root when the bot sits on furniture, and yaw follows the desk convention
 * (the bot's face points along root local -Z).
 *
 * v1.3 lanes sit outside the cubicle footprints: back lane z ~ -4.7,
 * middle aisle z ~ -0.2, front lane z ~ 4.35, west strip x ~ -7.2,
 * east strip x ~ 7.2.
 */
const FACE_PX = Math.PI / 2; // face +X
const FACE_NX = -Math.PI / 2; // face -X
const FACE_NZ = 0; // face -Z
const FACE_PZ = Math.PI; // face +Z

export const HANGOUT_SPOTS = [
  // Loveseat on the east wall, faces -X. Cushion top y = 0.40.
  // Spots sit east of the front-right cubicle so bots never stand in a partition.
  { id: "couch-a", kind: "couch", label: "on the couch", x: 6.85, y: 0.1, z: 1.05, yaw: FACE_NX - 0.3 },
  { id: "couch-b", kind: "couch", label: "on the couch", x: 6.85, y: 0.1, z: 1.75, yaw: FACE_NX + 0.3 },
  // Walnut coffee bar on the west wall.
  { id: "coffee-a", kind: "coffee", label: "getting coffee", x: -6.7, y: 0, z: 0.2, yaw: FACE_NX },
  { id: "coffee-b", kind: "coffee", label: "coffee chat", x: -6.65, y: 0, z: -0.75, yaw: FACE_NX + 0.55 },
  // Water cooler on the west wall, west of the front-left cubicle.
  { id: "cooler-a", kind: "cooler", label: "water cooler", x: -6.75, y: 0, z: 2.3, yaw: FACE_NX - 0.5 },
  { id: "cooler-b", kind: "cooler", label: "water cooler", x: -6.75, y: 0, z: 3.15, yaw: FACE_NX + 0.55 },
  // Sprint whiteboard on the north wall.
  { id: "whiteboard-a", kind: "whiteboard", label: "sprint board", x: -0.2, y: 0, z: -4.85, yaw: FACE_NZ + 0.12 },
  { id: "whiteboard-b", kind: "whiteboard", label: "sprint board", x: 0.95, y: 0, z: -4.85, yaw: FACE_NZ - 0.12 },
  // Bookcase on the north-east wall.
  { id: "bookcase-a", kind: "bookcase", label: "bookcase", x: 5.85, y: 0, z: -4.85, yaw: FACE_NZ - 0.35 },
  { id: "bookcase-b", kind: "bookcase", label: "bookcase", x: 6.85, y: 0, z: -4.85, yaw: FACE_NZ + 0.3 },
  // Lounge coffee table and round rug, south of the front-right cubicle.
  { id: "lounge-a", kind: "lounge", label: "chatting", x: 6.7, y: 0, z: 3.45, yaw: FACE_PZ + 0.35 },
  { id: "lounge-b", kind: "lounge", label: "chatting", x: 6.85, y: 0, z: -0.25, yaw: FACE_PZ - 0.6 },
];

function buildNav(slots) {
  const nodes = {
    wb1: [-7.2, -4.7],
    wb2: [-5.2, -4.7],
    wb3: [-2.5, -4.7],
    wb4: [0.3, -4.7],
    wb5: [3.0, -4.7],
    wb6: [5.6, -4.7],
    wb7: [7.2, -4.7],
    wm1: [-7.2, -0.22],
    wm2: [-3.6, -0.22],
    wm3: [0, -0.22],
    wm4: [3.6, -0.22],
    wm5: [7.2, -0.22],
    wf1: [-7.2, 4.35],
    wf2: [-3.6, 4.35],
    wf3: [0, 4.35],
    wf4: [3.6, 4.35],
    wf5: [7.2, 4.35],
  };
  const edges = [
    ["wb1", "wb2"], ["wb2", "wb3"], ["wb3", "wb4"], ["wb4", "wb5"], ["wb5", "wb6"], ["wb6", "wb7"],
    ["wm1", "wm2"], ["wm2", "wm3"], ["wm3", "wm4"], ["wm4", "wm5"],
    ["wf1", "wf2"], ["wf2", "wf3"], ["wf3", "wf4"], ["wf4", "wf5"],
    ["wb1", "wm1"], ["wm1", "wf1"],
    ["wb7", "wm5"], ["wm5", "wf5"],
  ];
  slots.forEach((slot, i) => {
    const id = `e${i}`;
    nodes[id] = [slot.entry.x, slot.entry.z];
    if (i < 5) {
      // Back-row entries sit just north of the cubicle opening; join the back lane.
      const lane = i === 0 ? "wb2" : i === 1 ? "wb2" : i === 2 ? "wb3" : i === 3 ? "wb5" : "wb6";
      edges.push([id, lane]);
      edges.push([id, i < 3 ? "wb3" : "wb5"]);
    } else {
      // Front-row entries open onto the middle aisle.
      const lane = i === 5 ? "wm1" : i === 6 ? "wm2" : i === 7 ? "wm3" : i === 8 ? "wm4" : "wm5";
      edges.push([id, lane]);
      edges.push([id, i < 8 ? "wm2" : "wm4"]);
    }
  });
  // Hangout anchors sit on the open floor beside furniture, then join the
  // nearest lane with a straight segment that stays clear of cubicle walls.
  nodes["couch-a"] = [6.85, 1.05];
  nodes["couch-b"] = [6.85, 1.75];
  nodes["coffee-a"] = [-6.7, 0.2];
  nodes["coffee-b"] = [-6.65, -0.75];
  nodes["cooler-a"] = [-6.75, 2.3];
  nodes["cooler-b"] = [-6.75, 3.15];
  nodes["lounge-a"] = [6.7, 3.45];
  nodes["lounge-b"] = [6.85, -0.25];
  edges.push(
    ["couch-a", "wm5"], ["couch-a", "wf5"],
    ["couch-b", "wm5"], ["couch-b", "wf5"],
    ["coffee-a", "wm1"],
    ["coffee-b", "wm1"], ["coffee-b", "wb1"],
    ["cooler-a", "wm1"], ["cooler-a", "wf1"],
    ["cooler-b", "wf1"],
    ["lounge-a", "wf5"], ["lounge-a", "wf4"],
    ["lounge-b", "wm5"],
  );
  const spotLinks = {
    "couch-a": ["couch-a"],
    "couch-b": ["couch-b"],
    "coffee-a": ["coffee-a"],
    "coffee-b": ["coffee-b"],
    "cooler-a": ["cooler-a"],
    "cooler-b": ["cooler-b"],
    "whiteboard-a": ["wb3", "wb4"],
    "whiteboard-b": ["wb3", "wb4"],
    "bookcase-a": ["wb6", "wb7"],
    "bookcase-b": ["wb6", "wb7"],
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

  // Sunlit sky-and-horizon window material
  const skyMat = new THREE.MeshStandardMaterial({
    map: makeSkyWindowTexture(),
    emissive: 0xdff2ff,
    emissiveMap: makeSkyWindowTexture(),
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0,
  });

  // All four full interior walls
  const northZ = ROOM.minZ + thick / 2;
  const southZ = ROOM.maxZ - thick / 2;
  const westX = ROOM.minX + thick / 2;
  const eastX = ROOM.maxX - thick / 2;

  const north = new THREE.Group();
  north.position.set(roomCX, 0, northZ);
  room.add(north);
  buildWindowWallX(north, 0, roomW, wallH, thick, skyMat, true);

  const south = new THREE.Group();
  south.position.set(roomCX, 0, southZ);
  room.add(south);
  buildWindowWallX(south, 0, roomW, wallH, thick, skyMat, true);

  const west = new THREE.Group();
  west.position.set(westX, 0, roomCZ);
  room.add(west);
  buildWindowWallZ(west, 0, wallH, roomD, thick, skyMat);

  const east = new THREE.Group();
  east.position.set(eastX, 0, roomCZ);
  room.add(east);
  buildWindowWallZ(east, 0, wallH, roomD, thick, skyMat);

  // Baseboards on all four walls
  addMesh(room, new THREE.BoxGeometry(roomW - 0.2, 0.11, 0.06), trimMat, roomCX, 0.055, ROOM.minZ + thick + 0.02, { shadow: false });
  addMesh(room, new THREE.BoxGeometry(roomW - 0.2, 0.11, 0.06), trimMat, roomCX, 0.055, ROOM.maxZ - thick - 0.02, { shadow: false });
  addMesh(room, new THREE.BoxGeometry(0.06, 0.11, roomD - 0.2), trimMat, ROOM.minX + thick + 0.02, 0.055, roomCZ, { shadow: false });
  addMesh(room, new THREE.BoxGeometry(0.06, 0.11, roomD - 0.2), trimMat, ROOM.maxX - thick - 0.02, 0.055, roomCZ, { shadow: false });

  buildCeiling(room);
  buildSouthDoor(room);
  buildEastDecor(room);

  // Carpet runs nearly wall-to-wall, with a narrow hardwood border at the baseboards.
  const rugMat = new THREE.MeshStandardMaterial({
    map: makeRugTexture(),
    roughness: 0.94,
    metalness: 0,
  });
  const rug = addMesh(room, new THREE.BoxGeometry(roomW - 1.15, 0.02, roomD - 1.15), rugMat, roomCX, 0.012, roomCZ, { shadow: false });
  rug.receiveShadow = true;

  // 10 cubicle workstations
  const slots = [];
  let idx = 0;
  for (const z of ROW_Z) {
    for (const x of COL_X) {
      slots.push(buildDesk(room, x, z, idx++));
    }
  }

  // Wall decor (whiteboard, analog clock, framed posters, floating shelf)
  const clockHands = buildWallDecor(room);

  // Perimeter office zones
  const serverLeds = buildServerRack(room, -7.55, -5.35);
  const steamAnchor = buildCoffeeBar(room, -7.85, -0.15);
  const steam = buildSteam(room, steamAnchor);
  buildCooler(room, -7.75, 2.55);
  buildBookshelf(room, 6.35, -5.95);
  buildLoungeNook(room, 7.35, 1.4);

  // Varied lush corner plants
  buildLushPlant(room, -7.55, 4.85, 1.1, false);
  buildLushPlant(room, 7.55, 4.9, 0.95, true);
  buildLushPlant(room, 7.6, -5.45, 1.0, false);
  buildLushPlant(room, -7.45, -5.5, 0.78, true);

  // Overhead warm pendant lamps in the middle aisle
  buildLamp(room, -2.6, -0.22);
  buildLamp(room, 2.6, -0.22);

  addLights(scene);

  // Subtle ambient animation hook (blinking server rack LEDs + wall clock hands)
  slots.tick = (time) => {
    for (const led of serverLeds) {
      const pulse = Math.sin(time * led.speed + led.phase);
      led.mat.emissiveIntensity = pulse > 0.15 ? 1.6 : 0.25;
    }
    clockHands.minHand.rotation.z = -time * 0.04;
    clockHands.hourHand.rotation.z = -1.8 - time * 0.0033;
    tickSteam(steam, time);
  };

  slots.hangoutSpots = HANGOUT_SPOTS.map((spot) => ({ ...spot }));
  slots.nav = buildNav(slots);
  slots.room = ROOM;

  return slots;
}
