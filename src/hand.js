// First-person right hand, sculpted procedurally and drawn by the ink shader in a sketchy way:
// contour hatching that wraps around the fingers, joint creases, tendons, nails, a "boiling"
// silhouette and doubled outlines (see materials.js HAND and post.js).
// Poses are blended with springs; while drawing, the index fingertip follows the brush.
import * as THREE from 'three';
import { MAT } from './convex.js';
import { damp } from './rng.js';

const seedFor = (id) => (id + 0.5) / 8 / 7.31;
// part codes read by the shader
export const PART = { PALM: 0, FINGER: 1, NAIL: 2, THUMB: 3, ARM: 4, SLEEVE: 5, CUFF: 6 };

function decorate(geo, mat, id, part, hatchFn) {
  geo.computeVertexNormals();
  const n = geo.attributes.position.count;
  const pos = geo.attributes.position;
  geo.setAttribute('aTex', new THREE.BufferAttribute(new Float32Array(pos.array), 3));
  geo.setAttribute('aObjN', new THREE.BufferAttribute(new Float32Array(geo.attributes.normal.array), 3));
  geo.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(n).fill(mat), 1));
  geo.setAttribute('aBirth', new THREE.BufferAttribute(new Float32Array(n).fill(-1e4), 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n).fill(seedFor(id)), 1));
  geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  const h = new Float32Array(n * 2);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i);
    const [a, b] = hatchFn(v);
    h[i * 2] = a; h[i * 2 + 1] = b;
  }
  geo.setAttribute('aHatch', new THREE.BufferAttribute(h, 2));
  return geo;
}

// a tube along -Z from 0 to -len with a fleshy profile: knuckle swelling, slimmer waist,
// flattened oval section and a pad on the palm side
function phalanx(len, r0, r1, { pad = 0.25, knuckle = 0.12, cap = true, flat = 0.88 } = {}) {
  const g = new THREE.CapsuleGeometry(1, 1, 6, 14);
  g.rotateX(-Math.PI / 2); // +Y -> -Z
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // capsule spans z in [-1.5, 1.5] (radius 1, length 1): map the cylinder to [0, -len]
    let t = (v.z + 0.5) / -1; // 0 at the start, 1 at the end for the cylindrical part
    const zc = Math.max(-0.5, Math.min(0.5, v.z));
    const capOff = v.z - zc; // hemisphere offset
    const tt = Math.max(0, Math.min(1, -(zc - 0.5)));
    const r = r0 + (r1 - r0) * tt;
    const sw = 1 + knuckle * Math.exp(-((tt - 0.05) ** 2) / 0.02) - 0.06 * Math.sin(tt * Math.PI);
    let x = v.x * r * sw * 1.06, y = v.y * r * sw * flat;
    if (y < 0) y *= 1 + pad * Math.sin(tt * Math.PI); // fleshy pad underneath
    const z = -tt * len + capOff * r * (cap ? 1 : 0.4);
    p.setXYZ(i, x, y, z);
    t = 0;
  }
  return g;
}

const contour = (r) => (v) => [Math.atan2(v.y, v.x) * r, v.z];

