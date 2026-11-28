// Villagers: small convex figures that stroll the streets, stop to chat, flee from magic and,
// like everything else in the city, can be sliced, blasted, frozen and flung.
//
// Alive, each body part is a kinematic piece posed every frame (walk cycle, idle sway, panic with
// the arms up). The figure is a "building" in the world's sense: the moment any spell touches one
// part, World.activate turns every part into a loose dynamic piece (a rag of convex blocks that
// keeps the walking velocity) and calls onActivate, which ends the villager. Cut faces use the
// usual ink cap (no gore: the inside of a villager is ink). Dead villagers come back after a while,
// away from the player; Rebobinar brings them all back at once.
import * as THREE from 'three';
import { MAT, box, hullFromPoints, volumeCentroid, translateFaces } from './convex.js';
import { RNG } from './rng.js';
import { SPRITE } from './vfx.js';
import { PLANET } from './planet.js';

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const COUNT = { small: 14, medium: 24, large: 34 };
const RESPAWN = 22; // seconds

// a lumpy convex blob (heads, hands): points on a squashed sphere
function blob(rng, cx, cy, cz, rx, ry, rz, n = 14) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n * 2 - 1, a = i * 2.39996 + rng.range(-0.2, 0.2), s = Math.sqrt(1 - u * u);
    const k = rng.range(0.92, 1.06);
    pts.push([cx + Math.cos(a) * s * rx * k, cy + u * ry * k, cz + Math.sin(a) * s * rz * k]);
  }
  return pts;
}

// a tapered block: bottom rectangle (half sizes bx, bz) at y0, top (tx, tz) at y1, top shifted by (sx, sz)
function taper(x, z, y0, y1, bx, bz, tx, tz, mat, sx = 0, sz = 0) {
  return hullFromPoints([
    [x - bx, y0, z - bz], [x + bx, y0, z - bz], [x + bx, y0, z + bz], [x - bx, y0, z + bz],
    [x - tx + sx, y1, z - tz + sz], [x + tx + sx, y1, z - tz + sz], [x + tx + sx, y1, z + tz + sz], [x - tx + sx, y1, z + tz + sz],
  ], mat);
}

// body plan in local space: feet at y=0, facing +z. Every part hangs from a joint.
function villager(rng) {
  const S = rng.chance(0.15) ? rng.range(0.72, 0.82) : rng.range(0.92, 1.08); // a few children
  const wide = rng.range(0.9, 1.15);
  const robe = rng.chance(0.4);
  const parts = [];
  const add = (joint, faces) => parts.push({ joint, faces });
  const hip = 0.82 * S, sh = 1.4 * S, neck = 1.47 * S;
  // legs (dark hose and boots)
  for (const sd of [-1, 1]) {
    add(sd < 0 ? 'hipL' : 'hipR', taper(sd * 0.1 * S * wide, 0.01, 0, hip, 0.075 * S, 0.1 * S, 0.085 * S, 0.09 * S, MAT.DARK));
  }
  // body: tunic, or a long robe that hides most of the legs
  add('root', taper(0, 0, hip - 0.04 * S, sh, 0.18 * S * wide, 0.11 * S, 0.23 * S * wide, 0.12 * S, MAT.SLEEVE, 0, -0.015));
  if (robe) add('root', taper(0, 0, 0.22 * S, hip, 0.27 * S * wide, 0.2 * S, 0.19 * S * wide, 0.12 * S, MAT.SLEEVE));
  // arms and hands
  for (const sd of [-1, 1]) {
    const x = sd * 0.285 * S * wide, j = sd < 0 ? 'shL' : 'shR';
    add(j, taper(x, 0, sh - 0.58 * S, sh + 0.02 * S, 0.055 * S, 0.06 * S, 0.07 * S, 0.07 * S, MAT.SLEEVE, sd * 0.01, 0));
    add(j, hullFromPoints(blob(rng, x, sh - 0.66 * S, 0.01, 0.05 * S, 0.075 * S, 0.05 * S, 10), MAT.SKIN));
  }
  // head
  add('neck', hullFromPoints([
    ...blob(rng, 0, neck + 0.14 * S, 0.01, 0.105 * S, 0.135 * S, 0.115 * S, 16),
    [0, neck + 0.12 * S, 0.14 * S], // nose
  ], MAT.SKIN));
  // hats: pointed, wide brim, hood, or bare
  const r = rng.next();
  if (r < 0.28) {
    const pts = [];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; pts.push([Math.cos(a) * 0.15 * S, neck + 0.21 * S, Math.sin(a) * 0.15 * S]); }
    pts.push([rng.range(-0.06, 0.06) * S, neck + rng.range(0.5, 0.62) * S, -0.06 * S]);
    add('neck', hullFromPoints(pts, MAT.DARK));
  } else if (r < 0.48) {
    const pts = [];
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; pts.push([Math.cos(a) * 0.26 * S, neck + 0.22 * S, Math.sin(a) * 0.26 * S]); pts.push([Math.cos(a) * 0.12 * S, neck + 0.33 * S, Math.sin(a) * 0.12 * S]); }
    add('neck', hullFromPoints(pts, MAT.WOOD));
  } else if (r < 0.68) {
    add('neck', taper(0, -0.03 * S, neck + 0.02 * S, neck + 0.32 * S, 0.16 * S, 0.15 * S, 0.1 * S, 0.12 * S, MAT.SLEEVE, 0, -0.04 * S));
  }
  const joints = {
    root: [0, hip, 0], hipL: [-0.1 * S * wide, hip, 0], hipR: [0.1 * S * wide, hip, 0],
    shL: [-0.285 * S * wide, sh, 0], shR: [0.285 * S * wide, sh, 0], neck: [0, neck, 0],
  };
  return { parts, joints, S, robe };
}

