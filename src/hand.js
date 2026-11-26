// Procedural first-person right hand: palm, 5 articulated fingers, forearm and sleeve.
// It is drawn by the same ink shader as the world, so it gets hatching + outlines.
// Poses are blended with springs; while drawing, the index fingertip follows the brush.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MAT } from './convex.js';
import { damp } from './rng.js';

const seedFor = (id) => (id + 0.5) / 8 / 7.31;

function decorate(geo, mat, id) {
  const n = geo.attributes.position.count;
  const pos = geo.attributes.position.array;
  geo.setAttribute('aTex', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('aObjN', new THREE.BufferAttribute(new Float32Array(geo.attributes.normal.array), 3));
  geo.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(n).fill(mat), 1));
  geo.setAttribute('aBirth', new THREE.BufferAttribute(new Float32Array(n).fill(-1e4), 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n).fill(seedFor(id)), 1));
  return geo;
}

// [mcp, pip, dip] curls (rad) for index, middle, ring, pinky; spread per finger; thumb [opposition, curl1, curl2]
export const POSES = {
  relax: { f: [[0.32, 0.42, 0.3], [0.42, 0.52, 0.34], [0.52, 0.58, 0.38], [0.62, 0.62, 0.42]], s: [0.07, 0.02, -0.04, -0.1], t: [0.15, 0.25, 0.25] },
  point: { f: [[0.0, 0.04, 0.04], [1.45, 1.6, 1.05], [1.5, 1.6, 1.05], [1.5, 1.55, 1.0]], s: [0.02, 0.0, -0.02, -0.05], t: [0.75, 0.55, 0.45] },
  open: { f: [[-0.12, 0.0, 0.0], [-0.1, 0.0, 0.0], [-0.08, 0.0, 0.0], [-0.06, 0.0, 0.0]], s: [0.2, 0.05, -0.1, -0.26], t: [-0.3, 0.0, 0.05] },
  claw: { f: [[0.45, 1.05, 0.85], [0.5, 1.1, 0.85], [0.55, 1.1, 0.85], [0.6, 1.05, 0.8]], s: [0.2, 0.06, -0.08, -0.22], t: [0.1, 0.6, 0.6] },
  fist: { f: [[1.55, 1.75, 1.15], [1.6, 1.8, 1.15], [1.6, 1.8, 1.15], [1.6, 1.75, 1.1]], s: [0, 0, 0, 0], t: [0.95, 0.65, 0.55] },
  pinch: { f: [[0.75, 0.85, 0.55], [0.35, 0.4, 0.25], [0.3, 0.35, 0.25], [0.3, 0.3, 0.2]], s: [0.0, 0.05, 0.0, -0.08], t: [0.65, 0.25, 0.3] },
  two: { f: [[0.0, 0.04, 0.04], [0.0, 0.04, 0.04], [1.5, 1.6, 1.05], [1.5, 1.55, 1.0]], s: [0.1, -0.06, -0.02, -0.05], t: [0.8, 0.55, 0.45] },
  snap: { f: [[0.2, 0.25, 0.2], [1.2, 1.3, 0.9], [1.45, 1.5, 1.0], [1.5, 1.5, 1.0]], s: [0.05, 0.0, -0.02, -0.05], t: [0.55, 0.15, 0.1] },
};

// Wrist placements in camera space: position, euler (x, y, z)
const PLACE = {
  idle: { p: [0.15, -0.15, -0.27], r: [0.55, 0.5, -0.35] },
  draw: { p: [0.1, -0.1, -0.24], r: [0.85, 0.35, -0.25] },
  cast: { p: [0.06, -0.08, -0.33], r: [1.25, 0.15, -0.1] },
  push: { p: [0.05, -0.07, -0.32], r: [1.45, 0.05, 0.0] },
  raise: { p: [0.12, -0.06, -0.3], r: [1.7, 0.3, -0.2] },
  hidden: { p: [0.18, -0.4, -0.2], r: [0.2, 0.4, -0.4] },
};

