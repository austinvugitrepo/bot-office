import * as THREE from "three";

/**
 * Lively state-driven bot life (v1.2).
 *
 *  - status === "working": seated at its own desk, facing the monitor.
 *  - otherwise (idle / away): hangs out at one of the office hangout spots
 *    (couch, coffee bar, water cooler, sprint whiteboard, bookcase, lounge),
 *    dwelling 9-18 s, then hop-strolls to another free spot.
 *
 * Spots are reserved the moment a bot picks one and released when it leaves,
 * so two bots never share a spot. Paths follow open lanes (back lane, middle
 * aisle, front lane, west / east strips) through a small waypoint graph so
 * strolling bots walk around desks instead of through them.
 *
 * Non-working bots are placed at their spots immediately on first load so
 * the very first frame already shows a lively office.
 */

const WALK_SPEED = 1.7;
const HOP_RATE = 7.5;
const TURN_RATE = 7;
const DWELL_MIN = 9;
const DWELL_MAX = 18;

// Lane waypoints (world x, z).
const NODES = {
  wb1: [-6.0, -4.05],
  wb2: [-3.4, -4.05],
  wb3: [2.3, -4.05],
  wb4: [4.0, -4.05],
  wb5: [6.9, -4.05],
  wm1: [-6.0, -0.52],
  wm2: [6.1, -0.52],
  wf1: [-6.0, 3.05],
  wf2: [-3.4, 3.05],
  wf3: [0, 3.05],
  wf4: [3.4, 3.05],
  wf5: [6.1, 3.05],
  e1: [6.1, 2.45],
  // Desk "gates": just behind each chair (chair side faces -Z).
  b0: [-4.75, -3.45], b1: [-2.48, -3.45], b2: [-0.2, -3.45], b3: [2.08, -3.45], b4: [4.35, -3.45],
  f0: [-4.75, 0.16], f1: [-2.48, 0.16], f2: [-0.2, 0.16], f3: [2.08, 0.16], f4: [4.35, 0.16],
};

const EDGES = [
  ["wb1", "wb2"], ["wb2", "wb3"], ["wb3", "wb4"], ["wb4", "wb5"],
  ["wm1", "wm2"],
  ["wf1", "wf2"], ["wf2", "wf3"], ["wf3", "wf4"], ["wf4", "wf5"],
  ["wb1", "wm1"], ["wm1", "wf1"],
  ["wb5", "wm2"], ["wm2", "wf5"], ["wf5", "e1"],
  // back-row gates -> back lane
  ["b0", "wb1"], ["b0", "wb2"], ["b1", "wb2"], ["b2", "wb2"], ["b2", "wb3"],
  ["b3", "wb3"], ["b4", "wb3"], ["b4", "wb4"],
  // front-row gates -> middle aisle
  ["f0", "wm1"], ["f1", "wm1"], ["f2", "wm1"], ["f2", "wm2"], ["f3", "wm2"], ["f4", "wm2"],
];

const SPOT_LINKS = {
  "couch-a": ["e1", "wf5"],
  "couch-b": ["e1", "wf5"],
  "coffee-a": ["wm1"],
  "coffee-b": ["wm1", "wb1"],
  "cooler-a": ["wm1", "wf1"],
  "cooler-b": ["wf1"],
  "whiteboard-a": ["wb2", "wb3"],
  "whiteboard-b": ["wb2", "wb3"],
  "bookcase-a": ["wb4", "wb5"],
  "bookcase-b": ["wb4", "wb5"],
  "lounge-a": ["wf5", "wf4"],
  "lounge-b": ["wm2"],
};

const INITIAL_ORDER = [
  "couch-a", "coffee-a", "whiteboard-a", "cooler-a", "bookcase-a", "lounge-a",
  "couch-b", "coffee-b", "whiteboard-b", "cooler-b", "bookcase-b", "lounge-b",
];

function deskGate(slotIndex) {
  return slotIndex < 5 ? `b${slotIndex}` : `f${slotIndex - 5}`;
}

function rand(a, b) {
  return a + Math.random() * (b - a);
}

function angleLerp(a, b, k) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

function yawToward(dx, dz) {
  return Math.atan2(-dx, -dz);
}

