// Procedural medieval city made only of convex, stackable, destructible pieces.
// Every structure is described in its own frame (origin + rotation about Y) so
// facade textures line up with its walls.
import { RNG, Noise2D, clamp, smoothstep } from './rng.js';
import { fbm3 } from './planet.js';
import {
  MAT, box, gable, pyramid, cylinder, cone, voussoir, hullFromPoints, orientFaces, allPoints, deformFaces,
} from './convex.js';

export const SIZES = { small: 78, medium: 112, large: 148 };
const BAY = 2.4, FLOOR = 3;

// ---------------------------------------------------------------- 2D helpers
function obb(cx, cz, ux, uz, hu, hv) { return { c: [cx, cz], u: [ux, uz], v: [-uz, ux], h: [hu, hv] }; }
function obbCorners(o) {
  const out = [];
  for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    out.push([o.c[0] + o.u[0] * o.h[0] * a + o.v[0] * o.h[1] * b, o.c[1] + o.u[1] * o.h[0] * a + o.v[1] * o.h[1] * b]);
  }
  return out;
}
function obbOverlap(A, B) {
  const axes = [A.u, A.v, B.u, B.v];
  const d = [B.c[0] - A.c[0], B.c[1] - A.c[1]];
  for (const ax of axes) {
    const ra = Math.abs(A.u[0] * ax[0] + A.u[1] * ax[1]) * A.h[0] + Math.abs(A.v[0] * ax[0] + A.v[1] * ax[1]) * A.h[1];
    const rb = Math.abs(B.u[0] * ax[0] + B.u[1] * ax[1]) * B.h[0] + Math.abs(B.v[0] * ax[0] + B.v[1] * ax[1]) * B.h[1];
    if (Math.abs(d[0] * ax[0] + d[1] * ax[1]) > ra + rb) return false;
  }
  return true;
}
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

class Grid {
  constructor(cell = 12) { this.cell = cell; this.m = new Map(); }
  keys(x0, z0, x1, z1) {
    const c = this.cell, out = [];
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++)
      for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) out.push(i + ',' + j);
    return out;
  }
  insert(item, x0, z0, x1, z1) {
    for (const k of this.keys(x0, z0, x1, z1)) { if (!this.m.has(k)) this.m.set(k, []); this.m.get(k).push(item); }
  }
  query(x0, z0, x1, z1) {
    const s = new Set();
    for (const k of this.keys(x0, z0, x1, z1)) for (const it of this.m.get(k) || []) s.add(it);
    return s;
  }
}

function swapXZ(faces) {
  for (const f of faces) { f.v = f.v.map((p) => [p[2], p[1], p[0]]); f.t = (f.t || f.v).map((p) => [p[2], p[1], p[0]]); }
  const pts = allPoints(faces);
  const c = pts.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]).map((x) => x / pts.length);
  return orientFaces(faces, c);
}