export class NPCs {
  constructor(g) {
    this.g = g;
    this.list = [];
    this.alarms = [];
    this.rng = new RNG(4242);
  }

  get world() { return this.g.world; }

  // after World.build: index the streets and populate them
  spawnAll(city, sizeName = 'medium') {
    this.city = city;
    this.list = [];
    this.alarms = [];
    this.rng = new RNG(city.R * 1000 | 0);
    this.streets = city.streets.filter((s) => s.pts.length >= 2);
    // spatial index of street points, for switching streets at crossings
    this.grid = new Map();
    this.streets.forEach((s, si) => s.pts.forEach((p, i) => {
      const k = `${Math.floor(p[0] / 8)},${Math.floor(p[1] / 8)}`;
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push([si, i]);
    }));
    const n = COUNT[sizeName] ?? COUNT.medium;
    for (let i = 0; i < n; i++) this.spawn();
  }

  // a new villager somewhere on a street (away from `avoid` if given)
  spawn(avoid = null, minDist = 0) {
    const rng = this.rng, W = this.world;
    if (!this.streets?.length) return null;
    let si = 0, i = 0, P = null;
    for (let tries = 0; tries < 30; tries++) {
      si = rng.int(0, this.streets.length - 1);
      const s = this.streets[si];
      i = rng.int(0, s.pts.length - 2);
      P = s.pts[i];
      if (!avoid || PLANET.toWorld(P[0], 0, P[1], _v).distanceTo(avoid) > minDist) break;
    }
    const s = this.streets[si];
    const plan = villager(rng);
    const B = { id: W.buildings.length, kind: 'npc', active: false, pieces: new Set(), seed: rng.next(), sound: 'npc' };
    W.buildings.push(B);
    const npc = {
      B, plan, parts: [], dead: false, deadT: 0,
      si, i, dir: rng.chance(0.5) ? 1 : -1, side: rng.range(-1, 1) * Math.max(0, s.w * 0.5 - 0.7),
      x: P[0], z: P[1], y: this.city.heightAt(P[0], P[1]), yaw: 0,
      speed: rng.range(1.0, 1.5) * (plan.S < 0.85 ? 1.15 : 1), phase: rng.range(0, 6.28),
      pause: rng.chance(0.3) ? rng.range(1, 6) : 0, fear: 0, from: new THREE.Vector3(), vel: new THREE.Vector3(),
      look: rng.range(-0.4, 0.4), wp: new THREE.Vector3(), wvel: new THREE.Vector3(), scale: 1,
    };
    if (npc.dir < 0) npc.i = Math.min(s.pts.length - 1, npc.i + 1);
    const seed = rng.next();
    for (const part of plan.parts) {
      const vc = volumeCentroid(part.faces);
      if (vc.volume < 1e-5) continue;
      const c = vc.centroid;
      translateFaces(part.faces, [-c[0], -c[1], -c[2]]);
      const j = plan.joints[part.joint];
      const off = new THREE.Vector3(c[0] - j[0], c[1] - j[1], c[2] - j[2]);
      const p = W.addPiece({
        faces: part.faces, pos: PLANET.toWorld(npc.x, npc.y + c[1], npc.z), quat: PLANET.frame(npc.x, npc.z),
        building: B, kinematic: true, volume: vc.volume, seed,
      });
      npc.parts.push({ p, joint: part.joint, off });
    }
    B.onActivate = () => this.kill(npc);
    this.list.push(npc);
    this.pose(npc, 0);
    return npc;
  }

