// The ink material: three.js Lambert lighting (with shadows) is reduced to a
// single tone, then redrawn as cross-hatching, facade linework and paper.
// The alpha channel carries a normal hash + object id for the outline pass.
import * as THREE from 'three';
import { makeHatch, makeFacades } from './textures.js';

export const shared = {
  uniforms: null,
  textures: null,
};

export function initMaterials() {
  const hatch = makeHatch();
  const fac = makeFacades();
  shared.textures = { hatch, ...fac };
  const palette = [];
  for (let i = 0; i < 24; i++) palette.push(new THREE.Vector3(0.8, 0.8, 0.8));
  shared.uniforms = {
    tHatchA: { value: hatch.A }, tHatchB: { value: hatch.B },
    tTimber: { value: fac.timber }, tStone: { value: fac.stone }, tBase: { value: fac.base },
    tCathedral: { value: fac.cathedral }, tRoof: { value: fac.roof }, tWood: { value: fac.wood },
    tCut: { value: fac.cut }, tGround: { value: fac.ground }, tFoliage: { value: fac.foliage }, tRunes: { value: fac.runes },
    tStreet: { value: null }, uStreetMin: { value: new THREE.Vector2(-200, -200) }, uStreetSize: { value: new THREE.Vector2(400, 400) },
    uPaper: { value: new THREE.Vector3(0.93, 0.9, 0.82) },
    uInk: { value: new THREE.Vector3(0.09, 0.08, 0.07) },
    uLineInk: { value: new THREE.Vector3(0.09, 0.08, 0.07) },
    uInkStrength: { value: 1.0 },
    uHatchScale: { value: 1.1 },
    uHatchRef: { value: 7.0 },
    uWash: { value: 0.0 },
    uInvertTone: { value: 0.0 },
    uOil: { value: 0.0 },
    uPalette: { value: palette },
    uFogNear: { value: 60 }, uFogFar: { value: 420 },
    uFogColor: { value: new THREE.Vector3(0.93, 0.9, 0.82) },
    uTime: { value: 0 },
    uCutColor: { value: new THREE.Vector3(0.65, 0.35, 1.0) },
    uRuneColor: { value: new THREE.Vector3(0.65, 0.35, 1.0) },
    uWindowGlow: { value: 0.0 },
    uWindowColor: { value: new THREE.Vector3(1.0, 0.75, 0.35) },
    uExposure: { value: 1.0 },
    uBoil: { value: 0 },
    uHatchMul: { value: 1 },
    uContrast: { value: 1.0 },
    uToneBias: { value: 0.0 },
    // hand skin
    uSkinTone: { value: 0.12 }, uSleeveTone: { value: 0.72 },
    uSkinGlow: { value: new THREE.Vector3(0, 0, 0) }, uSkinPattern: { value: 0 },
    uSkinColor: { value: new THREE.Vector3(0.86, 0.78, 0.7) }, uSleeveColor: { value: new THREE.Vector3(0.2, 0.18, 0.2) },
  };
  return shared.uniforms;
}

const VERT_PARS = /* glsl */`
attribute vec3 aTex;
attribute vec3 aObjN;
attribute float aMat;
attribute float aBirth;
attribute float aSeed;
varying vec3 vTex;
varying vec3 vObjN;
varying float vMat;
varying float vBirth;
varying float vSeed;
varying float vViewZ;
#ifdef HAND
attribute vec2 aHatch;
attribute float aPart;
varying vec2 vHatch;
varying float vPart;
uniform float uBoil;
vec3 bh3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
vec3 bnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bh3(i), bh3(i + vec3(1,0,0)), f.x), mix(bh3(i + vec3(0,1,0)), bh3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bh3(i + vec3(0,0,1)), bh3(i + vec3(1,0,1)), f.x), mix(bh3(i + vec3(0,1,1)), bh3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
#endif
`;

