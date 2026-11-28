// Coloured magic drawn over the ink world: instanced sprite particles, camera-facing
// ribbons (lightning, trails, ink strokes), shockwave rings, the black hole and lights.
// All VFX materials leave the alpha channel untouched (it carries outline data).
import * as THREE from 'three';
import { makeAtlas, makeBrush, SPRITE } from './textures.js';
import { PLANET } from './planet.js';

export { SPRITE };

function vfxBlend(mat) {
  mat.blending = THREE.CustomBlending;
  mat.blendEquation = THREE.AddEquation;
  mat.blendSrc = THREE.OneFactor;
  mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.blendEquationAlpha = THREE.AddEquation;
  mat.blendSrcAlpha = THREE.ZeroFactor;
  mat.blendDstAlpha = THREE.OneFactor;
  mat.transparent = true;
  mat.depthWrite = false;
  return mat;
}

// ---------------------------------------------------------------- particles
const MAXP = 6000;

class Particles {
  constructor(atlas) {
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aDat = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iCol', this.aCol); g.setAttribute('iDat', this.aDat); g.setAttribute('iVel', this.aVel);
    g.instanceCount = 0;
    this.geo = g;
    const mat = vfxBlend(new THREE.ShaderMaterial({
      uniforms: { map: { value: atlas } },
      vertexShader: /* glsl */`
        attribute vec3 iPos; attribute vec4 iCol; attribute vec4 iDat; attribute vec4 iVel;
        varying vec2 vUv; varying vec4 vCol; varying float vAdd;
        void main() {
          vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
          float size = iDat.x, rot = iDat.y, cell = iDat.z;
          vec2 c = position.xy;
          vec2 ax, ay;
          if (iVel.w > 0.0) {
            vec2 vv = (modelViewMatrix * vec4(iVel.xyz, 0.0)).xy;
            float l = length(vv);
            vec2 d = l > 1e-4 ? vv / l : vec2(1.0, 0.0);
            ax = d * size * (1.0 + iVel.w * l);
            ay = vec2(-d.y, d.x) * size * 0.35;
          } else {
            float cs = cos(rot), sn = sin(rot);
            ax = vec2(cs, sn) * size; ay = vec2(-sn, cs) * size;
          }
          mv.xy += c.x * ax + c.y * ay;
          gl_Position = projectionMatrix * mv;
          float col = mod(cell, 4.0), row = floor(cell / 4.0);
          vec2 u = c + 0.5;
          vUv = vec2((col + u.x) / 4.0, 1.0 - (row + 1.0 - u.y) / 4.0);
          vCol = iCol; vAdd = iDat.w;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map;
        varying vec2 vUv; varying vec4 vCol; varying float vAdd;
        void main() {
          float a = texture2D(map, vUv).a * vCol.a;
          if (a < 0.003) discard;
          gl_FragColor = vec4(vCol.rgb * a, a * (1.0 - vAdd));
        }`,
    }));
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.list = [];
  }

  emit(o) {
    if (this.list.length >= MAXP) this.list.shift();
    const p = {
      x: o.pos.x, y: o.pos.y, z: o.pos.z,
      vx: o.vel?.x || 0, vy: o.vel?.y || 0, vz: o.vel?.z || 0,
      life: 0, max: o.life ?? 1, s0: o.size ?? 0.5, s1: o.size1 ?? o.size ?? 0.5,
      c0: o.color || [1, 1, 1], c1: o.color1 || o.color || [1, 1, 1],
      a0: o.alpha ?? 1, a1: o.alpha1 ?? 0, sprite: o.sprite ?? SPRITE.GLOW, add: o.add ?? 1,
      rot: o.rot ?? Math.random() * 6.28, spin: o.spin ?? 0, drag: o.drag ?? 0, grav: o.grav ?? 0,
      stretch: o.stretch ?? 0, attract: o.attract || null, fadeIn: o.fadeIn ?? 0,
    };
    this.list.push(p);
    return p;
  }