  // something touched it: the parts are already loose dynamic pieces
  kill(npc) {
    if (npc.dead) return;
    npc.dead = true;
    npc.deadT = 0;
    const g = this.g;
    const up = PLANET.up(npc.wp);
    for (const { p } of npc.parts) {
      if (p.dead) continue;
      p.body.setLinvel({ x: npc.wvel.x + up.x * 0.6, y: npc.wvel.y + up.y * 0.6, z: npc.wvel.z + up.z * 0.6 }, true);
      p.body.setAngvel({ x: (Math.random() - 0.5) * 3, y: (Math.random() - 0.5) * 2, z: (Math.random() - 0.5) * 3 }, true);
    }
    PLANET.toWorld(npc.x, npc.y + 1.1 * npc.plan.S * npc.scale, npc.z, _v);
    // ink, not blood: a splash of the drawing's own ink
    const ink = g.inkColor?.() || [0.1, 0.1, 0.1];
    g.vfx.burst(_v.clone(), 14, { sprite: SPRITE.INK, color: ink, size: 0.35, size1: 0.12, life: 0.9, speed: 5, up: 0.6, alpha: 0.9, add: 0, grav: 9, radius: 0.4 });
    g.vfx.emit({ pos: _v.clone(), sprite: SPRITE.HATCHPUFF, color: ink, size: 0.6, size1: 2.0, life: 1.0, alpha: 0.35, add: 0, vel: up.clone().multiplyScalar(0.6) });
    g.audio?.play('ink_splash', { pos: _v.clone(), volume: 0.7, vary: 0.15, cat: 'impact', max: 4 });
    this.alarm(_v, 26, 1.0);
  }

  // Encolher / Aumentar on a villager: rebuild each body part at the new size, same pose
  rescale(npc, k) {
    if (npc.dead) return;
    const W = this.world;
    const S = Math.max(0.15, Math.min(6, npc.scale * k)) / npc.scale;
    if (Math.abs(S - 1) < 1e-3) return;
    npc.scale *= S;
    for (const j of Object.values(npc.plan.joints)) { j[0] *= S; j[1] *= S; j[2] *= S; }
    npc.plan.S *= S;
    for (const part of npc.parts) {
      const p = part.p;
      if (p.dead) continue;
      const faces = p.faces.map((f) => ({ ...f, v: f.v.map((v) => [v[0] * S, v[1] * S, v[2] * S]), t: (f.t || f.v).map((v) => [v[0], v[1], v[2]]) }));
      const np = W.addPiece({ faces, pos: W.pos(p), quat: W.quat(p), building: npc.B, kinematic: true, volume: p.volume * S * S * S, seed: p.seed });
      W.removePiece(p);
      part.p = np;
      part.off.multiplyScalar(S);
    }
    npc.speed *= Math.sqrt(S);
    this.pose(npc, 0);
  }

  // anyone near pos runs away from it
  alarm(pos, radius, strength = 1) {
    let gasped = false;
    for (const n of this.list) {
      if (n.dead) continue;
      const d = n.wp.distanceTo(pos);
      if (d > radius) continue;
      // the first villager to notice gasps (not too often)
      const now = performance.now();
      if (!gasped && n.fear <= 0 && now - (this.lastGasp || 0) > 2500) {
        gasped = true; this.lastGasp = now;
        this.g.audio?.play('gasp', { pos: n.wp.clone(), volume: 0.75, vary: 0.12, ref: 10, cat: 'gasp', max: 2 });
      }
      const f = strength * (1 - d / radius) * 1.6 + 0.5;
      if (f > n.fear) { const fl = PLANET.toFlat(pos); n.fear = Math.min(8, f * 5); n.from.set(fl.x, 0, fl.z); n.pause = 0; }
    }
  }