const FRAG_PARS = /* glsl */`
varying vec3 vTex;
varying vec3 vObjN;
varying float vMat;
varying float vBirth;
varying float vSeed;
varying float vViewZ;
uniform sampler2D tHatchA, tHatchB, tTimber, tStone, tBase, tCathedral, tRoof, tWood, tCut, tGround, tFoliage, tRunes, tStreet;
uniform vec2 uStreetMin, uStreetSize;
uniform vec3 uPaper, uInk, uLineInk, uFogColor, uCutColor, uRuneColor, uWindowColor;
uniform float uHatchMul, uInkStrength, uHatchScale, uHatchRef, uWash, uInvertTone, uOil, uFogNear, uFogFar, uTime, uWindowGlow, uExposure, uContrast, uToneBias;
uniform vec3 uPalette[24];
uniform float uSkinTone, uSleeveTone, uSkinPattern;
uniform vec3 uSkinGlow, uSkinColor, uSleeveColor;
#ifdef HAND
varying vec2 vHatch;
varying float vPart;
uniform float uBoil;
#endif

float ihash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ihash(i), ihash(i + vec3(1,0,0)), f.x), mix(ihash(i + vec3(0,1,0)), ihash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(ihash(i + vec3(0,0,1)), ihash(i + vec3(1,0,1)), f.x), mix(ihash(i + vec3(0,1,1)), ihash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

float tam(vec2 p, float d) {
  vec3 a = texture2D(tHatchA, p).rgb;
  vec3 b = texture2D(tHatchB, p).rgb;
  float t = d * 6.0;
  vec3 wa = clamp(vec3(t) - vec3(0.0, 1.0, 2.0), 0.0, 1.0);
  vec3 wb = clamp(vec3(t) - vec3(3.0, 4.0, 5.0), 0.0, 1.0);
  return max(max(max(a.r * wa.x, a.g * wa.y), max(a.b * wa.z, b.r * wb.x)), max(b.g * wb.y, b.b * wb.z));
}

// Hatching whose stroke density stays constant on screen: blend two octaves by distance.
float hatchAt(vec2 hp, float d) {
  float lv = log2(max(vViewZ, 0.5) / uHatchRef);
  float l0 = floor(lv);
  float fr = lv - l0;
  float s0 = exp2(l0) * uHatchScale;
  float h0 = tam(hp / s0, d);
  float h1 = tam(hp / (s0 * 2.0) + 0.37, d);
  return mix(h0, h1, smoothstep(0.0, 1.0, fr));
}

vec3 facadeSample(int m, vec2 uv, vec2 gx, vec2 gy) {
  if (m == 1 || m == 14) return textureGrad(tStone, uv, gx, gy).rgb;
  if (m == 8) return textureGrad(tBase, uv, gx, gy).rgb;
  if (m == 9) return textureGrad(tCathedral, uv, gx, gy).rgb;
  return textureGrad(tTimber, uv, gx, gy).rgb;
}
`;

