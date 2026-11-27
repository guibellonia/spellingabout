// Skins: map art styles, hand looks and spell colour palettes.
import { MAT } from './convex.js';

const v3 = (a) => a;

export const MAP_SKINS = {
  ink: {
    name: 'Nanquim', desc: 'Pena e tinta preta sobre papel creme, hachuras cruzadas.',
    swatch: ['#ece4d0', '#1a1714'],
    paper: [0.93, 0.9, 0.82], ink: [0.09, 0.08, 0.07], line: [0.08, 0.07, 0.06], fog: [0.93, 0.9, 0.82],
    wash: 0, oil: 0, invert: 0, windowGlow: 0, exposure: 1.0, contrast: 1.0, toneBias: 0.0, fogNear: 60, fogFar: 430,
    post: { paper: 0.55, splat: 0.8, vignette: 0.45, vig: [0.55, 0.5, 0.45], kuwahara: 0, sat: 1, grade: [1, 1, 1], lineW: 1.3, wobble: 1.0, line: 1 },
    sky: { top: [0.94, 0.91, 0.83], horizon: [0.86, 0.82, 0.73], cloud: 0.35, cloudColor: [0.09, 0.08, 0.07], sunInk: 1 },
    sun: [1, 0.97, 0.9], sunI: 1.55, hemiSky: [1, 1, 1], hemiGround: [0.55, 0.52, 0.48], hemiI: 0.42,
  },
  oil: {
    name: 'Óleo', desc: 'Pinceladas grossas de tinta a óleo sob luz de fim de tarde.',
    swatch: ['#e8b97a', '#3a5f8a'],
    paper: [0.95, 0.9, 0.8], ink: [0.2, 0.14, 0.1], line: [0.17, 0.11, 0.07], fog: [0.93, 0.8, 0.66],
    wash: 0, oil: 1, invert: 0, windowGlow: 0.25, exposure: 1.05, contrast: 1.0, toneBias: 0.0, fogNear: 80, fogFar: 520,
    post: { paper: 0.32, splat: 0.0, vignette: 0.38, vig: [0.55, 0.42, 0.35], kuwahara: 1, sat: 1.18, grade: [1.03, 1.0, 0.95], lineW: 1.1, wobble: 0.7, line: 0.5 },
    sky: { top: [0.42, 0.58, 0.82], horizon: [0.98, 0.78, 0.55], cloud: 0.55, cloudColor: [1.0, 0.93, 0.85], sunInk: 0 },
    sun: [1, 0.82, 0.6], sunI: 1.7, hemiSky: [0.75, 0.82, 1], hemiGround: [0.6, 0.45, 0.35], hemiI: 0.55,
    palette: {
      [MAT.PLASTER]: [0.93, 0.84, 0.66], [MAT.STONE]: [0.72, 0.7, 0.66], [MAT.ROOF]: [0.72, 0.32, 0.2], [MAT.WOOD]: [0.5, 0.32, 0.2],
      [MAT.CUT]: [0.82, 0.74, 0.62], [MAT.GROUND]: [0.55, 0.6, 0.36], [MAT.FOLIAGE]: [0.3, 0.5, 0.22], [MAT.BARK]: [0.36, 0.25, 0.17],
      [MAT.BASE]: [0.68, 0.64, 0.58], [MAT.CATHEDRAL]: [0.8, 0.76, 0.68], [MAT.DARK]: [0.25, 0.25, 0.3], [MAT.MONOLITH]: [0.25, 0.2, 0.35],
      [MAT.SKIN]: [0.92, 0.76, 0.64], [MAT.SLEEVE]: [0.3, 0.2, 0.25], [MAT.WALL]: [0.7, 0.66, 0.6], [MAT.CLOUD]: [1.0, 0.97, 0.93],
    },
  },
  sumi: {
    name: 'Sumi-e', desc: 'Aguadas de nanquim em papel de arroz, névoa e sol vermelho.',
    swatch: ['#f5f3ec', '#c8352b'],
    paper: [0.96, 0.95, 0.92], ink: [0.06, 0.06, 0.07], line: [0.05, 0.05, 0.06], fog: [0.96, 0.95, 0.92],
    wash: 1, oil: 0, invert: 0, windowGlow: 0, exposure: 1.05, contrast: 1.1, toneBias: 0.05, fogNear: 25, fogFar: 260,
    post: { paper: 0.4, splat: 0.5, vignette: 0.25, vig: [0.7, 0.7, 0.7], kuwahara: 0, sat: 1, grade: [1, 1, 1], lineW: 1.9, wobble: 1.5, line: 1 },
    sky: { top: [0.97, 0.96, 0.93], horizon: [0.92, 0.91, 0.88], cloud: 0.22, cloudColor: [0.1, 0.1, 0.12], sunInk: 1, sunColor: [0.8, 0.15, 0.12] },
    sun: [1, 1, 1], sunI: 1.5, hemiSky: [1, 1, 1], hemiGround: [0.7, 0.7, 0.7], hemiI: 0.5,
  },
  night: {
    name: 'Noite', desc: 'Giz branco sobre papel negro; janelas acesas.',
    swatch: ['#121418', '#ffcf7a'],
    paper: [0.07, 0.08, 0.11], ink: [0.84, 0.84, 0.8], line: [0.86, 0.85, 0.8], fog: [0.07, 0.08, 0.11],
    wash: 0, oil: 0, invert: 1, windowGlow: 1, exposure: 1.0, contrast: 1.0, toneBias: -0.05, fogNear: 50, fogFar: 380,
    post: { paper: 0.25, splat: 0.0, vignette: 0.6, vig: [0.3, 0.3, 0.4], kuwahara: 0, sat: 1, grade: [1, 1, 1.05], lineW: 1.2, wobble: 1.0, line: 0.85 },
    sky: { top: [0.03, 0.04, 0.07], horizon: [0.1, 0.11, 0.16], cloud: 0.25, cloudColor: [0.5, 0.5, 0.55], sunInk: 1, sunColor: [0.9, 0.9, 0.85] },
    sun: [0.75, 0.82, 1], sunI: 1.2, hemiSky: [0.6, 0.65, 0.9], hemiGround: [0.3, 0.3, 0.35], hemiI: 0.35,
  },
  sepia: {
    name: 'Manuscrito', desc: 'Tinta ferrogálica marrom em pergaminho manchado.',
    swatch: ['#dcc293', '#3d2412'],
    paper: [0.87, 0.77, 0.58], ink: [0.25, 0.14, 0.07], line: [0.22, 0.12, 0.05], fog: [0.87, 0.77, 0.58],
    wash: 0, oil: 0, invert: 0, windowGlow: 0, exposure: 1.0, contrast: 1.05, toneBias: 0.0, fogNear: 50, fogFar: 400,
    post: { paper: 0.75, splat: 1.0, vignette: 0.75, vig: [0.6, 0.42, 0.28], kuwahara: 0, sat: 1, grade: [1, 0.98, 0.94], lineW: 1.35, wobble: 1.2, line: 1 },
    sky: { top: [0.88, 0.79, 0.6], horizon: [0.8, 0.68, 0.48], cloud: 0.4, cloudColor: [0.25, 0.14, 0.07], sunInk: 1 },
    sun: [1, 0.95, 0.85], sunI: 1.5, hemiSky: [1, 0.95, 0.85], hemiGround: [0.55, 0.45, 0.35], hemiI: 0.42,
  },
  blueprint: {
    name: 'Planta Baixa', desc: 'Traço branco técnico sobre papel cianotipo.',
    swatch: ['#1e4a7a', '#e8f0ff'],
    paper: [0.11, 0.27, 0.48], ink: [0.86, 0.92, 1.0], line: [0.92, 0.96, 1.0], fog: [0.11, 0.27, 0.48],
    wash: 0, oil: 0, invert: 1, windowGlow: 0, exposure: 1.0, contrast: 1.0, toneBias: -0.08, fogNear: 60, fogFar: 450,
    post: { paper: 0.25, splat: 0.0, vignette: 0.4, vig: [0.5, 0.6, 0.8], kuwahara: 0, sat: 1, grade: [1, 1, 1], lineW: 1.0, wobble: 0.3, line: 1 },
    sky: { top: [0.1, 0.25, 0.46], horizon: [0.14, 0.31, 0.53], cloud: 0.15, cloudColor: [0.86, 0.92, 1.0], sunInk: 1, sunColor: [0.9, 0.95, 1] },
    sun: [1, 1, 1], sunI: 1.4, hemiSky: [1, 1, 1], hemiGround: [0.6, 0.6, 0.7], hemiI: 0.4,
  },
};