// [mcp, pip, dip] curls (rad) for index, middle, ring, pinky; spread per finger; thumb [opposition, curl1, curl2]
export const POSES = {
  relax: { f: [[0.22, 0.35, 0.22], [0.34, 0.46, 0.3], [0.46, 0.55, 0.36], [0.58, 0.62, 0.42]], s: [0.08, 0.02, -0.05, -0.12], t: [0.2, 0.22, 0.2] },
  point: { f: [[0.0, 0.05, 0.05], [1.35, 1.55, 1.0], [1.45, 1.6, 1.05], [1.5, 1.55, 1.0]], s: [0.02, 0.0, -0.03, -0.06], t: [0.7, 0.5, 0.4] },
  open: { f: [[-0.1, 0.02, 0.02], [-0.08, 0.02, 0.0], [-0.06, 0.03, 0.0], [-0.04, 0.04, 0.02]], s: [0.2, 0.05, -0.1, -0.26], t: [-0.3, 0.05, 0.08] },
  claw: { f: [[0.42, 1.0, 0.8], [0.48, 1.05, 0.82], [0.54, 1.08, 0.82], [0.6, 1.02, 0.78]], s: [0.2, 0.06, -0.08, -0.22], t: [0.1, 0.55, 0.55] },
  fist: { f: [[1.5, 1.75, 1.15], [1.58, 1.8, 1.15], [1.6, 1.8, 1.15], [1.6, 1.75, 1.1]], s: [0, 0, 0, 0], t: [0.95, 0.65, 0.55] },
  pinch: { f: [[0.75, 0.85, 0.55], [0.35, 0.4, 0.25], [0.3, 0.35, 0.25], [0.3, 0.3, 0.2]], s: [0.0, 0.05, 0.0, -0.08], t: [0.65, 0.25, 0.3] },
  two: { f: [[0.0, 0.04, 0.04], [0.0, 0.04, 0.04], [1.5, 1.6, 1.05], [1.5, 1.55, 1.0]], s: [0.1, -0.06, -0.02, -0.05], t: [0.8, 0.55, 0.45] },
  snap: { f: [[0.2, 0.25, 0.2], [1.2, 1.3, 0.9], [1.45, 1.5, 1.0], [1.5, 1.5, 1.0]], s: [0.05, 0.0, -0.02, -0.05], t: [0.55, 0.15, 0.1] },
  knife: { f: [[0.0, 0.03, 0.02], [0.0, 0.03, 0.02], [0.02, 0.03, 0.02], [0.05, 0.04, 0.03]], s: [0.03, 0.0, -0.03, -0.06], t: [0.4, 0.2, 0.1] },
};

// Wrist placements in camera space: position, euler (x, y, z)
const PLACE = {
  idle: { p: [0.16, -0.17, -0.3], r: [0.62, 0.5, -0.42] },
  draw: { p: [0.1, -0.1, -0.25], r: [0.85, 0.35, -0.25] },
  aim: { p: [0.11, -0.12, -0.28], r: [1.0, 0.32, -0.2] },
  cast: { p: [0.06, -0.08, -0.33], r: [1.25, 0.15, -0.1] },
  push: { p: [0.05, -0.07, -0.32], r: [1.45, 0.05, 0.0] },
  raise: { p: [0.12, -0.06, -0.3], r: [1.7, 0.3, -0.2] },
  windup: { p: [0.17, -0.03, -0.26], r: [0.95, 0.75, -0.85] },
  follow: { p: [0.0, -0.16, -0.3], r: [1.05, -0.25, 0.65] },
  hidden: { p: [0.18, -0.4, -0.2], r: [0.2, 0.4, -0.4] },
};