const FRAG_MAIN = /* glsl */`
  float L = dot(outgoingLight, vec3(0.299, 0.587, 0.114)) * uExposure;
  int m = int(vMat + 0.5);
  vec3 N = normalize(vObjN);
  vec3 P = vTex;
  vec3 an = abs(N);
  bool wall = an.y < 0.72;
  vec3 T = normalize(vec3(-N.z, 0.0, N.x) + vec3(1e-4, 0.0, 0.0));
  vec2 fuv = wall ? vec2(dot(P, T), P.y) : P.xz;
  float lines = 0.0, darkM = 0.0, glow = 0.0, albedo = 1.0;

  if (m == 0 || m == 1 || m == 8 || m == 9 || m == 14) {
    float bayW = m == 9 ? 3.0 : 2.4;
    float floorH = m == 9 ? 6.0 : 3.0;
    if (wall) {
      vec2 cuv = vec2(fuv.x / bayW, fuv.y / floorH);
      float bay = floor(cuv.x), fl = floor(cuv.y);
      float variant = step(0.5, ihash(vec3(bay * 1.7, fl * 3.1, vSeed * 97.0)));
      if (m == 1) variant = step(0.62, ihash(vec3(bay, fl, vSeed * 13.0)));
      if (m == 14) variant = 1.0;
      vec2 tuv = vec2((fract(cuv.x) + variant) * 0.5, fract(cuv.y));
      vec2 gx = dFdx(cuv) * vec2(0.5, 1.0), gy = dFdy(cuv) * vec2(0.5, 1.0);
      vec3 s = facadeSample(m, tuv, gx, gy);
      lines = s.r; darkM = s.g; glow = s.b * step(0.45, ihash(vec3(bay, fl, vSeed * 31.0 + 5.0)));
    } else {
      darkM = 0.25;
    }
    albedo = m == 0 ? 0.95 : 0.82;
  } else if (m == 2) {
    vec3 B = normalize(cross(N, T));
    vec2 ruv = vec2(dot(P, T), dot(P, B)) / 2.0;
    vec3 s = texture2D(tRoof, ruv).rgb;
    lines = s.r; darkM = s.g; albedo = 0.72;
  } else if (m == 3 || m == 7) {
    vec2 wuv = an.y > 0.72 ? P.xz : vec2(dot(P, T), P.y);
    if (m == 7) wuv = wuv.yx;
    vec3 s = texture2D(tWood, wuv / 1.6).rgb;
    lines = s.r * 0.9; darkM = s.g; albedo = 0.62;
  } else if (m == 4) {
    vec2 cp = an.x > an.y && an.x > an.z ? P.zy : (an.y > an.z ? P.xz : P.xy);
    vec3 s = texture2D(tCut, cp / 1.7).rgb;
    lines = s.r; darkM = 0.45; albedo = 0.7;
  } else if (m == 5) {
    vec2 su = (P.xz - uStreetMin) / uStreetSize;
    float street = texture2D(tStreet, su).r;
    vec3 s = texture2D(tGround, P.xz / 2.2).rgb;
    lines = mix(s.b * 0.55, s.r * 0.6, street) * (1.0 - smoothstep(8.0, 60.0, vViewZ) * 0.7);
    darkM = mix(0.18 + 0.15 * vnoise(vec3(P.xz * 0.05, 1.0)), 0.3, street);
    albedo = mix(0.9, 0.85, street);
  } else if (m == 6) {
    vec2 cp = an.x > an.y && an.x > an.z ? P.zy : (an.y > an.z ? P.xz : P.xy);
    vec3 s = texture2D(tFoliage, cp / 2.4).rgb;
    lines = s.r * 0.8; darkM = 0.55; albedo = 0.6;
  } else if (m == 10) {
    darkM = 0.75; albedo = 0.45;
  } else if (m == 11) {
    vec2 cp = an.x > an.y && an.x > an.z ? P.zy : (an.y > an.z ? P.xz : P.xy);
    vec3 s = texture2D(tRunes, cp / 3.0).rgb;
    lines = s.r; darkM = 0.65; glow = s.b; albedo = 0.4;
  } else if (m == 12) {
    // villagers' faces and hands: pale, a hint of shading
    darkM = 0.12 + fract(vSeed * 13.7) * 0.25; albedo = 0.96;
  } else if (m == 16 || m == 17) {
    // other worlds: continents and craters drawn in ink, the paper washed in the planet's colour
    vec3 q = P / 22.0;
    float cont = vnoise(q) * 0.6 + vnoise(q * 2.3 + 4.0) * 0.4;
    darkM = smoothstep(0.45, 0.62, cont) * 0.55;
    lines = smoothstep(0.012, 0.0, abs(cont - 0.5)) * 0.8;
    float cr = vnoise(P / 6.0 + 9.0);
    lines = max(lines, smoothstep(0.03, 0.0, abs(cr - 0.72)) * 0.6);
    if (m == 17) { darkM = 0.2; lines = smoothstep(0.9, 1.0, sin(P.y * 9.0 + P.x * 3.0)) * 0.5; glow = 0.6; }
    albedo = 1.0;
  } else if (m == 15) {
    // clouds: bright puffs, hatched only underneath
    albedo = 1.08; darkM = 0.0;
  } else if (m == 13) {
    // villagers' clothes: every villager dyed a different tone, with hanging folds
    darkM = 0.15 + fract(vSeed * 7.13) * 0.7; albedo = 1.0 - darkM * 0.35;
    float fold = sin(dot(P.xz, vec2(31.0, 23.0)) + vnoise(P * 6.0) * 2.0);
    lines = smoothstep(0.86, 1.0, fold) * 0.55 * (wall ? 1.0 : 0.0);
  }
  if (m == 15) L = 0.72 + L * 0.42; // clouds are lit from every side
  float tone = L * albedo * (1.0 - darkM * 0.55) + uToneBias;
  tone += (vnoise(P * 0.9 + vSeed * 10.0) - 0.5) * 0.12;
  tone = pow(clamp(tone, 0.0, 1.4), uContrast);
  float fogF = smoothstep(uFogNear, uFogFar, vViewZ);
  if (m == 15) fogF = smoothstep(uFogFar * 0.8, uFogFar * 3.0, vViewZ) * 0.7;

  float d = clamp(1.0 - tone, 0.0, 1.0);
  if (uInvertTone > 0.5) d = clamp(tone * 0.85 - 0.08, 0.0, 1.0);
  d *= 1.0 - fogF * 0.85;
  vec2 hp = an.x > an.y && an.x > an.z ? P.zy : (an.y > an.z ? P.xz : P.xy);
  float ang = vSeed * 3.14159;
  hp = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * hp;
#ifdef HAND
  // cross-contour hatching: strokes wrap around fingers and arm like a pen following the form
  hp = vHatch * vec2(1.0, 1.35) + vec2(vnoise(vec3(vHatch * 300.0, uBoil)) * 0.0015);
#endif
  float h = hatchAt(hp, d);
  float wash = floor(d * 3.0 + vnoise(P * 0.7) * 0.8) / 3.0 * 0.75;
  float ink = mix(h, wash, uWash) * uHatchMul;
  float lineAmt = lines * (1.0 - fogF * 0.9) * (1.0 - smoothstep(30.0, 140.0, vViewZ) * 0.6);
  vec3 col = mix(uPaper, uInk, clamp(ink, 0.0, 1.0) * uInkStrength);
  col = mix(col, uLineInk, clamp(lineAmt, 0.0, 1.0) * uInkStrength);

  // painterly colour path
  if (uOil > 0.0) {
    vec3 alb = uPalette[m] * (1.0 - darkM * 0.5) * (1.0 - lines * 0.45);
    vec3 lit = alb * (outgoingLight * uExposure * 0.95 + 0.06);
    lit = mix(lit, uFogColor, fogF * 0.9);
    col = mix(col, lit, uOil);
  }
  col = mix(col, uFogColor, fogF * (1.0 - uOil) * 0.75);

  // glowing windows (night skins)
  col = mix(col, uWindowColor, glow * uWindowGlow * float(m == 0 || m == 1 || m == 8 || m == 9));
  if (m == 14) glow = 0.0;
  // fresh cuts glow with the spell colour, then cool down to ink
  if (m == 4) {
    float g = exp(-(uTime - vBirth) * 0.8);
    col = mix(col, uCutColor, clamp(g, 0.0, 1.0) * 0.85) + uCutColor * g * 0.35;
  }
  if (m == 15 && vBirth > -1000.0) {
    float g = exp(-(uTime - vBirth) * 0.5);
    col = mix(col, uCutColor, clamp(g, 0.0, 1.0) * 0.7);
  }
  if (m == 11) col = mix(col, uRuneColor, glow * (0.65 + 0.35 * sin(uTime * 3.0 + vSeed * 6.0)));
  if (m == 16 || m == 17 || vSeed > 2.5) {
    // the planet's hue lives in its seed (seeds of other worlds' pieces are 3 + hue)
    float hue = fract(vSeed);
    vec3 pc = clamp(abs(fract(hue + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    if (m == 16 || m == 17) {
      pc = mix(vec3(1.0), pc, 0.5);
      col = mix(col, col * pc * 1.25, 0.92);
      if (m == 17) col += pc * glow * 0.25 * (0.7 + 0.3 * sin(uTime * 2.0 + P.y));
    } else {
      // the towns: their own materials, washed lightly in the world's colour
      pc = mix(vec3(1.0), pc, 0.3);
      col = mix(col, col * pc * 1.08, 0.85);
    }
  }
  if (m == 12) col = mix(col, uSkinGlow, glow);

  vec3 vn = normalize(normal);
  float nh = dot(vn, vec3(0.43, 0.71, 0.55)) * 0.25 + 0.5;
  float oid = floor(fract(vSeed * 7.31) * 8.0);
  gl_FragColor = vec4(col, oid + nh);
`;

