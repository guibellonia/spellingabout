// Hold-to-aim: hold the left button and time slows; markers show what the selected spell
// will do (pieces it will hit, the cut line, trajectories, impact rings, ghosts).
// Q / E or the mouse wheel rotate the cut (or resize black hole / monolith); right click cancels.
import * as THREE from 'three';
import { Ribbon } from './vfx.js';
import { SPELLS, SCALE_STEPS, STAR_SIZE } from './spells.js';

const INSTANT = new Set(['timestop', 'rewind', 'haste']);
// the wheel resizes these (bigger = more damage; a fireball at the top is a star)
const ADJUST_SIZE = new Set(['blackhole', 'monolith', 'fireball', 'ice', 'pierce']);

function blend(mat) {
  mat.blending = THREE.CustomBlending;
  mat.blendEquation = THREE.AddEquation;
  mat.blendSrc = THREE.OneFactor;
  mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.blendSrcAlpha = THREE.ZeroFactor;
  mat.blendDstAlpha = THREE.OneFactor;
  mat.transparent = true;
  mat.depthWrite = false;
  return mat;
}

export class Aim {
  constructor(game) {
    this.g = game;
    this.active = false;
    this.held = 0;
    this.slow = 0; // 0..1, how much aim slow motion is in effect
    this.angle = 0.6; // cut angle on screen (radians)
    this.size = 0.3;
    this.scaleIdx = 2;
    this.tall = false;
    this.spell = null;
    this.refresh = 0;
    this.group = new THREE.Group();
    game.vfx.scene.add(this.group);
    this.color = new THREE.Color(0.7, 0.4, 1);

    // highlighted pieces: hatched, pulsing overlay drawn on top of their surfaces
    this.ghostMat = blend(new THREE.ShaderMaterial({
      uniforms: { uColor: { value: this.color }, uTime: { value: 0 }, uPlane: { value: new THREE.Vector4(0, 1, 0, 0) }, uBand: { value: 0 } },
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, depthFunc: THREE.LessEqualDepth,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uTime, uBand; uniform vec4 uPlane; varying vec3 vW;
        void main(){
          float s = step(0.55, fract((gl_FragCoord.x + gl_FragCoord.y) / 11.0 - uTime * 1.5));
          float pulse = 0.75 + 0.25 * sin(uTime * 9.0);
          float a = (0.1 + s * 0.22) * pulse;
          float band = 0.0;
          if (uBand > 0.5) band = smoothstep(0.35, 0.0, abs(dot(vW, uPlane.xyz) - uPlane.w));
          a = max(a, band * 0.95);
          gl_FragColor = vec4(uColor * a * (1.0 + band), a * 0.45);
        }`,
    }));
    this.ghosts = [];

    // dashed rings
    this.ringMat = (faint) => blend(new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uColor: { value: this.color }, uTime: { value: 0 }, uA: { value: faint ? 0.35 : 0.9 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uTime, uA; varying vec2 vUv;
        void main(){
          vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
          float band = smoothstep(0.86, 0.93, r) * smoothstep(1.0, 0.95, r);
          float dash = step(0.4, fract(a * 9.549 - uTime * 0.8));
          float fill = smoothstep(1.0, 0.0, r) * 0.08;
          float al = (band * dash + fill) * uA;
          if (al < 0.003) discard;
          gl_FragColor = vec4(uColor * al, al * 0.5);
        }`,
    }));
    this.rings = [];

    // dashed path (trajectory)
    const pathMat = blend(new THREE.ShaderMaterial({
      uniforms: { uColor: { value: this.color }, uTime: { value: 0 } },
      vertexShader: 'attribute float aW; attribute vec2 aUv2; varying vec2 vUv; void main(){ vUv = aUv2; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uTime; varying vec2 vUv;
        void main(){
          float across = abs(vUv.y - 0.5) * 2.0;
          float dash = step(0.45, fract(vUv.x - uTime * 2.0));
          float a = smoothstep(1.0, 0.3, across) * dash * 0.85;
          if (a < 0.003) discard;
          gl_FragColor = vec4(uColor * a, a * 0.6);
        }`,
    }));
    this.path = new Ribbon(200, pathMat);
    this.path.mat = pathMat;
    this.group.add(this.path.mesh);

    const lineMat = blend(new THREE.LineBasicMaterial({ color: 0xffffff }));
    this.lineMat = lineMat;
    this.sphere = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1, 1)), lineMat);
    this.box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), lineMat);
    const gh = new THREE.CapsuleGeometry(0.38, 1.0, 3, 8);
    this.ghost = new THREE.LineSegments(new THREE.EdgesGeometry(gh, 20), lineMat);
    for (const o of [this.sphere, this.box, this.ghost]) { o.visible = false; this.group.add(o); }
    this.group.visible = false;
    this.preview = null;
  }

  // NDC endpoints of the aimed cut, through the crosshair at `angle`
  cutNDC(frac = 0.6) {
    const W = innerWidth, H = innerHeight;
    const L = frac * Math.hypot(W, H);
    const dx = (Math.cos(this.angle) * L) / (W / 2), dy = (Math.sin(this.angle) * L) / (H / 2);
    return { a: new THREE.Vector2(-dx, -dy), b: new THREE.Vector2(dx, dy) };
  }

  setAngleFromNDC(a, b) {
    const W = innerWidth, H = innerHeight;
    this.angle = Math.atan2((b.y - a.y) * H, (b.x - a.x) * W);
  }

  start() {
    const g = this.g;
    const id = g.selected;
    if (INSTANT.has(id)) { g.quickCast(); return; }
    this.active = true;
    this.spell = id;
    this.held = 0;
    this.refresh = 0;
    this.announced = false;
    this.g.hand.drawTarget = null;
  }

  ctx() {
    const g = this.g;
    const c = { dir: g.camera.getWorldDirection(new THREE.Vector3()), size: this.size, tall: this.tall, source: 'aim' };
    if (this.spell === 'cut') { const e = this.cutNDC(); c.ndcA = e.a; c.ndcB = e.b; }
    if (this.spell === 'slice') { const e = this.cutNDC(0.16); c.ndcA = e.a; c.ndcB = e.b; }
    if (this.spell === 'scale') c.factor = SCALE_STEPS[this.scaleIdx];
    return c;
  }

  release() {
    if (!this.active) return;
    const g = this.g;
    const ok = g.spells.cast(this.spell, this.ctx());
    if (ok) g.ui.toast(SPELLS[this.spell].name, g.spells.pal(this.spell).main);
    if (this.spell === 'monolith') this.tall = !this.tall;
    this.stop();
  }

  cancel() {
    if (!this.active) return;
    this.g.audio.play('fizzle', { bus: 'ui', volume: 0.4 });
    this.stop();
  }

  stop() {
    this.active = false;
    this.group.visible = false;
    this.g.post.u.uAim.value = 0;
    this.g.sky.material.uniforms.uSunTarget.value = 0;
    this.g.ui.aimHint(null);
    this.g.audio.setMuffle(0);
  }

  wheel(dy) {
    if (!this.active) return false;
    let rate = 1.5;
    if (this.spell === 'cut' || this.spell === 'slice') this.angle += Math.sign(dy) * 0.13;
    else if (ADJUST_SIZE.has(this.spell)) {
      const was = this.size;
      this.size = Math.max(0.05, Math.min(1, this.size - Math.sign(dy) * 0.05));
      rate = 0.8 + this.size * 1.2;
      if (this.spell === 'fireball' && was < STAR_SIZE && this.size >= STAR_SIZE) {
        this.g.audio.play('charge', { bus: 'ui', volume: 0.7, rate: 0.5 });
        this.g.fx.flash([1, 0.85, 0.5], 0.25); this.g.fx.shake(0.2);
      }
    } else if (this.spell === 'scale') {
      this.scaleIdx = Math.max(0, Math.min(SCALE_STEPS.length - 1, this.scaleIdx - Math.sign(dy)));
      rate = SCALE_STEPS[this.scaleIdx] > 1 ? 0.7 : 1.8;
    } else return true;
    this.refresh = 0;
    this.g.audio.play('ink_tick', { bus: 'ui', volume: 0.3, rate });
    // the hand flexes a little with every notch
    this.g.hand.kick = Math.max(this.g.hand.kick, 0.25);
    return true;
  }

  update(dt, keys) {
    const g = this.g;
    const target = this.active && this.held > 0.14 ? 1 : 0;
    this.slow += (target - this.slow) * (1 - Math.exp(-12 * dt));
    if (!this.active) return;
    this.held += dt;
    if (this.held > 0.14 && !this.announced) {
      this.announced = true;
      g.audio.play('charge', { bus: 'ui', volume: 0.35, rate: 0.8 });
      g.audio.setMuffle(0.35);
      this.group.visible = true;
    }
    if (keys.KeyQ) { this.angle += dt * 1.8; this.refresh = 0; }
    if (keys.KeyE) { this.angle -= dt * 1.8; this.refresh = 0; }
    if (!this.announced) return;

    const pal = g.spells.pal(this.spell);
    this.color.setRGB(...pal.main);
    const t = performance.now() / 1000;
    this.ghostMat.uniforms.uTime.value = t;
    this.path.mat.uniforms.uTime.value = t;
    for (const r of this.rings) r.material.uniforms.uTime.value = t;

    // post-process cut line
    const P = g.post.u;
    if (this.spell === 'cut' || this.spell === 'slice') {
      const e = this.cutNDC(this.spell === 'slice' ? 0.16 : 0.6);
      P.uAim.value = this.slow;
      P.uAimA.value.set(e.a.x * 0.5 + 0.5, e.a.y * 0.5 + 0.5);
      P.uAimB.value.set(e.b.x * 0.5 + 0.5, e.b.y * 0.5 + 0.5);
      P.uAimColor.value.set(...pal.main);
    } else P.uAim.value = 0;

    this.refresh -= dt;
    if (this.refresh <= 0) {
      this.refresh = 0.07;
      this.preview = g.spells.preview(this.spell, this.ctx());
      this.rebuild();
    }
    // keep ghosts glued to moving pieces
    const w = g.world;
    for (const m of this.ghosts) {
      if (!m.visible) continue;
      const p = m.userData.p;
      if (p.dead) { m.visible = false; continue; }
      const tr = p.body.translation(), ro = p.body.rotation();
      m.position.set(tr.x, tr.y, tr.z); m.quaternion.set(ro.x, ro.y, ro.z, ro.w);
    }
    const star = this.preview?.star;
    const label = this.spell === 'cut' || this.spell === 'slice' ? `${Math.round(((this.angle * 180) / Math.PI) % 180)}°`
      : star ? (star === 'sun' ? '☀ estrela: jogue no céu para criar um novo Sol' : '☀ estrela: cataclismo no chão')
      : this.spell === 'scale' ? `${SCALE_STEPS[this.scaleIdx] > 1 ? 'aumentar' : 'encolher'} ×${SCALE_STEPS[this.scaleIdx]}${this.preview?.self ? ' · você' : ''}`
      : ADJUST_SIZE.has(this.spell) ? `tamanho ${Math.round(this.size * 100)}` : '';
    g.sky.material.uniforms.uSunTarget.value = this.preview?.sun ? this.slow : 0;
    g.ui.aimHint(SPELLS[this.spell].name, (this.preview?.sun ? '☀ o Sol! · ' : '') + (this.preview?.planetBlocked ? 'planeta: só em órbita · ' : '') + label, this.preview?.pieces.length || 0, this.spell === 'cut' || this.spell === 'slice' || this.spell === 'scale' || ADJUST_SIZE.has(this.spell));
  }

  rebuild() {
    const pv = this.preview;
    if (!pv) return;
    // ghosts
    while (this.ghosts.length < pv.pieces.length) {
      const m = new THREE.Mesh(undefined, this.ghostMat);
      m.frustumCulled = false; m.renderOrder = 3;
      this.group.add(m); this.ghosts.push(m);
    }
    this.ghosts.forEach((m, i) => {
      const p = pv.pieces[i];
      if (!p || p.dead) { m.visible = false; return; }
      m.visible = true;
      m.geometry = p.geom;
      m.userData.p = p;
      const tr = p.body.translation(), ro = p.body.rotation();
      m.position.set(tr.x, tr.y, tr.z); m.quaternion.set(ro.x, ro.y, ro.z, ro.w);
    });
    this.ghostMat.uniforms.uBand.value = pv.plane ? 1 : 0;
    if (pv.plane) this.ghostMat.uniforms.uPlane.value.set(pv.plane.n.x, pv.plane.n.y, pv.plane.n.z, pv.plane.d);
    // rings
    while (this.rings.length < pv.rings.length) {
      const r = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.ringMat(false));
      r.renderOrder = 4; this.group.add(r); this.rings.push(r);
    }
    this.rings.forEach((m, i) => {
      const R = pv.rings[i];
      if (!R) { m.visible = false; return; }
      m.visible = true;
      m.position.copy(R.pos).addScaledVector(R.normal, 0.15);
      m.lookAt(m.position.clone().add(R.normal));
      m.scale.setScalar(R.r);
      m.material.uniforms.uA.value = R.faint ? 0.35 : 0.9;
    });
    // path
    const eye = this.g.camera.position;
    if (pv.path && pv.path.length > 1) {
      this.path.mesh.visible = true;
      const pts = pv.path.length === 2 ? Array.from({ length: 24 }, (_, i) => pv.path[0].clone().lerp(pv.path[1], i / 23)) : pv.path;
      this.path.set(pts, pts.map((p) => Math.max(0.05, p.distanceTo(eye) * 0.006)), eye, null, 0.5);
    } else this.path.mesh.visible = false;
    this.lineMat.color.copy(this.color).multiplyScalar(0.9);
    this.sphere.visible = !!pv.sphere;
    if (pv.sphere) { this.sphere.position.copy(pv.sphere.pos); this.sphere.scale.setScalar(pv.sphere.r); this.sphere.rotation.y += 0.05; }
    this.box.visible = !!pv.box;
    if (pv.box) { this.box.position.copy(pv.box.pos); this.box.scale.set(pv.box.s, pv.box.s, pv.box.s); }
    this.ghost.visible = !!pv.ghost;
    if (pv.ghost) { this.ghost.position.copy(pv.ghost).addScaledVector(this.g.player.up, 0.9); this.ghost.quaternion.copy(this.g.player.frame); }
  }
}
