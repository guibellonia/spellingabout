// Architecture for the other worlds: six styles, each a small town built only from convex pieces
// (like the home city, so everything can be cut, blasted, frozen and resized). Every builder returns
// a list of parts in its own frame: y up, the base at y = 0.
import { MAT, box, cylinder, cone, pyramid, gable, voussoir, hullFromPoints } from './convex.js';

// half-dome of points (convex)
function dome(cx, y, cz, r, mat, rings = 4, seg = 10, squash = 1) {
  const pts = [];
  for (let i = 0; i <= rings; i++) {
    const a = (i / rings) * (Math.PI / 2);
    const rr = Math.cos(a) * r, yy = Math.sin(a) * r * squash;
    if (rr < 1e-3) { pts.push([cx, y + yy, cz]); continue; }
    for (let k = 0; k < seg; k++) { const b = (k / seg) * Math.PI * 2; pts.push([cx + Math.cos(b) * rr, y + yy, cz + Math.sin(b) * rr]); }
  }
  return hullFromPoints(pts, mat);
}

// tapered prism (n sides) with an optional apex
function spireHull(r0, r1, h, n, mat, apex = 0, twist = 0) {
  const pts = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    pts.push([Math.cos(a) * r0, 0, Math.sin(a) * r0]);
    pts.push([Math.cos(a + twist) * r1, h, Math.sin(a + twist) * r1]);
  }
  if (apex) pts.push([0, h + apex, 0]);
  return hullFromPoints(pts, mat);
}

// ---------------------------------------------------------------- adobe (desert town)
function adobeHouse(rng) {
  const P = [];
  const w = rng.range(4, 8), d = rng.range(4, 8), h = rng.range(3, 5);
  P.push(box(-w / 2, 0, -d / 2, w / 2, h, d / 2, { side: MAT.PLASTER, top: MAT.WALL, bottom: MAT.PLASTER }));
  if (rng.chance(0.75)) {
    const w2 = w * rng.range(0.45, 0.7), d2 = d * rng.range(0.45, 0.7);
    const ox = rng.range(-1, 1) * (w - w2) / 2, oz = rng.range(-1, 1) * (d - d2) / 2, h2 = rng.range(2.4, 3.6);
    P.push(box(ox - w2 / 2, h, oz - d2 / 2, ox + w2 / 2, h + h2, oz + d2 / 2, { side: MAT.PLASTER, top: MAT.WALL, bottom: MAT.PLASTER }));
    if (rng.chance(0.45)) P.push(dome(ox, h + h2, oz, Math.min(w2, d2) * 0.45, MAT.PLASTER));
  }
  // a little parapet / chimney
  if (rng.chance(0.5)) P.push(box(w / 2 - 0.8, h, -d / 2, w / 2, h + 0.9, -d / 2 + 0.8, MAT.PLASTER));
  return P;
}
function adobeTower(rng) {
  const h = rng.range(10, 17), r = rng.range(2.0, 2.8);
  return [
    cylinder(0, 0, r, r * 0.85, 0, h, 12, MAT.STONE),
    box(-r * 1.1, h, -r * 1.1, r * 1.1, h + 0.6, r * 1.1, MAT.STONE),
    dome(0, h + 0.6, 0, r * 0.95, MAT.PLASTER, 4, 12, 1.2),
    cone(0, 0, 0.25, h + 0.6 + r * 1.1, 2.2, 6, MAT.DARK),
  ];
}

