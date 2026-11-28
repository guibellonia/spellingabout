// First-person controller on Rapier's kinematic character controller, on a round world.
// "Up" is away from the centre of whatever body pulls hardest (home planet or another planet);
// the view frame is carried along as you walk so the horizon never spins. Walk / sprint / jump,
// fly (F or double-tap Space; speed grows with altitude so you can leave orbit), dash (Q), and a
// size factor for the shrink/grow spell.
import * as THREE from 'three';
import { RAPIER } from './world.js';
import { PLANET } from './planet.js';
import { damp, clamp } from './rng.js';

const HALF = 0.5, RAD = 0.36, EYE = 0.62;
const Y = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ');

export class Player {
  constructor(camera) {
    this.camera = camera;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.frame = new THREE.Quaternion(); // tangent frame: local +Y = up
    this.yaw = 0; this.pitch = 0;
    this.fly = false;
    this.grounded = false;
    this.bob = 0;
    this.speed = 0;
    this.sprint = false;
    this.spawnPoint = new THREE.Vector3();
    this.spawnFrame = new THREE.Quaternion();
    this.lastSpace = 0;
    this.coyote = 0;
    this.scale = 1;
    this.speedMul = 1; // godly speed
    this.dashV = new THREE.Vector3();
    this.dashT = 0;
    this.altitude = 0;
  }

  attach(world) {
    this.world = world;
    const ph = world.physics;
    this.ctrl = ph.createCharacterController(0.03);
    this.ctrl.setApplyImpulsesToDynamicBodies(true);
    this.ctrl.setCharacterMass(90);
    this.ctrl.setMaxSlopeClimbAngle((55 * Math.PI) / 180);
    this.ctrl.setMinSlopeSlideAngle((65 * Math.PI) / 180);
    this.collider = null;
    this.makeCollider();
  }

  makeCollider() {
    const ph = this.world.physics, s = this.scale;
    if (this.collider) ph.removeCollider(this.collider, false);
    this.collider = ph.createCollider(RAPIER.ColliderDesc.capsule(HALF * s, RAD * s).setTranslation(this.pos.x, this.pos.y, this.pos.z).setFriction(0));
    this.collider.setRotation(this.frame);
    this.ctrl.enableAutostep(0.55 * s, 0.2 * s, true);
    this.ctrl.setOffset?.(0.03 * Math.min(1, s));
  }

  // grow / shrink (keeps the feet where they are)
  setScale(s) {
    const feet = this.feet();
    this.scale = s;
    this.pos.copy(feet).addScaledVector(this.up, (HALF + RAD) * s + 0.02);
    if (this.world) this.makeCollider();
  }

  // x, y, z in world space; frame from the planet at that point
  spawn(x, y, z, yaw, frame = null) {
    this.up.copy(PLANET.up(_v.set(x, y, z)));
    if (frame) this.frame.copy(frame); else PLANET.alignUp(this.frame.identity(), this.up);
    this.pos.set(x, y, z).addScaledVector(this.up, (HALF + RAD) * this.scale + 0.05);
    this.spawnPoint.copy(this.pos);
    this.spawnFrame.copy(this.frame);
    this.spawnYaw = yaw;
    this.yaw = yaw; this.pitch = 0;
    this.vel.set(0, 0, 0);
    this.collider?.setTranslation(this.pos);
    this.collider?.setRotation(this.frame);
  }

  feet() { return this.pos.clone().addScaledVector(this.up, -(HALF + RAD) * this.scale); }
  eye() { return this.camera.position.clone(); }

  teleport(p) {
    const up = PLANET.up(p);
    this.pos.copy(p).addScaledVector(up, (HALF + RAD) * this.scale);
    this.vel.set(0, 0, 0);
    this.collider.setTranslation(this.pos);
  }

  look(dx, dy, sens, invert) {
    this.yaw -= dx * sens;
    this.pitch -= dy * sens * (invert ? -1 : 1);
    this.pitch = clamp(this.pitch, -1.53, 1.53);
  }

  toggleFly() { this.fly = !this.fly; this.vel.addScaledVector(this.up, -this.vel.dot(this.up) * 0.5); return this.fly; }