  update(dt) {
    const L = this.list;
    let w = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.life += dt;
      if (p.life >= p.max) continue;
      if (p.attract) {
        const dx = p.attract.x - p.x, dy = p.attract.y - p.y, dz = p.attract.z - p.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.5;
        const f = (p.attract.strength || 40) / d;
        p.vx += (dx / d) * f * dt; p.vy += (dy / d) * f * dt; p.vz += (dz / d) * f * dt;
        // swirl
        p.vx += (-dz / d) * f * 0.6 * dt; p.vz += (dx / d) * f * 0.6 * dt;
      }
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr; p.vy *= dr; p.vz *= dr;
      if (p.grav) {
        // falls toward the planet's centre
        const gx = PLANET.C.x - p.x, gy = PLANET.C.y - p.y, gz = PLANET.C.z - p.z;
        const gl = p.grav * dt / (Math.sqrt(gx * gx + gy * gy + gz * gz) || 1);
        p.vx += gx * gl; p.vy += gy * gl; p.vz += gz * gl;
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rot += p.spin * dt;
      L[w++] = p;
    }
    L.length = w;
    const P = this.aPos.array, C = this.aCol.array, D = this.aDat.array, V = this.aVel.array;
    for (let i = 0; i < w; i++) {
      const p = L[i], t = p.life / p.max;
      P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
      const fi = p.fadeIn > 0 ? Math.min(1, p.life / p.fadeIn) : 1;
      C[i * 4] = p.c0[0] + (p.c1[0] - p.c0[0]) * t;
      C[i * 4 + 1] = p.c0[1] + (p.c1[1] - p.c0[1]) * t;
      C[i * 4 + 2] = p.c0[2] + (p.c1[2] - p.c0[2]) * t;
      C[i * 4 + 3] = (p.a0 + (p.a1 - p.a0) * t) * fi;
      D[i * 4] = p.s0 + (p.s1 - p.s0) * t; D[i * 4 + 1] = p.rot; D[i * 4 + 2] = p.sprite; D[i * 4 + 3] = p.add;
      V[i * 4] = p.vx; V[i * 4 + 1] = p.vy; V[i * 4 + 2] = p.vz; V[i * 4 + 3] = p.stretch;
    }
    this.geo.instanceCount = w;
    for (const a of [this.aPos, this.aCol, this.aDat, this.aVel]) { a.needsUpdate = true; a.clearUpdateRanges?.(); }
  }
}

// ---------------------------------------------------------------- camera facing ribbons
const ribbonMat = (opts = {}) => vfxBlend(new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uCore: { value: new THREE.Color(1, 1, 1) }, uAlpha: { value: 1 }, uAdd: { value: 1 }, uTime: { value: 0 }, map: { value: opts.map || null }, uUseMap: { value: opts.map ? 1 : 0 }, uIgnite: { value: 0 } },
  vertexShader: /* glsl */`
    attribute float aW; attribute vec2 aUv2;
    varying vec2 vUv; varying float vW;
    void main() { vUv = aUv2; vW = aW; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform vec3 uColor, uCore; uniform float uAlpha, uAdd, uUseMap, uIgnite, uTime; uniform sampler2D map;
    varying vec2 vUv; varying float vW;
    void main() {
      float across = abs(vUv.y - 0.5) * 2.0;
      float a;
      vec3 col;
      if (uUseMap > 0.5) {
        a = texture2D(map, vec2(vUv.x, vUv.y)).a * vW;
        col = mix(uColor, uCore, uIgnite * (1.0 - across));
      } else {
        float core = smoothstep(0.35, 0.0, across);
        a = smoothstep(1.0, 0.2, across) * vW;
        col = mix(uColor, uCore, core);
      }
      a *= uAlpha;
      if (a < 0.003) discard;
      gl_FragColor = vec4(col * a * (1.0 + uIgnite * 1.5), a * (1.0 - uAdd));
    }`,
}));

