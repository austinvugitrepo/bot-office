import * as THREE from "three";

const COUNT = 18;
const COLORS = [0xe07a3d, 0x3d8f86, 0xd8a84e, 0x5b7ec4, 0xc45b7a, 0x6aa35a, 0x8d6ad1, 0xd96b4f, 0x4aa3c7];

const LOOPS = [
  // Sidewalk ring around Bot Office, clear of the entrance.
  [[-12.4, 10.7], [12.4, 10.7], [13.5, 8.4], [13.5, -8.4], [12.4, -10.7], [-12.4, -10.7], [-13.5, -8.4], [-13.5, 8.4]],
  // South crosswalk and the far sidewalk.
  [[-6, 10.7], [-6, 14.6], [6, 14.6], [6, 10.7]],
  // North crosswalk.
  [[-5, -10.7], [-5, -14.6], [5, -14.6], [5, -10.7]],
  // East plaza stroll.
  [[15.6, -6], [18.4, -6], [18.4, 6], [15.6, 6]],
  // West park loop.
  [[-28.4, -26.2], [-24.6, -26.2], [-24.6, -22.4], [-28.4, -22.4]],
  // South-east park.
  [[24.8, 22.6], [28.6, 22.6], [28.6, 26.4], [24.8, 26.4]],
];

function makeGeometry(kind) {
  if (kind === 0) return new THREE.BoxGeometry(0.42, 0.42, 0.42);
  if (kind === 1) return new THREE.ConeGeometry(0.26, 0.52, 6);
  if (kind === 2) return new THREE.CylinderGeometry(0.2, 0.22, 0.5, 8);
  if (kind === 3) return new THREE.CylinderGeometry(0.24, 0.24, 0.46, 3);
  if (kind === 4) return new THREE.CapsuleGeometry(0.16, 0.28, 2, 6);
  return new THREE.IcosahedronGeometry(0.28, 0);
}

function pointOn(loop, dist) {
  let left = dist;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= len) {
      const t = len < 1e-4 ? 0 : left / len;
      return {
        x: a[0] + (b[0] - a[0]) * t,
        z: a[1] + (b[1] - a[1]) * t,
        yaw: Math.atan2(b[0] - a[0], b[1] - a[1]),
      };
    }
    left -= len;
  }
  return { x: loop[0][0], z: loop[0][1], yaw: 0 };
}

function loopLength(loop) {
  let len = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    len += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return len;
}

export function createCrowd(scene) {
  const group = new THREE.Group();
  group.name = "cityCrowd";
  scene.add(group);

  const kinds = 6;
  const meshes = [];
  const dummy = new THREE.Object3D();
  for (let kind = 0; kind < kinds; kind++) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.08 });
    const mesh = new THREE.InstancedMesh(makeGeometry(kind), mat, COUNT);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    meshes.push(mesh);
  }

  const people = [];
  const slots = new Array(kinds).fill(0);
  for (let i = 0; i < COUNT; i++) {
    const loop = LOOPS[i % LOOPS.length];
    const kind = i % kinds;
    const slot = slots[kind]++;
    people.push({
      loop,
      length: loopLength(loop),
      dist: (i * 3.7) % loopLength(loop),
      speed: 1.15 + (i % 5) * 0.12,
      kind,
      slot,
      pause: 0,
    });
    meshes[kind].setColorAt(slot, new THREE.Color(COLORS[i % COLORS.length]));
  }
  for (let kind = 0; kind < kinds; kind++) {
    meshes[kind].count = slots[kind];
    if (meshes[kind].instanceColor) meshes[kind].instanceColor.needsUpdate = true;
  }

  function write() {
    for (const person of people) {
      const pose = pointOn(person.loop, person.dist);
      dummy.position.set(pose.x, 0.28 + Math.abs(Math.sin(person.dist * 3.2)) * 0.04, pose.z);
      dummy.rotation.set(0, pose.yaw, 0);
      dummy.updateMatrix();
      meshes[person.kind].setMatrixAt(person.slot, dummy.matrix);
    }
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  write();

  return {
    update(dt) {
      for (const person of people) {
        if (person.pause > 0) {
          person.pause -= dt;
          continue;
        }
        person.dist = (person.dist + person.speed * dt) % person.length;
        if (Math.random() < dt * 0.04) person.pause = 0.8 + Math.random() * 1.4;
      }
      write();
    },
  };
}