// After the sun is cut: a black world drawn with white edges (blended in over a few seconds).
export const ECLIPSE = {
  paper: [0.015, 0.015, 0.02], ink: [0.93, 0.92, 0.88], line: [0.96, 0.95, 0.92], fog: [0.015, 0.015, 0.02],
  wash: 0, oil: 0, invert: 1, windowGlow: 0.9, exposure: 1.0, contrast: 1.0, toneBias: -0.12, fogNear: 40, fogFar: 340, hatchMul: 0.32,
  post: { paper: 0.18, splat: 0.0, vignette: 0.7, vig: [0.25, 0.22, 0.3], kuwahara: 0, sat: 1, grade: [1, 1, 1], lineW: 1.5, wobble: 1.1, line: 1 },
  sky: { top: [0.0, 0.0, 0.005], horizon: [0.04, 0.035, 0.05], cloud: 0.12, cloudColor: [0.8, 0.8, 0.82], sunInk: 0 },
  sun: [0.55, 0.6, 0.9], sunI: 0.45, hemiSky: [0.4, 0.42, 0.6], hemiGround: [0.12, 0.12, 0.15], hemiI: 0.3,
};

export const HAND_SKINS = {
  scribe: { name: 'Escriba', desc: 'Mão pálida, manga escura de lã.', skinTone: 0.1, sleeveTone: 0.72, pattern: 0, glow: [0, 0, 0], skin: [0.92, 0.78, 0.66], sleeve: [0.24, 0.2, 0.24], swatch: ['#efe2d2', '#3a3036'] },
  gauntlet: { name: 'Manopla', desc: 'Ferro batido e couro.', skinTone: 0.62, sleeveTone: 0.85, pattern: 0, glow: [0, 0, 0], skin: [0.5, 0.52, 0.56], sleeve: [0.28, 0.2, 0.14], swatch: ['#7b7f88', '#3b2a1c'] },
  ember: { name: 'Brasa', desc: 'Carvão rachado com fogo por dentro.', skinTone: 0.85, sleeveTone: 0.9, pattern: 1, glow: [1, 0.45, 0.1], skin: [0.15, 0.12, 0.1], sleeve: [0.12, 0.1, 0.1], swatch: ['#2a201b', '#ff7a1a'] },
  arcane: { name: 'Arcano', desc: 'Tatuagens rúnicas que brilham.', skinTone: 0.15, sleeveTone: 0.78, pattern: 2, glow: [0.7, 0.4, 1], skin: [0.86, 0.8, 0.86], sleeve: [0.22, 0.14, 0.32], swatch: ['#e6dbe8', '#a066ff'] },
  bone: { name: 'Ossos', desc: 'Mão de esqueleto do lich.', skinTone: 0.0, sleeveTone: 0.92, pattern: 3, glow: [0, 0, 0], skin: [0.95, 0.93, 0.86], sleeve: [0.1, 0.1, 0.12], swatch: ['#f2eedd', '#141416'] },
  ink: { name: 'Tinta Viva', desc: 'Feita do próprio nanquim.', skinTone: 0.98, sleeveTone: 0.98, pattern: 2, glow: [0.85, 0.85, 1], skin: [0.05, 0.05, 0.06], sleeve: [0.05, 0.05, 0.06], swatch: ['#0c0c0e', '#d9d9ff'] },
};