export class Ribbon {
  constructor(max = 256, mat) {
    this.max = max;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aUv2', new THREE.BufferAttribute(new Float32Array(max * 2 * 2), 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aW', new THREE.BufferAttribute(new Float32Array(max * 2), 1).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < max - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.geo = g;
    this.mat = mat;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  // points: Vector3[], widths: number[] or number, alphas optional; eye: camera position (in the ribbon's space)
  set(points, widths, eye, alphas = null, uvScale = 1) {
    const n = Math.min(points.length, Math.floor(this.max));
    const pos = this.geo.attributes.position.array, uv = this.geo.attributes.aUv2.array, aw = this.geo.attributes.aW.array;
    const t = new THREE.Vector3(), v = new THREE.Vector3(), s = new THREE.Vector3();
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const p = points[i];
      const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
      t.subVectors(b, a);
      if (t.lengthSq() < 1e-12) t.set(1, 0, 0);
      t.normalize();
      v.subVectors(eye, p).normalize();
      s.crossVectors(t, v).normalize();
      const w = (Array.isArray(widths) ? widths[i] : widths) * 0.5;
      pos[i * 6] = p.x + s.x * w; pos[i * 6 + 1] = p.y + s.y * w; pos[i * 6 + 2] = p.z + s.z * w;
      pos[i * 6 + 3] = p.x - s.x * w; pos[i * 6 + 4] = p.y - s.y * w; pos[i * 6 + 5] = p.z - s.z * w;
      if (i > 0) acc += p.distanceTo(points[i - 1]);
      const u = acc * uvScale;
      uv[i * 4] = u; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = u; uv[i * 4 + 3] = 1;
      const al = alphas ? alphas[i] : 1;
      aw[i * 2] = al; aw[i * 2 + 1] = al;
    }
    this.geo.setDrawRange(0, Math.max(0, (n - 1) * 6));
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aUv2.needsUpdate = true;
    this.geo.attributes.aW.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- the VFX manager
export class VFX {
  constructor(worldScene) {
    this.scene = new THREE.Scene();
    this.atlas = makeAtlas();
    this.brush = makeBrush();
    this.particles = new Particles(this.atlas);
    this.scene.add(this.particles.mesh);
    this.camRig = new THREE.Group();
    this.camRig.matrixAutoUpdate = false;
    this.scene.add(this.camRig);
    this.bolts = [];
    this.rings = [];
    this.trails = [];
    this.sheets = [];
    this.holes = [];
    this.time = 0;
    // pooled point lights live in the world scene so the ink brightens around magic
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 30, 1.6);
      l.userData = { life: 0, max: 1, peak: 0 };
      worldScene.add(l);
      this.lights.push(l);
    }
    this.ringGeo = new THREE.RingGeometry(0.82, 1, 64, 1);
    // Velocidade Divina: coloured after-images of your body left along the path
    const body = new THREE.CapsuleGeometry(0.3, 0.8, 3, 10);
    body.translate(0, 0.72, 0);
    const head = new THREE.SphereGeometry(0.19, 12, 8);
    head.translate(0, 1.55, 0);
    const armL = new THREE.CapsuleGeometry(0.08, 0.55, 2, 6); armL.rotateZ(0.35); armL.translate(-0.42, 0.95, 0);
    const armR = new THREE.CapsuleGeometry(0.08, 0.55, 2, 6); armR.rotateZ(-0.35); armR.translate(0.42, 0.95, 0.08);
    this.ghostGeos = [body, head, armL, armR];
    this.ghosts = [];
    for (let i = 0; i < 48; i++) {
      const mat = vfxBlend(new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color() }, uA: { value: 0 } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 uColor; uniform float uA; varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(1.0 - abs(dot(vN, vV)), 1.6); float a = uA * (0.25 + rim * 0.9); gl_FragColor = vec4(uColor * a * 1.4, a * 0.4); }',
      }));
      const grp = new THREE.Group();
      for (const g of this.ghostGeos) grp.add(new THREE.Mesh(g, mat));
      grp.visible = false;
      grp.userData = { life: 0, max: 1, mat };
      this.scene.add(grp);
      this.ghosts.push(grp);
    }
    this.ghostNext = 0;
  }

  afterimage(pos, quat, color, scale = 1, life = 0.9) {
    const g = this.ghosts[this.ghostNext++ % this.ghosts.length];
    g.position.copy(pos); g.quaternion.copy(quat); g.scale.setScalar(scale);
    g.userData.life = 0; g.userData.max = life;
    g.userData.mat.uniforms.uColor.value.setRGB(...color);
    g.visible = true;
  }

  syncCamera(camera) {
    this.camRig.matrix.copy(camera.matrixWorld);
    this.camRig.matrixWorldNeedsUpdate = true;
    this.eye = camera.position;
  }

  emit(o) { return this.particles.emit(o); }

  burst(pos, n, o) {
    for (let i = 0; i < n; i++) {
      const d = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
      if (o.up) { const u = PLANET.up(pos); const k = d.dot(u); d.addScaledVector(u, Math.abs(k) - k + o.up); }
      if (o.dir) d.multiplyScalar(o.cone ?? 0.6).add(o.dir);
      d.normalize().multiplyScalar((o.speed ?? 5) * (0.35 + Math.random() * 0.65));
      const jitter = o.radius ? new THREE.Vector3((Math.random() - 0.5) * o.radius, (Math.random() - 0.5) * o.radius, (Math.random() - 0.5) * o.radius) : null;
      this.emit({
        ...o, pos: jitter ? pos.clone().add(jitter) : pos, vel: d,
        life: (o.life ?? 1) * (0.6 + Math.random() * 0.6),
        size: (o.size ?? 0.5) * (0.6 + Math.random() * 0.8), size1: o.size1 !== undefined ? o.size1 * (0.6 + Math.random() * 0.8) : undefined,
        spin: (Math.random() - 0.5) * (o.spinAmt ?? 2),
      });
    }
  }

  light(pos, color, intensity = 60, life = 0.5, range = 30) {
    const l = this.lights.reduce((a, b) => (a.intensity < b.intensity ? a : b));
    l.position.copy(pos);
    l.color.setRGB(color[0], color[1], color[2]);
    l.distance = range;
    l.userData = { life: 0, max: life, peak: intensity, follow: null };
    l.intensity = intensity;
    return l;
  }

  // jagged lightning bolt between two world points (with branches)
  bolt(a, b, { color = [0.7, 0.5, 1], core = [1, 1, 1], width = 0.5, life = 0.35, branches = 3, jag = 0.18 } = {}) {
    const make = (p0, p1, depth, w) => {
      let pts = [p0.clone(), p1.clone()];
      const L = p0.distanceTo(p1);
      let off = L * jag;
      for (let k = 0; k < 6; k++) {
        const np = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const m = pts[i].clone().lerp(pts[i + 1], 0.5);
          m.add(new THREE.Vector3((Math.random() - 0.5) * off, (Math.random() - 0.5) * off, (Math.random() - 0.5) * off));
          np.push(pts[i], m);
        }
        np.push(pts[pts.length - 1]);
        pts = np; off *= 0.55;
      }
      const r = new Ribbon(pts.length + 2, ribbonMat());
      r.mat.uniforms.uColor.value.setRGB(...color); r.mat.uniforms.uCore.value.setRGB(...core);
      r.mat.uniforms.uAdd.value = 0.6;
      this.scene.add(r.mesh);
      this.bolts.push({ r, pts, w, life: 0, max: life, flick: Math.random() });
      if (depth > 0) {
        for (let i = 0; i < branches; i++) {
          const s = pts[Math.floor(Math.random() * pts.length * 0.8)];
          const e = s.clone().add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.7), (Math.random() - 0.5)).multiplyScalar(L * 0.3));
          make(s, e, depth - 1, w * 0.5);
        }
      }
    };
    make(a, b, 1, width);
  }

  ring(pos, normal, { color = [1, 1, 1], radius = 10, life = 0.6, width = 0.2, alpha = 0.9, add = 0.7 } = {}) {
    const mat = vfxBlend(new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(...color) }, uA: { value: alpha }, uW: { value: width }, uAdd: { value: add } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uA, uW, uAdd; varying vec2 vUv;
        void main(){
          vec2 p = vUv * 2.0 - 1.0; float r = length(p);
          float band = smoothstep(1.0 - uW, 1.0 - uW * 0.4, r) * smoothstep(1.0, 0.97, r);
          float inner = smoothstep(0.0, 1.0, r) * 0.15;
          float a = (band + inner) * uA;
          if (a < 0.003) discard;
          gl_FragColor = vec4(uColor * a, a * (1.0 - uAdd));
        }`,
    }));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    m.position.copy(pos);
    m.lookAt(pos.clone().add(normal));
    m.renderOrder = 4;
    this.scene.add(m);
    this.rings.push({ m, life: 0, max: life, radius });
    return m;
  }

  // glowing trail that follows an object: call trail.push(point) each frame
  trail({ color = [1, 0.5, 0.1], core = [1, 1, 0.8], width = 0.6, len = 24, add = 0.8 } = {}) {
    len = Math.max(2, Math.round(len)); // a whole number of points (a fractional length read past the end)
    const r = new Ribbon(len, ribbonMat());
    r.mat.uniforms.uColor.value.setRGB(...color); r.mat.uniforms.uCore.value.setRGB(...core);
    r.mat.uniforms.uAdd.value = add;
    this.scene.add(r.mesh);
    const t = { r, pts: [], width, len, dead: false, fade: 1 };
    this.trails.push(t);
    return t;
  }

  // translucent blade sheet in the cut plane
  sheet(origin, dA, dB, { color = [0.7, 0.4, 1], life = 1.2, near = 1.5, far = 160 } = {}) {
    const g = new THREE.BufferGeometry();
    const segs = 24;
    const pos = [], al = [];
    for (let i = 0; i <= segs; i++) {
      const d = dA.clone().lerp(dB, i / segs).normalize();
      pos.push(...origin.clone().addScaledVector(d, near).toArray(), ...origin.clone().addScaledVector(d, far).toArray());
      al.push(1, 0);
    }
    const idx = [];
    for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aA', new THREE.Float32BufferAttribute(al, 1));
    g.setIndex(idx);
    const mat = vfxBlend(new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(...color) }, uA: { value: 1 } },
      vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uA; varying float vA; void main(){ float a = pow(vA, 3.0) * uA * 0.55; gl_FragColor = vec4(uColor * a, 0.0); }',
    }));
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    this.scene.add(m);
    this.sheets.push({ m, life: 0, max: life });
  }

  // black hole visual (sphere is drawn into depth so it gets an inked outline)
  hole(pos, radius, color) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    m.position.copy(pos);
    m.scale.setScalar(0.01);
    this.scene.add(m);
    const disk = this.ring(pos, new THREE.Vector3(0.2, 1, 0.1).normalize(), { color, radius: radius * 2.6, life: 1e9, width: 0.5, alpha: 0.9, add: 0.85 });
    const h = { m, disk, radius, color, life: 0 };
    this.holes.push(h);
    return h;
  }

  removeHole(h) {
    this.scene.remove(h.m); h.m.geometry.dispose();
    const r = this.rings.find((x) => x.m === h.disk);
    if (r) r.life = r.max = 0;
    this.holes = this.holes.filter((x) => x !== h);
  }

  update(dt, eye, dtReal = dt) {
    this.time += dt;
    this.particles.update(dt);
    for (const g of this.ghosts) {
      if (!g.visible) continue;
      g.userData.life += dtReal;
      const k = 1 - g.userData.life / g.userData.max;
      if (k <= 0) { g.visible = false; continue; }
      g.userData.mat.uniforms.uA.value = k * k;
    }
    for (const l of this.lights) {
      if (l.intensity <= 0) continue;
      l.userData.life += dt;
      const k = 1 - l.userData.life / l.userData.max;
      l.intensity = k > 0 ? l.userData.peak * k * k : 0;
      if (l.userData.follow) l.position.copy(l.userData.follow);
    }
    this.bolts = this.bolts.filter((b) => {
      b.life += dt;
      if (b.life >= b.max) { this.scene.remove(b.r.mesh); b.r.geo.dispose(); b.r.mat.dispose(); return false; }
      const k = 1 - b.life / b.max;
      const flick = 0.55 + 0.45 * Math.sin(b.life * 90 + b.flick * 10);
      b.r.set(b.pts, b.w * (0.6 + 0.4 * k), eye);
      b.r.mat.uniforms.uAlpha.value = k * flick;
      return true;
    });
    this.rings = this.rings.filter((r) => {
      r.life += dt;
      if (r.life >= r.max) { this.scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); return false; }
      if (r.max < 1e8) {
        const k = r.life / r.max;
        const e = 1 - Math.pow(1 - k, 3);
        r.m.scale.setScalar(Math.max(0.01, r.radius * e));
        r.m.material.uniforms.uA.value = (1 - k) * 0.9;
      }
      return true;
    });
    this.trails = this.trails.filter((t) => {
      if (t.dead) {
        t.fade -= dt * 3;
        if (t.fade <= 0) { this.scene.remove(t.r.mesh); t.r.geo.dispose(); t.r.mat.dispose(); return false; }
      }
      if (t.pts.length > t.len) t.pts.splice(0, t.pts.length - t.len);
      if (t.pts.length > 1) {
        const n = t.pts.length;
        t.r.set(t.pts, t.pts.map((_, i) => t.width * (i / (n - 1))), eye, t.pts.map((_, i) => Math.pow(i / (n - 1), 1.5)));
      }
      t.r.mat.uniforms.uAlpha.value = Math.max(0, t.fade);
      return true;
    });
    this.sheets = this.sheets.filter((s) => {
      s.life += dt;
      if (s.life >= s.max) { this.scene.remove(s.m); s.m.geometry.dispose(); s.m.material.dispose(); return false; }
      s.m.material.uniforms.uA.value = Math.pow(1 - s.life / s.max, 2);
      return true;
    });
    for (const h of this.holes) {
      h.life += dt;
      const target = h.radius * (h.collapsing ? Math.max(0.01, 1 - h.collapse * 4) : Math.min(1, h.life * 2.5));
      h.m.scale.setScalar(Math.max(0.01, target));
      h.disk.scale.setScalar(Math.max(0.01, target * 2.6 * (1 + Math.sin(h.life * 7) * 0.04)));
      h.disk.rotateZ(dt * 2.5);
    }
  }

  clear() {
    this.particles.list.length = 0;
    for (const b of this.bolts) this.scene.remove(b.r.mesh);
    for (const r of this.rings) this.scene.remove(r.m);
    for (const t of this.trails) this.scene.remove(t.r.mesh);
    for (const s of this.sheets) this.scene.remove(s.m);
    for (const h of this.holes) this.scene.remove(h.m);
    this.bolts = []; this.rings = []; this.trails = []; this.sheets = []; this.holes = [];
    for (const l of this.lights) l.intensity = 0;
  }
}

export { ribbonMat };
