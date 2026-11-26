// Composite pass: ink outlines from depth / normal-hash / object id, paper grain,
// splatter, painterly (Kuwahara) filter, and all full-screen spell effects:
// impact frames, slash lines, lens distortion, flashes, time-stop tint.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { makePaper, makeSplatter } from './textures.js';

export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    const depth = new THREE.DepthTexture(4, 4);
    depth.type = THREE.UnsignedIntType;
    this.rt = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType, depthTexture: depth, depthBuffer: true,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    this.u = {
      tColor: { value: this.rt.texture }, tDepth: { value: depth },
      tPaper: { value: makePaper() }, tSplat: { value: makeSplatter() },
      uRes: { value: new THREE.Vector2(4, 4) }, uNear: { value: 0.05 }, uFar: { value: 1500 },
      uTime: { value: 0 },
      uLineColor: { value: new THREE.Vector3(0.08, 0.07, 0.06) }, uLine: { value: 1 }, uLineWidth: { value: 1.3 },
      uWobble: { value: 1.0 }, uPaperAmt: { value: 0.55 }, uSplatAmt: { value: 0.8 }, uVignette: { value: 0.45 },
      uVigColor: { value: new THREE.Vector3(0.55, 0.5, 0.45) },
      uKuwahara: { value: 0 }, uGrade: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1 },
      uImpact: { value: 0 }, uImpactA: { value: new THREE.Vector2() }, uImpactB: { value: new THREE.Vector2() },
      uImpactColor: { value: new THREE.Vector3(0.7, 0.4, 1) }, uSlash: { value: 0 }, uImpactInvert: { value: 1 },
      uFlash: { value: 0 }, uFlashColor: { value: new THREE.Vector3(1, 1, 1) },
      uChroma: { value: 0 },
      uLens: { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
      uTimeStop: { value: 0 }, uGrimoire: { value: 0 }, uRewind: { value: 0 },
      uHurt: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FRAG,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(mat);
  }

  setSize(w, h, pr) {
    const W = Math.floor(w * pr), H = Math.floor(h * pr);
    this.rt.setSize(W, H);
    this.u.uRes.value.set(W, H);
  }

  render(scene, vfxScene, camera) {
    const r = this.renderer;
    this.u.uNear.value = camera.near; this.u.uFar.value = camera.far;
    r.setRenderTarget(this.rt);
    r.setClearColor(0xffffff, 0);
    r.clear(true, true, true);
    r.render(scene, camera);
    r.autoClear = false;
    r.render(vfxScene, camera);
    r.autoClear = true;
    r.setRenderTarget(null);
    this.quad.render(r);
  }
}