// ---------------------------------------------------------------- temple city
function stepPyramid(rng) {
  const P = [];
  const n = rng.int(5, 7);
  let s = rng.range(20, 28), y = 0;
  const s0 = s;
  let y2 = 0;
  for (let i = 0; i < n; i++) {
    const h = rng.range(2.2, 3.0);
    P.push(box(-s / 2, y, -s / 2, s / 2, y + h, s / 2, MAT.STONE));
    y += h; s *= 0.78;
    if (i === 2) y2 = y;
  }
  P.push(box(-s / 2, y, -s / 2, s / 2, y + 3, s / 2, MAT.MONOLITH));
  P.push(pyramid(-s / 2 - 0.4, -s / 2 - 0.4, s / 2 + 0.4, s / 2 + 0.4, y + 3, 2.4, MAT.ROOF));
  // a ramp of steps up one face
  const z0 = s0 / 2 - 1, z1 = s0 / 2 + 6;
  P.push(hullFromPoints([[-1.8, 0, z1], [1.8, 0, z1], [-1.8, 0, z0], [1.8, 0, z0], [-1.8, y2, z0], [1.8, y2, z0]], MAT.STONE));
  return P;
}
function obelisk(rng) {
  const h = rng.range(9, 16), b = rng.range(0.9, 1.3);
  return [box(-b * 1.6, 0, -b * 1.6, b * 1.6, 1.0, b * 1.6, MAT.STONE), spireHull(b * 1.414, b * 0.85, h, 4, MAT.MONOLITH, 1.6)];
}
function colonnade(rng) {
  const P = [], n = rng.int(4, 7), sp = 3.2, h = rng.range(5, 7);
  for (let i = 0; i < n; i++) P.push(cylinder((i - (n - 1) / 2) * sp, 0, 0.55, 0.45, 0, h, 10, MAT.STONE));
  P.push(box(-((n - 1) / 2) * sp - 1, h, -1, ((n - 1) / 2) * sp + 1, h + 1.1, 1, MAT.STONE));
  return P;
}

// ---------------------------------------------------------------- giant mushroom grove
function mushroom(rng, big = false) {
  const h = big ? rng.range(14, 24) : rng.range(4, 9);
  const R = big ? rng.range(7, 12) : rng.range(2.2, 4.2);
  const pts = [];
  for (let i = 0; i < 34; i++) {
    const u = rng.range(0, 1), a = rng.range(0, Math.PI * 2), s = Math.sqrt(1 - u * u);
    pts.push([Math.cos(a) * s * R, h + u * R * 0.55, Math.sin(a) * s * R]);
  }
  pts.push([0, h - R * 0.12, 0]);
  return [cylinder(0, 0, R * 0.2, R * 0.13, 0, h + 0.2, 9, MAT.PLASTER), hullFromPoints(pts, MAT.ROOF)];
}
function roundHut(rng) {
  const r = rng.range(1.8, 3), h = rng.range(2.2, 3);
  return [cylinder(0, 0, r, r, 0, h, 10, MAT.WOOD), cone(0, 0, r + 0.7, h, rng.range(2.2, 3.4), 10, MAT.ROOF)];
}

// ---------------------------------------------------------------- stilt village and lighthouses
function stiltHouse(rng) {
  const P = [], w = rng.range(4, 6), d = rng.range(5, 7), leg = rng.range(2.5, 4);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.push(cylinder(sx * (w / 2 - 0.3), sz * (d / 2 - 0.3), 0.22, 0.2, 0, leg, 6, MAT.WOOD));
  P.push(box(-w / 2 - 0.5, leg, -d / 2 - 0.5, w / 2 + 0.5, leg + 0.35, d / 2 + 0.5, MAT.WOOD));
  P.push(box(-w / 2, leg + 0.35, -d / 2, w / 2, leg + 2.9, d / 2, MAT.PLASTER));
  P.push(gable(-w / 2 - 0.4, -d / 2 - 0.4, w / 2 + 0.4, d / 2 + 0.4, leg + 2.9, rng.range(1.6, 2.4), MAT.ROOF, MAT.WOOD));
  return P;
}
function lighthouse(rng) {
  const P = [];
  const segs = 4, H = rng.range(18, 26);
  let r = rng.range(2.8, 3.4), y = 0;
  for (let i = 0; i < segs; i++) {
    const h = H / segs, r2 = r * 0.88;
    P.push(cylinder(0, 0, r, r2, y, y + h, 12, i % 2 ? MAT.DARK : MAT.PLASTER));
    y += h; r = r2;
  }
  P.push(cylinder(0, 0, r + 0.8, r + 0.8, y, y + 0.5, 12, MAT.STONE));
  P.push(cylinder(0, 0, r * 0.7, r * 0.7, y + 0.5, y + 2.6, 8, MAT.CRYSTAL));
  P.push(cone(0, 0, r * 0.95, y + 2.6, 2.2, 8, MAT.DARK));
  return P;
}

