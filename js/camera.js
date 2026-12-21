import * as THREE from "three";

/**
 * Frame the camera on the occupied desks.
 *
 * The home view sits in the +X / +Y / +Z octant (same side as pass 1) and
 * looks at a box around the occupied seat points. The box stands about 2.2
 * units above the floor so the bots, name tags, and speech bubbles are part
 * of the fit, with a little extra so the sprites are not cut off.
 *
 * Narrow viewports (the HUD is a bottom sheet — keep in step with the
 * 720px rule in css/style.css) aim that box at the center of the band above
 * the sheet and try to give it about a third of the screen height. Wider
 * viewports give it a large share of a desktop frame, shifted slightly right
 * so the top-left panel does not cover the cluster.
 * 390×844 and 1280×800 are the sizes this is tuned for.
 */

const HOME_DIR = new THREE.Vector3(0.82, 0.92, 1.02).normalize();

// Seat points sit on the floor. The floating bots, name tags, and bubbles
// occupy about 2.2 units above that; the extra covers the bubble sprite
// (its anchor is a little above 2.2 and the texture extends past it).
const ABOVE_DESK = 2.9;
const PAD_X = 1.1;
const PAD_Z = 0.5;

const DIST_MIN = 3.6;
const DIST_MAX = 46;
const SHEET_MAX_WIDTH = 720;

const scratch = new THREE.PerspectiveCamera(40, 1, 0.08, 90);
const center = new THREE.Vector3();
const target = new THREE.Vector3();
const corner = new THREE.Vector3();
const projected = new THREE.Vector3();

function profileFor(width, height, sheetCover) {
  const narrow = width <= SHEET_MAX_WIDTH;
  if (narrow) {
    const sheet = Math.min(0.62, Math.max(0, sheetCover || 0));
    // NDC y of the top edge of the bottom sheet (+1 is the top of the screen).
    const visibleBottom = 2 * sheet - 1;
    return {
      fov: 44,
      // Put the box center on the center of the visible band.
      biasX: 0,
      biasY: sheet,
      // A third of the screen is 2/3 in NDC (NDC spans -1..1).
      targetHeight: 2 / 3,
      xMin: -0.9,
      xMax: 0.9,
      yMin: visibleBottom + 0.05,
      yMax: 0.93,
    };
  }
  return {
    fov: 40,
    biasX: 0.12,
    biasY: 0.04,
    targetHeight: 1.0,
    xMin: -0.5,
    xMax: 0.86,
    yMin: -0.66,
    yMax: 0.74,
  };
}

function boundsOf(positions) {
  const box = new THREE.Box3();
  if (!positions || positions.length === 0) {
    box.min.set(-PAD_X, 0, -PAD_Z);
    box.max.set(PAD_X, ABOVE_DESK, PAD_Z);
    return box;
  }
  for (const p of positions) {
    if (p) box.expandByPoint(p);
  }
  if (box.isEmpty()) return boundsOf([]);
  const floor = Math.min(0, box.min.y);
  box.min.x -= PAD_X;
  box.max.x += PAD_X;
  box.min.z -= PAD_Z;
  box.max.z += PAD_Z;
  box.min.y = floor;
  box.max.y = floor + ABOVE_DESK;
  return box;
}

function viewOffsetFor(profile, width, height) {
  const fullWidth = Math.max(1, width);
  const fullHeight = Math.max(1, height);
  return {
    fullWidth,
    fullHeight,
    // Shifts the projection so the look-at point sits at (biasX, biasY)
    // in NDC. The orbit target stays on the bots.
    offsetX: -profile.biasX * fullWidth / 2,
    offsetY: profile.biasY * fullHeight / 2,
  };
}

function placeScratch(distance, box, profile, dir, offset) {
  box.getCenter(center);
  target.copy(center);
  scratch.fov = profile.fov;
  scratch.setViewOffset(offset.fullWidth, offset.fullHeight, offset.offsetX, offset.offsetY, offset.fullWidth, offset.fullHeight);
  scratch.position.copy(target).addScaledVector(dir, distance);
  scratch.lookAt(target);
  scratch.updateMatrixWorld(true);
}