// ---------------------------------------------------------------- generator
export function generateCity(seed, sizeName = 'medium') {
  const rng = new RNG(seed);
  const noise = new Noise2D((seed * 2654435761) >>> 0);
  const R = SIZES[sizeName] ?? SIZES.medium;
  const plazaR = 21 + rng.range(0, 5);
  const streets = [];
  const occ = new Grid(12);
  const segGrid = new Grid(12);
  const buildings = [];
  let streetSegs = [];

  // the planet: the flat map wraps onto a sphere whose surface is at least the old square map
  const Rp = Math.max(240, (R + 260) * 0.68);
  const antipode = Math.PI * Rp;
  const dirOf = (x, z) => {
    const d = Math.hypot(x, z), a = d / Rp, s = d > 1e-9 ? Math.sin(a) / d : 0;
    return [x * s, Math.cos(a), z * s];
  };
  const fromDir = (n) => {
    const a = Math.acos(Math.max(-1, Math.min(1, n[1]))), l = Math.hypot(n[0], n[2]) || 1e-9;
    return [(n[0] / l) * a * Rp, (n[2] / l) * a * Rp];
  };
  const randDir = () => { const u = rng.range(-1, 1), a = rng.range(0, Math.PI * 2), s = Math.sqrt(1 - u * u); return [Math.cos(a) * s, u, Math.sin(a) * s]; };
  const cityH = (x, z) => {
    const r = Math.hypot(x, z);
    const t = smoothstep(R + 22, R + 115, r);
    if (t <= 0) return 0;
    const n = noise.fbm(x / 95, z / 95, 4) * 0.5 + 0.5;
    const ridge = 1 - Math.abs(noise.fbm(x / 210 + 9, z / 210 - 3, 3));
    return t * (n * 30 + ridge * 18 + 2);
  };
  // far side: hills from 3D noise on the sphere (no seam at the antipode)
  const farH = (n) => {
    const k = 3.2, o = (seed % 97) * 0.37;
    const base = fbm3(n[0] * k + o, n[1] * k, n[2] * k - o, 4) * 0.5 + 0.5;
    const ridge = 1 - Math.abs(fbm3(n[0] * 1.7 - o, n[1] * 1.7 + 3, n[2] * 1.7, 3));
    return base * 26 + ridge * ridge * 20 + 2;
  };
  const farA = R + 190, farB = R + 300;
  const heightAt = (x, z) => {
    const d = Math.hypot(x, z);
    const b = smoothstep(farA, farB, d);
    let h = b < 1 ? cityH(x, z) * (1 - b) : 0;
    if (b > 0) h += farH(dirOf(x, z)) * b;
    return h;
  };

  const occupy = (o) => {
    const cs = obbCorners(o);
    const xs = cs.map((c) => c[0]), zs = cs.map((c) => c[1]);
    occ.insert(o, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
  };
  const overlaps = (o) => {
    const cs = obbCorners(o);
    const xs = cs.map((c) => c[0]), zs = cs.map((c) => c[1]);
    for (const b of occ.query(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs))) if (obbOverlap(o, b)) return true;
    return false;
  };
  const indexStreets = () => {
    segGrid.m.clear();
    streetSegs = [];
    for (const s of streets) {
      const n = s.pts.length, last = s.closed ? n : n - 1;
      for (let i = 0; i < last; i++) {
        const a = s.pts[i], b = s.pts[(i + 1) % n];
        const seg = { a, b, w: s.w };
        streetSegs.push(seg);
        const pad = s.w;
        segGrid.insert(seg, Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.max(a[0], b[0]) + pad, Math.max(a[1], b[1]) + pad);
      }
    }
  };
  const streetClear = (x, z, margin) => {
    for (const s of segGrid.query(x - 1, z - 1, x + 1, z + 1)) {
      if (segDist(x, z, s.a[0], s.a[1], s.b[0], s.b[1]) < s.w / 2 + margin) return false;
    }
    return true;
  };
  const obbStreetClear = (o, margin) => {
    const cs = obbCorners(o);
    const pts = [...cs, o.c];
    for (let i = 0; i < 4; i++) pts.push([(cs[i][0] + cs[(i + 1) % 4][0]) / 2, (cs[i][1] + cs[(i + 1) % 4][1]) / 2]);
    return pts.every((p) => streetClear(p[0], p[1], margin));
  };
  // frame helper: from a front direction ez(x,z) to rotation and the local x axis
  const frameOf = (ezx, ezz) => { const rot = Math.atan2(ezx, ezz); return { rot, ex: [Math.cos(rot), -Math.sin(rot)], ez: [Math.sin(rot), Math.cos(rot)] }; };
  const addB = (b) => { b.seed = rng.next(); buildings.push(b); return b; };

  // ---------------- streets
  const nRad = rng.int(5, 7);
  const a0 = rng.range(0, Math.PI * 2);
  const radAngles = [];
  for (let i = 0; i < nRad; i++) {
    const a = a0 + (i / nRad) * Math.PI * 2 + rng.range(-0.16, 0.16);
    const pts = [];
    for (let r = plazaR - 3; r <= R + 240; r += 8) {
      const wob = noise.at(i * 7.13 + 1.1, r * 0.018) * 0.28 * Math.min(1, r / R);
      const aa = a + wob;
      pts.push([Math.cos(aa) * r, Math.sin(aa) * r]);
    }
    streets.push({ pts, w: 7, kind: 'radial', i });
    // the angle where the street crosses the wall
    const near = pts.reduce((best, p) => (Math.abs(Math.hypot(p[0], p[1]) - R) < Math.abs(Math.hypot(best[0], best[1]) - R) ? p : best));
    radAngles.push(Math.atan2(near[1], near[0]));
  }
  const ringRadii = sizeName === 'small' ? [R * 0.55] : [R * 0.43, R * 0.72];
  ringRadii.forEach((rr, k) => {
    const pts = [];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const r = rr + noise.at(Math.cos(a) * 2 + k * 5, Math.sin(a) * 2) * 7;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    streets.push({ pts, w: 5.5, closed: true, kind: 'ring' });
  });
  { // lane along the inside of the wall
    const pts = [];
    for (let i = 0; i < 96; i++) { const a = (i / 96) * Math.PI * 2; pts.push([Math.cos(a) * (R - 6.5), Math.sin(a) * (R - 6.5)]); }
    streets.push({ pts, w: 4.5, closed: true, kind: 'lane' });
  }

  // ---------------- cathedral (faces the plaza)
  let gapBest = 0, cathA = 0;
  const sortedA = radAngles.map((a) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)).sort((a, b) => a - b);
  for (let i = 0; i < sortedA.length; i++) {
    const a = sortedA[i], b = i + 1 < sortedA.length ? sortedA[i + 1] : sortedA[0] + Math.PI * 2;
    if (b - a > gapBest) { gapBest = b - a; cathA = (a + b) / 2; }
  }
  const cathDir = [Math.cos(cathA), Math.sin(cathA)];
  {
    const f = frameOf(cathDir[0], cathDir[1]);
    const ox = cathDir[0] * (plazaR + 2.5), oz = cathDir[1] * (plazaR + 2.5);
    const o = obb(ox + f.ez[0] * 20, oz + f.ez[1] * 20, f.ex[0], f.ex[1], 12.5, 24);
    // carve streets that would cross the cathedral
    for (let si = streets.length - 1; si >= 0; si--) {
      const s = streets[si];
      const inside = (p) => {
        const dx = p[0] - o.c[0], dz = p[1] - o.c[1];
        return Math.abs(dx * o.u[0] + dz * o.u[1]) < o.h[0] + 5 && Math.abs(dx * o.v[0] + dz * o.v[1]) < o.h[1] + 5;
      };
      if (!s.pts.some(inside)) continue;
      streets.splice(si, 1);
      let run = [];
      const n = s.pts.length;
      let start = 0;
      if (s.closed) { start = s.pts.findIndex(inside); }
      for (let k = 0; k <= n; k++) {
        const p = s.pts[(start + k) % n];
        if (k === n && !s.closed) break;
        if (inside(p)) { if (run.length > 2) streets.push({ pts: run, w: s.w, kind: s.kind }); run = []; } else run.push(p);
      }
      if (run.length > 2) streets.push({ pts: run, w: s.w, kind: s.kind });
    }
    occupy(o);
    addB({ kind: 'cathedral', x: ox, y: 0, z: oz, rot: f.rot, parts: cathedral(rng), sound: 'stone' });
  }
  indexStreets();

  // ---------------- city wall with towers and gates
  const gateHalf = 0.075 * (112 / R);
  const towerSpacing = 30;
  const wallR = R;
  const towerAngles = [];
  const gates = radAngles.map((a) => a);
  // towers evenly, skipping gate zones
  const nT = Math.round((Math.PI * 2 * wallR) / towerSpacing);
  for (let i = 0; i < nT; i++) {
    const a = (i / nT) * Math.PI * 2;
    if (gates.some((g) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < gateHalf * 3.3)) continue;
    towerAngles.push(a);
  }
  for (const g of gates) { towerAngles.push(g - gateHalf * 1.25); towerAngles.push(g + gateHalf * 1.25); }
  towerAngles.sort((a, b) => a - b);
  const towerR = 4.2;
  const isGateTower = (a) => gates.some((g) => Math.abs(Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) - gateHalf * 1.25) < 1e-6);
  for (let i = 0; i < towerAngles.length; i++) {
    const a = towerAngles[i], b = towerAngles[(i + 1) % towerAngles.length] + (i + 1 === towerAngles.length ? Math.PI * 2 : 0);
    const P = [Math.cos(a) * wallR, Math.sin(a) * wallR];
    if (!isGateTower(a) || true) {
      addB({ kind: 'tower', x: P[0], y: 0, z: P[1], rot: rng.range(0, 6.28), parts: roundTower(rng, towerR, isGateTower(a) ? 16 : 13), sound: 'stone' });
      occupy(obb(P[0], P[1], 1, 0, towerR + 0.5, towerR + 0.5));
    }
    // is (a,b) a gate gap?
    const mid = (a + b) / 2;
    const isGate = gates.some((g) => Math.abs(Math.atan2(Math.sin(mid - g), Math.cos(mid - g))) < gateHalf * 1.3);
    const Q = [Math.cos(b) * wallR, Math.sin(b) * wallR];
    const dx = Q[0] - P[0], dz = Q[1] - P[1], L = Math.hypot(dx, dz);
    const ux = dx / L, uz = dz / L;
    const rot = Math.atan2(-uz, ux); // local x along the wall
    const outward = [Math.cos(mid), Math.sin(mid)];
    const lz = [Math.sin(rot), Math.cos(rot)];
    const outSign = lz[0] * outward[0] + lz[1] * outward[1] > 0 ? 1 : -1;
    if (isGate) {
      addB({ kind: 'gate', x: (P[0] + Q[0]) / 2, y: 0, z: (P[1] + Q[1]) / 2, rot, parts: gatehouse(L - towerR * 2 - 0.2), sound: 'stone' });
      continue;
    }
    const s0 = towerR + 0.05, s1 = L - towerR - 0.05;
    if (s1 - s0 < 1.5) continue;
    addB({ kind: 'wall', x: P[0], y: 0, z: P[1], rot, parts: wallSegment(rng, s0, s1, outSign), sound: 'stone' });
    occupy(obb((P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2, ux, uz, L / 2, 1.6));
  }

  // ---------------- aqueduct (a chord of arches across the city)
  let aqueduct = null;
  if (sizeName !== 'small' || rng.chance(0.5)) {
    const phi = cathA + Math.PI + rng.range(-0.7, 0.7);
    const dist = R * rng.range(0.3, 0.5);
    const c = [Math.cos(phi) * dist, Math.sin(phi) * dist];
    const dir = [-Math.sin(phi), Math.cos(phi)];
    const half = Math.sqrt(Math.max(10, (R - 16) ** 2 - dist * dist));
    const span = 12;
    const n = Math.floor((half * 2) / span);
    const start = [c[0] - dir[0] * (n * span) / 2, c[1] - dir[1] * (n * span) / 2];
    const rot = Math.atan2(-dir[1], dir[0]);
    aqueduct = { start, dir, len: n * span, phi };
    addB({ kind: 'aqueduct', x: start[0], y: 0, z: start[1], rot, parts: aqueductParts(n, span), sound: 'stone' });
    for (let k = 0; k <= n; k++) {
      const px = start[0] + dir[0] * k * span, pz = start[1] + dir[1] * k * span;
      occupy(obb(px, pz, dir[0], dir[1], 1.4, 1.4));
    }
  }
  const underAqueduct = (o) => {
    if (!aqueduct) return false;
    const dx = o.c[0] - aqueduct.start[0], dz = o.c[1] - aqueduct.start[1];
    const along = dx * aqueduct.dir[0] + dz * aqueduct.dir[1];
    const across = Math.abs(-dx * aqueduct.dir[1] + dz * aqueduct.dir[0]);
    return along > -8 && along < aqueduct.len + 8 && across < Math.max(o.h[0], o.h[1]) + 2.5;
  };

  // ---------------- plaza props
  addB({ kind: 'well', x: 0, y: 0, z: 0, rot: rng.range(0, 6), parts: well(), sound: 'stone' });
  occupy(obb(0, 0, 1, 0, 2.2, 2.2));
  for (let i = 0; i < 6; i++) {
    const a = cathA + Math.PI + (i - 2.5) * 0.45 + rng.range(-0.1, 0.1);
    const r = plazaR * rng.range(0.5, 0.75);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const o = obb(x, z, 1, 0, 2.4, 2.4);
    if (overlaps(o)) continue;
    occupy(o);
    addB({ kind: 'props', x, y: 0, z, rot: rng.range(0, 6.28), parts: props(rng), sound: 'wood' });
  }

  // ---------------- landmark buildings inside the walls (placed before the houses fill the blocks)
  const spotInside = (half, tries = 400) => {
    for (let i = 0; i < tries; i++) {
      const a = rng.range(0, 6.28), r = rng.range(plazaR + 10, R - 18);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const o = obb(x, z, 1, 0, half, half);
      if (overlaps(o) || !obbStreetClear(o, 0.3) || underAqueduct(o)) continue;
      return { x, z, y: 0, o };
    }
    return null;
  };
  // bell towers and a market arcade inside the walls
  for (let i = 0; i < (sizeName === 'small' ? 1 : sizeName === 'large' ? 3 : 2); i++) {
    const sp = spotInside(4); if (!sp) continue;
    occupy(sp.o); addB({ kind: 'campanile', x: sp.x, y: 0, z: sp.z, rot: rng.range(0, 6.28), parts: campanile(rng), sound: 'stone' });
  }
  for (let i = 0; i < 3 && buildings.filter((b) => b.kind === 'citytower').length < 6; i++) {
    const sp = spotInside(4.6); if (!sp) continue;
    occupy(sp.o); addB({ kind: 'citytower', x: sp.x, y: 0, z: sp.z, rot: rng.range(0, 6), parts: roundTower(rng, 3.6, rng.range(15, 26)), sound: 'stone' });
  }
  { const sp = spotInside(7); if (sp) { occupy(sp.o); addB({ kind: 'arcade', x: sp.x, y: 0, z: sp.z, rot: rng.range(0, 6.28), parts: arcade(rng), sound: 'stone' }); } }
  // ---------------- houses along streets
  for (const s of streets) {
    if (s.kind === 'lane' && rng.chance(0.5)) continue;
    const pts = s.pts;
    const n = pts.length;
    const segs = s.closed ? n : n - 1;
    const cum = [0];
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const total = cum[segs];
    const at = (t) => {
      let i = 0;
      while (i < segs - 1 && cum[i + 1] < t) i++;
      const a = pts[i], b = pts[(i + 1) % n];
      const L = cum[i + 1] - cum[i] || 1;
      const u = (t - cum[i]) / L;
      return { p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], d: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] };
    };
    for (const side of [-1, 1]) {
      for (let row = 0; row < 2; row++) {
        let t = 1.5;
        while (t < total - 3) {
          const r0 = Math.hypot(at(t).p[0], at(t).p[1]);
          const centrality = 1 - clamp(r0 / R, 0, 1);
          const nb = rng.chance(0.25) ? 3 : 2 + (rng.chance(0.15) ? 1 : 0);
          const nd = rng.int(2, centrality > 0.4 ? 4 : 3);
          const W = nb * BAY, D = nd * BAY;
          const { p, d } = at(t + W / 2);
          const nx = -d[1] * side, nz = d[0] * side;
          const off = s.w / 2 + 0.7 + row * (12.5 + rng.range(0, 1.5)) + rng.range(0, 0.4);
          const fc = [p[0] + nx * off, p[1] + nz * off];
          const fr = frameOf(-nx, -nz);
          const style = pickStyle(rng, centrality);
          const jet = style.jetty;
          const o = obb(fc[0] - fr.ez[0] * (D / 2), fc[1] - fr.ez[1] * (D / 2), fr.ex[0], fr.ex[1], W / 2 + 0.04, D / 2 + jet * (style.floors - 1) + 0.4);
          const rr = obbCorners(o).map((c) => Math.hypot(c[0], c[1]));
          const ok = Math.max(...rr) < R - 9.5 && Math.min(...rr) > plazaR + 0.5 && obbStreetClear(o, 0.25) && !overlaps(o);
          if (ok) {
            if (underAqueduct(o)) { style.floors = Math.min(style.floors, 2); style.lowRoof = true; }
            occupy(o);
            const x = fc[0] - fr.ex[0] * (W / 2) - fr.ez[0] * D, z = fc[1] - fr.ex[1] * (W / 2) - fr.ez[1] * D;
            addB({ kind: 'house', x, y: 0, z, rot: fr.rot, parts: house(rng, W, D, style), sound: style.stone ? 'stone' : 'wood', centrality });
            t += W + 0.06;
          } else t += 1.3;
        }
      }
    }
  }

  // a few free-standing city towers in open spots
  for (let i = 0; i < 40 && buildings.filter((b) => b.kind === 'citytower').length < 3; i++) {
    const a = rng.range(0, 6.28), r = rng.range(plazaR + 12, R - 20);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const o = obb(x, z, 1, 0, 4.6, 4.6);
    if (overlaps(o) || !obbStreetClear(o, 0.3) || underAqueduct(o)) continue;
    occupy(o);
    addB({ kind: 'citytower', x, y: 0, z, rot: rng.range(0, 6), parts: roundTower(rng, 3.8, rng.range(16, 24)), sound: 'stone' });
  }

  // ---------------- more structures
  const flatEnough = (x, z, half) => {
    const hs = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, b]) => heightAt(x + a * half, z + b * half));
    return Math.max(...hs) - Math.min(...hs) < half * 0.35 + 1.2;
  };
  const spotOutside = (rMin, rMax, half, high = false, tries = 60) => {
    let best = null;
    for (let i = 0; i < tries; i++) {
      const a = rng.range(0, 6.28), r = rng.range(rMin, rMax);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const o = obb(x, z, 1, 0, half, half);
      if (overlaps(o) || !obbStreetClear(o, 1.0) || !flatEnough(x, z, half)) continue;
      const h = heightAt(x, z);
      if (!high) return { x, z, y: h, o };
      if (!best || h > best.y) best = { x, z, y: h, o };
    }
    return best;
  };
  // countryside: windmills, farms, watchtowers, a hill castle, standing stones
  for (let i = 0; i < (sizeName === 'small' ? 3 : 5); i++) {
    const sp = spotOutside(R + 30, R + 170, 4); if (!sp) continue;
    occupy(sp.o); addB({ kind: 'windmill', x: sp.x, y: sp.y - 0.3, z: sp.z, rot: rng.range(0, 6.28), parts: windmill(rng), sound: 'wood' });
  }
  for (let i = 0; i < (sizeName === 'small' ? 4 : 8); i++) {
    const sp = spotOutside(R + 25, R + 200, 11); if (!sp) continue;
    occupy(sp.o);
    const rot = rng.range(0, 6.28), c = Math.cos(rot), sn = Math.sin(rot);
    const at = (lx, lz) => [sp.x + lx * c + lz * sn, sp.z - lx * sn + lz * c];
    const [hx, hz] = at(-7, -3);
    addB({ kind: 'house', x: hx, y: heightAt(hx, hz) - 0.3, z: hz, rot, parts: house(rng, 2 * BAY, 3 * BAY, { kind: 'timber', floors: rng.int(1, 2), jetty: 0.3, stone: false, roof: 'gable', ridgeAlongZ: true }), sound: 'wood' });
    const [bx, bz] = at(1, -4);
    addB({ kind: 'barn', x: bx, y: heightAt(bx, bz) - 0.3, z: bz, rot, parts: barn(rng), sound: 'wood' });
    for (let k = 0; k < rng.int(2, 4); k++) {
      const [sx, sz] = at(rng.range(-8, 8), rng.range(5, 9));
      addB({ kind: 'props', x: sx, y: heightAt(sx, sz) - 0.2, z: sz, rot: 0, parts: haystack(rng), sound: 'wood' });
    }
  }
  for (let i = 0; i < (sizeName === 'small' ? 2 : 4); i++) {
    const sp = spotOutside(R + 50, R + 210, 3.5, true, 30); if (!sp) continue;
    occupy(sp.o); addB({ kind: 'watchtower', x: sp.x, y: sp.y - 0.4, z: sp.z, rot: rng.range(0, 6.28), parts: watchtower(rng), sound: 'stone' });
  }
  {
    const sp = spotOutside(R + 110, R + 210, 20, true, 80);
    if (sp) {
      occupy(sp.o);
      const T = 14;
      const corners = [[-T, -T], [T, -T], [T, T], [-T, T]];
      corners.forEach(([cx, cz]) => {
        const x = sp.x + cx, z = sp.z + cz;
        addB({ kind: 'tower', x, y: heightAt(x, z) - 0.5, z, rot: rng.range(0, 6.28), parts: roundTower(rng, 3.2, rng.range(13, 17)), sound: 'stone' });
      });
      for (let k = 0; k < 4; k++) {
        const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4];
        const x = sp.x + ax, z = sp.z + az;
        const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
        const rot = Math.atan2(-dz / L, dx / L);
        const mid = [(ax + bx) / 2, (az + bz) / 2];
        const lz = [Math.sin(rot), Math.cos(rot)];
        const out = lz[0] * mid[0] + lz[1] * mid[1] > 0 ? 1 : -1;
        addB({ kind: 'wall', x, y: heightAt(sp.x + mid[0], sp.z + mid[1]) - 0.6, z, rot, parts: wallSegment(rng, 3.25, L - 3.25, out), sound: 'stone' });
      }
      addB({ kind: 'keep', x: sp.x, y: heightAt(sp.x, sp.z) - 0.5, z: sp.z, rot: rng.range(0, 6.28), parts: keep(rng), sound: 'stone' });
    }
  }
  for (let i = 0; i < 2; i++) {
    const sp = spotOutside(R + 40, R + 200, 11); if (!sp) continue;
    occupy(sp.o); addB({ kind: 'stones', x: sp.x, y: sp.y - 0.5, z: sp.z, rot: rng.range(0, 6.28), parts: stoneCircle(rng), sound: 'stone' });
  }

  // ---------------- countryside: trees and rocks
  const outerMax = R + 230;
  for (let i = 0; i < 900; i++) {
    const a = rng.range(0, 6.28), r = Math.sqrt(rng.range((R + 14) ** 2, outerMax ** 2));
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const dens = noise.fbm(x / 60 + 3, z / 60 - 7, 3);
    if (dens < 0.02 && rng.chance(0.85)) continue;
    if (!streetClear(x, z, 2.5)) continue;
    const o = obb(x, z, 1, 0, 2.6, 2.6);
    if (overlaps(o)) continue;
    occupy(o);
    const y = heightAt(x, z) - 0.15;
    if (rng.chance(0.82)) addB({ kind: 'tree', x, y, z, rot: rng.range(0, 6.28), parts: tree(rng), sound: 'wood' });
    else addB({ kind: 'rock', x, y: y - 0.3, z, rot: rng.range(0, 6.28), parts: [rock(rng)], sound: 'stone' });
  }
  // a few trees in yards
  for (let i = 0; i < 160; i++) {
    const a = rng.range(0, 6.28), r = rng.range(plazaR + 6, R - 12);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const o = obb(x, z, 1, 0, 2.2, 2.2);
    if (overlaps(o) || !obbStreetClear(o, 0.3)) continue;
    occupy(o);
    addB({ kind: 'tree', x, y: 0, z, rot: rng.range(0, 6.28), parts: tree(rng, 0.8), sound: 'wood' });
  }

  // ---------------- clouds: puffy, cuttable, floating
  const nClouds = sizeName === 'small' ? 40 : sizeName === 'large' ? 75 : 56;
  for (let i = 0; i < nClouds; i++) {
    const [x, z] = fromDir(randDir());
    addB({ kind: 'cloud', x, y: rng.range(62, 105) + Math.max(0, heightAt(x, z) * 0.6), z, rot: rng.range(0, 6.28), parts: cloud(rng), sound: 'cloud' });
  }

  // ---------------- the far side of the world: forests, boulders, a few ruins, and a stone ring at the antipode
  const farTrees = sizeName === 'small' ? 900 : sizeName === 'large' ? 1500 : 1200;
  const cosMin = Math.cos((R + 230) / Rp);
  for (let i = 0; i < farTrees; i++) {
    const n = randDir();
    if (n[1] > cosMin) continue;
    const [x, z] = fromDir(n);
    if (Math.hypot(x, z) > antipode - 22) continue;
    const dens = fbm3(n[0] * 6 + 1, n[1] * 6, n[2] * 6 - 2, 3);
    if (dens < -0.05 && rng.chance(0.8)) continue;
    const o = obb(x, z, 1, 0, 2.6, 2.6);
    if (overlaps(o)) continue;
    occupy(o);
    const y = heightAt(x, z) - 0.15;
    if (rng.chance(0.78)) addB({ kind: 'tree', x, y, z, rot: rng.range(0, 6.28), parts: tree(rng, rng.range(0.9, 1.5)), sound: 'wood' });
    else addB({ kind: 'rock', x, y: y - 0.3, z, rot: rng.range(0, 6.28), parts: [rock(rng)], sound: 'stone' });
  }
  for (let i = 0; i < 5; i++) {
    const n = randDir();
    if (n[1] > Math.cos((R + 260) / Rp)) continue;
    const [x, z] = fromDir(n);
    if (Math.hypot(x, z) > antipode - 40) continue;
    const o = obb(x, z, 1, 0, 8, 8);
    if (overlaps(o)) continue;
    occupy(o);
    const kinds = [() => watchtower(rng), () => stoneCircle(rng), () => roundTower(rng, 3.4, rng.range(12, 18))];
    const k = rng.int(0, kinds.length - 1);
    addB({ kind: ['watchtower', 'stones', 'tower'][k], x, y: heightAt(x, z) - 0.6, z, rot: rng.range(0, 6.28), parts: kinds[k](), sound: 'stone' });
  }
  {
    const x = antipode - 0.5, z = 0.01;
    addB({ kind: 'stones', x, y: heightAt(x, z) - 0.5, z, rot: 0, parts: stoneCircle(rng, 1.8), sound: 'stone' });
  }

  const spawnDist = plazaR - 5;
  const spawn = { x: -cathDir[0] * spawnDist, y: 0, z: -cathDir[1] * spawnDist, yaw: Math.atan2(-cathDir[0], -cathDir[1]) };
  return { buildings, streets, R, plazaR, heightAt, spawn, cathDir, extent: R + 260, Rp };
}