  // directions in world space
  basis() {
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).applyQuaternion(this.frame);
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).applyQuaternion(this.frame);
    return { fwd, right };
  }

  lookDir(out = new THREE.Vector3()) {
    _e.set(this.pitch, this.yaw, 0, 'YXZ');
    return out.set(0, 0, -1).applyEuler(_e).applyQuaternion(this.frame);
  }

  // a short burst of speed along the move direction (or the view when standing still)
  dash(dir, speed = 34, dur = 0.16) {
    this.dashV.copy(dir).normalize().multiplyScalar(speed * Math.sqrt(this.scale));
    this.dashT = dur;
  }

  update(dt, keys) {
    if (!this.ctrl) return;
    // carry the view frame to the new "up" (parallel transport keeps the heading steady)
    const { strength } = PLANET.attractor(this.pos);
    if (strength > 0.25) {
      const upNow = PLANET.up(this.pos, _v);
      _q.setFromUnitVectors(this.up, upNow);
      this.frame.premultiply(_q).normalize();
      this.up.copy(upNow);
    }
    const up = this.up;
    this.altitude = PLANET.altitude(this.pos);
    const s = this.scale, sm = this.speedMul;
    const { fwd, right } = this.basis();
    const wish = new THREE.Vector3();
    if (keys.KeyW) wish.add(fwd);
    if (keys.KeyS) wish.sub(fwd);
    if (keys.KeyD) wish.add(right);
    if (keys.KeyA) wish.sub(right);
    if (wish.lengthSq() > 0) wish.normalize();
    this.sprint = !!(keys.ShiftLeft || keys.ShiftRight);
    this.wish = wish;

    if (this.fly) {
      // faster the higher you are: leave the atmosphere in seconds, cross to other planets
      const altK = 1 + Math.max(0, this.altitude - 50) / 45;
      const sp = (this.sprint ? 48 : 18) * altK * Math.sqrt(s) * sm;
      const lookDir = this.lookDir();
      const w3 = new THREE.Vector3();
      if (keys.KeyW) w3.add(lookDir);
      if (keys.KeyS) w3.sub(lookDir);
      if (keys.KeyD) w3.add(right);
      if (keys.KeyA) w3.sub(right);
      if (keys.Space) w3.add(up);
      if (keys.KeyC || keys.ControlLeft) w3.sub(up);
      if (w3.lengthSq() > 0) w3.normalize();
      const k = 1 - Math.exp(-6 * dt);
      this.vel.lerp(w3.multiplyScalar(sp), k);
    } else {
      const sp = (this.sprint ? 11 : 6) * Math.pow(s, 0.75) * sm;
      const accel = this.grounded ? 14 : 3;
      let vv = this.vel.dot(up);
      const vh = this.vel.clone().addScaledVector(up, -vv);
      const k = 1 - Math.exp(-accel * dt);
      vh.lerp(wish.clone().multiplyScalar(sp), k);
      const gK = Math.min(1, strength / PLANET.g);
      vv -= 24 * gK * Math.sqrt(s) * dt;
      if (this.grounded) this.coyote = 0.12; else this.coyote -= dt;
      if (keys.Space && this.coyote > 0 && !this.jumpLatch) { vv = 8.2 * Math.sqrt(s); this.coyote = 0; this.jumpLatch = true; }
      if (!keys.Space) this.jumpLatch = false;
      this.vel.copy(vh).addScaledVector(up, vv);
    }
    // dash rides on top of the normal velocity
    let extra = null;
    if (this.dashT > 0) { this.dashT -= dt; extra = this.dashV; }

    const desired = this.vel.clone().multiplyScalar(dt);
    if (extra) desired.addScaledVector(extra, dt);
    this.collider.setTranslation(this.pos);
    this.collider.setRotation(this.frame);
    this.ctrl.setUp(up);
    this.ctrl.enableSnapToGround(this.fly ? 0 : 0.35 * s);
    try {
      this.ctrl.computeColliderMovement(this.collider, desired);
      const m = this.ctrl.computedMovement();
      this.pos.x += m.x; this.pos.y += m.y; this.pos.z += m.z;
      this.grounded = this.ctrl.computedGrounded();
      if (dt > 0) {
        const mv = _v.set(m.x, m.y, m.z);
        if (!this.fly) {
          // lose vertical velocity into floors and ceilings
          const dUp = desired.dot(up), mUp = mv.dot(up);
          if (Math.abs(mUp - dUp) > 1e-4) {
            const vv = this.vel.dot(up);
            const nv = (this.grounded && vv < 0) ? -0.5 : Math.min(vv, mUp / dt);
            this.vel.addScaledVector(up, nv - vv);
          }
        } else if (!extra) this.vel.lerp(mv.multiplyScalar(1 / dt), 1 - Math.exp(-20 * dt));
      }
    } catch (e) {
      this.pos.add(desired);
    }
    this.collider.setTranslation(this.pos);
    if (this.pos.distanceTo(PLANET.C) < PLANET.R - 30) { this.pos.copy(this.spawnPoint); this.frame.copy(this.spawnFrame); this.up.set(0, 1, 0).applyQuaternion(this.frame); this.vel.set(0, 0, 0); }

    const vv = this.vel.dot(up);
    this.speed = this.fly ? this.vel.length() : Math.sqrt(Math.max(0, this.vel.lengthSq() - vv * vv));
    const walkK = Math.min(1, this.speed / (6 * Math.pow(s, 0.75)));
    if (this.grounded && !this.fly) this.bob += dt * (this.speed / Math.pow(s, 0.75)) * 1.35;
    const bobY = this.fly ? 0 : Math.sin(this.bob * 2) * 0.035 * walkK * s;
    const bobX = this.fly ? 0 : Math.cos(this.bob) * 0.02 * walkK * s;
    this.camera.position.copy(this.pos).addScaledVector(up, EYE * s + bobY);
    _e.set(this.pitch, this.yaw, bobX * 0.6 / Math.max(0.3, s), 'YXZ');
    this.camera.quaternion.setFromEuler(_e).premultiply(this.frame);
    this.camera.translateX(bobX);
  }

  forward(out = new THREE.Vector3()) { return this.camera.getWorldDirection(out); }
}