export function createLife(slots) {
  const spots = (slots.hangoutSpots || []).map((s) => ({ ...s, occupant: null }));
  const spotById = new Map(spots.map((s) => [s.id, s]));
  const bots = new Map();
  let initialDone = false;

  const graph = new Map();
  for (const id of Object.keys(NODES)) graph.set(id, []);
  for (const [a, b] of EDGES) {
    const pa = NODES[a];
    const pb = NODES[b];
    const d = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
    graph.get(a).push([b, d]);
    graph.get(b).push([a, d]);
  }

  function dijkstra(start) {
    const dist = new Map([[start, 0]]);
    const prev = new Map();
    const todo = new Set([start]);
    while (todo.size) {
      let u = null;
      for (const id of todo) if (u == null || dist.get(id) < dist.get(u)) u = id;
      todo.delete(u);
      for (const [v, w] of graph.get(u)) {
        const nd = dist.get(u) + w;
        if (!dist.has(v) || nd < dist.get(v)) {
          dist.set(v, nd);
          prev.set(v, u);
          todo.add(v);
        }
      }
    }
    return { dist, prev };
  }

  /** Path from `from` (with start node links) to `to` (with end node links). */
  function route(from, startLinks, to, endLinks) {
    let best = null;
    for (const s of startLinks) {
      const { dist, prev } = dijkstra(s);
      const sd = Math.hypot(NODES[s][0] - from.x, NODES[s][1] - from.z);
      for (const e of endLinks) {
        if (!dist.has(e)) continue;
        const ed = Math.hypot(NODES[e][0] - to.x, NODES[e][1] - to.z);
        const total = sd + dist.get(e) + ed;
        if (!best || total < best.total) {
          const chain = [];
          let cur = e;
          while (cur != null) {
            chain.unshift(cur);
            cur = prev.get(cur);
          }
          best = { total, chain };
        }
      }
    }
    const pts = [{ x: from.x, y: from.y, z: from.z }];
    if (best) for (const id of best.chain) pts.push({ x: NODES[id][0], y: 0, z: NODES[id][1] });
    pts.push({ x: to.x, y: to.y, z: to.z });
    // Couch seats are raised; keep intermediate lane points on the floor and
    // only lift on the final segment (handled by y interpolation).
    return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 0.05);
  }

  function linksAt(rec) {
    if (rec.atSpot) return SPOT_LINKS[rec.atSpot.id] || ["wm1"];
    return [deskGate(rec.slotIndex)];
  }

  function releaseSpot(rec) {
    if (rec.spot && rec.spot.occupant === rec) rec.spot.occupant = null;
    rec.spot = null;
  }

  function pickSpot(rec) {
    const free = spots.filter((s) => !s.occupant && s !== rec.lastSpot);
    const pool = free.length ? free : spots.filter((s) => !s.occupant);
    if (!pool.length) return null;
    const varied = pool.filter((s) => !rec.lastSpot || s.kind !== rec.lastSpot.kind);
    const list = varied.length ? varied : pool;
    return list[Math.floor(Math.random() * list.length)];
  }

  function currentPos(rec) {
    const p = rec.character.root.position;
    return { x: p.x, y: p.y, z: p.z };
  }

  function beginWalk(rec, path, goalSpot) {
    rec.path = path;
    rec.seg = 0;
    rec.segT = 0;
    rec.mode = "walk";
    rec.walkPhase = 0;
    rec.goalSpot = goalSpot;
    rec.character.setLife("walk", "stroll", false);
    rec.character.setActivity("strolling", "stroll");
  }

  function goToSpot(rec, spot) {
    const from = currentPos(rec);
    const startLinks = linksAt(rec);
    releaseSpot(rec);
    spot.occupant = rec;
    rec.spot = spot;
    beginWalk(rec, route(from, startLinks, { x: spot.x, y: spot.y || 0, z: spot.z }, SPOT_LINKS[spot.id] || ["wm1"]), spot);
  }

  function goToDesk(rec) {
    const from = currentPos(rec);
    const startLinks = linksAt(rec);
    releaseSpot(rec);
    const p = rec.slot.position;
    beginWalk(rec, route(from, startLinks, { x: p.x, y: 0, z: p.z }, [deskGate(rec.slotIndex)]), null);
  }

  function arrive(rec) {
    rec.path = null;
    const root = rec.character.root;
    if (rec.goalSpot) {
      rec.mode = "dwell";
      rec.atSpot = rec.goalSpot;
      rec.lastSpot = rec.goalSpot;
      rec.dwell = rand(DWELL_MIN, DWELL_MAX);
      rec.character.setLife("dwell", rec.goalSpot.kind, rec.goalSpot.kind === "couch");
      rec.character.setActivity(rec.goalSpot.label, rec.goalSpot.kind);
    } else {
      rec.mode = "desk";
      rec.atSpot = null;
      root.rotation.y = rec.slot.rotation;
      rec.character.setLife("desk", "desk", false);
    }
    rec.goalSpot = null;
  }

  function placeAtSpot(rec, spot) {
    spot.occupant = rec;
    rec.spot = spot;
    rec.atSpot = spot;
    rec.lastSpot = spot;
    rec.mode = "dwell";
    rec.path = null;
    rec.dwell = rand(DWELL_MIN, DWELL_MAX + 6);
    const root = rec.character.root;
    root.position.set(spot.x, spot.y || 0, spot.z);
    root.rotation.y = spot.yaw;
    rec.character.setLife("dwell", spot.kind, spot.kind === "couch");
    rec.character.setActivity(spot.label, spot.kind);
  }

  function placeAtDesk(rec) {
    releaseSpot(rec);
    rec.mode = "desk";
    rec.atSpot = null;
    rec.path = null;
    const root = rec.character.root;
    root.position.copy(rec.slot.position);
    root.rotation.y = rec.slot.rotation;
    rec.character.setLife("desk", "desk", false);
  }

  function initialPlacement() {
    const all = [...bots.values()].sort((a, b) => a.order - b.order);
    const order = INITIAL_ORDER.map((id) => spotById.get(id)).filter(Boolean);
    for (const s of spots) if (!order.includes(s)) order.push(s);
    let i = 0;
    for (const rec of all) {
      if (rec.state === "working") {
        placeAtDesk(rec);
        continue;
      }
      while (i < order.length && order[i].occupant) i++;
      if (i < order.length) placeAtSpot(rec, order[i++]);
      else placeAtDesk(rec);
    }
  }

  return {
    add(id, character, slot, slotIndex, state, order) {
      const rec = {
        id, character, slot, slotIndex, state: state || "idle", order,
        mode: "desk", spot: null, atSpot: null, lastSpot: null, goalSpot: null,
        path: null, seg: 0, segT: 0, dwell: 0, walkPhase: 0,
      };
      bots.set(id, rec);
      if (initialDone) {
        if (rec.state === "working") placeAtDesk(rec);
        else {
          placeAtDesk(rec);
          const spot = pickSpot(rec);
          if (spot) goToSpot(rec, spot);
        }
      }
    },

    remove(id) {
      const rec = bots.get(id);
      if (!rec) return;
      releaseSpot(rec);
      bots.delete(id);
    },

    setState(id, state) {
      const rec = bots.get(id);
      if (!rec) return;
      const next = state || "idle";
      if (!initialDone) {
        rec.state = next;
        return;
      }
      if (next === rec.state) return;
      const wasWorking = rec.state === "working";
      rec.state = next;
      const isWorking = next === "working";
      if (!wasWorking && isWorking) {
        if (rec.mode !== "desk") goToDesk(rec);
      } else if (wasWorking && !isWorking) {
        const spot = pickSpot(rec);
        if (spot) goToSpot(rec, spot);
      }
    },

    finishInitial() {
      if (initialDone) return;
      initialDone = true;
      initialPlacement();
    },

    update(dt) {
      if (!initialDone) return;
      for (const rec of bots.values()) {
        const root = rec.character.root;
        if (rec.mode === "walk" && rec.path) {
          let remaining = WALK_SPEED * dt;
          while (remaining > 0 && rec.seg < rec.path.length - 1) {
            const a = rec.path[rec.seg];
            const b = rec.path[rec.seg + 1];
            const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
            const left = len * (1 - rec.segT);
            if (remaining < left) {
              rec.segT += remaining / len;
              remaining = 0;
            } else {
              remaining -= left;
              rec.seg += 1;
              rec.segT = 0;
            }
          }
          if (rec.seg >= rec.path.length - 1) {
            const end = rec.path[rec.path.length - 1];
            root.position.set(end.x, end.y, end.z);
            arrive(rec);
          } else {
            const a = rec.path[rec.seg];
            const b = rec.path[rec.seg + 1];
            root.position.set(
              a.x + (b.x - a.x) * rec.segT,
              a.y + (b.y - a.y) * rec.segT,
              a.z + (b.z - a.z) * rec.segT,
            );
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            if (Math.hypot(dx, dz) > 1e-4) {
              root.rotation.y = angleLerp(root.rotation.y, yawToward(dx, dz), Math.min(1, dt * TURN_RATE));
            }
            rec.walkPhase += dt * HOP_RATE;
            rec.character.setWalkPhase(rec.walkPhase);
          }
        } else if (rec.mode === "dwell") {
          if (rec.atSpot) root.rotation.y = angleLerp(root.rotation.y, rec.atSpot.yaw, Math.min(1, dt * 4));
          rec.dwell -= dt;
          if (rec.dwell <= 0) {
            const next = pickSpot(rec);
            if (next) goToSpot(rec, next);
            else rec.dwell = rand(DWELL_MIN, DWELL_MAX);
          }
        } else if (rec.mode === "desk") {
          root.rotation.y = angleLerp(root.rotation.y, rec.slot.rotation, Math.min(1, dt * 4));
        }
      }
    },

    debug() {
      return [...bots.values()].map((r) => ({
        id: r.id,
        state: r.state,
        mode: r.mode,
        spot: r.spot ? r.spot.id : null,
        pos: r.character.root.position.toArray().map((v) => +v.toFixed(2)),
      }));
    },
  };
}