// ---------------------------------------------------------------- styles & parts
function pickStyle(rng, centrality) {
  const r = rng.next();
  const floorsBase = centrality > 0.55 ? 3 : centrality > 0.25 ? 2 : 1;
  if (r < 0.12) return { kind: 'towerhouse', floors: floorsBase + rng.int(2, 3), jetty: 0, stone: true, roof: 'pyramid' };
  if (r < 0.38) return { kind: 'stone', floors: floorsBase + rng.int(0, 1), jetty: 0, stone: true, roof: rng.chance(0.75) ? 'gable' : 'hip' };
  return {
    kind: 'timber', floors: floorsBase + rng.int(0, 2), jetty: rng.chance(0.65) ? rng.pick([0.3, 0.4, 0.5]) : 0, stone: false,
    roof: 'gable', ridgeAlongZ: rng.chance(0.6),
  };
}

// affine "bend" helpers: shear grows with height, a small twist per storey; faces stay planar
const shearRot = (sx, sz, y0, ox, oz, rot, cx, cz) => (p) => {
  let x = p[0] + ox + sx * (p[1] - y0), z = p[2] + oz + sz * (p[1] - y0);
  if (rot) {
    const c = Math.cos(rot), sn = Math.sin(rot), dx = x - cx, dz = z - cz;
    x = cx + dx * c + dz * sn; z = cz - dx * sn + dz * c;
  }
  return [x, p[1], z];
};