function measure(box, profile) {
  const min = box.min;
  const max = box.max;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let xi = 0; xi <= 1; xi++) {
    for (let yi = 0; yi <= 1; yi++) {
      for (let zi = 0; zi <= 1; zi++) {
        corner.set(xi ? max.x : min.x, yi ? max.y : min.y, zi ? max.z : min.z);
        projected.copy(corner).project(scratch);
        if (!Number.isFinite(projected.x) || !Number.isFinite(projected.y) || !Number.isFinite(projected.z)) {
          return { inside: false, h: Infinity, w: Infinity };
        }
        // Behind the camera, or clipped by the near/far planes.
        if (projected.z < -1 || projected.z > 1) {
          return { inside: false, h: Infinity, w: Infinity };
        }
        minX = Math.min(minX, projected.x);
        maxX = Math.max(maxX, projected.x);
        minY = Math.min(minY, projected.y);
        maxY = Math.max(maxY, projected.y);
      }
    }
  }
  const inside = minX >= profile.xMin
    && maxX <= profile.xMax
    && minY >= profile.yMin
    && maxY <= profile.yMax;
  return { inside, h: maxY - minY, w: maxX - minX, minX, maxX, minY, maxY };
}

function viewAt(distance, box, profile, dir, offset) {
  placeScratch(distance, box, profile, dir, offset);
  return measure(box, profile);
}

/**
 * Distance that keeps the box inside the safe screen rect and, when there
 * is room, no taller than `targetHeight` (so a single bot does not swallow
 * the whole phone).
 */
function solveDistance(box, profile, dir, offset) {
  const at = (distance) => viewAt(distance, box, profile, dir, offset);

  let lo = DIST_MIN;
  let hi = DIST_MAX;
  if (!at(hi).inside) return DIST_MAX;

  let fit = hi;
  if (at(lo).inside) {
    fit = lo;
  } else {
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid).inside) {
        hi = mid;
        fit = mid;
      } else {
        lo = mid;
      }
    }
  }

  if (at(fit).h <= profile.targetHeight) return fit;

  lo = fit;
  hi = DIST_MAX;
  let chosen = DIST_MAX;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    const sample = at(mid);
    if (sample.inside && sample.h <= profile.targetHeight) {
      hi = mid;
      chosen = mid;
    } else {
      lo = mid;
    }
  }
  return chosen;
}

/**
 * @param {THREE.Vector3[]} positions seat points to include
 * @param {{ width: number, height: number, sheetCover?: number }} viewport
 * @param {THREE.Vector3} [direction] from the look-at point toward the camera.
 *   Defaults to the home +X/+Y/+Z view. Pass the current offset to focus a
 *   bot without swinging the orbit.
 * @returns {{
 *   position: THREE.Vector3,
 *   target: THREE.Vector3,
 *   fov: number,
 *   aspect: number,
 *   distance: number,
 * }}
 */
export function solveFrame(positions, viewport, direction) {
  const width = Math.max(viewport.width || 1, 1);
  const height = Math.max(viewport.height || 1, 1);
  const profile = profileFor(width, height, viewport.sheetCover || 0);
  const box = boundsOf(positions);
  const dir = direction ? direction.clone() : HOME_DIR.clone();
  if (dir.lengthSq() < 1e-8) dir.copy(HOME_DIR);
  dir.normalize();

  const offset = viewOffsetFor(profile, width, height);
  scratch.aspect = width / height;
  const distance = solveDistance(box, profile, dir, offset);
  const sample = viewAt(distance, box, profile, dir, offset);

  return {
    position: scratch.position.clone(),
    target: target.clone(),
    fov: profile.fov,
    aspect: width / height,
    distance,
    viewOffset: offset,
    ndc: { h: sample.h, w: sample.w, minY: sample.minY, maxY: sample.maxY, minX: sample.minX, maxX: sample.maxX },
  };
}

/** fov, aspect, and the sheet/HUD bias. Does not move the camera. */
export function projectionFor(viewport) {
  const width = Math.max(viewport.width || 1, 1);
  const height = Math.max(viewport.height || 1, 1);
  const profile = profileFor(width, height, viewport.sheetCover || 0);
  return {
    fov: profile.fov,
    aspect: width / height,
    viewOffset: viewOffsetFor(profile, width, height),
  };
}

export function applyProjection(camera, solution) {
  camera.fov = solution.fov;
  camera.aspect = solution.aspect;
  const offset = solution.viewOffset;
  if (offset) {
    camera.setViewOffset(
      offset.fullWidth,
      offset.fullHeight,
      offset.offsetX,
      offset.offsetY,
      offset.fullWidth,
      offset.fullHeight,
    );
  } else {
    camera.clearViewOffset();
  }
}