  // Rebobinar: loose villager parts are swept away by World.rewind; bring everyone back
  onRewind() {
    const dead = this.list.filter((n) => n.dead);
    this.list = this.list.filter((n) => !n.dead);
    for (let i = 0; i < dead.length; i++) this.spawn();
  }

  update(dt, camPos) {
    if (!this.city) return;
    if (dt <= 0) return;
    let respawn = 0;
    for (let k = this.list.length - 1; k >= 0; k--) {
      const n = this.list[k];
      if (n.dead) {
        n.deadT += dt;
        if (n.deadT > RESPAWN) { this.list.splice(k, 1); respawn++; }
        continue;
      }
      // a part may have been removed (culled, fell through): treat the villager as gone
      if (n.parts.some((q) => q.p.dead)) { this.world.activate(n.parts.find((q) => !q.p.dead)?.p); n.dead = true; continue; }
      const far = camPos && n.wp.distanceToSquared(camPos) > 160 * 160;
      if (far && (n.skip = ((n.skip || 0) + 1) % 4)) { n.acc = (n.acc || 0) + dt; continue; }
      const step = dt + (n.acc || 0); n.acc = 0;
      this.walk(n, step);
      this.pose(n, step);
    }
    for (let i = 0; i < respawn; i++) this.spawn(camPos, 45);
  }

  walk(n, dt) {
    const s = this.streets[n.si];
    if (!s) return;
    n.fear = Math.max(0, n.fear - dt);
    const scared = n.fear > 0;
    if (n.pause > 0 && !scared) { n.pause -= dt; n.vel.set(0, 0, 0); return; }
    // fleeing: walk the street in whichever direction leads away from the danger
    if (scared && !n.fled) {
      const a = s.pts[Math.max(0, Math.min(s.pts.length - 1, n.i))];
      const awayNow = Math.hypot(a[0] - n.from.x, a[1] - n.from.z) - Math.hypot(n.x - n.from.x, n.z - n.from.z);
      if (awayNow < 0) this.turn(n);
      n.fled = true;
    }
    if (!scared) n.fled = false;
    const sp = scared ? n.speed * 3.2 : n.speed;
    let left = sp * dt, guard = 0;
    while (left > 0 && guard++ < 4) {
      const T = s.pts[n.i];
      // the street's side lane for this villager
      const P0 = s.pts[Math.max(0, Math.min(s.pts.length - 1, n.i - n.dir))] || T;
      let dx = T[0] - P0[0], dz = T[1] - P0[1];
      const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const tx = T[0] - dz * n.side, tz = T[1] + dx * n.side;
      const ex = tx - n.x, ez = tz - n.z, d = Math.hypot(ex, ez);
      if (d <= left || d < 0.05) {
        n.x = tx; n.z = tz; left -= d;
        this.next(n);
        if (n.pause > 0 && !scared) break;
      } else {
        n.x += (ex / d) * left; n.z += (ez / d) * left;
        n.vel.set((ex / d) * sp, 0, (ez / d) * sp);
        const yaw = Math.atan2(ex, ez);
        let dy = yaw - n.yaw; dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
        n.yaw += dy * Math.min(1, dt * (scared ? 12 : 6));
        left = 0;
      }
    }
    n.y = this.city.heightAt(n.x, n.z);
  }

  turn(n) {
    const s = this.streets[n.si];
    n.dir = -n.dir;
    n.i = Math.max(0, Math.min(s.pts.length - 1, n.i + n.dir));
  }