function house(rng, W, D, st) {
  const parts = [];
  const fl = Math.max(1, st.floors);
  const crooked = rng.chance(0.3) ? 1.9 : 1;
  const lean = { x: rng.range(-0.012, 0.012), z: rng.range(-0.045, 0.06) * crooked };
  const bend = rng.range(0.25, 0.6);
  let ox = 0, oz = 0, rot = 0;
  const step = (f) => {
    rot += rng.range(-0.022, 0.022) * crooked;
    const k = 1 + f * bend;
    return { sx: lean.x * k, sz: lean.z * k };
  };
  for (let f = 0; f < fl; f++) {
    const j = st.jetty * f;
    const side = f === 0 ? MAT.BASE : st.stone ? MAT.STONE : MAT.PLASTER;
    const part = box(0, f * FLOOR, -j, W, (f + 1) * FLOOR, D + j, { side, top: MAT.WOOD, bottom: MAT.WOOD });
    const { sx, sz } = step(f);
    deformFaces(part, shearRot(sx, sz, f * FLOOR, ox, oz, rot, W / 2 + ox, D / 2 + oz));
    parts.push(part);
    ox += sx * FLOOR; oz += sz * FLOOR;
  }
  const top = fl * FLOOR, jt = st.jetty * (fl - 1);
  const z0 = -jt, z1 = D + jt;
  let roof;
  if (st.roof === 'pyramid') {
    roof = pyramid(0, z0, W, z1, top, st.lowRoof ? 3 : rng.range(5, 8.5), MAT.ROOF, rng.range(-0.5, 0.5), rng.range(-0.5, 0.5));
  } else if (st.roof === 'hip') {
    roof = pyramid(0, z0, W, z1, top, st.lowRoof ? 2.5 : rng.range(3, 4.8), MAT.ROOF, rng.range(-0.4, 0.4), rng.range(-0.6, 0.6));
  } else {
    const pitch = st.lowRoof ? 0.8 : rng.range(1.1, 1.8);
    const gMat = st.stone ? MAT.STONE : MAT.PLASTER;
    const skew = rng.range(-0.35, 0.35), tilt = rng.range(-0.35, 0.35) * crooked;
    if (st.ridgeAlongZ === false) {
      // ridge parallel to the street: build along Z in swapped space then swap back
      roof = swapXZ(gable(z0 - 0.35, 0, z1 + 0.35, W, top, ((z1 - z0) / 2 + 0.35) * pitch * 0.75, MAT.ROOF, gMat, skew, tilt));
    } else {
      roof = gable(0, z0 - 0.35, W, z1 + 0.35, top, (W / 2) * pitch, MAT.ROOF, gMat, skew, tilt);
    }
  }
  const { sx, sz } = step(fl);
  deformFaces(roof, shearRot(sx, sz, top, ox, oz, rot, W / 2 + ox, D / 2 + oz));
  parts.push(roof);
  return parts;
}