// Create a Lambert material that is redrawn as ink.
export function makeInkMaterial({ side = THREE.FrontSide, hand = false } = {}) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side });
  if (hand) mat.defines = { HAND: '' };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared.uniforms);
    const boil = hand ? '\n vHatch = aHatch; vPart = aPart;\n transformed += (bnoise(position * 70.0 + uBoil * 1.7) - 0.5) * 0.0016;' : '';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vTex = aTex; vObjN = aObjN; vMat = aMat; vBirth = aBirth; vSeed = aSeed;' + boil)
      .replace('#include <project_vertex>', '#include <project_vertex>\n vViewZ = -mvPosition.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <opaque_fragment>', FRAG_MAIN);
  };
  mat.customProgramCacheKey = () => (hand ? 'ink-hand-v2' : 'ink-v2');
  return mat;
}

// Sky dome: paper with brushy wash clouds and a sun disc, drawn in the active skin.
export function makeSkyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uPaper: shared.uniforms.uPaper, uInk: shared.uniforms.uInk, uTime: shared.uniforms.uTime,
      uSkyTop: { value: new THREE.Vector3(0.93, 0.9, 0.82) }, uSkyHorizon: { value: new THREE.Vector3(0.86, 0.82, 0.74) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() }, uCloud: { value: 0.35 }, uSunInk: { value: 1.0 },
      uCloudColor: { value: new THREE.Vector3(0.09, 0.08, 0.07) }, uSunColor: { value: new THREE.Vector3(0.09, 0.08, 0.07) }, uSunFill: { value: 0.0 },
      uSunAlive: { value: 1 }, uBurst: { value: 0 }, uStars: { value: 0 }, uSunTarget: { value: 0 }, uBurstColor: { value: new THREE.Vector3(1, 0.85, 0.5) },
      uUp: { value: new THREE.Vector3(0, 1, 0) }, uSpace: { value: 0 },
      uPlanetPos: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }, uPlanetR: { value: new Array(6).fill(0) },
      uPlanetCol: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }, uPlanetN: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform vec3 uPaper, uInk, uSkyTop, uSkyHorizon, uSunDir, uCloudColor, uSunColor, uUp;
      uniform float uTime, uCloud, uSunInk, uSunFill, uSunAlive, uBurst, uStars, uSunTarget, uSpace;
      uniform vec3 uPlanetPos[6], uPlanetCol[6];
      uniform float uPlanetR[6];
      uniform int uPlanetN;
      uniform vec3 uBurstColor;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += n(p) * a; p *= 2.07; a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize(vDir);
        // the sky is measured from the local up of a round world
        vec3 t1 = normalize(cross(uUp, abs(uUp.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)));
        vec3 t2 = cross(uUp, t1);
        float dy = dot(d, uUp);
        float y = clamp(dy, -0.2, 1.0);
        vec3 col = mix(uSkyHorizon, uSkyTop, smoothstep(0.0, 0.5, y));
        vec2 cp = vec2(dot(d, t1), dot(d, t2)) / max(dy + 0.15, 0.08);
        float c = fbm(cp * vec2(0.5, 1.6) + vec2(uTime * 0.004, 0.0));
        float band = smoothstep(0.55, 0.75, c) * smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.35, 0.8, y));
        // dry-brush streaks inside clouds
        float streak = smoothstep(0.4, 0.9, n(vec2(cp.x * 0.3, cp.y * 9.0)));
        col = mix(col, uCloudColor, band * uCloud * (0.45 + 0.35 * streak));
        float sd = dot(d, normalize(uSunDir));
        float ang = acos(clamp(sd, -1.0, 1.0));
        // stars once the sun is gone
        // out of the air: deep ink with a band of faint dust
        if (uSpace > 0.0) {
          float dust = fbm(vec2(atan(d.z, d.x) * 3.0, d.y * 6.0)) * smoothstep(0.5, 0.0, abs(d.y - 0.2 * d.x));
          col = mix(col, uInk * 0.35 + vec3(0.02, 0.02, 0.035) + dust * 0.07, uSpace);
        }
        if (uStars > 0.0) {
          vec2 sp = vec2(atan(d.z, d.x) * 120.0, d.y * 240.0);
          float st = step(0.985, h(floor(sp))) * smoothstep(0.45, 0.1, length(fract(sp) - 0.5));
          vec2 sp2 = vec2(atan(d.z, d.x) * 300.0, d.y * 600.0);
          float st2 = step(0.992, h(floor(sp2) + 7.0)) * smoothstep(0.5, 0.15, length(fract(sp2) - 0.5)) * uSpace * 0.7;
          col = mix(col, vec3(0.95), max(st * smoothstep(-0.05, 0.2, dy) + st * uSpace, st2) * uStars);
        }
        // other worlds, drawn as inked discs lit by the sun (the meshes take over once you fly out)
        for (int i = 0; i < 6; i++) {
          if (i >= uPlanetN) break;
          vec3 pc = uPlanetPos[i];
          float b = dot(d, pc), c2 = dot(pc, pc) - uPlanetR[i] * uPlanetR[i];
          float disc = b * b - c2;
          if (b > 0.0 && disc > 0.0) {
            float t = b - sqrt(disc);
            vec3 nn = normalize(d * t - pc);
            float lit = 0.25 + 0.75 * smoothstep(-0.15, 0.35, dot(nn, normalize(uSunDir)));
            float edge = disc / (uPlanetR[i] * uPlanetR[i]);
            float rim = smoothstep(0.0, 0.06, edge);
            float hatch = step(0.5, fract((d.x + d.y * 1.3) * 900.0)) * (1.0 - lit) * 0.5;
            vec3 pcol = mix(uInk * 1.2, uPlanetCol[i], lit) * (1.0 - hatch * 0.6);
            col = mix(col, uInk, (1.0 - rim) * 0.9 * step(0.0, edge));
            col = mix(col, pcol, rim * mix(0.82, 1.0, uSpace));
          }
        }
        float ring = smoothstep(0.9985, 0.9990, sd) - smoothstep(0.9993, 0.9996, sd);
        col = mix(col, uSunColor, ring * 0.9 * uSunInk * uSunAlive);
        float sun = smoothstep(0.9988, 0.9993, sd);
        col = mix(col, mix(uPaper * 1.04, uSunColor, uSunFill), sun * mix(0.5, 1.0, uSunFill) * uSunAlive);
        // aim marker around the sun
        if (uSunTarget > 0.0) {
          float tr = smoothstep(0.004, 0.0, abs(ang - 0.075 - 0.01 * sin(uTime * 6.0)));
          float dash = step(0.5, fract(atan(d.y - uSunDir.y, d.x - uSunDir.x) * 1.9 - uTime));
          col = mix(col, uBurstColor * 1.1, tr * uSunTarget * (0.5 + 0.5 * dash));
        }
        // the sun bursting: expanding shock ring, rays and a fading glare
        if (uBurst > 0.0 && uBurst < 1.0) {
          float b = uBurst;
          float shock = smoothstep(0.03, 0.0, abs(ang - b * 0.9)) * (1.0 - b);
          float a2 = atan(d.y - uSunDir.y, d.x - uSunDir.x + d.z - uSunDir.z);
          float rays = pow(max(0.0, sin(a2 * 23.0) * sin(a2 * 7.0 + 1.0)), 6.0) * exp(-ang * 2.5) * (1.0 - b);
          float glare = exp(-ang / (0.04 + b * 0.5)) * (1.0 - b) * 1.6;
          col += uBurstColor * (shock * 1.2 + rays + glare);
        }
        // in space the sun is a blazing disc with a corona
        col += vec3(1.0, 0.92, 0.75) * (smoothstep(0.9975, 0.9992, sd) * 1.2 + exp(-ang * 18.0) * 0.35) * uSpace * uSunAlive;
        col = mix(col, uInk, smoothstep(0.02, -0.15, dy) * 0.25 * (1.0 - uSpace));
        gl_FragColor = vec4(col, 0.0);
      }`,
  });
}
