// Convex polyhedra: construction, exact plane slicing, fracture and conversion
// to three.js geometry. Every destructible thing in the world is one of these.
//
// A hull is an array of faces: { v: [[x,y,z], ...] (CCW seen from outside), m: material id, b: birth time }
// Coordinates are local to the piece. Slicing keeps texture coordinates continuous
// by carrying a texture-space offset per piece (see world.js).
import * as THREE from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';

export const MAT = {
  PLASTER: 0, STONE: 1, ROOF: 2, WOOD: 3, CUT: 4, GROUND: 5, FOLIAGE: 6, BARK: 7,
  BASE: 8, CATHEDRAL: 9, DARK: 10, MONOLITH: 11, SKIN: 12, SLEEVE: 13, WALL: 14,
};

const EPS = 1e-5;

// ---------------------------------------------------------------- vector helpers
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export function faceNormal(v) {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i], b = v[(i + 1) % v.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return [nx, ny, nz]; // length = 2 * area
}

function polyCentroid(v) {
  let x = 0, y = 0, z = 0;
  for (const p of v) { x += p[0]; y += p[1]; z += p[2]; }
  return [x / v.length, y / v.length, z / v.length];
}

function cleanPoly(v) {
  const out = [];
  for (const p of v) {
    const q = out[out.length - 1];
    if (!q || Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) > 1e-6) out.push(p);
  }
  while (out.length > 1) {
    const a = out[0], b = out[out.length - 1];
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= 1e-6) out.pop();
    else break;
  }
  return out;
}

// Orient every face so its Newell normal points away from the interior point c.
export function orientFaces(faces, c) {
  for (const f of faces) {
    const n = faceNormal(f.v);
    if (dot(n, sub(polyCentroid(f.v), c)) < 0) f.v.reverse();
  }
  return faces;
}

export function allPoints(faces) {
  const pts = [];
  for (const f of faces) for (const p of f.v) pts.push(p);
  return pts;
}

function avgPoint(faces) {
  const pts = allPoints(faces);
  let x = 0, y = 0, z = 0;
  for (const p of pts) { x += p[0]; y += p[1]; z += p[2]; }
  return [x / pts.length, y / pts.length, z / pts.length];
}

export function volumeCentroid(faces) {
  const r = avgPoint(faces);
  let vol = 0, cx = 0, cy = 0, cz = 0;
  for (const f of faces) {
    const v = f.v;
    for (let i = 1; i < v.length - 1; i++) {
      const a = sub(v[0], r), b = sub(v[i], r), c = sub(v[i + 1], r);
      const tv = dot(a, cross(b, c)) / 6;
      vol += tv;
      cx += tv * (r[0] + v[0][0] + v[i][0] + v[i + 1][0]) / 4;
      cy += tv * (r[1] + v[0][1] + v[i][1] + v[i + 1][1]) / 4;
      cz += tv * (r[2] + v[0][2] + v[i][2] + v[i + 1][2]) / 4;
    }
  }
  if (Math.abs(vol) < 1e-12) return { volume: 0, centroid: r };
  return { volume: vol, centroid: [cx / vol, cy / vol, cz / vol] };
}

export function translateFaces(faces, d) {
  for (const f of faces) for (let i = 0; i < f.v.length; i++) f.v[i] = add(f.v[i], d);
  return faces;
}

export function boundsOf(faces) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const f of faces) for (const p of f.v) {
    for (let k = 0; k < 3; k++) { if (p[k] < mn[k]) mn[k] = p[k]; if (p[k] > mx[k]) mx[k] = p[k]; }
  }
  return { min: mn, max: mx };
}

export function radiusOf(faces) {
  let r = 0;
  for (const f of faces) for (const p of f.v) r = Math.max(r, len(p));
  return r;
}

export function uniquePoints(faces) {
  const seen = new Map(), out = [];
  for (const f of faces) for (const p of f.v) {
    const k = `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)}`;
    if (!seen.has(k)) { seen.set(k, 1); out.push(p[0], p[1], p[2]); }
  }
  return new Float32Array(out);
}