export class Hand {
  constructor(camera, material) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.scale.setScalar(0.8);
    camera.add(this.root);
    this.material = material;
    this.fingers = [];
    this.thumb = [];
    this.build();
    this.pose = JSON.parse(JSON.stringify(POSES.relax));
    this.place = { p: new THREE.Vector3(...PLACE.idle.p), r: new THREE.Euler(...PLACE.idle.r) };
    this.mode = 'idle';
    this.drawTarget = null;
    this.time = 0;
    this.kick = 0;
    this.shake = 0;
    this.bob = 0;
    this.override = null;
    this.tmp = new THREE.Vector3();
  }

  build() {
    const add = (geo, matId, id, parent, part, hatch, pos = [0, 0, 0]) => {
      decorate(geo, matId, id, part, hatch);
      const m = new THREE.Mesh(geo, this.material);
      m.position.set(...pos);
      m.castShadow = false; m.receiveShadow = true;
      m.frustumCulled = false;
      parent.add(m);
      return m;
    };
    this.wrist = new THREE.Group();
    this.root.add(this.wrist);

    // ---- palm: a superellipsoid slab, wider at the knuckles, thenar mass toward the thumb
    const palm = new THREE.SphereGeometry(1, 30, 20);
    const pp = palm.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pp.count; i++) {
      v.fromBufferAttribute(pp, i);
      const se = (a, e) => Math.sign(a) * Math.pow(Math.abs(a), e);
      const sx = se(v.x, 0.55), sy = se(v.y, 0.8), sz = se(v.z, 0.55);
      const tz = (sz + 1) / 2; // 0 knuckles .. 1 wrist
      const w = 0.044 - 0.011 * tz * tz;
      let x = sx * w;
      let y = sy * (0.0145 + 0.003 * Math.sin(tz * Math.PI));
      if (y > 0) y += 0.004 * (1 - (x / 0.045) ** 2); // domed back of the hand
      if (y < 0 && x < 0) y -= 0.011 * Math.exp(-(((x + 0.025) / 0.016) ** 2) - (((tz - 0.65) / 0.28) ** 2)); // thenar
      if (y < 0 && x > 0) y -= 0.005 * Math.exp(-(((x - 0.028) / 0.014) ** 2) - (((tz - 0.55) / 0.35) ** 2)); // hypothenar
      let z = -0.098 + tz * 0.102 + 0.01 * (x / 0.044) ** 2 * (1 - tz); // knuckle arc
      x += 0.003 * Math.sin(tz * 5.1 + 1.3) * (1 - tz); // a little asymmetry
      pp.setXYZ(i, x, y, z);
    }
    add(palm, MAT.SKIN, 0, this.wrist, PART.PALM, (q) => [q.x, q.z]);

    // ---- forearm with the ulna bump, then the sleeve
    const arm = new THREE.CylinderGeometry(0.027, 0.035, 0.18, 22, 6, true);
    arm.rotateX(Math.PI / 2);
    const ap = arm.attributes.position;
    for (let i = 0; i < ap.count; i++) {
      v.fromBufferAttribute(ap, i);
      const a = Math.atan2(v.y, v.x);
      const bump = 0.004 * Math.exp(-((a - 0.15) ** 2) / 0.12) * Math.exp(-((v.z + 0.07) ** 2) / 0.0006);
      const k = 1 + bump / 0.03;
      ap.setXYZ(i, v.x * k * 1.12, v.y * k * 0.86, v.z + 0.075);
    }
    add(arm, MAT.SKIN, 2, this.wrist, PART.ARM, (q) => [Math.atan2(q.y, q.x) * 0.03, q.z]);

    const sleeve = new THREE.CylinderGeometry(0.046, 0.07, 0.56, 26, 10, true);
    sleeve.rotateX(Math.PI / 2);
    const sp = sleeve.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      v.fromBufferAttribute(sp, i);
      const a = Math.atan2(v.y, v.x);
      const fold = 1 + 0.07 * Math.sin(a * 3 + v.z * 26) + 0.04 * Math.sin(a * 7 - v.z * 41);
      let z = v.z + 0.35;
      if (v.z < -0.27) z += Math.sin(a * 5) * 0.008 + Math.sin(a * 11) * 0.004; // ragged hem
      sp.setXYZ(i, v.x * fold, v.y * fold * 0.92, z);
    }
    add(sleeve, MAT.SLEEVE, 3, this.wrist, PART.SLEEVE, (q) => [Math.atan2(q.y, q.x) * 0.05, q.z]);
    const cuff = new THREE.TorusGeometry(0.049, 0.008, 8, 30);
    const cp = cuff.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      v.fromBufferAttribute(cp, i);
      const a = Math.atan2(v.y, v.x);
      cp.setXYZ(i, v.x * (1 + 0.06 * Math.sin(a * 4)), v.y * 0.92, v.z + 0.078 + Math.sin(a * 3) * 0.004);
    }
    add(cuff, MAT.SLEEVE, 4, this.wrist, PART.CUFF, (q) => [Math.atan2(q.y, q.x) * 0.05, q.z]);

    // ---- fingers
    const specs = [
      { at: [-0.029, 0.004, -0.092], len: [0.046, 0.027, 0.021], rad: [0.0098, 0.0089, 0.0079] },
      { at: [-0.009, 0.005, -0.097], len: [0.05, 0.031, 0.022], rad: [0.0101, 0.0092, 0.0081] },
      { at: [0.011, 0.004, -0.094], len: [0.047, 0.029, 0.021], rad: [0.0096, 0.0087, 0.0077] },
      { at: [0.029, 0.001, -0.086], len: [0.036, 0.022, 0.019], rad: [0.0086, 0.0078, 0.0069] },
    ];
    specs.forEach((s, fi) => {
      const joints = [];
      let parent = this.wrist, pos = s.at;
      for (let k = 0; k < 3; k++) {
        const j = new THREE.Group();
        j.position.set(...pos);
        parent.add(j);
        const r0 = s.rad[k], r1 = k < 2 ? s.rad[k + 1] : s.rad[k] * 0.82;
        const g = phalanx(s.len[k], r0, r1, { pad: k === 2 ? 0.35 : 0.22, knuckle: k === 0 ? 0.16 : 0.1 });
        add(g, MAT.SKIN, 5 + ((fi + k) % 3), j, PART.FINGER, contour(s.rad[k]));
        if (k === 2) {
          // nail: a thin shell on the back of the last bone
          const nail = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
          nail.scale(s.rad[k] * 0.78, s.rad[k] * 0.22, s.len[k] * 0.38);
          nail.translate(0, s.rad[k] * 0.84, -s.len[k] * 0.72);
          add(nail, MAT.SKIN, (fi + 3) % 8, j, PART.NAIL, (q) => [q.x, q.z]);
        }
        joints.push(j);
        parent = j; pos = [0, 0, -s.len[k]];
      }
      const tip = new THREE.Object3D(); tip.position.set(0, 0, -s.len[2] - s.rad[2] * 0.8); joints[2].add(tip);
      this.fingers.push({ joints, tip });
    });
    this.indexTip = this.fingers[0].tip;

    // ---- thumb
    const tb = new THREE.Group();
    tb.position.set(-0.033, -0.008, -0.03);
    tb.rotation.set(-0.35, 0.75, 0.9, 'YXZ');
    this.wrist.add(tb);
    const tl = [0.042, 0.033, 0.027], tr = [0.0135, 0.0112, 0.0098];
    let parent = tb;
    for (let k = 0; k < 3; k++) {
      const j = new THREE.Group();
      if (k > 0) j.position.set(0, 0, -tl[k - 1]);
      parent.add(j);
      const g = phalanx(tl[k], tr[k], k < 2 ? tr[k + 1] : tr[k] * 0.84, { pad: k === 2 ? 0.35 : 0.3, knuckle: 0.12, flat: 0.92 });
      add(g, MAT.SKIN, 1 + k, j, PART.THUMB, contour(tr[k]));
      if (k === 2) {
        const nail = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
        nail.scale(tr[k] * 0.8, tr[k] * 0.22, tl[k] * 0.42);
        nail.translate(0, tr[k] * 0.86, -tl[k] * 0.68);
        add(nail, MAT.SKIN, 6, j, PART.NAIL, (q) => [q.x, q.z]);
      }
      this.thumb.push(j);
      parent = j;
    }
    this.thumbBase = tb;
  }

  setVisible(v) { this.root.visible = v; }

  // transient gesture: pose + placement for `dur` seconds
  gesture(pose, place = 'cast', dur = 0.6, kick = 0) {
    if (pose === 'point' && place === 'cast' && kick >= 1) {
      // slash: wind up then follow through
      this.override = { seq: [['knife', 'windup', 0.07], ['knife', 'follow', dur]], t0: this.time };
    } else {
      this.override = { seq: [[pose, place, dur]], t0: this.time };
    }
    this.kick = Math.max(this.kick, kick);
  }

  setMode(mode) { this.mode = mode; }

  update(dt, { speed = 0, grounded = true, sprint = false } = {}) {
    this.time += dt;
    let poseName = 'relax', placeName = 'idle';
    if (this.mode === 'draw') { poseName = 'point'; placeName = 'draw'; }
    if (this.mode === 'hold') { poseName = 'claw'; placeName = 'aim'; }
    if (this.override) {
      let t = this.time - this.override.t0, cur = null;
      for (const s of this.override.seq) { if (t < s[2]) { cur = s; break; } t -= s[2]; }
      if (!cur) this.override = null;
      else { poseName = cur[0]; placeName = cur[1]; }
    }
    const P = POSES[poseName] || POSES.relax;
    const k = 18;
    for (let f = 0; f < 4; f++) {
      for (let j = 0; j < 3; j++) this.pose.f[f][j] = damp(this.pose.f[f][j], P.f[f][j], k, dt);
      this.pose.s[f] = damp(this.pose.s[f], P.s[f], k, dt);
    }
    for (let j = 0; j < 3; j++) this.pose.t[j] = damp(this.pose.t[j], P.t[j], k, dt);
    const tremble = this.mode === 'hold' ? 0.05 : 0;
    // small idle life: fingers never sit perfectly still
    const life = (f) => Math.sin(this.time * 1.3 + f * 1.7) * 0.03;
    this.fingers.forEach((fg, f) => {
      fg.joints[0].rotation.set(-this.pose.f[f][0] - life(f) + Math.sin(this.time * 31 + f) * tremble, this.pose.s[f], 0);
      fg.joints[1].rotation.set(-this.pose.f[f][1] - life(f) * 0.6, 0, 0);
      fg.joints[2].rotation.set(-this.pose.f[f][2], 0, 0);
    });
    this.thumbBase.rotation.set(-0.35 - this.pose.t[0] * 0.25, 0.75 - this.pose.t[0] * 0.55, 0.9 + this.pose.t[0] * 0.5, 'YXZ');
    this.thumb[1].rotation.set(-this.pose.t[1], 0, 0);
    this.thumb[2].rotation.set(-this.pose.t[2], 0, 0);

    const PL = PLACE[placeName] || PLACE.idle;
    const lam = placeName === 'cast' || placeName === 'push' || placeName === 'follow' ? 22 : 12;
    this.place.p.x = damp(this.place.p.x, PL.p[0], lam, dt);
    this.place.p.y = damp(this.place.p.y, PL.p[1], lam, dt);
    this.place.p.z = damp(this.place.p.z, PL.p[2], lam, dt);
    this.place.r.x = damp(this.place.r.x, PL.r[0], lam, dt);
    this.place.r.y = damp(this.place.r.y, PL.r[1], lam, dt);
    this.place.r.z = damp(this.place.r.z, PL.r[2], lam, dt);

    const moving = Math.min(1, speed / 6);
    this.bob += dt * (grounded ? (sprint ? 13 : 9) : 2) * Math.max(0.15, moving);
    const bx = Math.cos(this.bob) * 0.006 * moving, by = Math.abs(Math.sin(this.bob)) * 0.008 * moving;
    const breathe = Math.sin(this.time * 1.6) * 0.0025;
    this.kick = damp(this.kick, 0, 7, dt);
    this.shake = damp(this.shake, 0, 6, dt);
    const sh = this.shake;
    this.root.position.set(
      this.place.p.x + bx + (Math.random() - 0.5) * sh * 0.01,
      this.place.p.y - by + breathe + (sprint ? -0.02 : 0) + (Math.random() - 0.5) * sh * 0.01,
      this.place.p.z - this.kick * 0.08,
    );
    this.root.rotation.set(this.place.r.x + (sprint ? 0.25 : 0), this.place.r.y, this.place.r.z);

    if ((this.mode === 'draw' || this.mode === 'hold') && this.drawTarget && !this.override) {
      this.root.rotation.z += this.drawTarget.x * 1.2;
      this.root.rotation.y += this.drawTarget.x * 0.8;
      this.root.updateMatrixWorld(true);
      const tip = this.indexTip.getWorldPosition(this.tmp);
      this.camera.worldToLocal(tip);
      this.tipOffset = this.tipOffset || new THREE.Vector3();
      const a = 1 - Math.exp(-40 * dt);
      this.tipOffset.x += (this.drawTarget.x - tip.x) * a;
      this.tipOffset.y += (this.drawTarget.y - tip.y) * a;
      this.tipOffset.z += (this.drawTarget.z - tip.z) * a;
      this.root.position.add(this.tipOffset);
    } else if (this.tipOffset) {
      this.tipOffset.multiplyScalar(Math.exp(-10 * dt));
      this.root.position.add(this.tipOffset);
    }
  }

  tipWorld(out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.indexTip.getWorldPosition(out);
  }

  palmWorld(out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.wrist.localToWorld(out.set(0, -0.02, -0.07));
  }
}
