import * as THREE from "three";

/**
 * Seated bot characters.
 *
 * The bot root uses the desk slot's yaw, so local -Z points at that desk's
 * monitor (Three.js forward). The head is a child yawed toward `audience`
 * (the home camera position) so the avatar disc on the head's local -Z
 * faces the viewer. The body stays aimed at the screen.
 *
 * Avatar images that 404 fall back to a colored initials disc and are
 * retried every 15s until the file appears.
 */

const HEAD_YAW_LIMIT = 1.25;
const AVATAR_RETRY_MS = 15000;

const headMat = new THREE.MeshStandardMaterial({ color: 0xf0d2b8, roughness: 0.7, metalness: 0 });
const torsoGeo = new THREE.CapsuleGeometry(0.155, 0.2, 4, 8);
const upperGeo = new THREE.CapsuleGeometry(0.045, 0.14, 3, 6);
const foreGeo = new THREE.CapsuleGeometry(0.04, 0.14, 3, 6);
const thighGeo = new THREE.CapsuleGeometry(0.055, 0.16, 3, 6);
const shinGeo = new THREE.CapsuleGeometry(0.046, 0.16, 3, 6);
const handGeo = new THREE.SphereGeometry(0.048, 8, 6);
const headGeo = new THREE.SphereGeometry(0.155, 16, 12);
const faceGeo = new THREE.CircleGeometry(0.135, 24);
const footGeo = new THREE.BoxGeometry(0.09, 0.045, 0.15);

function hueFromId(id) {
  let h = 2166136261;
  const s = String(id || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 360;
}

function clothColor(id, light) {
  return new THREE.Color().setHSL(hueFromId(id) / 360, 0.32, light);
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
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeInitialsCanvas(id, name) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  const hue = hueFromId(id);
  g.fillStyle = `hsl(${hue} 42% 42%)`;
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = "#fffaf4";
  g.font = "bold 220px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(initialsOf(name, id), 256, 270);
  return canvas;
}

function makeAvatarCanvas(image) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  g.fillStyle = "#f6e0cf";
  g.fillRect(0, 0, 512, 512);
  g.drawImage(image, 0, 0, 512, 512);
  return canvas;
}

function makeNameCanvas(name) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, 512, 160);
  g.fillStyle = "rgba(28, 22, 18, 0.88)";
  roundRect(g, 16, 28, 480, 104, 52);
  g.fill();
  g.fillStyle = "#f7f3ee";
  g.font = "bold 72px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(fitText(g, name || "", 440), 256, 84);
  return canvas;
}

function limitTask(task) {
  const clean = String(task || "").replace(/\s+/g, " ").trim();
  if (clean.length <= 60) return clean;
  return `${clean.slice(0, 59).trimEnd()}…`;
}

function wrapTask(task) {
  const words = limitTask(task).split(" ").filter(Boolean);
  const lines = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (next.length > 26 && cur) {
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

function makeBubbleCanvas(task) {
  const lines = wrapTask(task);
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 86 + lines.length * 64;
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = "rgba(24, 20, 16, 0.92)";
  roundRect(g, 12, 8, canvas.width - 24, canvas.height - 36, 28);
  g.fill();
  // Little tail so it reads as a speech bubble.
  g.beginPath();
  g.moveTo(canvas.width / 2 - 16, canvas.height - 30);
  g.lineTo(canvas.width / 2 + 16, canvas.height - 30);
  g.lineTo(canvas.width / 2, canvas.height - 6);
  g.closePath();
  g.fill();
  g.fillStyle = "#f7f3ee";
  g.font = "600 46px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  lines.forEach((line, i) => {
    g.fillText(line, canvas.width / 2, 48 + i * 64);
  });
  return canvas;
}

function makeAwayCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 120;
  const g = canvas.getContext("2d");
  g.fillStyle = "rgba(40, 40, 44, 0.9)";
  roundRect(g, 8, 16, 304, 88, 40);
  g.fill();
  g.fillStyle = "#e6e2dc";
  g.font = "bold 54px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("away", 160, 64);
  return canvas;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function fitText(g, text, maxWidth) {
  let t = text;
  if (g.measureText(t).width <= maxWidth) return t;
  while (t.length > 1 && g.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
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

/**
 * Yaw that points local -Z (the face) toward `audience`, expressed as a
 * delta on top of the body's yaw and clamped so the neck doesn't spin
 * all the way around. Positive yaw is CCW from above.
 *
 * total = atan2(-dx, -dz) because local -Z at yaw θ is (-sin θ, -cos θ).
 */
function headYawToward(bodyYaw, seat, audience) {
  const dx = audience.x - seat.x;
  const dz = audience.z - seat.z;
  const len = Math.hypot(dx, dz) || 1;
  const total = Math.atan2(-dx / len, -dz / len);
  let delta = total - bodyYaw;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  if (delta > HEAD_YAW_LIMIT) delta = HEAD_YAW_LIMIT;
  if (delta < -HEAD_YAW_LIMIT) delta = -HEAD_YAW_LIMIT;
  return delta;
}

function makeArm(side, cloth, skin) {
  const shoulder = new THREE.Group();
  shoulder.position.set(side * 0.24, 0.28, 0.02);
  // Reach toward the keyboard (local -Z) and slightly out from the torso.
  shoulder.rotation.x = 0.85;
  shoulder.rotation.z = side * -0.25;
  const upper = new THREE.Mesh(upperGeo, cloth);
  upper.position.y = -0.115;
  upper.castShadow = true;
  shoulder.add(upper);
  const elbow = new THREE.Group();
  elbow.position.y = -0.23;
  elbow.rotation.x = 0.55;
  shoulder.add(elbow);
  const fore = new THREE.Mesh(foreGeo, cloth);
  fore.position.y = -0.11;
  fore.castShadow = true;
  elbow.add(fore);
  const hand = new THREE.Mesh(handGeo, skin);
  hand.position.y = -0.22;
  hand.castShadow = true;
  elbow.add(hand);
  return { shoulder, elbow };
}

function makeLeg(side, cloth) {
  const hip = new THREE.Group();
  // Hips at seat height. The thigh points forward under the desktop.
  hip.position.set(side * 0.09, 0.5, 0.04);
  // Thigh points forward (-Z) and down; the shin folds back toward the floor.
  hip.rotation.x = 1.2;
  const thigh = new THREE.Mesh(thighGeo, cloth);
  thigh.position.y = -0.13;
  thigh.castShadow = true;
  hip.add(thigh);
  const knee = new THREE.Group();
  knee.position.y = -0.26;
  knee.rotation.x = -1.15;
  hip.add(knee);
  const shin = new THREE.Mesh(shinGeo, cloth);
  shin.position.y = -0.12;
  shin.castShadow = true;
  knee.add(shin);
  const foot = new THREE.Mesh(footGeo, cloth);
  foot.position.set(0, -0.24, 0.03);
  foot.castShadow = true;
  knee.add(foot);
  return hip;
}

async function loadImage(url) {
  const bust = `${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`;
  const res = await fetch(bust, { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  return createImageBitmap(blob);
}

/**
 * @param {object} bot status.json entry
 * @param {{ position: THREE.Vector3, rotation: number, monitorScreenMesh: THREE.Mesh }} slot
 * @param {THREE.Vector3} audience home camera position; the face turns toward it
 */
export function createCharacter(bot, slot, audience) {
  const root = new THREE.Group();
  root.position.copy(slot.position);
  root.rotation.y = slot.rotation;
  root.name = `bot-${bot.id}`;

  const cloth = new THREE.MeshStandardMaterial({
    color: clothColor(bot.id, 0.5),
    roughness: 0.68,
    metalness: 0.04,
  });
  const clothDark = new THREE.MeshStandardMaterial({
    color: clothColor(bot.id, 0.38),
    roughness: 0.72,
    metalness: 0.04,
  });

  const body = new THREE.Group();
  root.add(body);

  // Chest bobs for the idle breath. Arms and head ride along.
  // 0.64 sits the torso on the chair cushion (seat top is about y=0.52).
  const CHEST_Y = 0.64;
  const chest = new THREE.Group();
  chest.position.y = CHEST_Y;
  body.add(chest);

  const torso = new THREE.Mesh(torsoGeo, cloth);
  torso.castShadow = true;
  torso.position.y = 0.12;
  chest.add(torso);

  const headPivot = new THREE.Group();
  headPivot.position.y = 0.4;
  // Yaw swings the face toward the home camera; a small +X tilt aims it
  // up at that camera (it sits ~35° above the floor). Euler XYZ applies
  // the tilt in body space, then the yaw.
  headPivot.rotation.x = 0.42;
  headPivot.rotation.y = headYawToward(slot.rotation, slot.position, audience);
  chest.add(headPivot);

  const head = new THREE.Mesh(headGeo, headMat);
  head.castShadow = true;
  headPivot.add(head);

  const face = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  // CircleGeometry faces +Z. The face we want seen is local -Z, so turn it around.
  face.position.z = -0.175;
  face.rotation.y = Math.PI;
  headPivot.add(face);

  const leftArm = makeArm(-1, cloth, headMat);
  const rightArm = makeArm(1, cloth, headMat);
  chest.add(leftArm.shoulder);
  chest.add(rightArm.shoulder);
  body.add(makeLeg(-1, clothDark));
  body.add(makeLeg(1, clothDark));

  const nameSprite = sprite(makeNameCanvas(bot.name), 1.15);
  nameSprite.position.set(0, 1.58, 0);
  root.add(nameSprite);

  const bubble = sprite(makeBubbleCanvas(bot.task), 1.9);
  bubble.position.set(0.15, 2.15, 0);
  bubble.visible = false;
  root.add(bubble);

  const away = sprite(makeAwayCanvas(), 0.85);
  away.position.set(0, 1.05, 0);
  away.visible = false;
  root.add(away);

  const screenMat = slot.monitorScreenMesh.material;
  const phase = (hueFromId(bot.id) / 360) * Math.PI * 2;
  const leftBase = leftArm.elbow.rotation.x;
  const rightBase = rightArm.elbow.rotation.x;
  const leftZ = leftArm.shoulder.rotation.z;
  const rightZ = rightArm.shoulder.rotation.z;

  let state = "idle";
  let task = "";
  let disposed = false;
  let retryTimer = 0;
  let avatarUrl = "";

  function paintFace(canvas) {
    const prev = face.material.map;
    face.material.map = canvasTexture(canvas);
    face.material.needsUpdate = true;
    if (prev) prev.dispose();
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
        paintFace(makeAvatarCanvas(image));
        image.close?.();
      }).catch(() => {
        if (disposed || avatarUrl !== url) return;
        retryTimer = window.setTimeout(attempt, AVATAR_RETRY_MS);
      });
    };
    attempt();
  }

  function setScreen(mode, time) {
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

  function apply(next) {
    state = next.state || "idle";
    const awayNow = state === "away";
    body.visible = !awayNow;
    nameSprite.visible = !awayNow;
    away.visible = awayNow;
    bubble.visible = state === "working";

    if (next.name && next.name !== nameSprite.userData.name) {
      nameSprite.userData.name = next.name;
      const prev = nameSprite.material.map;
      nameSprite.material.map = canvasTexture(makeNameCanvas(next.name));
      if (prev) prev.dispose();
    }

    if ((next.task || "") !== task) {
      task = next.task || "";
      const prev = bubble.material.map;
      const canvas = makeBubbleCanvas(task);
      bubble.material.map = canvasTexture(canvas);
      const aspect = canvas.width / canvas.height;
      bubble.scale.set(1.9, 1.9 / aspect, 1);
      if (prev) prev.dispose();
    }

    const url = next.avatar || "";
    if (url !== avatarUrl) {
      paintFace(makeInitialsCanvas(next.id, next.name));
      if (url) watchAvatar(url);
    }
    setScreen(state, 0);
  }

  apply(bot);

  return {
    id: bot.id,
    root,
    get state() { return state; },
    apply,
    tick(time) {
      const breathe = Math.sin(time * 1.7 + phase);
      chest.position.y = CHEST_Y + breathe * 0.012;
      torso.scale.y = 1 + breathe * 0.02;
      if (state === "working") {
        leftArm.elbow.rotation.x = leftBase + Math.sin(time * 16 + phase) * 0.16;
        rightArm.elbow.rotation.x = rightBase + Math.sin(time * 16 + phase + Math.PI) * 0.16;
        leftArm.shoulder.rotation.z = leftZ + Math.sin(time * 16 + phase) * 0.04;
        rightArm.shoulder.rotation.z = rightZ + Math.sin(time * 16 + phase + Math.PI) * 0.04;
        bubble.position.y = 2.15 + Math.sin(time * 2.2 + phase) * 0.04;
      } else {
        leftArm.elbow.rotation.x = leftBase;
        rightArm.elbow.rotation.x = rightBase;
        leftArm.shoulder.rotation.z = leftZ;
        rightArm.shoulder.rotation.z = rightZ;
      }
      setScreen(state, time);
    },
    focusPoint(out) {
      head.getWorldPosition(out);
      if (state === "away") out.y = slot.position.y + 1.05;
      return out;
    },
    dispose() {
      disposed = true;
      window.clearTimeout(retryTimer);
      setScreen("away", 0);
      face.material.map?.dispose();
      face.material.dispose();
      nameSprite.material.map?.dispose();
      nameSprite.material.dispose();
      bubble.material.map?.dispose();
      bubble.material.dispose();
      away.material.map?.dispose();
      away.material.dispose();
      cloth.dispose();
      clothDark.dispose();
    },
  };
}