// a tower that leans and bends a little more with every level, tapering as it rises
function roundTower(rng, r, h) {
  const parts = [];
  const seg = 14;
  const levels = Math.max(2, Math.round(h / 6.5));
  const lh = h / levels;
  const a0 = rng.range(0, Math.PI * 2), lean = rng.range(0.0, 0.035), bendA = rng.range(0.004, 0.018);
  const dir = [Math.cos(a0), Math.sin(a0)];
  let ox = 0, oz = 0;
  const taper = rng.range(0.0, 0.035);
  const rad = (i) => r * (1 - taper * i);
  const put = (part, i, y0) => {
    const sl = lean + bendA * i;
    deformFaces(part, shearRot(dir[0] * sl, dir[1] * sl, y0, ox, oz, 0, 0, 0));
    parts.push(part);
    return sl;
  };
  for (let i = 0; i < levels; i++) {
    const sl = put(cylinder(0, 0, rad(i), rad(i + 1), i * lh, (i + 1) * lh, seg, i === 0 ? MAT.WALL : MAT.STONE, MAT.WOOD), i, i * lh);
    ox += dir[0] * sl * lh; oz += dir[1] * sl * lh;
  }
  const rt = rad(levels);
  const sl = put(cylinder(0, 0, rt + 0.55, rt + 0.65, h, h + 1.6, seg, MAT.WALL, MAT.WOOD), levels, h);
  ox += dir[0] * sl * 1.6; oz += dir[1] * sl * 1.6;
  if (rng.chance(0.7)) {
    const crook = rng.range(0.3, 1.6);
    put(cone(0, 0, rt + 1.1, h + 1.6, rng.range(6, 11), seg, MAT.ROOF, MAT.WOOD, 0, dir[0] * crook + rng.range(-0.4, 0.4), dir[1] * crook + rng.range(-0.4, 0.4)), levels + 1, h + 1.6);
  } else {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const cx = Math.cos(a) * (rt + 0.15), cz = Math.sin(a) * (rt + 0.15);
      const mh = rng.range(0.9, 1.4);
      put(box(cx - 0.45, h + 1.6, cz - 0.45, cx + 0.45, h + 1.6 + mh, cz + 0.45, MAT.WALL), levels + 1, h + 1.6);
    }
  }
  return parts;
}

