// Physics world: destructible convex pieces, static chunk batching, terrain,
// slicing / fracture / floating / rewind, and impact detection for sound.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  MAT, volumeCentroid, translateFaces, sliceFaces, fractureFaces, facesToGeometry, uniquePoints, radiusOf,
} from './convex.js';
import { RNG } from './rng.js';

const CHUNK = 36;
const MAX_DYNAMIC = 1300;
const DENSITY = { stone: 2.3, wood: 0.9, foliage: 0.35, cloud: 0.05, npc: 1.0 };
const NO_CONTACT = 0x00020000; // clouds: member of group 2, collide with nothing (rays still hit them)
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export async function initPhysics() { await RAPIER.init(); }
export { RAPIER };

let PID = 1;

export class World {
  constructor(scene, material) {
    this.scene = scene;
    this.material = material;
    this.rng = new RNG(99);
    this.physics = null;
    this.pieces = new Set();
    this.dynamic = new Set();
    this.byCollider = new Map();
    this.chunks = new Map();
    this.buildings = [];
    this.time = 0;
    this.timeStopped = false;
    this.queue = [];
    this.onImpact = null; // (piece, strength, position)
    this.onDust = null; // (position, size, kind)
    this.rewinding = null;
    this.acc = 0;
  }

  // ------------------------------------------------------------ lifecycle
  clear() {
    for (const p of this.pieces) { if (p.mesh) { this.scene.remove(p.mesh); } p.geom.dispose(); }
    for (const c of this.chunks.values()) if (c.mesh) { this.scene.remove(c.mesh); c.mesh.geometry.dispose(); }
    if (this.terrain) { this.scene.remove(this.terrain); this.terrain.geometry.dispose(); }
    this.pieces.clear(); this.dynamic.clear(); this.byCollider.clear(); this.chunks.clear();
    this.buildings = [];
    if (this.physics) this.physics.free();
    this.physics = new RAPIER.World({ x: 0, y: -13, z: 0 });
    this.time = 0; this.timeStopped = false; this.queue = []; this.rewinding = null;
  }

