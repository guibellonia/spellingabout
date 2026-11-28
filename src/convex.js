// Convex polyhedra: construction, exact plane slicing, fracture and conversion
// to three.js geometry. Every destructible thing in the world is one of these.
//
// A hull is an array of faces: { v: [[x,y,z], ...] (CCW seen from outside), t: [[x,y,z], ...], m: material id, b: birth }
// `v` are the real (possibly bent / leaning) positions, local to the piece.
// `t` are canonical "drawing" coordinates in the building frame: facades, windows and hatching
// are painted from them, so they lean and twist together with the geometry, and they are
// interpolated through every cut so a sliced wall keeps its drawing.
import * as THREE from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';

export const MAT = {
  PLASTER: 0, STONE: 1, ROOF: 2, WOOD: 3, CUT: 4, GROUND: 5, FOLIAGE: 6, BARK: 7,
  BASE: 8, CATHEDRAL: 9, DARK: 10, MONOLITH: 11, SKIN: 12, SLEEVE: 13, WALL: 14, CLOUD: 15,
  PLANET: 16, CRYSTAL: 17,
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
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cp = (p) => [p[0], p[1], p[2]];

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

const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= 1e-6;

function cleanPoly(v, t) {
  const ov = [], ot = [];
  for (let i = 0; i < v.length; i++) {
    if (ov.length && near(ov[ov.length - 1], v[i])) continue;
    ov.push(v[i]); ot.push(t[i]);
  }
  while (ov.length > 1 && near(ov[0], ov[ov.length - 1])) { ov.pop(); ot.pop(); }
  return [ov, ot];
}

// Orient every face so its Newell normal points away from the interior point c.
export function orientFaces(faces, c) {
  for (const f of faces) {
    const n = faceNormal(f.v);
    if (dot(n, sub(polyCentroid(f.v), c)) < 0) { f.v.reverse(); f.t?.reverse(); }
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

// moves the real positions only (the drawing coordinates stay put)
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
  return faces.map((f) => ({ v: f.v.map(cp), t: (f.t || f.v).map(cp), m: f.m, b: f.b }));
}

// ---------------------------------------------------------------- slicing
// Split a convex hull by the plane n·x = d. Returns [front (n·x > d), back] or null.
export function sliceFaces(faces, n, d, birth = 0, capMat = MAT.CUT) {
  const front = [], back = [], cap = [];
  let anyF = false, anyB = false;
  for (const f of faces) for (const p of f.v) {
    const x = dot(n, p) - d;
    if (x > EPS) anyF = true; else if (x < -EPS) anyB = true;
  }
  if (!anyF || !anyB) return null;

  for (const f of faces) {
    const v = f.v, t = f.t || f.v, cnt = v.length;
    const ds = v.map((p) => dot(n, p) - d);
    const fv = [], ft = [], bv = [], bt = [];
    for (let i = 0; i < cnt; i++) {
      const j = (i + 1) % cnt;
      const a = v[i], b = v[j], ta = t[i], tb = t[j];
      const da = ds[i], db = ds[j];
      if (da >= -EPS) { fv.push(a); ft.push(ta); }
      if (da <= EPS) { bv.push(a); bt.push(ta); }
      if (Math.abs(da) <= EPS) cap.push({ p: a, t: ta });
      if ((da > EPS && db < -EPS) || (da < -EPS && db > EPS)) {
        const k = da / (da - db);
        const p = lerp3(a, b, k), tp = lerp3(ta, tb, k);
        fv.push(p); ft.push(tp); bv.push(p); bt.push(tp); cap.push({ p, t: tp });
      }
    }
    const [cfv, cft] = cleanPoly(fv, ft), [cbv, cbt] = cleanPoly(bv, bt);
    if (cfv.length >= 3 && len(faceNormal(cfv)) > 1e-9) front.push({ v: cfv, t: cft, m: f.m, b: f.b });
    if (cbv.length >= 3 && len(faceNormal(cbv)) > 1e-9) back.push({ v: cbv, t: cbt, m: f.m, b: f.b });
  }

  // Cap polygon: convex hull of the intersection points in the plane.
  const u = norm(Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]));
  const w = cross(n, u);
  const c = polyCentroid(cap.length ? cap.map((q) => q.p) : [[0, 0, 0]]);
  const pts2 = [];
  const seen = new Set();
  for (const q of cap) {
    const r = sub(q.p, c);
    const x = dot(r, u), y = dot(r, w);
    const key = `${Math.round(x * 2e4)},${Math.round(y * 2e4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pts2.push({ x, y, p: q.p, t: q.t });
  }
  const hull2 = convexHull2D(pts2);
  if (hull2.length >= 3) {
    back.push({ v: hull2.map((h) => cp(h.p)), t: hull2.map((h) => cp(h.t)), m: capMat, b: birth });
    const rev = hull2.slice().reverse();
    front.push({ v: rev.map((h) => cp(h.p)), t: rev.map((h) => cp(h.t)), m: capMat, b: birth });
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
export function fractureFaces(faces, count, rng, birth = 0, focus = null, capMat = MAT.CUT) {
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
    if (focus && rng.chance(0.5)) pt = lerp3(pt, focus, 0.35);
    const nrm = norm([rng.gauss() + size[0] * 0.3 * rng.sign(), rng.gauss() + size[1] * 0.3 * rng.sign(), rng.gauss() + size[2] * 0.3 * rng.sign()]);
    const r = sliceFaces(p.f, nrm, dot(nrm, pt), birth, capMat);
    if (!r) continue;
    const va = volumeCentroid(r[0]).volume, vb = volumeCentroid(r[1]).volume;
    if (va < 1e-4 || vb < 1e-4) continue;
    parts.shift();
    parts.push({ f: r[0], vol: va }, { f: r[1], vol: vb });
  }
  return parts.map((p) => p.f);
}

// ---------------------------------------------------------------- geometry
export function facesToGeometry(faces) {
  let tri = 0;
  for (const f of faces) tri += f.v.length - 2;
  const pos = new Float32Array(tri * 9), nor = new Float32Array(tri * 9), tex = new Float32Array(tri * 9), onr = new Float32Array(tri * 9);
  const mat = new Float32Array(tri * 3), bir = new Float32Array(tri * 3);
  let o = 0, o1 = 0;
  for (const f of faces) {
    const v = f.v, t = f.t || f.v;
    const n = norm(faceNormal(v));
    const tn0 = faceNormal(t);
    const tn = len(tn0) > 1e-9 ? norm(tn0) : n;
    for (let i = 1; i < v.length - 1; i++) {
      for (const k of [0, i, i + 1]) {
        const p = v[k], q = t[k];
        pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2];
        nor[o] = n[0]; nor[o + 1] = n[1]; nor[o + 2] = n[2];
        onr[o] = tn[0]; onr[o + 1] = tn[1]; onr[o + 2] = tn[2];
        tex[o] = q[0]; tex[o + 1] = q[1]; tex[o + 2] = q[2];
        mat[o1] = f.m; bir[o1] = f.b ?? -1e4;
        o += 3; o1 += 1;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aObjN', new THREE.BufferAttribute(onr, 3));
  g.setAttribute('aTex', new THREE.BufferAttribute(tex, 3));
  g.setAttribute('aMat', new THREE.BufferAttribute(mat, 1));
  g.setAttribute('aBirth', new THREE.BufferAttribute(bir, 1));
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- builders
// All builders produce faces in the caller's (building) frame, with t = v (canonical).
function polyFaces(polys, mats) {
  const faces = polys.map((v, i) => ({ v: v.map(cp), t: v.map(cp), m: Array.isArray(mats) ? mats[i] : mats, b: -1e4 }));
  const pts = allPoints(faces);
  const c = scl(pts.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / pts.length);
  return orientFaces(faces, c);
}

// Axis-aligned box. mats: { side, top, bottom } or single id.
export function box(x0, y0, z0, x1, y1, z1, mats) {
  const m = typeof mats === 'number' ? { side: mats, top: mats, bottom: mats } : mats;
  const P = (x, y, z) => [x, y, z];
  return polyFaces([
    [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)],
    [P(x0, y1, z0), P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0)],
    [P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0)],
    [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)],
    [P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), P(x1, y0, z0)],
    [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)],
  ], [m.bottom, m.top, m.side, m.side, m.side, m.side]);
}

// Gable roof: ridge along Z. Base rectangle [x0,x1]x[z0,z1] at y0, ridge height h.
// skew moves the ridge sideways (asymmetric roof), tilt raises one end of the ridge.
export function gable(x0, z0, x1, z1, y0, h, roofMat, gableMat, skew = 0, tilt = 0) {
  const xm = (x0 + x1) / 2 + skew;
  const ya = y0 + h + tilt, yb = y0 + h - tilt;
  if (tilt) {
    // a sagging / tilted ridge makes the slopes non-planar: let the hull triangulate them
    const real = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [xm, ya, z0], [xm, yb, z1]];
    const canon = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [xm, y0 + h, z0], [xm, y0 + h, z1]];
    const faces = hullFromPoints(real, roofMat, canon);
    for (const f of faces) {
      const n = norm(faceNormal(f.t));
      if (Math.abs(n[2]) > 0.7) f.m = gableMat;
    }
    return faces;
  }
  return polyFaces([
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    [[x0, y0, z0], [x0, y0, z1], [xm, yb, z1], [xm, ya, z0]],
    [[x1, y0, z0], [xm, ya, z0], [xm, yb, z1], [x1, y0, z1]],
    [[x0, y0, z0], [xm, ya, z0], [x1, y0, z0]],
    [[x0, y0, z1], [x1, y0, z1], [xm, yb, z1]],
  ], [roofMat, roofMat, roofMat, gableMat, gableMat]);
}

// Pyramid / hip roof with apex above the centre, optionally pushed off-centre (crooked).
export function pyramid(x0, z0, x1, z1, y0, h, mat, ax = 0, az = 0) {
  const xm = (x0 + x1) / 2 + ax, zm = (z0 + z1) / 2 + az, y1 = y0 + h;
  const A = [xm, y1, zm];
  return polyFaces([
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    [[x0, y0, z0], [x1, y0, z0], A],
    [[x1, y0, z0], [x1, y0, z1], A],
    [[x1, y0, z1], [x0, y0, z1], A],
    [[x0, y0, z1], [x0, y0, z0], A],
  ], mat);
}

// Frustum / cylinder around the Y axis at (cx, cz); the top ring can be shifted (lean).
export function cylinder(cx, cz, r0, r1, y0, y1, seg, sideMat, capMat = sideMat, phase = 0, lx = 0, lz = 0) {
  const bot = [], top = [];
  for (let i = 0; i < seg; i++) {
    const a = phase + (i / seg) * Math.PI * 2;
    bot.push([cx + Math.cos(a) * r0, y0, cz + Math.sin(a) * r0]);
    top.push([cx + lx + Math.cos(a) * r1, y1, cz + lz + Math.sin(a) * r1]);
  }
  const polys = [bot, top.slice()], mats = [capMat, capMat];
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    polys.push([bot[i], bot[j], top[j], top[i]]);
    mats.push(sideMat);
  }
  return polyFaces(polys, mats);
}

export function cone(cx, cz, r, y0, h, seg, mat, capMat = mat, phase = 0, ax = 0, az = 0) {
  const bot = [], A = [cx + ax, y0 + h, cz + az];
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

// General convex hull of points; texPoints (same order) give the drawing coordinates.
export function hullFromPoints(points, mat, texPoints = null) {
  const ch = new ConvexHull().setFromPoints(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const key = (q) => `${q[0].toFixed(5)},${q[1].toFixed(5)},${q[2].toFixed(5)}`;
  const lut = new Map(points.map((p, i) => [key(p), texPoints ? texPoints[i] : p]));
  const faces = [];
  for (const f of ch.faces) {
    const v = [], t = [];
    let e = f.edge;
    do {
      const q = e.head().point;
      const pv = [q.x, q.y, q.z];
      v.push(pv); t.push(cp(lut.get(key(pv)) || pv));
      e = e.next;
    } while (e !== f.edge);
    faces.push({ v, t, m: mat, b: -1e4 });
  }
  const pts = allPoints(faces);
  const c = scl(pts.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / pts.length);
  return orientFaces(faces, c);
}

// Rigid transform of the canonical shape (rotation about Y then translation): moves v and t.
export function transformFaces(faces, rotY, tx, ty, tz) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const f3 = (p) => [tx + p[0] * c + p[2] * s, ty + p[1], tz - p[0] * s + p[2] * c];
  for (const f of faces) { f.v = f.v.map(f3); f.t = (f.t || f.v).map(f3); }
  return faces;
}

// Bend the real geometry only (the drawing follows): fn([x,y,z]) -> [x,y,z]. Use affine maps so
// faces stay planar and the hull stays convex.
export function deformFaces(faces, fn) {
  for (const f of faces) { if (!f.t) f.t = f.v.map(cp); f.v = f.v.map(fn); }
  const pts = allPoints(faces);
  const c = scl(pts.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / pts.length);
  return orientFaces(faces, c);
}

export const vec = { sub, add, scl, dot, cross, len, norm };