function wallSegment(rng, s0, s1, outSign) {
  const parts = [];
  const H = rng.range(7.6, 9.6), T = 1.25;
  const L = s1 - s0;
  const lean = outSign * rng.range(0.0, 0.05);
  const n = Math.max(1, Math.ceil(L / 11));
  const sh = (part) => { deformFaces(part, shearRot(0, lean, 0, 0, 0, 0, 0, 0)); parts.push(part); };
  for (let i = 0; i < n; i++) {
    const a = s0 + (L * i) / n + (i ? 0.02 : 0), b = s0 + (L * (i + 1)) / n;
    sh(box(a, 0, -T, b, H * 0.55, T, MAT.WALL));
    sh(box(a, H * 0.55, -T, b, H, T, MAT.WALL));
  }
  const z0 = outSign > 0 ? T - 0.65 : -T, z1 = outSign > 0 ? T : -T + 0.65;
  for (let x = s0 + 0.6; x < s1 - 1.0; x += rng.range(1.9, 2.4)) {
    if (rng.chance(0.08)) continue; // a broken merlon
    sh(box(x, H, z0, x + rng.range(0.8, 1.15), H + rng.range(1.0, 1.5), z1, MAT.WALL));
  }
  return parts;
}

function gatehouse(gap) {
  const parts = [];
  const half = Math.max(3, gap / 2);
  const ri = 3.1, ro = 4.1, spring = 7.5, tw = Math.max(3.4, half - ri);
  // two piers
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? ri : -ri - tw, x1 = s > 0 ? ri + tw : -ri;
    parts.push(box(x0, 0, -2.6, x1, spring, 2.6, MAT.WALL));
    const ux0 = s > 0 ? ro + 0.05 : -ri - tw, ux1 = s > 0 ? ri + tw : -ro - 0.05;
    parts.push(box(ux0, spring, -2.6, ux1, spring + 6, 2.6, MAT.STONE));
    // gap filler on the pier top between the arch foot and the upper block
  }
  const n = 7;
  for (let k = 0; k < n; k++) parts.push(voussoir(0, spring, ri, ro - 0.02, (k / n) * Math.PI, ((k + 1) / n) * Math.PI - 0.002, -2.2, 2.2, MAT.WALL));
  parts.push(box(-ri - tw, spring + 6, -2.6, ri + tw, spring + 7, 2.6, MAT.WOOD));
  for (let x = -ri - tw + 0.3; x < ri + tw - 0.8; x += 1.9) {
    parts.push(box(x, spring + 7, 1.8, x + 0.9, spring + 8.2, 2.6, MAT.WALL));
    parts.push(box(x, spring + 7, -2.6, x + 0.9, spring + 8.2, -1.8, MAT.WALL));
  }
  return parts;
}

function aqueductParts(n, span) {
  const parts = [];
  const pw = 1.1, ph = 14, ri = span / 2 - pw, ro = span / 2 - 0.02;
  for (let k = 0; k <= n; k++) {
    const x = k * span;
    const w = k === 0 || k === n ? pw + 0.6 : pw;
    parts.push(box(x - w, 0, -1.3, x + w, ph / 2, 1.3, MAT.WALL));
    parts.push(box(x - w, ph / 2, -1.3, x + w, ph, 1.3, MAT.WALL));
  }
  const crown = ph + ro;
  for (let k = 0; k < n; k++) {
    const cx = k * span + span / 2;
    const m = 7;
    for (let j = 0; j < m; j++) parts.push(voussoir(cx, ph, ri, ro, (j / m) * Math.PI + 0.001, ((j + 1) / m) * Math.PI - 0.001, -1.2, 1.2, MAT.WALL));
    const x0 = k * span + 0.01, x1 = (k + 1) * span - 0.01;
    parts.push(box(x0, crown + 0.01, -1.3, x1, crown + 1.5, 1.3, MAT.WALL));
    parts.push(box(x0, crown + 1.5, 1.0, x1, crown + 2.4, 1.3, MAT.WALL));
    parts.push(box(x0, crown + 1.5, -1.3, x1, crown + 2.4, -1.0, MAT.WALL));
  }
  return parts;
}