/**
 * @param {THREE.PerspectiveCamera} camera
 * @param {import("three/addons/controls/OrbitControls.js").OrbitControls} controls
 * @param {ReturnType<typeof solveFrame>} solution
 */
export function applyFrame(camera, controls, solution) {
  applyProjection(camera, solution);
  camera.position.copy(solution.position);
  controls.target.copy(solution.target);
  controls.update();
}

/* -------------------------------------------------------------------------
 * v1.5: free zoom from the office interior out to the surrounding city,
 * plus an eye-level Street View frame.
 * ---------------------------------------------------------------------- */

export const HOME_DIRECTION = HOME_DIR.clone();

// Interior camera volume: inset from the four walls, floor, and ceiling
// so the near plane never clips through a wall and reveals the exterior.
export const INTERIOR_CAM = {
  minX: -10.85,
  maxX: 10.85,
  minY: 1.55,
  maxY: 12.1,
  minZ: -7.95,
  maxZ: 7.95,
};

export const INTERIOR_TARGET = {
  minX: -9.2,
  maxX: 9.2,
  minY: 0.35,
  maxY: 6.4,
  minZ: -6.9,
  maxZ: 6.7,
};

const OFFICE_DIR = new THREE.Vector3(0.28, 1.35, 1.05).normalize();

const roomScratch = new THREE.PerspectiveCamera(40, 1, 0.08, 200);

function roomProfile(width, height, sheetCover) {
  const narrow = width <= SHEET_MAX_WIDTH;
  if (narrow) {
    const sheet = Math.min(0.62, Math.max(0, sheetCover || 0));
    const visibleBottom = 2 * sheet - 1;
    return {
      fov: 120,
      biasX: 0.03,
      // Lift the office into the band above the bottom sheet, while leaving
      // the ceiling in frame so the view stays inside the room.
      biasY: sheet * 0.72,
      xMin: -0.97,
      xMax: 0.97,
      yMin: visibleBottom + 0.02,
      yMax: 0.97,
    };
  }
  // Desktop: the left panel covers roughly the left 28% of a 1280px window.
  const sidebar = Math.min(0.62, (368 / width) * 2);
  return {
    fov: 104,
    biasX: sidebar * 0.435,
    biasY: -0.02,
    xMin: -1 + sidebar + 0.015,
    xMax: 0.985,
    yMin: -0.97,
    yMax: 0.97,
  };
}

function roomViewOffset(profile, width, height) {
  return {
    fullWidth: Math.max(1, width),
    fullHeight: Math.max(1, height),
    offsetX: (-profile.biasX * Math.max(1, width)) / 2,
    offsetY: (profile.biasY * Math.max(1, height)) / 2,
  };
}

function roomMeasure(distance, dir, offset, profile, aspect, box) {
  box.getCenter(center);
  roomScratch.fov = profile.fov;
  roomScratch.aspect = aspect;
  roomScratch.setViewOffset(offset.fullWidth, offset.fullHeight, offset.offsetX, offset.offsetY, offset.fullWidth, offset.fullHeight);
  roomScratch.position.copy(center).addScaledVector(dir, distance);
  roomScratch.lookAt(center);
  roomScratch.updateMatrixWorld(true);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    projected.copy(corner).project(roomScratch);
    if (projected.z < -1 || projected.z > 1) return { inside: false };
    minX = Math.min(minX, projected.x);
    maxX = Math.max(maxX, projected.x);
    minY = Math.min(minY, projected.y);
    maxY = Math.max(maxY, projected.y);
  }
  const inside = minX >= profile.xMin && maxX <= profile.xMax && minY >= profile.yMin && maxY <= profile.yMax;
  return { inside, minX, maxX, minY, maxY };
}

function clampVec(v, bounds) {
  v.x = Math.min(bounds.maxX, Math.max(bounds.minX, v.x));
  v.y = Math.min(bounds.maxY, Math.max(bounds.minY, v.y));
  v.z = Math.min(bounds.maxZ, Math.max(bounds.minZ, v.z));
  return v;
}

/** Largest orbit radius for the free office / neighborhood camera. */
export function fitRoomDistance(viewport, direction) {
  void viewport;
  void direction;
  return 96;
}