  next(n) {
    const rng = this.rng, s = this.streets[n.si];
    // at a crossing, sometimes take the other street
    if (rng.chance(0.25)) {
      const p = s.pts[n.i];
      const cand = [];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        for (const [si, i] of this.grid.get(`${Math.floor(p[0] / 8) + a},${Math.floor(p[1] / 8) + b}`) || []) {
          if (si === n.si) continue;
          const q = this.streets[si].pts[i];
          if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 6) cand.push([si, i]);
        }
      }
      if (cand.length) {
        const [si, i] = cand[rng.int(0, cand.length - 1)];
        const S2 = this.streets[si];
        n.si = si; n.dir = rng.chance(0.5) ? 1 : -1;
        n.i = Math.max(0, Math.min(S2.pts.length - 1, i + n.dir));
        n.side = rng.range(-1, 1) * Math.max(0, S2.w * 0.5 - 0.7);
        return;
      }
    }
    let i = n.i + n.dir;
    if (i < 0 || i >= s.pts.length) {
      if (s.closed) i = (i + s.pts.length) % s.pts.length;
      else { n.dir = -n.dir; i = n.i + n.dir; }
    }
    n.i = Math.max(0, Math.min(s.pts.length - 1, i));
    if (n.fear <= 0 && rng.chance(0.08)) n.pause = rng.range(2, 6); // stop for a chat
  }

  // place every part from the body's joints
  pose(n, dt) {
    n.phase += dt * (n.vel.lengthSq() > 0.01 ? Math.sqrt(n.vel.lengthSq()) * 4.2 / n.plan.S : 0);
    const moving = n.vel.lengthSq() > 0.01 && !(n.pause > 0 && n.fear <= 0);
    const scared = n.fear > 0;
    const t = this.world.time;
    const sw = moving ? Math.sin(n.phase) : 0;
    const amp = scared ? 0.75 : 0.45;
    const bob = moving ? Math.abs(Math.cos(n.phase)) * 0.05 * n.plan.S : Math.sin(t * 1.3 + n.look * 9) * 0.008;
    const rotJ = {
      root: [moving ? 0.06 + (scared ? 0.12 : 0) : 0, Math.sin(n.phase) * 0.06, 0],
      hipL: [sw * amp, 0, 0], hipR: [-sw * amp, 0, 0],
      shL: scared ? [-2.6 + Math.sin(t * 17 + 1) * 0.35, 0, -0.3] : [-sw * amp * 0.8, 0, -0.06],
      shR: scared ? [-2.5 + Math.sin(t * 15) * 0.35, 0, 0.3] : [sw * amp * 0.8, 0, 0.06 + (!moving ? Math.sin(t * 2.1 + n.look * 5) * 0.08 : 0)],
      neck: [scared ? -0.2 : 0, moving ? 0 : Math.sin(t * 0.7 + n.look * 7) * 0.5, 0],
    };
    const base = PLANET.frame(n.x, n.z, _q2).multiply(new THREE.Quaternion().setFromAxisAngle(AY, n.yaw));
    const origin = PLANET.toWorld(n.x, n.y, n.z, n.wp);
    n.wvel.copy(n.vel).applyQuaternion(PLANET.frame(n.x, n.z));
    const J = n.plan.joints;
    for (const part of n.parts) {
      const p = part.p;
      if (p.dead) continue;
      const r = rotJ[part.joint];
      const jq = _q.setFromAxisAngle(AX, r[0]);
      if (r[1]) jq.multiply(new THREE.Quaternion().setFromAxisAngle(AY, r[1]));
      if (r[2]) jq.multiply(new THREE.Quaternion().setFromAxisAngle(AZ, r[2]));
      // the whole upper body leans with the root
      let q = jq;
      if (part.joint === 'shL' || part.joint === 'shR' || part.joint === 'neck') {
        const rq = new THREE.Quaternion().setFromAxisAngle(AX, rotJ.root[0]);
        q = rq.multiply(jq);
      }
      const j = J[part.joint];
      _v2.set(j[0], j[1], j[2]);
      if (part.joint === 'shL' || part.joint === 'shR' || part.joint === 'neck') {
        // joints above the hip swing about it with the lean
        _v2.y -= J.root[1];
        _v2.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(AX, rotJ.root[0]));
        _v2.y += J.root[1];
      }
      _v2.y += bob;
      _v.copy(part.off).applyQuaternion(q).add(_v2);
      _v.applyQuaternion(base).add(origin);
      const wq = base.clone().multiply(q);
      p.body.setNextKinematicTranslation(_v);
      p.body.setNextKinematicRotation(wq);
      if (p.mesh) { p.mesh.position.copy(_v); p.mesh.quaternion.copy(wq); }
    }
  }

  stats() {
    let alive = 0;
    for (const n of this.list) if (!n.dead) alive++;
    return alive;
  }
}