// element palettes: core (hot centre), main (body colour), dark (smoke / ink halo), add (additivity 0..1)
const CLASSIC = {
  void: { core: [1, 0.92, 1], main: [0.62, 0.32, 1.0], dark: [0.14, 0.04, 0.24], add: 0.75 },
  fire: { core: [1, 0.95, 0.7], main: [1, 0.46, 0.08], dark: [0.2, 0.06, 0.02], add: 0.8 },
  ice: { core: [0.92, 1, 1], main: [0.3, 0.78, 1], dark: [0.04, 0.16, 0.3], add: 0.7 },
  storm: { core: [1, 1, 1], main: [0.72, 0.56, 1], dark: [0.16, 0.08, 0.32], add: 0.85 },
  time: { core: [1, 0.97, 0.78], main: [1, 0.74, 0.22], dark: [0.3, 0.18, 0.04], add: 0.75 },
  force: { core: [1, 1, 1], main: [0.84, 0.86, 0.95], dark: [0.2, 0.2, 0.26], add: 0.55 },
  earth: { core: [1, 0.9, 1], main: [0.58, 0.36, 1], dark: [0.12, 0.05, 0.22], add: 0.7 },
};
const mono = (core, main, dark, add) => Object.fromEntries(Object.keys(CLASSIC).map((k) => [k, { core, main, dark, add }]));

export const SPELL_SKINS = {
  classic: { name: 'Clássico', desc: 'Cada elemento com sua cor.', swatch: ['#a052ff', '#ff7a1a'], pal: CLASSIC },
  ink: { name: 'Nanquim', desc: 'Magia feita de tinta preta.', swatch: ['#111', '#777'], pal: mono([0.35, 0.35, 0.38], [0.04, 0.04, 0.05], [0.0, 0.0, 0.0], 0.0) },
  arcane: { name: 'Arcano', desc: 'Violeta e magenta.', swatch: ['#c04dff', '#ff4dc4'], pal: mono([1, 0.85, 1], [0.85, 0.3, 1], [0.2, 0.02, 0.25], 0.75) },
  gold: { name: 'Dourado', desc: 'Ouro e luz solar.', swatch: ['#ffc94a', '#7a4a08'], pal: mono([1, 0.98, 0.82], [1, 0.75, 0.2], [0.35, 0.2, 0.02], 0.75) },
  blood: { name: 'Sangue', desc: 'Carmesim e negro.', swatch: ['#c8102e', '#1a0004'], pal: mono([1, 0.75, 0.7], [0.85, 0.06, 0.1], [0.12, 0.0, 0.02], 0.35) },
  spectral: { name: 'Espectral', desc: 'Fogo-fátuo ciano.', swatch: ['#3dffd0', '#0a3a3a'], pal: mono([0.9, 1, 0.97], [0.2, 1, 0.8], [0.02, 0.2, 0.18], 0.85) },
};

export { v3 };
