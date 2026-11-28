// The world is a small planet. The city is generated on a flat plane (x, z) and wrapped onto the
// sphere with the exponential map at the north pole: a flat point at distance d from the origin
// lands d metres along the great circle in the same direction, so streets, lots and distances keep
// their lengths and the spawn (flat origin) sits at world (0, 0, 0) with up = +Y.
//
// Gravity points to the centre of whichever body pulls hardest (the home planet, or another planet
// out in space); "up" everywhere means away from that centre.
import * as THREE from 'three';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _axis = new THREE.Vector3();

// ---------------------------------------------------------------- 3D value noise (no seams on a sphere)
function hash3(x, y, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v),
    L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
export function fbm3(x, y, z, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += (noise3(x * f, y * f, z * f) - 0.5) * 2 * a; f *= 2.03; a *= 0.5; }
  return s;
}

export const PLANET = {
  R: 250,
  C: new THREE.Vector3(0, -250, 0),
  g: 13, // surface gravity for loose pieces
  bodies: [], // other planets: { c, r, g, alive }

  setRadius(R) {
    this.R = R;
    this.C.set(0, -R, 0);
    this.bodies = [];
  },

  // flat (x, z) and height h above the surface -> world position
  toWorld(x, h, z, out = new THREE.Vector3()) {
    const d = Math.hypot(x, z);
    const a = d / this.R;
    const s = d > 1e-9 ? Math.sin(a) / d : 1 / this.R;
    const k = this.R + h;
    return out.set(x * s * k, Math.cos(a) * k, z * s * k).add(this.C);
  },

  // unit direction from the centre for a flat point
  dirOf(x, z, out = new THREE.Vector3()) {
    const d = Math.hypot(x, z);
    const a = d / this.R;
    const s = d > 1e-9 ? Math.sin(a) / d : 1 / this.R;
    return out.set(x * s, Math.cos(a), z * s);
  },

  // rotation that carries the flat frame (x east, y up, z) to the tangent frame at a flat point
  frame(x, z, out = new THREE.Quaternion()) {
    const d = Math.hypot(x, z);
    if (d < 1e-6) return out.identity();
    _axis.set(z / d, 0, -x / d);
    return out.setFromAxisAngle(_axis, d / this.R);
  },

  // world position -> flat coordinates (x, z) and height (inverse of toWorld)
  toFlat(p, out = { x: 0, z: 0, h: 0 }) {
    _v.copy(p).sub(this.C);
    const r = _v.length();
    const ny = _v.y / r;
    const a = Math.acos(Math.max(-1, Math.min(1, ny)));
    const sl = Math.hypot(_v.x, _v.z) || 1e-9;
    out.x = (_v.x / sl) * a * this.R; out.z = (_v.z / sl) * a * this.R; out.h = r - this.R;
    return out;
  },

  // the body whose pull dominates at p: { c, r, g } (home or another planet)
  attractor(p) {
    let best = this, bestS = this.g * (this.R / Math.max(this.R, p.distanceTo(this.C))) ** 2;
    for (const b of this.bodies) {
      if (!b.alive) continue;
      const d = Math.max(b.r, p.distanceTo(b.c));
      const s = b.g * (b.r / d) ** 2 * (d < b.r * 3 ? 4 : 1); // a planet's own field wins close to it
      if (s > bestS) { best = b; bestS = s; }
    }
    return { body: best, strength: bestS };
  },

  center(body) { return body === this ? this.C : body.c; },
  radius(body) { return body === this ? this.R : body.r; },

  // "up" at p: away from the dominant body's centre
  up(p, out = new THREE.Vector3()) {
    const { body } = this.attractor(p);
    return out.copy(p).sub(this.center(body)).normalize();
  },

  // gravity acceleration vector at p (loose pieces use this, scaled by their gravity scale)
  gravity(p, out = new THREE.Vector3()) {
    const { body, strength } = this.attractor(p);
    const c = this.center(body);
    out.copy(c).sub(p);
    const d = out.length() || 1;
    return out.multiplyScalar(strength / d);
  },

  // height above the dominant body's surface
  altitude(p) {
    const { body } = this.attractor(p);
    return p.distanceTo(this.center(body)) - this.radius(body);
  },

  homeAltitude(p) { return p.distanceTo(this.C) - this.R; },

  // rotate `q` so its local +Y matches `up` with the least turn
  alignUp(q, up) {
    _v.set(0, 1, 0).applyQuaternion(q);
    _q.setFromUnitVectors(_v, up);
    return q.premultiply(_q);
  },
};
