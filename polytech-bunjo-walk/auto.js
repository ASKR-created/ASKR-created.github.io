// 家のデータから、扉・窓・照明の位置を形だけで推定する（3Dマイホームデザイナーの書き出しを想定）
// 座標は家のデータの中の座標（高さが y、単位は m）
import * as THREE from 'three';

function info(node) {
  const box = new THREE.Box3().setFromObject(node);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const axis = size.x > size.z ? 'x' : 'z', depth = axis === 'x' ? 'z' : 'x';
  const meshes = [];
  node.traverse(o => { if (o.isMesh) meshes.push({mesh: o, box: new THREE.Box3().setFromObject(o)}); });
  return {node, box, size, center, axis, depth, meshes, w: size[axis], h: size.y, t: size[depth]};
}

// 取っ手を探す。レバー・縦長の棒は開き戸、小さな引手は引き戸
function handle(p) {
  for (const {box} of p.meshes) {
    const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const along = s[p.axis], up = c.y - p.box.min.y;
    if (up < 0.4 || up > 1.4 || Math.max(s.x, s.z) > 0.2) continue;
    if (along >= 0.12 && s.y <= 0.08) return {at: c[p.axis], slide: false};
    if (along <= 0.1 && s.y >= 0.4 && s.y <= 0.9) return {at: c[p.axis], slide: false};
    if (along <= 0.06 && s.y >= 0.1 && s.y <= 0.2) return {at: c[p.axis], slide: true};
  }
  return null;
}

// 取っ手のない建具：同じ大きさの薄い板を2枚重ねたもの
function plainDoor(p) {
  if (p.meshes.length !== 2 || p.w < 0.7 || p.w > 1 || p.h < 1.9 || p.h > 2.2 || p.t > 0.16) return false;
  const [a, b] = p.meshes.map(m => m.box.getSize(new THREE.Vector3()));
  return !p.meshes.some(m => m.mesh.material.transparent) && a.distanceTo(b) < 0.01 && a[p.depth] <= 0.08;
}

export function findDoors(model) {
  model.updateMatrixWorld(true);
  const nodes = [];
  model.traverse(o => { if (o.name.endsWith('_Model')) nodes.push(o); });
  if (!nodes.length) model.traverse(o => { if (o.isMesh) nodes.push(o); });
  const parts = nodes.map(info), doors = [], sashes = [];
  for (const p of parts) {
    const part = p.node.name;
    if (p.h >= 1.7 && p.h <= 2.5 && p.w >= 0.55 && p.w <= 1.3 && p.t <= 0.2) {
      const grip = handle(p);
      if (grip) {
        const high = grip.at > p.center[p.axis];   // 取っ手が座標の大きい側にある
        doors.push(grip.slide ? {part, slide: (high ? -1 : 1) * (p.w - 0.05)} : {part, hinge: high ? 'min' : 'max'});
        continue;
      }
      if (plainDoor(p)) { doors.push({part, hinge: 'min'}); continue; }
    }
    if (p.h >= 0.7 && p.h <= 2.5 && p.w >= 0.3 && p.w <= 1.3 && p.t <= 0.06 && p.meshes.some(m => m.mesh.material.transparent && m.mesh.geometry.attributes.position.count > 4))   // 網戸（1枚の面）は除く
      sashes.push(p);
  }
  // 引違い：高さと面がそろって隣り合う2枚は、互いの位置へずれる
  const used = new Set();
  const gap = (a, b) => Math.abs(a.center[a.axis] - b.center[a.axis]);
  for (const a of sashes) {
    if (used.has(a)) continue;
    const b = sashes.filter(b => b !== a && !used.has(b) && b.axis === a.axis && Math.abs(a.h - b.h) < 0.05 &&
      Math.abs(a.box.min.y - b.box.min.y) < 0.05 && Math.abs(a.center[a.depth] - b.center[a.depth]) < 0.06 &&
      gap(a, b) > 0.2 && gap(a, b) <= (a.w + b.w) / 2 + 0.05).sort((x, y) => gap(a, x) - gap(a, y))[0];
    if (!b) continue;
    used.add(a).add(b);
    const d = b.center[a.axis] - a.center[a.axis];
    doors.push({part: a.node.name, slide: d, pair: b.node.name}, {part: b.node.name, slide: -d, pair: a.node.name});
  }
  // 1枚だけの窓は、広い窓枠があるときに枠の中央へ向かってずれる
  for (const a of sashes) {
    if (used.has(a)) continue;
    const frame = parts.find(f => f !== a && f.axis === a.axis && f.w >= a.w * 1.5 && f.w <= 4 && f.h <= a.h + 0.4 && f.box.intersectsBox(a.box));
    if (frame) doors.push({part: a.node.name, slide: Math.sign(frame.center[a.axis] - a.center[a.axis]) * a.w});
  }
  return doors;
}

// 床と天井にはさまれ、四方に壁がある場所を部屋とみなし、階ごとに散らばるように灯りを置く
export function findLamps(model, meshes) {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const ray = new THREE.Raycaster(), from = new THREE.Vector3();
  const cast = (x, y, z, dx, dy, dz, far) => {
    ray.set(from.set(x, y, z), new THREE.Vector3(dx, dy, dz));
    ray.far = far;
    return ray.intersectObjects(meshes, false);
  };
  const floors = new Map();
  for (let x = box.min.x + 0.7; x < box.max.x; x += 1.3) for (let z = box.min.z + 0.7; z < box.max.z; z += 1.3) {
    const ys = cast(x, box.max.y + 1, z, 0, -1, 0, box.max.y - box.min.y + 2).map(h => h.point.y);
    for (let i = 1; i < ys.length; i++) {
      const ceil = ys[i - 1], floor = ys[i];
      if (ceil - floor < 2 || ceil - floor > 3.5) continue;
      if (![[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => cast(x, floor + 1.4, z, dx, 0, dz, 7).length)) continue;
      const level = Math.round(floor / 1.5);
      if (!floors.has(level)) floors.set(level, []);
      floors.get(level).push(new THREE.Vector3(x, ceil - 0.3, z));
    }
  }
  const lamps = [];
  for (const spots of [...floors.values()].sort((a, b) => b.length - a.length).slice(0, 3)) {
    const c = spots.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(spots.length);
    const picked = [spots.reduce((a, b) => a.distanceTo(c) < b.distanceTo(c) ? a : b)];
    const near = p => Math.min(...picked.map(q => Math.hypot(p.x - q.x, p.z - q.z)));
    while (picked.length < 4) {
      const next = spots.reduce((a, b) => near(a) > near(b) ? a : b);
      if (near(next) < 2.5) break;
      picked.push(next);
    }
    lamps.push(...picked.map(p => p.toArray()));
  }
  return lamps;
}
