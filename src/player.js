// First-person controller on Rapier's kinematic character controller.
// Walk / sprint / jump, or fly (F or double-tap Space). Head bob and FOV feel.
import * as THREE from 'three';
import { RAPIER } from './world.js';
import { damp, clamp } from './rng.js';

const HALF = 0.5, RAD = 0.36, EYE = 0.62;

export class Player {
  constructor(camera) {
    this.camera = camera;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.fly = false;
    this.grounded = false;
    this.bob = 0;
    this.speed = 0;
    this.sprint = false;
    this.spawnPoint = new THREE.Vector3();
    this.lastSpace = 0;
    this.coyote = 0;
  }

  attach(world) {
    this.world = world;
    const ph = world.physics;
    this.collider = ph.createCollider(RAPIER.ColliderDesc.capsule(HALF, RAD).setTranslation(this.pos.x, this.pos.y, this.pos.z).setFriction(0));
    this.ctrl = ph.createCharacterController(0.03);
    this.ctrl.setUp({ x: 0, y: 1, z: 0 });
    this.ctrl.enableAutostep(0.55, 0.2, true);
    this.ctrl.enableSnapToGround(0.35);
    this.ctrl.setMaxSlopeClimbAngle((55 * Math.PI) / 180);
    this.ctrl.setMinSlopeSlideAngle((65 * Math.PI) / 180);
    this.ctrl.setApplyImpulsesToDynamicBodies(true);
    this.ctrl.setCharacterMass(90);
  }

  spawn(x, y, z, yaw) {
    this.pos.set(x, y + HALF + RAD + 0.05, z);
    this.spawnPoint.copy(this.pos);
    this.spawnYaw = yaw;
    this.yaw = yaw; this.pitch = 0;
    this.vel.set(0, 0, 0);
    this.collider?.setTranslation(this.pos);
  }

  feet() { return this.pos.clone().add(new THREE.Vector3(0, -HALF - RAD, 0)); }

  teleport(p) {
    this.pos.copy(p).add(new THREE.Vector3(0, HALF + RAD, 0));
    this.vel.set(0, 0, 0);
    this.collider.setTranslation(this.pos);
  }

  look(dx, dy, sens, invert) {
    this.yaw -= dx * sens;
    this.pitch -= dy * sens * (invert ? -1 : 1);
    this.pitch = clamp(this.pitch, -1.53, 1.53);
  }

  toggleFly() { this.fly = !this.fly; this.vel.y = 0; return this.fly; }

  update(dt, keys) {
    if (!this.ctrl) return;
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const wish = new THREE.Vector3();
    if (keys.KeyW) wish.add(fwd);
    if (keys.KeyS) wish.sub(fwd);
    if (keys.KeyD) wish.add(right);
    if (keys.KeyA) wish.sub(right);
    if (wish.lengthSq() > 0) wish.normalize();
    this.sprint = !!(keys.ShiftLeft || keys.ShiftRight);

    if (this.fly) {
      const sp = this.sprint ? 48 : 18;
      const lookDir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
      const w3 = new THREE.Vector3();
      if (keys.KeyW) w3.add(lookDir);
      if (keys.KeyS) w3.sub(lookDir);
      if (keys.KeyD) w3.add(right);
      if (keys.KeyA) w3.sub(right);
      if (keys.Space) w3.y += 1;
      if (keys.KeyC || keys.ControlLeft) w3.y -= 1;
      if (w3.lengthSq() > 0) w3.normalize();
      this.vel.x = damp(this.vel.x, w3.x * sp, 6, dt);
      this.vel.y = damp(this.vel.y, w3.y * sp, 6, dt);
      this.vel.z = damp(this.vel.z, w3.z * sp, 6, dt);
    } else {
      const sp = this.sprint ? 11 : 6;
      const accel = this.grounded ? 14 : 3;
      this.vel.x = damp(this.vel.x, wish.x * sp, accel, dt);
      this.vel.z = damp(this.vel.z, wish.z * sp, accel, dt);
      this.vel.y -= 24 * dt;
      if (this.grounded) this.coyote = 0.12; else this.coyote -= dt;
      if (keys.Space && this.coyote > 0 && !this.jumpLatch) { this.vel.y = 8.2; this.coyote = 0; this.jumpLatch = true; }
      if (!keys.Space) this.jumpLatch = false;
    }

    const desired = this.vel.clone().multiplyScalar(dt);
    this.collider.setTranslation(this.pos);
    this.ctrl.enableSnapToGround(this.fly ? 0 : 0.35);
    try {
      this.ctrl.computeColliderMovement(this.collider, desired);
      const m = this.ctrl.computedMovement();
      this.pos.x += m.x; this.pos.y += m.y; this.pos.z += m.z;
      this.grounded = this.ctrl.computedGrounded();
      // lose velocity into walls/ceilings
      if (dt > 0) {
        if (Math.abs(m.y - desired.y) > 1e-4 && !this.fly) this.vel.y = (this.grounded && this.vel.y < 0) ? -0.5 : Math.min(this.vel.y, m.y / dt);
        if (this.fly) { this.vel.x = damp(this.vel.x, m.x / dt, 20, dt); this.vel.y = damp(this.vel.y, m.y / dt, 20, dt); this.vel.z = damp(this.vel.z, m.z / dt, 20, dt); }
      }
    } catch (e) {
      this.pos.add(desired);
    }
    this.collider.setTranslation(this.pos);
    if (this.pos.y < -20) { this.pos.copy(this.spawnPoint); this.vel.set(0, 0, 0); }

    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && !this.fly) this.bob += dt * this.speed * 1.35;
    const bobY = this.fly ? 0 : Math.sin(this.bob * 2) * 0.035 * Math.min(1, this.speed / 6);
    const bobX = this.fly ? 0 : Math.cos(this.bob) * 0.02 * Math.min(1, this.speed / 6);
    this.camera.position.set(this.pos.x, this.pos.y + EYE + bobY, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, bobX * 0.6, 'YXZ');
    this.camera.translateX(bobX);
  }

  forward(out = new THREE.Vector3()) { return this.camera.getWorldDirection(out); }
}