const FRAG = /* glsl */`
#include <packing>
varying vec2 vUv;
uniform sampler2D tColor, tDepth, tPaper, tSplat;
uniform vec2 uRes;
uniform float uNear, uFar, uTime, uLine, uLineWidth, uWobble, uPaperAmt, uSplatAmt, uVignette, uKuwahara, uSat;
uniform vec3 uLineColor, uVigColor, uGrade;
uniform float uImpact, uSlash, uImpactInvert, uFlash, uChroma, uTimeStop, uGrimoire, uRewind, uHurt;
uniform vec2 uImpactA, uImpactB;
uniform vec3 uImpactColor, uFlashColor;
uniform vec4 uLens;

float lin(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNear, uFar); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }

float edgeAt(vec2 uv, float d0, vec4 c0, float px) {
  float e = 0.0;
  float id0 = floor(c0.a), n0 = fract(c0.a);
  vec2 offs[8];
  offs[0] = vec2(1,0); offs[1] = vec2(-1,0); offs[2] = vec2(0,1); offs[3] = vec2(0,-1);
  offs[4] = vec2(0.7,0.7); offs[5] = vec2(-0.7,0.7); offs[6] = vec2(0.7,-0.7); offs[7] = vec2(-0.7,-0.7);
  for (int i = 0; i < 8; i++) {
    vec2 o = uv + offs[i] * px / uRes;
    float d = lin(o);
    vec4 c = texture2D(tColor, o);
    float rel = abs(d - d0) / min(d, d0);
    e = max(e, smoothstep(0.025, 0.07, rel));
    float sim = 1.0 - smoothstep(0.02, 0.06, rel);
    float dn = abs(fract(c.a) - n0);
    e = max(e, smoothstep(0.012, 0.03, dn) * sim * (abs(floor(c.a) - id0) < 0.5 ? 1.0 : 1.0));
    if (abs(floor(c.a) - id0) > 0.5) e = max(e, 0.85 * sim);
  }
  return e;
}

vec3 kuwahara(vec2 uv) {
  vec2 px = 1.0 / uRes;
  vec3 m[4]; vec3 s[4];
  for (int k = 0; k < 4; k++) { m[k] = vec3(0.0); s[k] = vec3(0.0); }
  const int R = 3;
  for (int j = -R; j <= 0; j++) for (int i = -R; i <= 0; i++) {
    vec3 c0 = texture2D(tColor, uv + vec2(i, j) * px * 1.5).rgb; m[0] += c0; s[0] += c0 * c0;
    vec3 c1 = texture2D(tColor, uv + vec2(-i, j) * px * 1.5).rgb; m[1] += c1; s[1] += c1 * c1;
    vec3 c2 = texture2D(tColor, uv + vec2(i, -j) * px * 1.5).rgb; m[2] += c2; s[2] += c2 * c2;
    vec3 c3 = texture2D(tColor, uv + vec2(-i, -j) * px * 1.5).rgb; m[3] += c3; s[3] += c3 * c3;
  }
  float n = float((R + 1) * (R + 1));
  float best = 1e9; vec3 res = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    vec3 mu = m[k] / n; vec3 var = abs(s[k] / n - mu * mu);
    float v = var.r + var.g + var.b;
    if (v < best) { best = v; res = mu; }
  }
  return res;
}

float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), -2.0, 3.0);
  return length(pa - ba * h);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / uRes.y;
  // lens distortion around a black hole
  if (uLens.w > 0.0) {
    vec2 d = (uv - uLens.xy) * vec2(aspect, 1.0);
    float r = length(d);
    float k = uLens.w * uLens.z * uLens.z / (r * r + 0.0004);
    k *= smoothstep(uLens.z * 4.0, uLens.z, r);
    uv -= normalize(d + 1e-6) * min(k, 0.25) / vec2(aspect, 1.0);
  }
  // line boil: lines re-drawn ~8 times a second
  float stepT = floor(uTime * 8.0);
  vec2 wob = (vec2(n2(uv * vec2(38.0, 24.0) + stepT * 1.7), n2(uv * vec2(24.0, 38.0) - stepT * 2.3)) - 0.5) * uWobble * 2.2 / uRes;
  vec2 euv = uv + wob;

  vec4 c0 = texture2D(tColor, euv);
  float d0 = lin(euv);
  float nearBoost = mix(2.1, 1.0, smoothstep(0.4, 5.0, d0));
  float px = uLineWidth * nearBoost * (0.65 + 0.7 * n2(uv * 9.0 + stepT * 0.37)) * (uRes.y / 900.0);
  float edge = edgeAt(euv, d0, c0, max(px, 0.75));
  edge *= 1.0 - smoothstep(180.0, 700.0, d0) * 0.75;

  vec3 col;
  if (uKuwahara > 0.5) col = kuwahara(uv);
  else col = texture2D(tColor, uv).rgb;
  if (uChroma > 0.0) {
    vec2 cd = (uv - 0.5) * uChroma * 0.02;
    col.r = mix(col.r, texture2D(tColor, uv + cd).r, 0.85);
    col.b = mix(col.b, texture2D(tColor, uv - cd).b, 0.85);
  }
  col = mix(col, uLineColor, edge * uLine);

  // paper grain & splatter (screen space, like a sketchbook page)
  vec3 paper = texture2D(tPaper, gl_FragCoord.xy / 512.0).rgb;
  col *= mix(vec3(1.0), paper * 1.05, uPaperAmt);
  float sp = texture2D(tSplat, vUv).a;
  col = mix(col, uLineColor, sp * uSplatAmt);
  vec2 vc = (vUv - 0.5) * vec2(aspect, 1.0);
  float vig = smoothstep(0.45, 1.1, length(vc));
  col = mix(col, col * uVigColor, vig * uVignette);

  // grading
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, uSat) * uGrade;

  // grimoire focus: darker, desaturated edges
  if (uGrimoire > 0.0) {
    float g = uGrimoire;
    col = mix(col, vec3(lum) * 0.92, g * 0.35);
    col *= 1.0 - smoothstep(0.25, 1.0, length(vc)) * 0.55 * g;
  }
  // time stop: aged gold
  if (uTimeStop > 0.0) {
    vec3 sep = vec3(lum) * vec3(1.08, 0.92, 0.62);
    col = mix(col, sep, uTimeStop * 0.85);
    float rings = smoothstep(0.012, 0.0, abs(fract(length(vc) * 3.0 - uTime * 0.15) - 0.5) - 0.48);
    col = mix(col, vec3(0.75, 0.55, 0.2), rings * 0.25 * uTimeStop);
  }
  if (uRewind > 0.0) {
    vec3 sep = vec3(lum) * vec3(0.95, 0.9, 1.05);
    col = mix(col, 1.0 - sep * 0.9, uRewind * 0.18);
    float scan = step(0.5, fract(vUv.y * uRes.y * 0.25 + uTime * 30.0));
    col *= 1.0 - scan * 0.06 * uRewind;
  }
  if (uHurt > 0.0) col = mix(col, vec3(0.5, 0.05, 0.05), uHurt * vig);
  col = mix(col, uFlashColor, uFlash);

  // impact frame: negative, high contrast, radial speed lines and the slash itself
  vec2 pp = vUv * uRes;
  vec2 A = uImpactA * uRes, B = uImpactB * uRes;
  float sd = segDist(pp, A, B);
  if (uImpact > 0.0) {
    vec3 neg = uImpactInvert > 0.5 ? vec3(1.0) - col : col;
    float l2 = dot(neg, vec3(0.299, 0.587, 0.114));
    vec3 bw = vec3(smoothstep(0.42, 0.58, l2));
    vec2 ctr = (A + B) * 0.5;
    vec2 dv = pp - ctr;
    float ang = atan(dv.y, dv.x);
    float streak = step(0.82, n2(vec2(ang * 38.0, 3.0))) * smoothstep(uRes.y * 0.15, uRes.y * 0.6, length(dv));
    bw = mix(bw, vec3(0.0), streak * 0.9);
    vec3 tint = mix(bw, bw * mix(vec3(1.0), uImpactColor, 0.5), 0.6);
    col = mix(col, tint, uImpact);
  }
  if (uSlash > 0.0) {
    float w = uRes.y / 900.0;
    float core = smoothstep(3.0 * w, 0.5 * w, sd);
    float glow = exp(-sd / (22.0 * w)) * 0.8;
    col = mix(col, uImpactColor, glow * uSlash);
    col = mix(col, vec3(1.0), core * uSlash);
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