// ---------------------------------------------------------------- crystal city
function crystalSpire(rng, big = false) {
  const h = big ? rng.range(35, 55) : rng.range(8, 22);
  const r0 = big ? rng.range(3.5, 5) : rng.range(1.2, 2.6);
  return [spireHull(r0, r0 * rng.range(0.35, 0.6), h, 6, MAT.CRYSTAL, r0 * rng.range(1.2, 2.5), rng.range(-0.3, 0.3))];
}
function crystalArch(rng) {
  const P = [], ri = rng.range(4, 6), ro = ri + 1.2, n = 7;
  for (let i = 0; i < n; i++) P.push(voussoir(0, 0, ri, ro, (i / n) * Math.PI + 0.004, ((i + 1) / n) * Math.PI - 0.004, -0.8, 0.8, i === 3 ? MAT.CRYSTAL : MAT.STONE));
  P.push(box(-ro, -0.01, -1, -ri, 0.2, 1, MAT.STONE), box(ri, -0.01, -1, ro, 0.2, 1, MAT.STONE));
  return P;
}
function floatingIsle(rng) {
  const r = rng.range(4, 7), y = rng.range(10, 18);
  const pts = [];
  for (let i = 0; i < 16; i++) {
    const a = rng.range(0, Math.PI * 2), rr = r * rng.range(0.6, 1);
    pts.push([Math.cos(a) * rr, y + rng.range(-0.3, 0.3), Math.sin(a) * rr]);
  }
  pts.push([rng.range(-1, 1), y - r * rng.range(1.2, 1.8), rng.range(-1, 1)]);
  const isle = hullFromPoints(pts, MAT.STONE);
  return [isle, spireHull(r * 0.25, r * 0.1, r * 1.6, 6, MAT.CRYSTAL, r * 0.4).map((f) => ({ ...f, v: f.v.map((p) => [p[0], p[1] + y + 0.3, p[2]]), t: f.t.map((p) => [p[0], p[1] + y + 0.3, p[2]]) }))];
}

// ---------------------------------------------------------------- pagodas
function pagoda(rng) {
  const P = [], n = rng.int(3, 5);
  let s = rng.range(7, 9), y = 0;
  for (let i = 0; i < n; i++) {
    const h = rng.range(2.4, 3.0);
    P.push(box(-s / 2, y, -s / 2, s / 2, y + h, s / 2, i ? MAT.WOOD : MAT.PLASTER));
    y += h;
    const o = s * 0.32;
    P.push(pyramid(-s / 2 - o, -s / 2 - o, s / 2 + o, s / 2 + o, y, s * 0.28, MAT.ROOF));
    y += s * 0.12; s *= 0.78;
  }
  P.push(cone(0, 0, 0.35, y + s * 0.16, 3.0, 6, MAT.DARK));
  return P;
}
function torii(rng) {
  const w = rng.range(5, 7), h = rng.range(5, 7);
  return [
    cylinder(-w / 2, 0, 0.42, 0.36, 0, h, 8, MAT.DARK), cylinder(w / 2, 0, 0.42, 0.36, 0, h, 8, MAT.DARK),
    box(-w / 2 - 1.2, h, -0.45, w / 2 + 1.2, h + 0.7, 0.45, MAT.DARK),
    box(-w / 2 - 0.3, h - 1.5, -0.3, w / 2 + 0.3, h - 1.0, 0.3, MAT.DARK),
  ];
}
function lantern() {
  return [box(-0.5, 0, -0.5, 0.5, 1.2, 0.5, MAT.STONE), box(-0.4, 1.2, -0.4, 0.4, 2.0, 0.4, MAT.CRYSTAL), pyramid(-0.7, -0.7, 0.7, 0.7, 2.0, 0.7, MAT.ROOF)];
}