export class Hand {
  constructor(camera, material) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.scale.setScalar(0.72);
    camera.add(this.root);
    this.material = material;
    this.fingers = [];
    this.thumb = [];
    this.build();
    // animated state
    this.pose = JSON.parse(JSON.stringify(POSES.relax));
    this.targetPose = 'relax';
    this.place = { p: new THREE.Vector3(...PLACE.idle.p), r: new THREE.Euler(...PLACE.idle.r) };
    this.placeTarget = 'idle';
    this.mode = 'idle';
    this.drawTarget = null; // camera-space point for the fingertip
    this.time = 0;
    this.kick = 0; // forward thrust impulse
    this.shake = 0;
    this.bob = 0;
    this.override = null; // {pose, place, until}
    this.tmp = new THREE.Vector3();
  }

  build() {
    const add = (geo, matId, id, parent, pos = [0, 0, 0]) => {
      decorate(geo, matId, id);
      const m = new THREE.Mesh(geo, this.material);
      m.position.set(...pos);
      m.castShadow = false; m.receiveShadow = true;
      m.frustumCulled = false;
      parent.add(m);
      return m;
    };
    this.wrist = new THREE.Group();
    this.root.add(this.wrist);
    // palm
    const palm = new RoundedBoxGeometry(0.084, 0.03, 0.098, 3, 0.013);
    palm.translate(0, 0, -0.05);
    add(palm, MAT.SKIN, 0, this.wrist);
    // knuckle ridge
    const kn = new THREE.CapsuleGeometry(0.012, 0.06, 4, 10); kn.rotateZ(Math.PI / 2); kn.translate(0, 0.004, -0.092);
    add(kn, MAT.SKIN, 1, this.wrist);
    // forearm + sleeve
    const arm = new THREE.CylinderGeometry(0.026, 0.034, 0.16, 18, 1, true); arm.rotateX(Math.PI / 2); arm.translate(0, -0.002, 0.07);
    add(arm, MAT.SKIN, 2, this.wrist);
    const sleeve = new THREE.CylinderGeometry(0.042, 0.06, 0.5, 20, 3); sleeve.rotateX(Math.PI / 2); sleeve.translate(0, 0, 0.32);
    // ragged hem
    const sp = sleeve.attributes.position;
    for (let i = 0; i < sp.count; i++) if (sp.getZ(i) < 0.1) sp.setZ(i, sp.getZ(i) + Math.sin(i * 2.3) * 0.008);
    sleeve.computeVertexNormals();
    add(sleeve, MAT.SLEEVE, 3, this.wrist);
    const cuff = new THREE.TorusGeometry(0.045, 0.009, 8, 22); cuff.translate(0, 0, 0.075);
    add(cuff, MAT.SLEEVE, 4, this.wrist);

    const specs = [
      { at: [-0.029, 0.003, -0.094], len: [0.045, 0.027, 0.021], rad: [0.0096, 0.0089, 0.008] },
      { at: [-0.009, 0.004, -0.098], len: [0.049, 0.03, 0.022], rad: [0.0099, 0.0091, 0.0082] },
      { at: [0.011, 0.003, -0.095], len: [0.046, 0.028, 0.021], rad: [0.0094, 0.0086, 0.0078] },
      { at: [0.03, 0.0, -0.087], len: [0.035, 0.022, 0.019], rad: [0.0084, 0.0077, 0.007] },
    ];
    specs.forEach((s, fi) => {
      const joints = [];
      let parent = this.wrist, pos = s.at;
      for (let k = 0; k < 3; k++) {
        const j = new THREE.Group();
        j.position.set(...pos);
        parent.add(j);
        const g = new THREE.CapsuleGeometry(s.rad[k], s.len[k], 4, 10);
        g.rotateX(-Math.PI / 2); g.translate(0, 0, -s.len[k] / 2);
        add(g, MAT.SKIN, 5 + ((fi + k) % 3), j);
        joints.push(j);
        parent = j; pos = [0, 0, -s.len[k]];
      }
      const tip = new THREE.Object3D(); tip.position.set(0, 0, -s.len[2] - s.rad[2]); joints[2].add(tip);
      this.fingers.push({ joints, tip });
    });
    this.indexTip = this.fingers[0].tip;

    // thumb: base frame turned toward the palm side
    const tb = new THREE.Group();
    tb.position.set(-0.034, -0.008, -0.028);
    tb.rotation.set(-0.35, 0.75, 0.9, 'YXZ');
    this.wrist.add(tb);
    const tl = [0.04, 0.032, 0.026], tr = [0.0125, 0.0108, 0.0095];
    let parent = tb;
    for (let k = 0; k < 3; k++) {
      const j = new THREE.Group();
      if (k > 0) j.position.set(0, 0, -tl[k - 1]);
      parent.add(j);
      const g = new THREE.CapsuleGeometry(tr[k], tl[k], 4, 10);
      g.rotateX(-Math.PI / 2); g.translate(0, 0, -tl[k] / 2);
      add(g, MAT.SKIN, 1 + k, j);
      this.thumb.push(j);
      parent = j;
    }
    this.thumbBase = tb;
  }

  setVisible(v) { this.root.visible = v; }

  // transient gesture: pose + placement for `dur` seconds
  gesture(pose, place = 'cast', dur = 0.6, kick = 0) {
    this.override = { pose, place, until: this.time + dur };
    this.kick = Math.max(this.kick, kick);
  }

  setMode(mode) { this.mode = mode; }

  update(dt, { speed = 0, grounded = true, sprint = false } = {}) {
    this.time += dt;
    let poseName = 'relax', placeName = 'idle';
    if (this.mode === 'draw') { poseName = 'point'; placeName = 'draw'; }
    if (this.mode === 'hold') { poseName = 'claw'; placeName = 'draw'; }
    if (this.override) {
      if (this.time > this.override.until) this.override = null;
      else { poseName = this.override.pose; placeName = this.override.place; }
    }
    // blend pose
    const P = POSES[poseName] || POSES.relax;
    const k = 18;
    for (let f = 0; f < 4; f++) {
      for (let j = 0; j < 3; j++) this.pose.f[f][j] = damp(this.pose.f[f][j], P.f[f][j], k, dt);
      this.pose.s[f] = damp(this.pose.s[f], P.s[f], k, dt);
    }
    for (let j = 0; j < 3; j++) this.pose.t[j] = damp(this.pose.t[j], P.t[j], k, dt);
    const tremble = this.mode === 'hold' ? 0.04 : 0;
    this.fingers.forEach((fg, f) => {
      fg.joints[0].rotation.set(-this.pose.f[f][0] + Math.sin(this.time * 31 + f) * tremble, this.pose.s[f], 0);
      fg.joints[1].rotation.set(-this.pose.f[f][1], 0, 0);
      fg.joints[2].rotation.set(-this.pose.f[f][2], 0, 0);
    });
    this.thumbBase.rotation.set(-0.35 - this.pose.t[0] * 0.25, 0.75 - this.pose.t[0] * 0.55, 0.9 + this.pose.t[0] * 0.5, 'YXZ');
    this.thumb[1].rotation.set(-this.pose.t[1], 0, 0);
    this.thumb[2].rotation.set(-this.pose.t[2], 0, 0);

    // placement
    const PL = PLACE[placeName] || PLACE.idle;
    const lam = placeName === 'cast' || placeName === 'push' ? 22 : 12;
    this.place.p.x = damp(this.place.p.x, PL.p[0], lam, dt);
    this.place.p.y = damp(this.place.p.y, PL.p[1], lam, dt);
    this.place.p.z = damp(this.place.p.z, PL.p[2], lam, dt);
    this.place.r.x = damp(this.place.r.x, PL.r[0], lam, dt);
    this.place.r.y = damp(this.place.r.y, PL.r[1], lam, dt);
    this.place.r.z = damp(this.place.r.z, PL.r[2], lam, dt);

    // walk bob / breathing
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

    // draw mode: move the whole hand so the index tip sits on the brush point
    if ((this.mode === 'draw' || this.mode === 'hold') && this.drawTarget && !this.override) {
      // tilt the wrist a little with the stroke
      this.root.rotation.z += this.drawTarget.x * 1.2;
      this.root.rotation.y += this.drawTarget.x * 0.8;
      this.root.updateMatrixWorld(true);
      const tip = this.indexTip.getWorldPosition(this.tmp);
      this.camera.worldToLocal(tip);
      const dx = this.drawTarget.x - tip.x, dy = this.drawTarget.y - tip.y, dz = this.drawTarget.z - tip.z;
      this.tipOffset = this.tipOffset || new THREE.Vector3();
      this.tipOffset.x = damp(this.tipOffset.x, this.tipOffset.x + dx, 40, dt);
      this.tipOffset.y = damp(this.tipOffset.y, this.tipOffset.y + dy, 40, dt);
      this.tipOffset.z = damp(this.tipOffset.z, this.tipOffset.z + dz, 40, dt);
      this.root.position.add(this.tipOffset);
    } else if (this.tipOffset) {
      this.tipOffset.multiplyScalar(Math.exp(-10 * dt));
      this.root.position.add(this.tipOffset);
    }
  }

  // world-space position of the index fingertip (for spawning effects)
  tipWorld(out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.indexTip.getWorldPosition(out);
  }

  palmWorld(out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.wrist.localToWorld(out.set(0, -0.02, -0.07));
  }
}
