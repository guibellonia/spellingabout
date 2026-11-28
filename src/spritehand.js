// First-person hand made from the hand-drawn sprite sheet (public/hand, built by tools/build_hand_frames.py).
//
// Each frame is a silhouette + luminance map. A full-screen pass re-inks it at screen resolution
// (crisp silhouette, wobbly outline, inner lines from the drawing, the game's hatching in the dark
// tones, a share of the original blended back), boils the lines 12x a second like a re-traced
// cartoon, and extends the sleeve along the arm so the hand can move anywhere on screen.
// Same interface as the old 3D Hand: setMode / gesture / update / tipWorld / palmWorld.
import * as THREE from 'three';
import { shared } from './materials.js';
import { damp } from './rng.js';

const REF_H = 60; // a typical frame height in sheet pixels (each frame's own scale is f.s)
const HAND_H = 0.44; // REF_H maps to this fraction of the screen height

// a whole drawn sequence: every frame for `step` seconds, the last one held
const run = (clip, step = 0.06, hold = 0.32, n = 8) => {
  const out = [];
  for (let i = 0; i < n; i++) out.push([clip, i, step]);
  out.hold = hold;
  return out;
};
// gesture (pose, place) -> clip: [[clipName, frameIndex, seconds], ...]
const GESTURES = {
  slash: run('slash', 0.05, 0.2),
  push: run('repulse', 0.06, 0.3),
  open: [['open', 0, 0.4]],
  raise: run('firestream', 0.07, 0.35),
  claw: run('absorb', 0.08, 0.3),
  fist: [['fist', 0, 0.5]],
  pinch: [['pinch', 0, 0.7]],
  snap: [['pinch', 0, 0.16], ['open', 0, 0.4]],
  two: run('teleport', 0.08, 0.3),
  grow: run('gravity', 0.08, 0.35),
  run: run('teleport', 0.05, 0.25),
  point: [['point', 0, 0.3]],
  knife: [['point', 0, 0.2]],
};
// each spell plays its own drawn sequence (sheet 2 strips)
const SPELL_SEQ = {
  cut: run('slash', 0.045, 0.22),
  fireball: run('fireball', 0.07, 0.3),
  ice: run('ice', 0.07, 0.3),
  lightning: run('lightning', 0.06, 0.3),
  blackhole: run('gravity', 0.09, 0.4),
  monolith: run('thunder', 0.07, 0.35),
  timestop: run('timestop', 0.08, 0.45),
  repulse: run('repulse', 0.05, 0.3),
  meteor: run('firestream', 0.08, 0.4),
  blink: run('teleport', 0.07, 0.25),
  slam: [['fist', 0, 0.1], ...run('frost', 0.06, 0.3)],
  pull: run('absorb', 0.07, 0.35),
  rewind: run('rewind', 0.07, 0.4),
  dispel: run('dispel', 0.07, 0.3),
  shield: run('shield', 0.07, 0.3),
  slice: [['slash', 2, 0.04], ['slash', 3, 0.04], ['slash', 4, 0.16]],
  pierce: [['thunder', 0, 0.05], ['thunder', 1, 0.05], ['lightning', 3, 0.3]],
  haste: run('teleport', 0.05, 0.25),
  scale: run('gravity', 0.08, 0.35),
};

