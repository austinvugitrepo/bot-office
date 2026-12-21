import * as THREE from "three";
import { ROOM, deskPositions } from "./office.js";
import { FLOOR2_Y, groundHeight, inStairHole, onStair, upstairsColliders } from "./upstairs.js";

const RADIUS = 0.34;
const WALK_SPEED = 3.4;
const SPRINT_SPEED = 5.6;
const SPAWN = { x: 0, z: 11.6 };

function makeLabel() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  g.fillStyle = "rgba(24, 20, 16, 0.72)";
  g.beginPath();
  g.roundRect(28, 10, 200, 44, 16);
  g.fill();
  g.fillStyle = "#fff6ea";
  g.font = "700 28px Segoe UI, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("Austin", 128, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(1.15, 0.29, 1);
  sprite.position.y = 2.12;
  return sprite;
}

function createAustin() {
  const root = new THREE.Group();
  root.name = "austin";
  const skin = new THREE.MeshStandardMaterial({ color: 0xf0c2a0, roughness: 0.55 });
  const jacket = new THREE.MeshStandardMaterial({ color: 0x2f6f8f, roughness: 0.42, metalness: 0.08 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x2a3340, roughness: 0.7 });
  const shoe = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.6 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.7 });

  const body = new THREE.Group();
  root.add(body);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 4, 10), jacket);
  torso.position.y = 1.12;
  body.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), skin);
  head.position.y = 1.62;
  body.add(head);
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.185, 12, 10), hair);
  hairCap.position.set(0, 1.7, -0.02);
  hairCap.scale.set(1, 0.72, 1.05);
  body.add(hairCap);

  const limbs = {};
  for (const [name, x, pivotY, mat, len] of [
    ["legL", -0.1, 0.72, pants, 0.56],
    ["legR", 0.1, 0.72, pants, 0.56],
    ["armL", -0.28, 1.34, jacket, 0.38],
    ["armR", 0.28, 1.34, jacket, 0.38],
  ]) {
    const limb = new THREE.Group();
    limb.position.set(x, pivotY, 0);
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, len, 3, 8), mat);
    mesh.position.y = -len / 2;
    limb.add(mesh);
    if (name === "legL" || name === "legR") {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.22), shoe);
      foot.position.set(0, -len - 0.05, 0.04);
      limb.add(foot);
    }
    body.add(limb);
    limbs[name] = limb;
  }
  root.add(makeLabel());
  root.visible = false;
  return { root, body, limbs };
}

function officeColliders() {
  const boxes = [];
  const t = 0.28;
  // Office walls, with a walkable gap at the south entrance.
  boxes.push({ minX: ROOM.minX - t, maxX: ROOM.maxX + t, minZ: ROOM.minZ - t, maxZ: ROOM.minZ + t });
  boxes.push({ minX: ROOM.minX - t, maxX: ROOM.maxX + t, minZ: ROOM.maxZ - t, maxZ: ROOM.maxZ + t, door: true });
  boxes.push({ minX: ROOM.minX - t, maxX: ROOM.minX + t, minZ: ROOM.minZ, maxZ: ROOM.maxZ });
  boxes.push({ minX: ROOM.maxX - t, maxX: ROOM.maxX + t, minZ: ROOM.minZ, maxZ: ROOM.maxZ });

  for (const { x, z } of deskPositions()) {
    // Desk yaw is π, so local +Z (the open side) faces world -Z.
    boxes.push({ minX: x - 0.98, maxX: x + 0.98, minZ: z + 0.86, maxZ: z + 1.02, floor1: true });
    boxes.push({ minX: x - 1.02, maxX: x - 0.82, minZ: z - 0.7, maxZ: z + 1.0, floor1: true });
    boxes.push({ minX: x + 0.82, maxX: x + 1.02, minZ: z - 0.7, maxZ: z + 1.0, floor1: true });
    boxes.push({ minX: x - 0.72, maxX: x + 0.72, minZ: z - 0.42, maxZ: z + 0.28, floor1: true });
  }
  for (const box of upstairsColliders()) boxes.push(box);
  return boxes;
}

function hits(x, z, box, y) {
  if (box.door && Math.abs(x) < 0.92) return false;
  if (box.floor1 && y > 2.15) return false;
  if (box.y0 != null && (y + 0.2 < box.y0 || y > box.y1)) return false;
  const cx = Math.max(box.minX, Math.min(x, box.maxX));
  const cz = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - cx;
  const dz = z - cz;
  return dx * dx + dz * dz < RADIUS * RADIUS;
}