  build(city) {
    this.clear();
    this.city = city;
    this.buildTerrain(city);
    for (const b of city.buildings) {
      const B = { id: this.buildings.length, kind: b.kind, active: false, pieces: new Set(), seed: b.seed, sound: b.sound };
      this.buildings.push(B);
      const pos = new THREE.Vector3(b.x, b.y, b.z);
      const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot);
      for (const faces of b.parts) {
        const vc = volumeCentroid(faces);
        if (vc.volume < 1e-4) continue;
        const c = vc.centroid;
        translateFaces(faces, [-c[0], -c[1], -c[2]]);
        const wp = new THREE.Vector3(c[0], c[1], c[2]).applyQuaternion(quat).add(pos);
        this.addPiece({ faces, pos: wp, quat: quat.clone(), building: B, dynamic: false, home: true, volume: vc.volume });
      }
    }
    for (const c of this.chunks.values()) this.rebuildChunk(c);
    this.physics.step(); // build the query structures
  }

  buildTerrain(city) {
    const ext = city.extent, n = 120;
    const geo = new THREE.PlaneGeometry(ext * 2, ext * 2, n, n);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, city.heightAt(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const cnt = pos.count;
    geo.setAttribute('aTex', new THREE.BufferAttribute(new Float32Array(pos.array), 3));
    geo.setAttribute('aObjN', new THREE.BufferAttribute(new Float32Array(geo.attributes.normal.array), 3));
    geo.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(cnt).fill(MAT.GROUND), 1));
    geo.setAttribute('aBirth', new THREE.BufferAttribute(new Float32Array(cnt).fill(-1e4), 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(cnt).fill(0.013), 1));
    this.terrain = new THREE.Mesh(geo, this.material);
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
    // heightfield: rows along z, columns along x
    const heights = new Float32Array((n + 1) * (n + 1));
    for (let ix = 0; ix <= n; ix++) for (let iz = 0; iz <= n; iz++) {
      const x = -ext + (ix / n) * ext * 2, z = -ext + (iz / n) * ext * 2;
      heights[iz + ix * (n + 1)] = city.heightAt(x, z);
    }
    const body = this.physics.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.groundCollider = this.physics.createCollider(
      RAPIER.ColliderDesc.heightfield(n, n, heights, { x: ext * 2, y: 1, z: ext * 2 }).setFriction(0.9), body);
    // safety floor
    this.physics.createCollider(RAPIER.ColliderDesc.cuboid(ext * 3, 1, ext * 3).setTranslation(0, -30, 0), body);
  }

  // ------------------------------------------------------------ pieces
  kindOf(faces, building) {
    if (building?.kind === 'npc') return 'npc';
    if (faces.some((f) => f.m === MAT.CLOUD)) return 'cloud';
    if (faces.some((f) => f.m === MAT.FOLIAGE)) return 'foliage';
    if (faces.some((f) => f.m === MAT.MONOLITH)) return 'stone';
    return building?.sound === 'wood' && !faces.some((f) => f.m === MAT.BASE || f.m === MAT.WALL) ? 'wood' : 'stone';
  }

  addPiece({ faces, pos, quat, building, dynamic, kinematic, home, volume, seed, vel, angvel, birth }) {
    const vol = volume ?? volumeCentroid(faces).volume;
    const p = {
      id: PID++, faces, building, volume: vol, radius: radiusOf(faces),
      seed: seed ?? building?.seed ?? Math.random(), kind: this.kindOf(faces, building),
      dynamic: false, mesh: null, floatUntil: 0, prevVel: new THREE.Vector3(), lastSound: -1, born: this.time,
      home: null, chunk: null, kicked: 0,
    };
    if (home === true) p.home = { p: pos.clone(), q: quat.clone() };
    else if (home) p.home = home;
    p.geom = facesToGeometry(faces);
    const cnt = p.geom.attributes.position.count;
    p.geom.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(cnt).fill(p.seed), 1));
    const desc = (kinematic ? RAPIER.RigidBodyDesc.kinematicPositionBased() : dynamic ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.fixed())
      .setTranslation(pos.x, pos.y, pos.z).setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
      .setLinearDamping(0.05).setAngularDamping(0.15);
    p.body = this.physics.createRigidBody(desc);
    const pts = uniquePoints(faces);
    let cd = vol > 2e-3 && pts.length >= 12 ? RAPIER.ColliderDesc.convexHull(pts) : null;
    if (!cd) cd = RAPIER.ColliderDesc.ball(Math.max(0.05, Math.cbrt(vol) * 0.5));
    cd.setDensity(DENSITY[p.kind] ?? 1.5).setFriction(0.85).setRestitution(0.05);
    if (p.kind === 'cloud') cd.setCollisionGroups(NO_CONTACT);
    p.collider = this.physics.createCollider(cd, p.body);
    this.byCollider.set(p.collider.handle, p);
    this.pieces.add(p);
    building?.pieces.add(p);
    if (kinematic) {
      // posed every frame by its owner (villagers); becomes dynamic when activated
      this.makeMesh(p);
      p.kinematic = true;
    } else if (dynamic) {
      this.makeMesh(p);
      p.dynamic = true;
      this.dynamic.add(p);
      if (p.kind === 'cloud') { p.body.setGravityScale(0, true); p.body.setLinearDamping(0.25); p.body.setAngularDamping(0.4); }
      if (vel) p.body.setLinvel(vel, true);
      if (angvel) p.body.setAngvel(angvel, true);
    } else {
      this.addToChunk(p, pos);
    }
    return p;
  }

  makeMesh(p) {
    const m = new THREE.Mesh(p.geom, this.material);
    m.castShadow = p.volume > 0.08;
    m.receiveShadow = true;
    const t = p.body.translation(), r = p.body.rotation();
    m.position.set(t.x, t.y, t.z);
    m.quaternion.set(r.x, r.y, r.z, r.w);
    this.scene.add(m);
    p.mesh = m;
  }

  addToChunk(p, pos, prefix = '') {
    const key = `${p.kind === 'cloud' ? 'c:' : prefix}${Math.floor(pos.x / (p.kind === 'cloud' ? CHUNK * 4 : CHUNK))},${Math.floor(pos.z / (p.kind === 'cloud' ? CHUNK * 4 : CHUNK))}`;
    let c = this.chunks.get(key);
    if (!c) { c = { key, pieces: new Set(), mesh: null, dirty: true }; this.chunks.set(key, c); }
    c.pieces.add(p);
    c.dirty = true;
    p.chunk = c;
  }

  rebuildChunk(c) {
    c.dirty = false;
    if (c.mesh) { this.scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
    if (!c.pieces.size) return;
    let total = 0;
    for (const p of c.pieces) total += p.geom.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), tex = new Float32Array(total * 3);
    const mat = new Float32Array(total), bir = new Float32Array(total), sed = new Float32Array(total);
    let o = 0;
    const m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3();
    for (const p of c.pieces) {
      // settled debris: its own mesh goes once the merged one carries it
      if (p.settled && p.mesh) { this.scene.remove(p.mesh); p.mesh = null; }
      const t = p.body.translation(), r = p.body.rotation();
      m4.compose(_v.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _v2.set(1, 1, 1));
      n3.getNormalMatrix(m4);
      const g = p.geom.attributes;
      const n = g.position.count;
      for (let i = 0; i < n; i++) {
        _v.fromBufferAttribute(g.position, i).applyMatrix4(m4);
        pos[(o + i) * 3] = _v.x; pos[(o + i) * 3 + 1] = _v.y; pos[(o + i) * 3 + 2] = _v.z;
        _v.fromBufferAttribute(g.normal, i).applyMatrix3(n3).normalize();
        nor[(o + i) * 3] = _v.x; nor[(o + i) * 3 + 1] = _v.y; nor[(o + i) * 3 + 2] = _v.z;
      }
      tex.set(g.aTex.array, o * 3);
      mat.set(g.aMat.array, o); bir.set(g.aBirth.array, o); sed.set(g.aSeed.array, o);
      o += n;
    }
    // object-space normals are expected by the facade shader: keep the local ones in a separate attribute
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('aTex', new THREE.BufferAttribute(tex, 3));
    geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 1));
    geo.setAttribute('aBirth', new THREE.BufferAttribute(bir, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(sed, 1));
    // local (building) normals for texture orientation
    const lnor = new Float32Array(total * 3);
    o = 0;
    for (const p of c.pieces) { lnor.set(p.geom.attributes.aObjN.array, o * 3); o += p.geom.attributes.position.count; }
    geo.setAttribute('aObjN', new THREE.BufferAttribute(lnor, 3));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.staticMaterial || this.material);
    mesh.castShadow = !c.key.startsWith('c:'); mesh.receiveShadow = !c.key.startsWith('c:');
    this.scene.add(mesh);
    c.mesh = mesh;
  }

  removeFromChunk(p) {
    if (p.chunk) { p.chunk.pieces.delete(p); p.chunk.dirty = true; p.chunk = null; }
    p.settled = false;
  }

  // debris that has come to rest is drawn inside a merged 'd:' chunk instead of as its own mesh
  // (hundreds of resting pieces would otherwise cost one draw call each, twice with shadows)
  settle(p) {
    const t = p.body.translation();
    this.addToChunk(p, _v.set(t.x, t.y, t.z), 'd:');
    p.settled = true;
  }

  unsettle(p) {
    this.removeFromChunk(p);
    if (!p.mesh) this.makeMesh(p);
  }

  removePiece(p, dust = false) {
    if (!this.pieces.has(p)) return;
    if (dust && this.onDust) {
      const t = p.body.translation();
      this.onDust(new THREE.Vector3(t.x, t.y, t.z), Math.cbrt(p.volume), p.kind);
    }
    this.removeFromChunk(p);
    if (p.mesh) { this.scene.remove(p.mesh); p.mesh = null; }
    p.geom.dispose();
    this.byCollider.delete(p.collider.handle);
    this.physics.removeRigidBody(p.body);
    this.pieces.delete(p);
    this.dynamic.delete(p);
    p.building?.pieces.delete(p);
    p.dead = true;
  }

  makeDynamic(p) {
    if (p.dynamic || p.dead) return;
    this.removeFromChunk(p);
    p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    p.body.setGravityScale(p.kind === 'cloud' ? 0 : 1, true);
    if (p.kind === 'cloud') { p.body.setLinearDamping(0.25); p.body.setAngularDamping(0.4); }
    p.dynamic = true;
    p.kinematic = false;
    if (!p.mesh) this.makeMesh(p);
    this.dynamic.add(p);
    p.prevVel.set(0, 0, 0);
  }

  activate(p) {
    if (!p || p.dead) return;
    const B = p.building;
    if (B && !B.active) { B.active = true; for (const q of B.pieces) this.makeDynamic(q); B.onActivate?.(); }
    else this.makeDynamic(p);
  }

  // ------------------------------------------------------------ queries
  pos(p, out = new THREE.Vector3()) { const t = p.body.translation(); return out.set(t.x, t.y, t.z); }
  quat(p, out = new THREE.Quaternion()) { const r = p.body.rotation(); return out.set(r.x, r.y, r.z, r.w); }

  piecesInSphere(c, r) {
    const out = [];
    for (const p of this.pieces) {
      const t = p.body.translation();
      const dx = t.x - c.x, dy = t.y - c.y, dz = t.z - c.z;
      const rr = r + p.radius;
      if (dx * dx + dy * dy + dz * dz < rr * rr) out.push(p);
    }
    return out;
  }

  raycast(origin, dir, maxDist = 400, exclude) {
    const ray = new RAPIER.Ray(origin, dir);
    const hit = this.physics.castRayAndGetNormal(ray, maxDist, true, undefined, undefined, exclude);
    if (!hit) return null;
    const toi = hit.timeOfImpact ?? hit.toi;
    return {
      point: new THREE.Vector3(origin.x + dir.x * toi, origin.y + dir.y * toi, origin.z + dir.z * toi),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
      piece: this.byCollider.get(hit.collider.handle) || null,
      dist: toi,
    };
  }

  // raycast that skips colliders for which keep(handle) is false
  raycastFilter(origin, dir, maxDist, exclude, keep) {
    const ray = new RAPIER.Ray(origin, dir);
    const hit = this.physics.castRayAndGetNormal(ray, maxDist, true, undefined, undefined, exclude, undefined, (c) => keep(c.handle));
    if (!hit) return null;
    const toi = hit.timeOfImpact ?? hit.toi;
    return {
      point: new THREE.Vector3(origin.x + dir.x * toi, origin.y + dir.y * toi, origin.z + dir.z * toi),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
      piece: this.byCollider.get(hit.collider.handle) || null,
      dist: toi,
    };
  }

  // ------------------------------------------------------------ forces
  // Add a velocity change (m/s) and spin; queued while time is stopped.
  kick(p, dv, spin = null) {
    if (p.dead) return;
    this.activate(p);
    if (this.timeStopped) { this.queue.push({ p, dv: dv.clone(), spin: spin?.clone() }); return; }
    const m = p.body.mass();
    p.body.applyImpulse({ x: dv.x * m, y: dv.y * m, z: dv.z * m }, true);
    if (spin) {
      const lv = p.body.angvel();
      p.body.setAngvel({ x: lv.x + spin.x, y: lv.y + spin.y, z: lv.z + spin.z }, true);
    }
    p.kicked = this.time;
  }

  setFloat(p, dur, vel, spin) {
    if (p.dead) return;
    this.activate(p);
    p.floatUntil = this.time + dur;
    p.body.setGravityScale(0, true);
    p.body.setLinearDamping(0.9);
    p.body.setAngularDamping(0.6);
    if (this.timeStopped) { this.queue.push({ p, setVel: vel.clone(), spin: spin?.clone() }); return; }
    p.body.setLinvel(vel, true);
    if (spin) p.body.setAngvel(spin, true);
    p.kicked = this.time;
  }

  setTimeStopped(on) {
    this.timeStopped = on;
    if (!on) {
      for (const e of this.queue) {
        if (e.p.dead) continue;
        if (e.setVel) { e.p.body.setLinvel(e.setVel, true); if (e.spin) e.p.body.setAngvel(e.spin, true); continue; }
        const m = e.p.body.mass();
        e.p.body.applyImpulse({ x: e.dv.x * m, y: e.dv.y * m, z: e.dv.z * m }, true);
        if (e.spin) e.p.body.setAngvel(e.spin, true);
        e.p.kicked = this.time;
      }
      this.queue = [];
    }
  }

  // ------------------------------------------------------------ destruction
  childFrom(p, faces, birth, extraVel) {
    const vc = volumeCentroid(faces);
    const t = p.body.translation(), r = p.body.rotation();
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const c = vc.centroid;
    if (vc.volume < 0.012) {
      if (this.onDust) this.onDust(new THREE.Vector3(c[0], c[1], c[2]).applyQuaternion(q).add(_v.set(t.x, t.y, t.z)), Math.cbrt(vc.volume), p.kind);
      return null;
    }
    translateFaces(faces, [-c[0], -c[1], -c[2]]);
    const off = new THREE.Vector3(c[0], c[1], c[2]).applyQuaternion(q);
    const pos = off.clone().add(_v.set(t.x, t.y, t.z));
    let vel = null, angvel = null;
    if (p.dynamic) {
      const lv = p.body.linvel(), av = p.body.angvel();
      angvel = { x: av.x, y: av.y, z: av.z };
      const w = new THREE.Vector3(av.x, av.y, av.z).cross(off);
      vel = { x: lv.x + w.x, y: lv.y + w.y, z: lv.z + w.z };
    }
    if (extraVel) vel = { x: (vel?.x || 0) + extraVel.x, y: (vel?.y || 0) + extraVel.y, z: (vel?.z || 0) + extraVel.z };
    let home = null;
    if (p.home) home = { p: new THREE.Vector3(c[0], c[1], c[2]).applyQuaternion(p.home.q).add(p.home.p), q: p.home.q.clone() };
    const child = this.addPiece({
      faces,
      pos, quat: q, building: p.building, dynamic: true, home, volume: vc.volume, seed: p.seed, vel, angvel,
    });
    child.kind = p.kind;
    child.floatUntil = p.floatUntil;
    if (p.floatUntil > this.time || p.kind === 'cloud') { child.body.setGravityScale(0, true); child.body.setLinearDamping(p.kind === 'cloud' ? 0.25 : 0.9); child.body.setAngularDamping(0.6); }
    return child;
  }

  // Slice a piece by the world plane n·x = d. Returns [front, back] (either may be null) or null.
  slice(p, n, d, birth) {
    if (p.dead) return null;
    const t = p.body.translation(), r = p.body.rotation();
    const qi = _q.set(r.x, r.y, r.z, r.w).invert();
    const nl = _v.copy(n).applyQuaternion(qi);
    const dl = d - (n.x * t.x + n.y * t.y + n.z * t.z);
    const res = sliceFaces(p.faces, [nl.x, nl.y, nl.z], dl, birth, p.kind === 'cloud' ? MAT.CLOUD : MAT.CUT);
    if (!res) return null;
    if (p.building && !p.building.active) this.activate(p);
    const a = this.childFrom(p, res[0], birth);
    const b = this.childFrom(p, res[1], birth);
    this.removePiece(p);
    return [a, b];
  }

  fracture(p, focusWorld, count, birth) {
    if (p.dead) return [];
    const t = p.body.translation(), r = p.body.rotation();
    const qi = _q.set(r.x, r.y, r.z, r.w).invert();
    const fl = focusWorld ? _v.copy(focusWorld).sub(_v2.set(t.x, t.y, t.z)).applyQuaternion(qi) : null;
    const parts = fractureFaces(p.faces, count, this.rng, birth, fl ? [fl.x, fl.y, fl.z] : null, p.kind === 'cloud' ? MAT.CLOUD : MAT.CUT);
    if (parts.length < 2) { this.activate(p); return [p]; }
    if (p.building && !p.building.active) this.activate(p);
    const kids = [];
    for (const f of parts) { const k = this.childFrom(p, f, birth); if (k) kids.push(k); }
    this.removePiece(p);
    return kids;
  }

  // Send every piece back home (time rewind).
  rewind(duration = 1.8) {
    const list = [];
    for (const p of this.pieces) {
      if (!p.dynamic) continue;
      if (!p.home) { this.removePiece(p, true); continue; }
      if (p.settled) this.unsettle(p);
      const from = { p: this.pos(p), q: this.quat(p) };
      p.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
      p.floatUntil = 0;
      list.push({ p, from });
    }
    this.queue = [];
    this.rewinding = { list, t: 0, dur: duration };
    return list.length;
  }

  updateRewind(dt) {
    const R = this.rewinding;
    R.t += dt;
    const k = Math.min(1, R.t / R.dur);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    for (const { p, from } of R.list) {
      if (p.dead) continue;
      _v.lerpVectors(from.p, p.home.p, e);
      // arc upwards a bit so things fly back gracefully
      _v.y += Math.sin(e * Math.PI) * Math.min(8, from.p.distanceTo(p.home.p) * 0.25);
      _q.slerpQuaternions(from.q, p.home.q, e);
      p.body.setNextKinematicTranslation(_v);
      p.body.setNextKinematicRotation(_q);
      if (p.mesh) { p.mesh.position.copy(_v); p.mesh.quaternion.copy(_q); }
    }
    if (k >= 1) {
      for (const { p } of R.list) {
        if (p.dead) continue;
        p.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
        p.body.setTranslation(p.home.p, true);
        p.body.setRotation(p.home.q, true);
        p.body.setLinearDamping(0.05); p.body.setAngularDamping(0.15); p.body.setGravityScale(p.kind === 'cloud' ? 0 : 1, true);
        if (p.mesh) { this.scene.remove(p.mesh); p.mesh = null; }
        p.dynamic = false;
        this.dynamic.delete(p);
        this.addToChunk(p, p.home.p);
      }
      for (const B of this.buildings) B.active = false;
      this.rewinding = null;
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------ simulation
  step(dt) {
    if (this.rewinding) {
      this.updateRewind(dt);
      this.physics.step();
      return;
    }
    if (this.timeStopped || dt <= 0) return;
    this.time += dt;
    this.acc += dt;
    if (this.acc < 1 / 1200) return;
    this.physics.timestep = Math.min(this.acc, 1 / 30);
    this.acc = 0;
    this.physics.step();

    const now = this.time;
    let removeList = null;
    for (const p of this.dynamic) {
      const b = p.body;
      if (p.floatUntil && now > p.floatUntil) {
        p.floatUntil = 0;
        if (p.kind === 'cloud') { b.setLinearDamping(0.25); b.setAngularDamping(0.4); }
        else { b.setGravityScale(1, true); b.setLinearDamping(0.05); b.setAngularDamping(0.15); }
      }
      if (b.isSleeping()) {
        if (!p.settled && p.kind !== 'cloud' && !(p.floatUntil > now)) {
          if (!p.sleepAt) p.sleepAt = now;
          else if (now - p.sleepAt > 0.6) this.settle(p);
        }
        continue;
      }
      p.sleepAt = 0;
      if (p.settled) this.unsettle(p);
      const t = b.translation(), r = b.rotation();
      if (p.mesh) { p.mesh.position.set(t.x, t.y, t.z); p.mesh.quaternion.set(r.x, r.y, r.z, r.w); }
      if (t.y < -25) { (removeList ||= []).push(p); continue; }
      const v = b.linvel();
      const dvx = v.x - p.prevVel.x, dvy = v.y - p.prevVel.y, dvz = v.z - p.prevVel.z;
      const dvl = Math.sqrt(dvx * dvx + dvy * dvy + dvz * dvz);
      p.prevVel.set(v.x, v.y, v.z);
      if (p.kind !== 'cloud' && dvl > 3.2 && now - p.kicked > 0.12 && now - p.lastSound > 0.22 && this.onImpact) {
        p.lastSound = now;
        this.onImpact(p, dvl, _v.set(t.x, t.y, t.z));
      }
    }
    if (removeList) for (const p of removeList) this.removePiece(p);
    if (this.dynamic.size > MAX_DYNAMIC) this.cull();
  }

  cull() {
    const arr = [...this.dynamic].filter((p) => p.volume < 1.5 && !(p.floatUntil > this.time));
    arr.sort((a, b) => a.volume * (1 + (this.time - a.born) * -0.01) - b.volume * (1 + (this.time - b.born) * -0.01));
    const n = this.dynamic.size - MAX_DYNAMIC + 120;
    for (let i = 0; i < Math.min(n, arr.length); i++) this.removePiece(arr[i], true);
  }

  flushChunks(max = 6) {
    let k = 0;
    for (const c of this.chunks.values()) {
      if (c.dirty) { this.rebuildChunk(c); if (++k >= max) break; }
    }
  }

  stats() {
    let st = 0;
    for (const c of this.chunks.values()) if (c.mesh) st++;
    let settled = 0;
    for (const p of this.dynamic) if (p.settled) settled++;
    return { pieces: this.pieces.size, dynamic: this.dynamic.size, settled, chunks: st };
  }
}