export class SpriteHand {
  constructor(camera, post) {
    this.camera = camera;
    this.post = post;
    this.ready = false;
    this.mode = 'idle';
    this.drawTarget = null; // camera-space point (from the grimoire) -> we use drawScreen instead
    this.drawScreen = null; // {x, y} in source NDC
    this.time = 0;
    this.kick = 0;
    this.shake = 0;
    this.bob = 0;
    this.visible = true;
    this.override = null;
    this.pos = new THREE.Vector2(0.73, 0.7); // anchor position, screen fraction (top-left origin)
    this.rot = 0;
    this.flash = 0;
    this.cur = null;
    this.u = {
      tAtlas: { value: null }, uAtlas: { value: new THREE.Vector2(1, 1) },
      uFrame: { value: new THREE.Vector4(0, 0, 1, 1) },
      uPos: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2(1, 1) }, uAnchor: { value: new THREE.Vector2(0.5, 0.5) },
      uRot: { value: new THREE.Vector2(1, 0) }, uArm: { value: new THREE.Vector2(0, 1) }, uExit: { value: new THREE.Vector2(0.5, 1) },
      uRes: { value: new THREE.Vector2(1, 1) }, uBoil: { value: 0 }, uOn: { value: 1 },
      tHatchA: { value: null }, tHatchB: { value: null },
      uPaper: shared.uniforms.uPaper, uInk: shared.uniforms.uInk,
      uSkinTone: shared.uniforms.uSkinTone, uSkinGlow: shared.uniforms.uSkinGlow, uSkinPattern: shared.uniforms.uSkinPattern,
      uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color(0.7, 0.4, 1) },
      uEcho: { value: new THREE.Vector2() }, uEchoK: { value: 0 },
    };
    this.lookV = new THREE.Vector2();
    this.echoK = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG,
      // opaque: writes the nearest depth and a constant outline id, so the scene's ink outlines
      // never show through the hand and the post pass draws a contour around it instead
      depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true, transparent: false,
      blending: THREE.NoBlending,
    });
    this.scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    post.overlay = this;
    this.load();
  }

  async load(base = './hand/') {
    const [meta, tex] = await Promise.all([
      fetch(base + 'hand.json').then((r) => r.json()),
      new THREE.TextureLoader().loadAsync(base + 'hand_atlas.png'),
    ]);
    tex.colorSpace = THREE.NoColorSpace;
    tex.flipY = false;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
    this.meta = meta;
    this.u.tAtlas.value = tex;
    this.u.uAtlas.value.set(meta.size[0], meta.size[1]);
    this.u.tHatchA.value = shared.textures.hatch.A;
    this.u.tHatchB.value = shared.textures.hatch.B;
    // arm direction per frame: from the silhouette centre toward where the sleeve leaves the frame
    for (const frames of Object.values(meta.clips)) for (const f of frames) {
      const e = f.exits, pts = [];
      if (e.bottom) pts.push([e.bx, 1]);
      if (e.left) pts.push([0, (e.ly + 1) / 2]);
      if (e.right) pts.push([1, (e.ry + 1) / 2]);
      if (!pts.length) pts.push([0.6, 1]);
      const ex = pts.reduce((a, p) => a + p[0], 0) / pts.length, ey = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      let dx = (ex - f.c[0]) * f.w, dy = (ey - f.c[1]) * f.h;
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      f.arm = [dx / f.w, dy / f.h];
      f.exit = [ex, ey];
      f.ref ||= f.c;
    }
    // frames of one strip share its layout: anchor them on the strip's reference point (the frame
    // number) so the drawing doesn't jitter, and offset so the clip's average centre sits in place
    for (const frames of Object.values(meta.clips)) {
      let ox = 0, oy = 0;
      for (const f of frames) { ox += (f.ref[0] - f.c[0]) * f.w * f.s; oy += (f.ref[1] - f.c[1]) * f.h * f.s; }
      for (const f of frames) f.dref = [ox / frames.length, oy / frames.length];
    }
    // sequences only list frames that exist
    for (const seq of [...Object.values(GESTURES), ...Object.values(SPELL_SEQ)]) {
      const keep = seq.filter((st) => meta.clips[st[0]] && st[1] < meta.clips[st[0]].length);
      const hold = seq.hold;
      seq.length = 0; seq.push(...keep);
      if (hold && seq.length) seq[seq.length - 1] = [...seq[seq.length - 1].slice(0, 2), hold];
    }
    this.ready = true;
  }

  frame(clip, i) {
    const c = this.meta.clips[clip] || this.meta.clips.idle;
    return c[((i % c.length) + c.length) % c.length];
  }

  setVisible(v) { this.visible = v; }

  // mouse-look motion in pixels; the hand's echoes trail behind it
  lookImpulse(dx, dy) { this.lookV.x += dx; this.lookV.y += dy; }
  setMode(m) { this.mode = m; }

  // same signature as the 3D hand: map the old pose names onto drawn clips
  gesture(pose, place = 'cast', dur = 0.6, kick = 0) {
    let key = pose;
    if (pose === 'point' && place === 'cast' && kick >= 1) key = 'slash';
    else if (pose === 'open' && place === 'push') key = 'push';
    else if (pose === 'open' && place === 'raise') key = 'raise';
    else if (pose === 'open') key = 'open';
    else if (pose === 'fist') key = 'fist';
    const seq = GESTURES[key] || GESTURES.open;
    if (!(this.override && this.override.spell && this.time - this.override.t0 < 0.05)) this.override = { seq, t0: this.time };
    if (key === 'slash') this.swing = this.time;
    this.kick = Math.max(this.kick, Math.abs(kick));
    this.pull = kick < 0;
  }

  // the drawn sequence of a spell (called by Spells.cast after the spell ran)
  play(spellId) {
    const seq = SPELL_SEQ[spellId];
    if (!this.ready || !seq || !seq.length) return;
    this.override = { seq, t0: this.time, spell: spellId };
    if (spellId === 'cut') this.swing = this.time;
  }

  update(dt, { speed = 0, grounded = true, sprint = false } = {}) {
    this.time += dt;
    if (!this.ready) return;
    const step = Math.floor(this.time * 12); // drawn on twos: 12 updates a second
    this.u.uBoil.value = step % 97;
    this.kick = damp(this.kick, 0, 7, dt);
    this.shake = damp(this.shake, 0, 6, dt);
    this.flash = damp(this.flash, 0, 6, dt);

    // pick the frame
    let f, anchor = 'c', target = null, rot = 0;
    if (this.override) {
      let t = this.time - this.override.t0, cur = null;
      for (const s of this.override.seq) { if (t < s[2]) { cur = s; break; } t -= s[2]; }
      if (!cur) this.override = null;
      else f = this.frame(cur[0], cur[1]);
    }
    const moving = Math.min(1, speed / 6);
    if (!f) {
      if (this.mode === 'draw') {
        f = this.frame('point', 0);
        anchor = 'tip';
        if (this.drawScreen) target = { x: this.drawScreen.x * 0.5 + 0.5, y: 0.5 - this.drawScreen.y * 0.5 };
        // lean the arm toward the side it reaches for, pivoting on the fingertip
        rot = this.drawScreen ? 0.35 - (this.drawScreen.x * 0.5 + 0.5) * 0.55 : 0;
      } else if (this.mode === 'hold') {
        f = this.frame('hold', Math.floor(this.time * 5));
      } else if (moving > 0.3 && grounded) {
        f = this.frame('walk', Math.floor(this.time * (sprint ? 14 : 9)));
      } else {
        f = this.frame('idle', Math.floor(this.time * 6));
      }
    }
    this.cur = f;

    // place it: frames are kept at the sheet's relative scale
    const res = this.u.uRes.value;
    const k = (res.y * (this.mode === 'draw' ? 0.5 : HAND_H)) / REF_H;
    const wPx = f.w * f.s * k, hPx = f.h * f.s * k;
    let ax = f.ref[0], ay = f.ref[1], ox = f.dref[0] * k / res.x, oy = f.dref[1] * k / res.y;
    if (anchor === 'tip') { ax = f.tips.u[0]; ay = f.tips.u[1]; ox = oy = 0; }
    let px, py;
    if (target) {
      px = target.x; py = target.y;
    } else {
      const bob = this.mode === 'idle' ? moving * 0.012 : 0;
      px = 0.74 - this.kick * 0.05; py = 0.76 - this.kick * 0.04 + Math.abs(Math.sin(this.time * 9)) * bob + (sprint ? 0.03 : 0);
      if (this.mode === 'hold') { px = 0.66; py = 0.66; }
      px += ox; py += oy;
    }
    const sh = this.shake * 0.01;
    this.pos.x = damp(this.pos.x, px, target ? 30 : 14, dt) + (Math.random() - 0.5) * sh;
    this.pos.y = damp(this.pos.y, py, target ? 30 : 14, dt) + (Math.random() - 0.5) * sh;
    this.rot = damp(this.rot, rot, 10, dt);
    // slash: the whole drawing swings from upper right to lower left
    if (this.swing !== undefined) {
      const k = (this.time - this.swing) / 0.34;
      if (k >= 1) this.swing = undefined;
      else {
        const e = 1 - Math.pow(1 - k, 3);
        this.rot += (-0.3 + e * 0.5) * (1 - k);
        this.pos.x += (0.06 - e * 0.14) * (1 - k * 0.6) * dt * 12;
        this.pos.y += (-0.07 + e * 0.12) * (1 - k * 0.6) * dt * 12;
      }
    }
    const U = this.u;
    U.uFrame.value.set(f.x, f.y, f.w, f.h);
    U.uSize.value.set(wPx, hPx);
    U.uAnchor.value.set(ax, ay);
    U.uPos.value.set(this.pos.x * res.x, this.pos.y * res.y);
    U.uRot.value.set(Math.cos(this.rot), Math.sin(this.rot));
    U.uArm.value.set(f.arm[0], f.arm[1]);
    U.uExit.value.set(f.exit[0], f.exit[1]);
    U.uOn.value = this.visible ? 1 : 0;
    // echoes: smoothed look speed (godly speed always shows them, fast turns a little)
    this.lookSm = this.lookSm || new THREE.Vector2();
    this.lookSm.lerp(this.lookV.multiplyScalar(1 / Math.max(dt, 1e-3)), 1 - Math.exp(-10 * dt));
    this.lookV.set(0, 0);
    const hasteOn = this.hasteOn ? 1 : 0;
    this.echoK = damp(this.echoK, Math.max(hasteOn, Math.min(1, this.lookSm.length() / 2500) * 0.6), 8, dt);
    U.uEchoK.value = this.echoK;
    const ek = (res.y / 900) * (hasteOn ? 0.018 : 0.012);
    U.uEcho.value.set(this.lookSm.x * ek + (hasteOn ? 6 : 0) * (res.y / 900), this.lookSm.y * ek);
    U.uFlash.value = this.flash;
    const tp = anchor === 'tip' ? f.tips.u : f.tips.ul;
    this.tipPx = this.uvToPx(tp[0], tp[1]);
  }

  uvToPx(u, v) {
    const U = this.u;
    const dx = (u - U.uAnchor.value.x) * U.uSize.value.x, dy = (v - U.uAnchor.value.y) * U.uSize.value.y;
    const c = U.uRot.value.x, s = U.uRot.value.y;
    return { x: U.uPos.value.x + dx * c - dy * s, y: U.uPos.value.y + dx * s + dy * c };
  }

  setSize(w, h) { this.u.uRes.value.set(w, h); }

  // world-space point just in front of the fingertip (for spawning effects)
  tipWorld(out = new THREE.Vector3()) {
    const res = this.u.uRes.value;
    const p = this.tipPx || { x: res.x * 0.6, y: res.y * 0.6 };
    out.set((p.x / res.x) * 2 - 1, 1 - (p.y / res.y) * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    return out.multiplyScalar(0.45).add(this.camera.position);
  }

  palmWorld(out = new THREE.Vector3()) {
    const res = this.u.uRes.value;
    const p = this.uvToPx(this.cur?.c[0] ?? 0.5, this.cur?.c[1] ?? 0.5);
    out.set((p.x / res.x) * 2 - 1, 1 - (p.y / res.y) * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    return out.multiplyScalar(0.4).add(this.camera.position);
  }
}

const VERT = 'void main(){ gl_Position = vec4(position.xy, -0.999, 1.0); }';

const FRAG = /* glsl */`
uniform sampler2D tAtlas, tHatchA, tHatchB;
uniform vec2 uAtlas, uPos, uSize, uAnchor, uRot, uArm, uExit, uRes;
uniform vec4 uFrame;
uniform float uBoil, uOn, uSkinTone, uSkinPattern, uFlash;
uniform vec3 uPaper, uInk, uSkinGlow, uFlashColor;
uniform vec2 uEcho;
uniform float uEchoK;

float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }

vec2 toUV(vec2 px) {
  vec2 d = px - uPos;
  d = vec2(d.x * uRot.x + d.y * uRot.y, -d.x * uRot.y + d.y * uRot.x);
  return d / uSize + uAnchor;
}
vec4 tap(vec2 uv) {
  vec2 a = (uFrame.xy + clamp(uv, vec2(0.002), vec2(0.998)) * uFrame.zw) / uAtlas;
  return texture2D(tAtlas, a);
}
// beyond the frame, continue the sleeve along the arm direction
vec2 extend(vec2 uv, out float ok) {
  ok = 1.0;
  if (all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)))) return uv;
  ok = 0.0;
  vec2 d = -uArm + vec2(1e-5, 1.3e-5);
  if (dot(uv - uExit, uArm) < -0.02) return uv;
  vec2 inv = 1.0 / d;
  vec2 t0 = (vec2(0.0) - uv) * inv, t1 = (vec2(1.0) - uv) * inv;
  vec2 tmin = min(t0, t1), tmax = max(t0, t1);
  float te = max(tmin.x, tmin.y), tx = min(tmax.x, tmax.y);
  if (te > tx || tx < 0.0) return uv;
  ok = 1.0;
  // step a little inside: the frame's own edge carries the traced outline, which must not be stretched
  return uv + d * (max(te, 0.0) + 0.045);
}

float tam(vec2 p, float d) {
  vec3 a = texture2D(tHatchA, p).rgb, b = texture2D(tHatchB, p).rgb;
  float t = d * 6.0;
  vec3 wa = clamp(vec3(t) - vec3(0.0, 1.0, 2.0), 0.0, 1.0), wb = clamp(vec3(t) - vec3(3.0, 4.0, 5.0), 0.0, 1.0);
  return max(max(max(a.r * wa.x, a.g * wa.y), max(a.b * wa.z, b.r * wb.x)), max(b.g * wb.y, b.b * wb.z));
}

void main() {
  if (uOn < 0.5) discard;
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  // boil: re-trace through a fresh smooth displacement field every 1/12 s
  vec2 bo = vec2(n2(px / 70.0 + uBoil * 3.7), n2(px / 70.0 - uBoil * 2.9 + 11.0)) - 0.5;
  vec2 uv = toUV(px + bo * 3.0 * (uRes.y / 900.0));
  float ok;
  vec2 suv = extend(uv, ok);
  vec4 s = ok > 0.5 ? tap(suv) : vec4(0.0);
  bool ext = any(notEqual(suv, uv));
  if (s.a < 0.5) {
    // after-images: the drawing repeated a few steps behind, in electric colours
    if (uEchoK > 0.01) {
      for (int i = 1; i <= 3; i++) {
        float fi = float(i);
        float eok;
        vec2 euv = extend(toUV(px + uEcho * fi * 3.0), eok);
        if (eok < 0.5) continue;
        vec4 e = tap(euv);
        if (e.a > 0.5) {
          vec3 ec = i == 1 ? vec3(0.1, 1.0, 0.95) : i == 2 ? vec3(1.0, 0.2, 0.85) : vec3(1.0, 0.95, 0.2);
          float a = uEchoK * (1.0 - fi * 0.22);
          if (h21(floor(px / 3.0) + fi) > a) continue;
          gl_FragColor = vec4(mix(uPaper, ec, 0.75) * (0.7 + 0.3 * smoothstep(0.3, 0.7, e.r)), 6.5);
          return;
        }
      }
    }
    discard;
  }
  // traced pen lines (R), smoothed tone (G), original drawing (B)
  float wob = n2(px / 7.0 + uBoil * 5.1);
  float lineW = 0.56 + (wob - 0.5) * 0.12;
  float line = smoothstep(lineW - 0.14, lineW + 0.14, s.r);
  float tone = s.g * (1.0 - uSkinTone * 0.6);
  // the stretched sleeve: mid-tone hatching only (the post pass outlines its silhouette)
  if (ext) { tone = clamp(tone, 0.38, 0.7); line = 0.0; }
  float wash = clamp((0.8 - tone) / 0.42, 0.0, 1.0) * 0.3;
  float d = clamp((0.62 - tone) / 0.5, 0.0, 1.0);
  vec2 hp = px / (uRes.y * 0.22) + vec2(uBoil * 0.011, 0.0);
  float hatch = tam(hp, d) * 0.75;
  float ink = max(max(line, hatch), wash);
  vec3 col = mix(uPaper, uInk, clamp(ink, 0.0, 1.0));
  // a little of the original drawing keeps knuckles and creases (huashu: blend the frame back)
  col = mix(col, mix(uInk, uPaper, smoothstep(0.08, 0.95, s.b)), 0.2);
  float L = tone;
  // skin glow patterns (embers / runes) ride on the drawing's own lines
  if (uSkinPattern > 0.5 && uSkinPattern < 2.5) {
    float g = smoothstep(0.35, 0.15, L) * step(0.55, n2(px / 14.0 + uBoil * 0.2)) * (uSkinPattern < 1.5 ? 1.0 : 0.7);
    col = mix(col, uSkinGlow, g * 0.85);
  }
  col = mix(col, uFlashColor, uFlash * (1.0 - L) * 0.6);
  gl_FragColor = vec4(col, 7.5);
}
`;