function blocked(x, z, boxes, y) {
  if (Math.abs(x) > 52 || Math.abs(z) > 52) return true;
  if (y > 2.15 && inStairHole(x, z) && !onStair(x, z)) return true;
  for (const box of boxes) {
    if (hits(x, z, box, y)) return true;
  }
  return false;
}

export function createWalkControls() {
  const stick = document.createElement("div");
  stick.id = "walk-stick";
  stick.hidden = true;
  stick.innerHTML = `<div class="walk-knob" id="walk-knob"></div>`;
  document.body.appendChild(stick);
  const knob = stick.querySelector("#walk-knob");

  const keys = new Set();
  const axis = { x: 0, y: 0 };
  let stickPointer = null;
  let lookPointer = null;
  let lookYaw = 0;
  let lookPitch = 0.42;
  let lookDX = 0;
  let lookDY = 0;

  function setKnob(dx, dy) {
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  function onStick(event) {
    const rect = stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = event.clientX - cx;
    let dy = event.clientY - cy;
    const max = rect.width * 0.32;
    const len = Math.hypot(dx, dy) || 1;
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    axis.x = dx / max;
    axis.y = -dy / max;
    setKnob(dx, dy);
  }

  stick.addEventListener("pointerdown", (event) => {
    stickPointer = event.pointerId;
    stick.setPointerCapture(event.pointerId);
    onStick(event);
    event.preventDefault();
  });
  stick.addEventListener("pointermove", (event) => {
    if (stickPointer !== event.pointerId) return;
    onStick(event);
  });
  const endStick = (event) => {
    if (stickPointer !== event.pointerId) return;
    stickPointer = null;
    axis.x = 0;
    axis.y = 0;
    setKnob(0, 0);
  };
  stick.addEventListener("pointerup", endStick);
  stick.addEventListener("pointercancel", endStick);

  window.addEventListener("keydown", (event) => {
    keys.add(event.code);
  });
  window.addEventListener("keyup", (event) => {
    keys.delete(event.code);
  });

  const canvas = document.querySelector("#view");
  canvas.addEventListener("pointerdown", (event) => {
    if (stick.hidden) return;
    if (event.clientX < window.innerWidth * 0.42 && event.pointerType !== "mouse") return;
    lookPointer = event.pointerId;
    lookDX = event.clientX;
    lookDY = event.clientY;
  });
  window.addEventListener("pointermove", (event) => {
    if (lookPointer !== event.pointerId || stick.hidden) return;
    lookYaw -= (event.clientX - lookDX) * 0.005;
    lookPitch = Math.max(0.12, Math.min(0.95, lookPitch + (event.clientY - lookDY) * 0.004));
    lookDX = event.clientX;
    lookDY = event.clientY;
  });
  const endLook = (event) => {
    if (lookPointer === event.pointerId) lookPointer = null;
  };
  window.addEventListener("pointerup", endLook);
  window.addEventListener("pointercancel", endLook);

  return {
    setVisible(on) {
      stick.hidden = !on;
      if (!on) {
        axis.x = 0;
        axis.y = 0;
        setKnob(0, 0);
      }
    },
    sample() {
      let x = axis.x;
      let y = axis.y;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) x -= 1;
      if (keys.has("KeyD") || keys.has("ArrowRight")) x += 1;
      if (keys.has("KeyW") || keys.has("ArrowUp")) y += 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) y -= 1;
      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      return {
        x,
        y,
        sprint: keys.has("ShiftLeft") || keys.has("ShiftRight"),
        yaw: lookYaw,
        pitch: lookPitch,
      };
    },
    resetLook() {
      lookYaw = 0;
      lookPitch = 0.42;
    },
  };
}