export function cloneFaces(faces) {
  return faces.map((f) => ({ v: f.v.map((p) => [p[0], p[1], p[2]]), m: f.m, b: f.b }));
}

// ---------------------------------------------------------------- slicing
// Split a convex hull by the plane n·x = d. Returns [front (n·x > d), back] or null.
export function sliceFaces(faces, n, d, birth = 0, capMat = MAT.CUT) {
  const front = [], back = [], cap = [];
  let anyF = false, anyB = false;
  for (const f of faces) {
    const v = f.v;
    const ds = v.map((p) => dot(n, p) - d);
    for (const x of ds) { if (x > EPS) anyF = true; else if (x < -EPS) anyB = true; }
  }
  if (!anyF || !anyB) return null;

  for (const f of faces) {
    const v = f.v, cnt = v.length;
    const ds = v.map((p) => dot(n, p) - d);
    const fp = [], bp = [];
    for (let i = 0; i < cnt; i++) {
      const a = v[i], b = v[(i + 1) % cnt];
      const da = ds[i], db = ds[(i + 1) % cnt];
      if (da >= -EPS) fp.push(a);
      if (da <= EPS) bp.push(a);
      if (Math.abs(da) <= EPS) cap.push(a);
      if ((da > EPS && db < -EPS) || (da < -EPS && db > EPS)) {
        const t = da / (da - db);
        const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        fp.push(p); bp.push(p); cap.push(p);
      }
    }
    const cf = cleanPoly(fp), cb = cleanPoly(bp);
    if (cf.length >= 3 && len(faceNormal(cf)) > 1e-9) front.push({ v: cf, m: f.m, b: f.b });
    if (cb.length >= 3 && len(faceNormal(cb)) > 1e-9) back.push({ v: cb, m: f.m, b: f.b });
  }

  // Cap polygon: convex hull of the intersection points in the plane.
  const u = norm(Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]));
  const w = cross(n, u);
  const c = polyCentroid(cap.length ? cap : [[0, 0, 0]]);
  const pts2 = [];
  const seen = new Set();
  for (const p of cap) {
    const q = sub(p, c);
    const x = dot(q, u), y = dot(q, w);
    const key = `${Math.round(x * 2e4)},${Math.round(y * 2e4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pts2.push({ x, y, p });
  }
  const hull2 = convexHull2D(pts2);
  if (hull2.length >= 3) {
    const ring = hull2.map((h) => h.p); // CCW around +n
    back.push({ v: ring.map((p) => [p[0], p[1], p[2]]), m: capMat, b: birth });
    front.push({ v: ring.slice().reverse().map((p) => [p[0], p[1], p[2]]), m: capMat, b: birth });
  }
  if (front.length < 4 || back.length < 4) return null;
  return [front, back];
}

function convexHull2D(pts) {
  if (pts.length < 3) return pts;
  const P = pts.slice().sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const crs = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const p of P) {
    while (lower.length >= 2 && crs(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-12) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    while (upper.length >= 2 && crs(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-12) upper.pop();
    upper.push(p);
  }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}

// Break a hull into `count` convex chunks with random planes biased toward `focus`.
export function fractureFaces(faces, count, rng, birth = 0, focus = null) {
  let parts = [{ f: faces, vol: volumeCentroid(faces).volume }];
  let guard = 0;
  while (parts.length < count && guard++ < count * 5) {
    parts.sort((a, b) => b.vol - a.vol);
    const p = parts[0];
    const { centroid } = volumeCentroid(p.f);
    const bb = boundsOf(p.f);
    const size = [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]];
    let pt = [
      centroid[0] + (rng.next() - 0.5) * size[0] * 0.5,
      centroid[1] + (rng.next() - 0.5) * size[1] * 0.5,
      centroid[2] + (rng.next() - 0.5) * size[2] * 0.5,
    ];
    if (focus && rng.chance(0.5)) {
      const t = 0.35;
      pt = [pt[0] + (focus[0] - pt[0]) * t, pt[1] + (focus[1] - pt[1]) * t, pt[2] + (focus[2] - pt[2]) * t];
    }
    // favour planes that cut across the longest axis
    let nrm = norm([rng.gauss() + size[0] * 0.3 * rng.sign(), rng.gauss() + size[1] * 0.3 * rng.sign(), rng.gauss() + size[2] * 0.3 * rng.sign()]);
    const r = sliceFaces(p.f, nrm, dot(nrm, pt), birth);
    if (!r) continue;
    const va = volumeCentroid(r[0]).volume, vb = volumeCentroid(r[1]).volume;
    if (va < 1e-4 || vb < 1e-4) continue;
    parts.shift();
    parts.push({ f: r[0], vol: va }, { f: r[1], vol: vb });
  }
  return parts.map((p) => p.f);
}

// ---------------------------------------------------------------- geometry
export function facesToGeometry(faces, texOffset = [0, 0, 0]) {
  let tri = 0;
  for (const f of faces) tri += f.v.length - 2;
  const pos = new Float32Array(tri * 9), nor = new Float32Array(tri * 9), tex = new Float32Array(tri * 9);
  const mat = new Float32Array(tri * 3), bir = new Float32Array(tri * 3);
  let o = 0, o1 = 0;
  for (const f of faces) {
    const n = norm(faceNormal(f.v));
    const v = f.v;
    for (let i = 1; i < v.length - 1; i++) {
      for (const p of [v[0], v[i], v[i + 1]]) {
        pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2];
        nor[o] = n[0]; nor[o + 1] = n[1]; nor[o + 2] = n[2];
        tex[o] = p[0] + texOffset[0]; tex[o + 1] = p[1] + texOffset[1]; tex[o + 2] = p[2] + texOffset[2];
        mat[o1] = f.m; bir[o1] = f.b ?? -1e4;
        o += 3; o1 += 1;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aObjN', new THREE.BufferAttribute(nor.slice(), 3));
  g.setAttribute('aTex', new THREE.BufferAttribute(tex, 3));
  g.setAttribute('aMat', new THREE.BufferAttribute(mat, 1));
  g.setAttribute('aBirth', new THREE.BufferAttribute(bir, 1));
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- builders
// All builders produce faces in the caller's (building) frame.
function polyFaces(polys, mats) {
  const faces = polys.map((v, i) => ({ v, m: Array.isArray(mats) ? mats[i] : mats, b: -1e4 }));
  const pts = allPoints(faces);
  const c = scl(pts.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / pts.length);
  return orientFaces(faces, c);
}

// Axis-aligned box. mats: { side, top, bottom } or single id.
export function box(x0, y0, z0, x1, y1, z1, mats) {
  const m = typeof mats === 'number' ? { side: mats, top: mats, bottom: mats } : mats;
  const P = (x, y, z) => [x, y, z];
  return polyFaces([
    [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], // bottom
    [P(x0, y1, z0), P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0)], // top
    [P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0)],
    [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)],
    [P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), P(x1, y0, z0)],
    [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)],
  ], [m.bottom, m.top, m.side, m.side, m.side, m.side]);
}

// Box rotated around Y by `rot` and centred at (cx, cz). Used for oriented walls.
export function orientedBox(cx, y0, cz, hw, hd, y1, rot, mats) {
  const f = box(-hw, y0, -hd, hw, y1, hd, mats);
  const c = Math.cos(rot), s = Math.sin(rot);
  for (const face of f) face.v = face.v.map((p) => [cx + p[0] * c + p[2] * s, p[1], cz - p[0] * s + p[2] * c]);
  return f;
}

// Gable roof: ridge along Z. Base rectangle [x0,x1]x[z0,z1] at y0, ridge height h.
export function gable(x0, z0, x1, z1, y0, h, roofMat, gableMat) {
  const xm = (x0 + x1) / 2, y1 = y0 + h;
  return polyFaces([
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    [[x0, y0, z0], [x0, y0, z1], [xm, y1, z1], [xm, y1, z0]],
    [[x1, y0, z0], [xm, y1, z0], [xm, y1, z1], [x1, y0, z1]],
    [[x0, y0, z0], [xm, y1, z0], [x1, y0, z0]],
    [[x0, y0, z1], [x1, y0, z1], [xm, y1, z1]],
  ], [roofMat, roofMat, roofMat, gableMat, gableMat]);
}

// Pyramid / hip roof with apex above the centre (apexInset 0 -> pyramid).
export function pyramid(x0, z0, x1, z1, y0, h, mat) {
  const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, y1 = y0 + h;
  const A = [xm, y1, zm];
  return polyFaces([
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    [[x0, y0, z0], [x1, y0, z0], A],
    [[x1, y0, z0], [x1, y0, z1], A],
    [[x1, y0, z1], [x0, y0, z1], A],
    [[x0, y0, z1], [x0, y0, z0], A],
  ], mat);
}

// Frustum / cylinder around the Y axis at (cx, cz).
export function cylinder(cx, cz, r0, r1, y0, y1, seg, sideMat, capMat = sideMat, phase = 0) {
  const bot = [], top = [];
  for (let i = 0; i < seg; i++) {
    const a = phase + (i / seg) * Math.PI * 2;
    bot.push([cx + Math.cos(a) * r0, y0, cz + Math.sin(a) * r0]);
    top.push([cx + Math.cos(a) * r1, y1, cz + Math.sin(a) * r1]);
  }
  const polys = [bot, top.slice()], mats = [capMat, capMat];
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    polys.push([bot[i], bot[j], top[j], top[i]]);
    mats.push(sideMat);
  }
  return polyFaces(polys, mats);
}

export function cone(cx, cz, r, y0, h, seg, mat, capMat = mat, phase = 0) {
  const bot = [], A = [cx, y0 + h, cz];
  for (let i = 0; i < seg; i++) {
    const a = phase + (i / seg) * Math.PI * 2;
    bot.push([cx + Math.cos(a) * r, y0, cz + Math.sin(a) * r]);
  }
  const polys = [bot], mats = [capMat];
  for (let i = 0; i < seg; i++) { polys.push([bot[i], bot[(i + 1) % seg], A]); mats.push(mat); }
  return polyFaces(polys, mats);
}

// Arch voussoir in the XY plane (centre cx,cy), between angles a0..a1, radii ri..ro, z in [z0,z1].
export function voussoir(cx, cy, ri, ro, a0, a1, z0, z1, mat) {
  const p = (r, a, z) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z];
  const q = [p(ri, a0, z0), p(ro, a0, z0), p(ro, a1, z0), p(ri, a1, z0)];
  const k = [p(ri, a0, z1), p(ro, a0, z1), p(ro, a1, z1), p(ri, a1, z1)];
  return polyFaces([
    q, k,
    [q[0], q[1], k[1], k[0]], [q[1], q[2], k[2], k[1]],
    [q[2], q[3], k[3], k[2]], [q[3], q[0], k[0], k[3]],
  ], mat);
}

// General convex hull of points (for organic shapes such as canopies and rocks).
export function hullFromPoints(points, mat) {
  const ch = new ConvexHull().setFromPoints(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const faces = [];
  for (const f of ch.faces) {
    const v = [];
    let e = f.edge;
    do { const q = e.head().point; v.push([q.x, q.y, q.z]); e = e.next; } while (e !== f.edge);
    faces.push({ v, m: mat, b: -1e4 });
  }
  const pts = allPoints(faces);
  const c = scl(pts.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / pts.length);
  return orientFaces(faces, c);
}

// Apply a rigid transform (rotation about Y then translation) to faces.
export function transformFaces(faces, rotY, tx, ty, tz) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  for (const f of faces) f.v = f.v.map((p) => [tx + p[0] * c + p[2] * s, ty + p[1], tz - p[0] * s + p[2] * c]);
  return faces;
}

export const vec = { sub, add, scl, dot, cross, len, norm };