// ---------------------------------------------------------------- styles: what a town of each kind is made of
// layout: list of { build, ring: [min, max] metres from the town centre, n, gap }
export const STYLES = {
  adobe: {
    name: 'cidade de adobe',
    plan: (rng) => [
      { build: () => adobeTower(rng), ring: [0, 4], n: 1, gap: 4, sound: 'stone' },
      { build: () => adobeHouse(rng), ring: [9, 55], n: 34, gap: 5.5, sound: 'stone' },
      { build: () => adobeTower(rng), ring: [30, 60], n: 4, gap: 4, sound: 'stone' },
    ],
  },
  temple: {
    name: 'cidade-templo',
    plan: (rng) => [
      { build: () => stepPyramid(rng), ring: [0, 2], n: 1, gap: 18, sound: 'stone' },
      { build: () => obelisk(rng), ring: [22, 48], n: 10, gap: 3, sound: 'stone', avenue: true },
      { build: () => colonnade(rng), ring: [26, 50], n: 6, gap: 10, sound: 'stone' },
      { build: () => adobeHouse(rng), ring: [40, 70], n: 16, gap: 5.5, sound: 'stone' },
    ],
  },
  fungi: {
    name: 'bosque de cogumelos',
    plan: (rng) => [
      { build: () => mushroom(rng, true), ring: [0, 40], n: 7, gap: 10, sound: 'wood' },
      { build: () => roundHut(rng), ring: [8, 50], n: 22, gap: 4, sound: 'wood' },
      { build: () => mushroom(rng, false), ring: [5, 65], n: 30, gap: 3.5, sound: 'wood' },
    ],
  },
  stilts: {
    name: 'vila de palafitas e faróis',
    plan: (rng) => [
      { build: () => lighthouse(rng), ring: [0, 2], n: 1, gap: 5, sound: 'stone' },
      { build: () => stiltHouse(rng), ring: [12, 40], n: 22, gap: 5.5, sound: 'wood' },
      { build: () => lighthouse(rng), ring: [45, 75], n: 3, gap: 5, sound: 'stone' },
      { build: () => lantern(), ring: [8, 40], n: 10, gap: 1.5, sound: 'stone' },
    ],
  },
  crystal: {
    name: 'cidade de cristal',
    plan: (rng) => [
      { build: () => crystalSpire(rng, true), ring: [0, 3], n: 1, gap: 6, sound: 'stone' },
      { build: () => crystalSpire(rng, false), ring: [10, 60], n: 30, gap: 3.5, sound: 'stone' },
      { build: () => crystalArch(rng), ring: [15, 45], n: 6, gap: 7, sound: 'stone' },
      { build: () => floatingIsle(rng), ring: [20, 60], n: 6, gap: 8, sound: 'stone' },
    ],
  },
  pagoda: {
    name: 'vila de pagodes',
    plan: (rng) => [
      { build: () => pagoda(rng), ring: [0, 2], n: 1, gap: 7, sound: 'wood' },
      { build: () => torii(rng), ring: [12, 40], n: 6, gap: 5, sound: 'wood', avenue: true },
      { build: () => pagoda(rng), ring: [25, 60], n: 7, gap: 7, sound: 'wood' },
      { build: () => lantern(), ring: [8, 50], n: 18, gap: 1.5, sound: 'stone' },
      { build: () => roundHut(rng), ring: [20, 60], n: 12, gap: 4, sound: 'wood' },
    ],
  },
};