export function createWalker(scene, cityColliders) {
  const austin = createAustin();
  scene.add(austin.root);
  const boxes = officeColliders().concat(cityColliders || []);
  const pos = { x: SPAWN.x, y: 0, z: SPAWN.z };
  let yaw = Math.PI;
  let stride = 0;
  let active = false;

  function place() {
    austin.root.position.set(pos.x, pos.y, pos.z);
    austin.root.rotation.y = yaw;
  }

  return {
    get active() {
      return active;
    },
    position: pos,
    setActive(on) {
      active = on;
      austin.root.visible = on;
      if (on) {
        pos.x = SPAWN.x;
        pos.z = SPAWN.z;
        pos.y = 0;
        yaw = Math.PI;
        place();
      }
    },
    insideOffice() {
      return pos.x > ROOM.minX + 0.4 && pos.x < ROOM.maxX - 0.4
        && pos.z > ROOM.minZ + 0.4 && pos.z < ROOM.maxZ - 0.15;
    },
    nearDoor() {
      return Math.hypot(pos.x, pos.z - ROOM.maxZ) < 3.4;
    },
    update(dt, input) {
      if (!active) return;
      const steps = Math.max(1, Math.ceil(dt / 0.05));
      const step = dt / steps;
      let moving = false;
      for (let i = 0; i < steps; i++) {
        const speed = (input.sprint ? SPRINT_SPEED : WALK_SPEED) * step;
        const sin = Math.sin(input.yaw);
        const cos = Math.cos(input.yaw);
        // Camera yaw 0 looks toward -Z, matching the spawn facing the entrance.
        const moveX = input.x * cos - input.y * sin;
        const moveZ = -input.x * sin - input.y * cos;
        moving = Math.hypot(moveX, moveZ) > 0.04;
        if (moving) {
          const nextX = pos.x + moveX * speed;
          const nextZ = pos.z + moveZ * speed;
          if (!blocked(nextX, pos.z, boxes, pos.y)) pos.x = nextX;
          if (!blocked(pos.x, nextZ, boxes, pos.y)) pos.z = nextZ;
          pos.y = groundHeight(pos.x, pos.z, pos.y);
          const targetYaw = Math.atan2(moveX, moveZ);
          let delta = targetYaw - yaw;
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          yaw += delta * Math.min(1, step * 10);
          stride += step * (input.sprint ? 12 : 8);
        } else {
          stride += step * 2;
        }
      }
      const swing = moving ? Math.sin(stride) * 0.55 : Math.sin(stride) * 0.04;
      austin.limbs.legL.rotation.x = swing;
      austin.limbs.legR.rotation.x = -swing;
      austin.limbs.armL.rotation.x = -swing * 0.7;
      austin.limbs.armR.rotation.x = swing * 0.7;
      austin.body.position.y = moving ? Math.abs(Math.sin(stride)) * 0.045 : 0;
      place();
    },
    followCamera(camera, controls, input) {
      const dist = 4.6;
      const height = 2.15 + input.pitch * 1.4;
      const yaw = input.yaw;
      const inside = pos.x > ROOM.minX + 0.4 && pos.x < ROOM.maxX - 0.4
        && pos.z > ROOM.minZ + 0.4 && pos.z < ROOM.maxZ - 0.15;
      let camX = pos.x + Math.sin(yaw) * dist;
      let camZ = pos.z + Math.cos(yaw) * dist;
      let camY = pos.y + height;
      let lookY = pos.y + 1.35;

      if (inside) {
        // Pull the follow camera in until it is inside the room. A camera left
        // outside the south wall looks through the door frame and hides Austin.
        const pad = 0.55;
        const minX = ROOM.minX + pad;
        const maxX = ROOM.maxX - pad;
        const minZ = ROOM.minZ + pad;
        const maxZ = ROOM.maxZ - pad;
        let reach = dist;
        while (reach > 0.7) {
          camX = pos.x + Math.sin(yaw) * reach;
          camZ = pos.z + Math.cos(yaw) * reach;
          if (camX > minX && camX < maxX && camZ > minZ && camZ < maxZ) break;
          reach -= 0.1;
        }
        camX = Math.max(minX, Math.min(maxX, camX));
        camZ = Math.max(minZ, Math.min(maxZ, camZ));
        let horiz = Math.hypot(camX - pos.x, camZ - pos.z);
        if (horiz < 2.5) {
          // The doorway leaves little room behind Austin. Orbit with the look
          // yaw, then lift the camera so he stays fully in frame.
          const orbit = 2.7;
          camX = pos.x + Math.sin(yaw) * orbit;
          camZ = pos.z + Math.cos(yaw) * orbit;
          camX = Math.max(minX, Math.min(maxX, camX));
          camZ = Math.max(minZ, Math.min(maxZ, camZ));
          horiz = Math.hypot(camX - pos.x, camZ - pos.z);
          if (horiz < 1.8) {
            const side = Math.sin(yaw) >= 0 ? 1 : -1;
            camX = Math.max(minX, Math.min(maxX, pos.x + side * 2.35));
            camZ = Math.max(minZ, Math.min(maxZ, pos.z + Math.min(1.15, maxZ - pos.z)));
          }
          camY = Math.max(camY, pos.y + 3.55);
          lookY = pos.y + 1.05;
        }
        const ceiling = pos.y > 2.15 ? ROOM.ceilingY : FLOOR2_Y;
        camY = Math.max(pos.y + 1.65, Math.min(ceiling - 0.35, camY));
      }

      camera.position.set(camX, camY, camZ);
      controls.target.set(pos.x, lookY, pos.z);
      camera.lookAt(controls.target);
    },
  };
}