function cathedral(rng) {
  const P = [];
  const C = MAT.CATHEDRAL, S = MAT.STONE;
  // narthex between the towers
  P.push(box(-3, 0, 0, 3, 9, 7, C), box(-3, 9, 0, 3, 17, 7, C));
  P.push(gable(-3, 0, 3, 7, 17, 4, MAT.ROOF, C));
  // twin towers
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? 3.02 : -10, x1 = s > 0 ? 10 : -3.02;
    const lean = s * rng.range(0.004, 0.016);
    const T = [box(x0, 0, 0, x1, 9, 7, C), box(x0, 9, 0, x1, 18, 7, C), box(x0, 18, 0, x1, 26, 7, C),
      box(x0 - 0.4, 26, -0.4, x1 + 0.4, 27.2, 7.4, MAT.WALL),
      pyramid(x0, 0, x1, 7, 27.2, 15 + rng.range(0, 5), MAT.ROOF, s * rng.range(0.3, 1.4), rng.range(-0.6, 0.6))];
    for (const part of T) { deformFaces(part, (p) => [p[0] + lean * p[1] * (1 + p[1] / 40), p[1], p[2]]); P.push(part); }
  }
  // nave: 5 bays x 2 levels
  const z0 = 7.02, bay = 6;
  for (let i = 0; i < 5; i++) {
    const a = z0 + i * bay + (i ? 0.01 : 0), b = z0 + (i + 1) * bay;
    P.push(box(-6, 0, a, 6, 9, b, C), box(-6, 9, a, 6, 18, b, C));
    for (const s of [-1, 1]) {
      const x0 = s > 0 ? 6.01 : -10, x1 = s > 0 ? 10 : -6.01;
      P.push(box(x0, 0, a, x1, 10, b, C));
      // lean-to aisle roof
      const xo = s > 0 ? 10 : -10, xi = s > 0 ? 6.01 : -6.01;
      P.push(hullFromPoints([[xo, 10, a], [xi, 10, a], [xi, 13, a], [xo, 10, b], [xi, 10, b], [xi, 13, b]], MAT.ROOF));
      // buttress
      const bx0 = s > 0 ? 10.02 : -11.2, bx1 = s > 0 ? 11.2 : -10.02;
      P.push(box(bx0, 0, b - 1.0, bx1, 9, b - 0.1, S));
    }
  }
  const zb = z0 + 5 * bay;
  P.push(gable(-6.4, z0, 6.4, zb, 18, 9, MAT.ROOF, C));
  // apse (half cylinder) + half cone roof
  const ap = [], ar = [];
  for (let k = 0; k <= 8; k++) {
    const a = (k / 8) * Math.PI;
    const x = Math.cos(a) * 5.9, z = zb + 0.02 + Math.sin(a) * 5.9;
    ap.push([x, 0, z], [x, 15, z]);
    ar.push([Math.cos(a) * 6.3, 15, zb + 0.02 + Math.sin(a) * 6.3]);
  }
  P.push(hullFromPoints(ap, C));
  ar.push([0, 21, zb + 0.02]);
  P.push(hullFromPoints(ar, MAT.ROOF));
  // scaffolding against the right tower front
  const sx = [3.4, 6.5, 9.6], sz = [-0.6, -2.6];
  const lv = 4.5, pole = 0.13;
  for (let L = 0; L < 4; L++) {
    const y0 = L * lv;
    for (const x of sx) for (const z of sz) P.push(box(x - pole, y0, z - pole, x + pole, y0 + lv - 0.12, z + pole, MAT.WOOD));
    P.push(box(3.0, y0 + lv - 0.12, -3.0, 10.0, y0 + lv, -0.25, MAT.WOOD));
  }
  return P;
}

function rotXY(faces, ang, cx, cy) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const f = (p) => [cx + (p[0] - cx) * c - (p[1] - cy) * s, cy + (p[0] - cx) * s + (p[1] - cy) * c, p[2]];
  for (const fc of faces) { fc.v = fc.v.map(f); fc.t = (fc.t || fc.v).map(f); }
  return faces;
}

function windmill(rng) {
  const P = [];
  const lean = rng.range(-0.02, 0.02);
  const T = [cylinder(0, 0, 3.2, 2.75, 0, 4.6, 12, MAT.PLASTER, MAT.WOOD), cylinder(0, 0, 2.75, 2.3, 4.6, 9.2, 12, MAT.PLASTER, MAT.WOOD),
    cone(0, 0, 2.8, 9.2, rng.range(2.6, 3.6), 12, MAT.ROOF, MAT.WOOD, 0, rng.range(-0.4, 0.4), rng.range(-0.4, 0.4))];
  for (const t of T) { deformFaces(t, (p) => [p[0] + lean * p[1], p[1], p[2]]); P.push(t); }
  const hy = 8.7, hz = 2.75;
  P.push(box(-0.45, hy - 0.45, hz, 0.45, hy + 0.45, hz + 0.8, MAT.WOOD));
  const a0 = rng.range(0, Math.PI / 2);
  for (let k = 0; k < 4; k++) {
    const b = box(-0.55, hy + 0.7, hz + 0.85, 0.55, hy + 6.8, hz + 1.0, MAT.WOOD);
    P.push(rotXY(b, a0 + (k * Math.PI) / 2, 0, hy));
  }
  return P;
}

function barn(rng) {
  const W = 9, D = 7, H = rng.range(3.6, 4.6);
  const P = [box(0, 0, 0, W, H, D, { side: MAT.WOOD, top: MAT.WOOD, bottom: MAT.WOOD })];
  P.push(gable(0, -0.4, W, D + 0.4, H, rng.range(3.2, 4.2), MAT.ROOF, MAT.WOOD, rng.range(-0.3, 0.3), rng.range(-0.25, 0.25)));
  return P;
}

function haystack(rng) {
  const r = rng.range(1.1, 1.6), h = rng.range(1.2, 1.8);
  return [cylinder(0, 0, r, r * 0.95, 0, h, 9, MAT.FOLIAGE, MAT.FOLIAGE), cone(0, 0, r * 1.05, h, r * 1.1, 9, MAT.FOLIAGE, MAT.FOLIAGE, 0, rng.range(-0.2, 0.2), rng.range(-0.2, 0.2))];
}

function watchtower(rng) {
  const P = [], s = 2.1, lean = rng.range(-0.02, 0.02);
  const parts = [box(-s, 0, -s, s, 5, s, MAT.WALL), box(-s, 5, -s, s, 10, s, MAT.STONE), box(-s * 0.95, 10, -s * 0.95, s * 0.95, 14, s * 0.95, MAT.STONE),
    box(-s - 0.6, 14, -s - 0.6, s + 0.6, 14.4, s + 0.6, MAT.WOOD)];
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) parts.push(box(x * (s + 0.3) - 0.18, 14.4, z * (s + 0.3) - 0.18, x * (s + 0.3) + 0.18, 16.6, z * (s + 0.3) + 0.18, MAT.WOOD));
  parts.push(pyramid(-s - 0.8, -s - 0.8, s + 0.8, s + 0.8, 16.6, rng.range(2.6, 3.8), MAT.ROOF, rng.range(-0.4, 0.4), rng.range(-0.4, 0.4)));
  for (const p of parts) { deformFaces(p, (q) => [q[0] + lean * q[1], q[1], q[2] + lean * 0.5 * q[1]]); P.push(p); }
  return P;
}

function keep(rng) {
  const P = [], s = 5;
  for (let i = 0; i < 3; i++) P.push(box(-s, i * 6, -s, s, (i + 1) * 6, s, i ? MAT.STONE : MAT.WALL));
  for (let x = -s + 0.2; x < s - 0.6; x += 1.9) for (const z of [-s, s - 0.7]) P.push(box(x, 18, z, x + 0.9, 19.3, z + 0.7, MAT.WALL));
  for (let z = -s + 0.9; z < s - 1.3; z += 1.9) for (const x of [-s, s - 0.7]) P.push(box(x, 18, z, x + 0.7, 19.3, z + 0.9, MAT.WALL));
  P.push(pyramid(-2.2, -2.2, 2.2, 2.2, 18, rng.range(4, 6), MAT.ROOF));
  return P;
}

function stoneCircle(rng, S = 1) {
  const P = [], n = rng.int(9, 13), R = rng.range(7, 10) * S;
  for (let k = 0; k < n; k++) {
    if (rng.chance(0.12)) continue;
    const a = (k / n) * Math.PI * 2;
    const h = rng.range(2.6, 4.4) * S, w = rng.range(0.9, 1.4) * S, t = rng.range(0.6, 0.9) * S;
    const st = box(-w / 2, 0, -t / 2, w / 2, h, t / 2, MAT.STONE);
    const lean = rng.range(-0.08, 0.08);
    deformFaces(st, (p) => [p[0] + lean * p[1], p[1], p[2]]);
    const c = Math.cos(a), sn = Math.sin(a);
    for (const f of st) { const m = (p) => [Math.cos(a) * R + p[0] * -sn - p[2] * c, p[1], Math.sin(a) * R + p[0] * c - p[2] * sn]; f.v = f.v.map(m); f.t = f.t.map(m); }
    P.push(st);
  }
  P.push(box(-1.3, 0, -0.8, 1.3, 1.0, 0.8, MAT.STONE));
  return P;
}