export const STREET_EYE = 1.72;

/**
 * Default / Recenter frame: overhead office view. Zoom is no longer locked
 * inside the room, so this is only the starting pose.
 * @param {{ width: number, height: number, sheetCover?: number }} viewport
 * @param {THREE.Vector3} [direction]
 */
export function solveOfficeFrame(viewport, direction, floor = 1) {
  const width = Math.max(viewport.width || 1, 1);
  const height = Math.max(viewport.height || 1, 1);
  const profile = roomProfile(width, height, viewport.sheetCover || 0);
  const offset = roomViewOffset(profile, width, height);
  const narrow = width <= SHEET_MAX_WIDTH;

  const upper = floor === 2;
  const lookTarget = narrow
    ? new THREE.Vector3(upper ? -0.2 : 0.15, upper ? 5.2 : 0.7, upper ? 0.3 : 0.55)
    : new THREE.Vector3(upper ? -0.4 : 0.15, upper ? 5.15 : 0.85, upper ? 0.35 : 0.7);
  const position = narrow
    ? new THREE.Vector3(upper ? -6.2 : -8.2, upper ? 9.5 : 8.28, upper ? 7.5 : 8.55)
    : new THREE.Vector3(upper ? 4.6 : 0.2, upper ? 9.35 : 8.34, upper ? 8.15 : 8.96);

  if (direction && direction.lengthSq() > 1e-8) {
    const dir = direction.clone().normalize();
    const distance = Math.min(6.6, position.distanceTo(lookTarget));
    position.copy(lookTarget).addScaledVector(dir, distance);
  }

  return {
    position,
    target: lookTarget,
    fov: profile.fov,
    aspect: width / height,
    distance: position.distanceTo(lookTarget),
    viewOffset: offset,
  };
}

/** Eye-level sidewalk view looking at the Bot Office entrance. */
export function solveStreetFrame(viewport) {
  const width = Math.max(viewport.width || 1, 1);
  const height = Math.max(viewport.height || 1, 1);
  const profile = roomProfile(width, height, viewport.sheetCover || 0);
  const narrow = width <= SHEET_MAX_WIDTH;
  const lookTarget = new THREE.Vector3(0, 3.35, 9.15);
  const position = narrow
    ? new THREE.Vector3(-3.8, STREET_EYE, 20.6)
    : new THREE.Vector3(6.4, STREET_EYE, 20.8);
  return {
    position,
    target: lookTarget,
    fov: narrow ? 78 : 72,
    aspect: width / height,
    distance: position.distanceTo(lookTarget),
    viewOffset: roomViewOffset({ ...profile, biasX: narrow ? 0 : 0.08, biasY: narrow ? (viewport.sheetCover || 0) * 0.82 : 0.02 }, width, height),
  };
}

/** Interior focus: stay inside the room while looking at one bot. */
export function solveInteriorFocus(anchor, viewport, direction) {
  const width = Math.max(viewport.width || 1, 1);
  const height = Math.max(viewport.height || 1, 1);
  const profile = roomProfile(width, height, viewport.sheetCover || 0);
  const offset = roomViewOffset(profile, width, height);
  const lookTarget = anchor.clone();
  const upstairs = lookTarget.y > 3;
  lookTarget.y = upstairs
    ? Math.max(5.1, Math.min(6.2, lookTarget.y))
    : Math.max(0.7, Math.min(1.4, lookTarget.y));
  clampVec(lookTarget, INTERIOR_TARGET);
  const dir = direction && direction.lengthSq() > 1e-8 ? direction.clone().normalize() : OFFICE_DIR.clone();
  const position = lookTarget.clone().addScaledVector(dir, 4.4);
  position.y = Math.max(position.y, upstairs ? 7.4 : 3.15);
  clampVec(position, INTERIOR_CAM);
  return {
    position,
    target: lookTarget,
    fov: profile.fov,
    aspect: width / height,
    distance: position.distanceTo(lookTarget),
    viewOffset: offset,
  };
}

export function officeProjectionFor(viewport) {
  const width = Math.max(viewport.width || 1, 1);
  const height = Math.max(viewport.height || 1, 1);
  const profile = roomProfile(width, height, viewport.sheetCover || 0);
  return { fov: profile.fov, aspect: width / height, viewOffset: roomViewOffset(profile, width, height) };
}