function campanile(rng) {
  const P = [], s = 2.5, lean = rng.range(-0.012, 0.012);
  const levels = rng.int(4, 6);
  const parts = [];
  for (let i = 0; i < levels; i++) parts.push(box(-s, i * 5, -s, s, (i + 1) * 5, s, i ? MAT.STONE : MAT.BASE));
  const top = levels * 5;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) parts.push(box(x > 0 ? s - 0.8 : -s, top, z > 0 ? s - 0.8 : -s, x > 0 ? s : -s + 0.8, top + 3.6, z > 0 ? s : -s + 0.8, MAT.WALL));
  parts.push(box(-s - 0.2, top + 3.6, -s - 0.2, s + 0.2, top + 4.3, s + 0.2, MAT.WALL));
  parts.push(pyramid(-s - 0.2, -s - 0.2, s + 0.2, s + 0.2, top + 4.3, rng.range(6, 10), MAT.ROOF, rng.range(-0.5, 0.5), rng.range(-0.5, 0.5)));
  for (const p of parts) { deformFaces(p, (q) => [q[0] + lean * q[1], q[1], q[2]]); P.push(p); }
  return P;
}

function arcade(rng) {
  const P = [], W = 12, D = 7, H = 4;
  for (let x = -W / 2; x <= W / 2 + 0.01; x += W / 4) for (const z of [-D / 2, D / 2 - 0.7]) P.push(box(x - 0.35, 0, z, x + 0.35, H, z + 0.7, MAT.STONE));
  P.push(box(-W / 2 - 0.5, H, -D / 2 - 0.3, W / 2 + 0.5, H + 0.6, D / 2 + 0.3, MAT.WOOD));
  P.push(gable(-W / 2 - 0.5, -D / 2 - 0.3, W / 2 + 0.5, D / 2 + 0.3, H + 0.6, 3.2, MAT.ROOF, MAT.PLASTER, 0, rng.range(-0.2, 0.2)));
  // swap the roof so its ridge runs along the long side
  P[P.length - 1] = swapXZ(gable(-D / 2 - 0.3, -W / 2 - 0.5, D / 2 + 0.3, W / 2 + 0.5, H + 0.6, 3.0, MAT.ROOF, MAT.PLASTER, 0, rng.range(-0.2, 0.2)));
  return P;
}

function cloud(rng) {
  const P = [];
  const n = rng.int(3, 7), L = rng.range(22, 58);
  for (let k = 0; k < n; k++) {
    const u = n > 1 ? k / (n - 1) - 0.5 : 0;
    const cx = u * L + rng.range(-3, 3), cz = rng.range(-7, 7);
    const rx = rng.range(7, 13), rz = rng.range(6, 11), ry = rng.range(4.5, 9) * (1.1 - Math.abs(u));
    const pts = [];
    for (let i = 0; i < 26; i++) {
      const th = rng.range(0, 6.28), ph = Math.acos(rng.range(-1, 1));
      const y = Math.cos(ph) * ry;
      pts.push([cx + Math.sin(ph) * Math.cos(th) * rx, Math.max(0, y) + rng.range(-0.3, 0.3) * (y > 0 ? 1 : 0), cz + Math.sin(ph) * Math.sin(th) * rz]);
    }
    P.push(hullFromPoints(pts, MAT.CLOUD));
  }
  return P;
}

function well() {
  return [
    cylinder(0, 0, 1.7, 1.7, 0, 1.1, 12, MAT.WALL),
    box(-1.6, 1.1, -0.15, -1.3, 3.0, 0.15, MAT.WOOD),
    box(1.3, 1.1, -0.15, 1.6, 3.0, 0.15, MAT.WOOD),
    swapXZ(gable(-0.6, -1.8, 0.6, 1.8, 3.0, 1.2, MAT.ROOF, MAT.WOOD)),
  ];
}

function props(rng) {
  const parts = [];
  const n = rng.int(3, 6);
  const placed = [];
  for (let i = 0; i < n; i++) {
    const x = rng.range(-1.6, 1.6), z = rng.range(-1.6, 1.6);
    if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.3)) continue;
    placed.push([x, z]);
    if (rng.chance(0.5)) {
      const s = rng.range(0.45, 0.65);
      parts.push(box(x - s, 0, z - s, x + s, s * 2, z + s, MAT.WOOD));
      if (rng.chance(0.4)) parts.push(box(x - s * 0.7, s * 2, z - s * 0.7, x + s * 0.7, s * 3.4, z + s * 0.7, MAT.WOOD));
    } else {
      parts.push(cylinder(x, z, 0.5, 0.5, 0, 1.2, 10, MAT.WOOD));
    }
  }
  return parts;
}

function tree(rng, scale = 1) {
  const h = rng.range(2.4, 4.2) * scale;
  const trunk = cylinder(0, 0, 0.32 * scale, 0.22 * scale, 0, h, 7, MAT.BARK, MAT.BARK);
  const pts = [];
  const rx = rng.range(2.0, 3.2) * scale, ry = rng.range(2.2, 3.8) * scale;
  for (let i = 0; i < 22; i++) {
    const u = rng.range(-1, 1), a = rng.range(0, 6.28), s = Math.sqrt(1 - u * u);
    pts.push([Math.cos(a) * s * rx * rng.range(0.8, 1), h + ry + u * ry * rng.range(0.85, 1), Math.sin(a) * s * rx * rng.range(0.8, 1)]);
  }
  pts.push([0, h + 0.01, 0]);
  return [trunk, hullFromPoints(pts, MAT.FOLIAGE)];
}

function rock(rng) {
  const pts = [];
  const r = rng.range(0.8, 2.6);
  for (let i = 0; i < 14; i++) {
    const u = rng.range(-0.2, 1), a = rng.range(0, 6.28), s = Math.sqrt(Math.max(0, 1 - u * u));
    pts.push([Math.cos(a) * s * r * rng.range(0.7, 1.3), u * r * 0.8, Math.sin(a) * s * r * rng.range(0.7, 1.3)]);
  }
  return hullFromPoints(pts, MAT.STONE);
}

// Paint the street layout into a mask texture for the ground shader.
export function streetMask(city, size = 1024) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const ext = city.R + 60;
  const toPx = (v) => ((v + ext) / (ext * 2)) * size;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of city.streets) {
    ctx.lineWidth = (s.w / (ext * 2)) * size;
    ctx.beginPath();
    s.pts.forEach((p, i) => (i ? ctx.lineTo(toPx(p[0]), toPx(p[1])) : ctx.moveTo(toPx(p[0]), toPx(p[1]))));
    if (s.closed) ctx.closePath();
    ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(toPx(0), toPx(0), (city.plazaR / (ext * 2)) * size, 0, Math.PI * 2); ctx.fill();
  return { canvas: c, min: -ext, size: ext * 2 };
}
