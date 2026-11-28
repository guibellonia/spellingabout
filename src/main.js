import * as THREE from 'three';
import { initPhysics, World } from './world.js';
import { generateCity, streetMask } from './citygen.js';
import { initMaterials, makeInkMaterial, makeSkyMaterial, shared } from './materials.js';
import { SpriteHand } from './spritehand.js';
import { VFX, SPRITE } from './vfx.js';
import { Post } from './post.js';
import { Audio } from './audio.js';
import { Player } from './player.js';
import { Spells, HOTBAR, SPELLS } from './spells.js';
import { Grimoire } from './grimoire.js';
import { Aim } from './aim.js';
import { NPCs } from './npcs.js';
import { UI } from './ui.js';
import { MAP_SKINS, HAND_SKINS, SPELL_SKINS, ECLIPSE } from './skins.js';
import { MAT } from './convex.js';
import { hashString, damp } from './rng.js';

const DEFAULTS = {
  sens: 1, drawSens: 1.1, volume: 0.8, fov: 75, quality: Math.min(1.25, window.devicePixelRatio || 1),
  shadows: true, invertY: false, slowmo: true, barrel: 0.14, scribble: true, mapSkin: 'ink', handSkin: 'scribe', spellSkin: 'classic', size: 'medium',
};
const WORDS = ['corvo', 'nanquim', 'pena', 'torre', 'abismo', 'grimorio', 'cinza', 'vitral', 'gargula', 'runa', 'eclipse', 'mare', 'brasa', 'nevoa', 'ferro', 'sino'];
const SUN_DIR = new THREE.Vector3(0.45, 0.78, 0.32).normalize();

class Game {
  constructor() {
    this.settings = { ...DEFAULTS };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('spellingabout.settings') || '{}')); } catch (e) { /* storage unavailable */ }
    const canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.shadowMap.enabled = this.settings.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, innerWidth / innerHeight, 0.05, 1500);
    this.scene.add(this.camera);

    initMaterials();
    this.inkMat = makeInkMaterial();
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), makeSkyMaterial());
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.sky.material.uniforms.uSunDir.value.copy(SUN_DIR);
    this.scene.add(this.sky);

    this.sun = new THREE.DirectionalLight(0xffffff, 1.5 * Math.PI);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -75; sc.right = 75; sc.top = 75; sc.bottom = -75; sc.near = 1; sc.far = 420;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.06;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x887766, 0.45 * Math.PI);
    this.scene.add(this.hemi);

    this.world = new World(this.scene, this.inkMat);
    this.vfx = new VFX(this.scene);
    this.post = new Post(this.renderer);
    this.audio = new Audio('./sfx/');
    this.hand = new SpriteHand(this.camera, this.post);
    this.player = new Player(this.camera);
    this.spells = new Spells(this);
    this.npcs = new NPCs(this);
    this.grimoire = new Grimoire(this);
    this.fx = this.makeFx();
    this.ui = new UI(this);
    this.aim = new Aim(this);
    this.post.u.uBarrel.value = this.settings.barrel;
    this.post.u.uScribble.value = this.settings.scribble ? 1 : 0;

    this.keys = {};
    this.selected = 'cut';
    this.state = 'title';
    this.locked = false;
    this.timeScale = 1;
    this.last = performance.now();
    this.statT = 0;

    this.world.onImpact = (p, s, pos) => {
      this.audio.impact(p.kind, s, pos.clone(), p.body.mass());
      if (s > 7 && p.volume > 1.5) {
        this.vfx.emit({ pos: pos.clone(), sprite: SPRITE.HATCHPUFF, color: this.inkColor(), size: Math.cbrt(p.volume) * 0.8, size1: Math.cbrt(p.volume) * 2.2, life: 1.4, alpha: 0.35, add: 0, vel: new THREE.Vector3(0, 0.8, 0) });
      }
    };
    this.world.onDust = (pos, size, kind) => {
      this.vfx.emit({ pos, sprite: kind === 'foliage' ? SPRITE.INK : SPRITE.HATCHPUFF, color: this.inkColor(), size: Math.max(0.3, size * 2), size1: Math.max(0.6, size * 4), life: 1.1, alpha: 0.45, add: 0, vel: new THREE.Vector3(0, 0.5, 0) });
    };

    this.sunAlive = true;
    this.sunDir = SUN_DIR;
    this.eclipse = { t: 0, target: 0, delay: 0 };
    this.burstT = 0;
    this.applyMapSkin(this.settings.mapSkin);
    this.applyHandSkin(this.settings.handSkin);
    this.applySpellSkin(this.settings.spellSkin);
    this.onResize();
    addEventListener('resize', () => this.onResize());
    this.bindInput();
    this.ui.setActiveSpell(this.selected);
    requestAnimationFrame((t) => this.frame(t));
  }

  async boot() {
    this.ui.setLoading('preparando a tinta…');
    await initPhysics();
    this.ui.setLoading('desenhando a cidade…');
    await new Promise((r) => setTimeout(r, 30));
    this.newWorld(new URLSearchParams(location.search).get('seed') || undefined);
    this.ui.setLoading('', true);
  }

  saveSettings() { try { localStorage.setItem('spellingabout.settings', JSON.stringify(this.settings)); } catch (e) { /* ignore */ } }

  inkColor() { return MAP_SKINS[this.settings.mapSkin].ink; }

  // ------------------------------------------------------------ world
  newWorld(seed) {
    this.seed = seed || `${WORDS[Math.floor(Math.random() * WORDS.length)]}-${Math.floor(Math.random() * 900 + 100)}`;
    this.spells.reset();
    this.vfx.clear();
    if (this.eclipse) this.restoreSun(true);
    const t0 = performance.now();
    this.city = generateCity(hashString(this.seed), this.settings.size);
    this.world.build(this.city);
    this.npcs.spawnAll(this.city, this.settings.size);
    const mask = streetMask(this.city);
    const tex = new THREE.CanvasTexture(mask.canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    shared.uniforms.tStreet.value?.dispose?.();
    shared.uniforms.tStreet.value = tex;
    shared.uniforms.uStreetMin.value.set(mask.min, mask.min);
    shared.uniforms.uStreetSize.value.set(mask.size, mask.size);
    this.player.attach(this.world);
    const s = this.city.spawn;
    this.player.spawn(s.x, s.y, s.z, s.yaw);
    this.player.update(0, {});
    this.genMs = performance.now() - t0;
    if (location.hash === '#debug') console.log('world', this.seed, this.world.stats(), Math.round(this.genMs) + 'ms');
  }

  worldInfo() {
    const st = this.world.stats();
    return `Semente “${this.seed}” · ${this.city.buildings.length} construções · ${st.pieces} peças · gerado em ${Math.round(this.genMs)} ms`;
  }

  // ------------------------------------------------------------ skins
  applyMapSkin(k) {
    this.settings.mapSkin = MAP_SKINS[k] ? k : 'ink'; this.saveSettings();
    this.applyLook();
    this.applyHandSkin(this.settings.handSkin);
  }

  // the current map skin, blended toward the eclipse look by this.eclipse.t (0..1)
  applyLook() {
    const base = MAP_SKINS[this.settings.mapSkin] || MAP_SKINS.ink;
    const t = this.eclipse?.t || 0;
    const mix = (a, b) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t);
    const pick = (a, b) => (t > 0.5 ? b : a);
    const s = {
      paper: mix(base.paper, ECLIPSE.paper), ink: mix(base.ink, ECLIPSE.ink), line: mix(base.line, ECLIPSE.line), fog: mix(base.fog, ECLIPSE.fog),
      wash: pick(base.wash, ECLIPSE.wash), oil: mix(base.oil, ECLIPSE.oil), invert: pick(base.invert, ECLIPSE.invert),
      windowGlow: mix(base.windowGlow, ECLIPSE.windowGlow), exposure: mix(base.exposure, ECLIPSE.exposure), contrast: mix(base.contrast, ECLIPSE.contrast),
      toneBias: mix(base.toneBias, ECLIPSE.toneBias), fogNear: mix(base.fogNear, ECLIPSE.fogNear), fogFar: mix(base.fogFar, ECLIPSE.fogFar),
      hatchMul: mix(base.hatchMul ?? 1, ECLIPSE.hatchMul),
      sun: mix(base.sun, ECLIPSE.sun), sunI: mix(base.sunI, ECLIPSE.sunI), hemiSky: mix(base.hemiSky, ECLIPSE.hemiSky), hemiGround: mix(base.hemiGround, ECLIPSE.hemiGround), hemiI: mix(base.hemiI, ECLIPSE.hemiI),
    };
    const bp = base.post, ep = ECLIPSE.post, bs = base.sky, es = ECLIPSE.sky;
    const U = shared.uniforms, P = this.post.u;
    U.uPaper.value.set(...s.paper); U.uInk.value.set(...s.ink); U.uLineInk.value.set(...s.ink); U.uFogColor.value.set(...s.fog);
    U.uWash.value = s.wash; U.uOil.value = s.oil; U.uInvertTone.value = s.invert; U.uWindowGlow.value = s.windowGlow;
    U.uExposure.value = s.exposure; U.uContrast.value = s.contrast; U.uToneBias.value = s.toneBias;
    U.uFogNear.value = s.fogNear; U.uFogFar.value = s.fogFar; U.uHatchMul.value = s.hatchMul;
    if (base.palette && t < 0.5) for (const [m, c] of Object.entries(base.palette)) U.uPalette.value[m].set(...c);
    P.uPaperAmt.value = mix(bp.paper, ep.paper); P.uSplatAmt.value = mix(bp.splat, ep.splat); P.uVignette.value = mix(bp.vignette, ep.vignette);
    P.uVigColor.value.set(...mix(bp.vig, ep.vig)); P.uKuwahara.value = pick(bp.kuwahara, ep.kuwahara); P.uSat.value = mix(bp.sat, ep.sat);
    P.uGrade.value.set(...mix(bp.grade, ep.grade)); P.uLineWidth.value = mix(bp.lineW, ep.lineW);
    P.uWobble.value = mix(bp.wobble, ep.wobble); P.uLine.value = mix(bp.line, ep.line); P.uLineColor.value.set(...s.line);
    const sk = this.sky.material.uniforms;
    sk.uSkyTop.value.set(...mix(bs.top, es.top)); sk.uSkyHorizon.value.set(...mix(bs.horizon, es.horizon)); sk.uCloud.value = mix(bs.cloud, es.cloud);
    sk.uCloudColor.value.set(...mix(bs.cloudColor, es.cloudColor)); sk.uSunInk.value = mix(bs.sunInk, es.sunInk);
    sk.uSunColor.value.set(...(bs.sunColor || base.ink)); sk.uSunFill.value = bs.sunColor && this.settings.mapSkin === 'sumi' ? 1 : 0;
    sk.uStars.value = t;
    this.sun.color.setRGB(...s.sun); this.sun.intensity = s.sunI * Math.PI;
    this.hemi.color.setRGB(...s.hemiSky); this.hemi.groundColor.setRGB(...s.hemiGround); this.hemi.intensity = s.hemiI * Math.PI;
    const css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
    document.body.style.background = css(s.paper);
    // the HUD and menus follow the page: ink on paper, or white on black after the sun dies
    document.documentElement.style.setProperty('--paper', css(s.paper));
    document.documentElement.style.setProperty('--ink', css(s.line));
    document.documentElement.style.setProperty('--ink-soft', css(mix(base.ink, ECLIPSE.ink).map((v, i) => v * 0.7 + s.paper[i] * 0.3)));
  }

  // ------------------------------------------------------------ the sun
  explodeSun() {
    if (!this.sunAlive) return;
    this.sunAlive = false;
    const sk = this.sky.material.uniforms;
    sk.uSunAlive.value = 0;
    this.burstT = 0.0001;
    const far = this.camera.position.clone().addScaledVector(SUN_DIR, 520);
    const pal = this.spells.pal('cut');
    this.vfx.emit({ pos: far, sprite: SPRITE.FLARE, color: [1, 0.95, 0.8], size: 260, size1: 700, life: 1.4, add: 1 });
    this.vfx.burst(far, 70, { sprite: SPRITE.FLAME, color: [1, 0.9, 0.6], color1: [1, 0.4, 0.1], size: 40, size1: 6, speed: 160, life: 2.6, add: 1, drag: 0.6 });
    this.vfx.burst(far, 50, { sprite: SPRITE.SPARK, color: [1, 1, 0.9], color1: pal.main, size: 10, size1: 2, speed: 260, life: 2.2, add: 1, stretch: 0.15 });
    this.vfx.ring(far, this.camera.position.clone().sub(far).normalize(), { color: [1, 0.85, 0.5], radius: 520, life: 2.2, width: 0.08, add: 1 });
    this.fx.flash([1, 0.97, 0.9], 1);
    this.fx.shake(1.2); this.fx.chroma(2.5);
    this.audio.play('blackhole_collapse', { volume: 1, bus: 'ui', verb: 1 });
    this.audio.play('explosion', { volume: 1, rate: 0.55, bus: 'ui', verb: 1, delay: 0.08 });
    this.audio.play('lightning', { volume: 0.8, rate: 0.7, bus: 'ui', delay: 0.25 });
    this.audio.play('collapse', { volume: 0.7, rate: 0.6, bus: 'ui', delay: 1.4 });
    this.ui.toast('O Sol caiu', [1, 0.6, 0.2], 'Rebobinar (R) traz a luz de volta');
    this.eclipse.target = 1;
    this.eclipse.delay = 1.1;
  }

  restoreSun(instant = false) {
    this.sunAlive = true;
    this.sky.material.uniforms.uSunAlive.value = 1;
    this.burstT = 0;
    this.sky.material.uniforms.uBurst.value = 0;
    this.eclipse.target = 0;
    this.eclipse.delay = 0;
    if (instant) { this.eclipse.t = 0; this.applyLook(); }
  }

  applyHandSkin(k) {
    const s = HAND_SKINS[k] || HAND_SKINS.scribe;
    this.settings.handSkin = k; this.saveSettings();
    const U = shared.uniforms;
    U.uSkinTone.value = s.skinTone; U.uSleeveTone.value = s.sleeveTone; U.uSkinPattern.value = s.pattern;
    U.uSkinGlow.value.set(...s.glow);
    U.uPalette.value[MAT.SKIN].set(...s.skin); U.uPalette.value[MAT.SLEEVE].set(...s.sleeve);
  }

  applySpellSkin(k) {
    this.settings.spellSkin = SPELL_SKINS[k] ? k : 'classic'; this.saveSettings();
    this.spells.skin = this.settings.spellSkin;
    const pal = SPELL_SKINS[this.spells.skin].pal;
    shared.uniforms.uCutColor.value.set(...pal.void.main);
    shared.uniforms.uRuneColor.value.set(...pal.earth.main);
  }

  setShadows(on) {
    this.renderer.shadowMap.enabled = on;
    this.sun.castShadow = on;
    this.inkMat.needsUpdate = true;
  }

  // screen pixel -> NDC of the undistorted render (the post pass bends the picture)
  screenToSource(x, y) {
    const W = innerWidth, H = innerHeight, a = W / H, k = this.post.u.uBarrel.value;
    const dx = (x / W - 0.5) * a, dy = (0.5 - y / H);
    const g = (1 + k * (dx * dx + dy * dy)) / (1 + k * (a * a + 1) * 0.25);
    return new THREE.Vector2((dx * g / a) * 2, dy * g * 2);
  }

  setSelected(id) { this.selected = id; this.ui.setActiveSpell(id); }

  // ------------------------------------------------------------ screen fx
  makeFx() {
    const game = this;
    return {
      trauma: 0, impactT: 0, impactDur: 0.1, slashT: 0, flashV: 0, chromaV: 0, fovK: 0, hitstopT: 0, tsTarget: 0, ts: 0, rewindT: 0, lens: null,
      shake(a) { this.trauma = Math.min(1.25, this.trauma + a); },
      impact({ a, b, color, dur }) {
        const P = game.post.u;
        P.uImpactA.value.copy(a); P.uImpactB.value.copy(b); P.uImpactColor.value.set(...color);
        this.impactT = dur; this.impactDur = dur; this.slashT = 1;
      },
      hitstop(s) { this.hitstopT = Math.max(this.hitstopT, s); },
      flash(color, a) { game.post.u.uFlashColor.value.set(...color); this.flashV = Math.max(this.flashV, a); },
      chroma(a) { this.chromaV = Math.max(this.chromaV, a); },
      fov(k) { this.fovK += k; },
      timeStop(on) { this.tsTarget = on ? 1 : 0; },
      rewind(d) { this.rewindT = d; },
      setLens(l) { this.lens = l; },
      update(dt) {
        const P = game.post.u;
        this.impactT = Math.max(0, this.impactT - dt);
        P.uImpact.value = this.impactT > 0 ? 1 : 0;
        this.slashT = Math.max(0, this.slashT - dt * 2.2);
        P.uSlash.value = this.slashT * this.slashT;
        this.flashV = damp(this.flashV, 0, 7, dt); P.uFlash.value = this.flashV;
        this.chromaV = damp(this.chromaV, 0, 5, dt); P.uChroma.value = this.chromaV;
        this.fovK = damp(this.fovK, 0, 6, dt);
        this.hitstopT = Math.max(0, this.hitstopT - dt);
        this.trauma = Math.max(0, this.trauma - dt * 1.4);
        this.ts = damp(this.ts, this.tsTarget, 5, dt); P.uTimeStop.value = this.ts;
        this.rewindT = Math.max(0, this.rewindT - dt); P.uRewind.value = Math.min(1, this.rewindT * 2);
        P.uGrimoire.value = game.grimoire.amount;
        if (this.lens) P.uLens.value.set(this.lens.x, this.lens.y, this.lens.r, this.lens.k); else P.uLens.value.w = 0;
      },
    };
  }

  // ------------------------------------------------------------ input
  bindInput() {
    const canvas = this.renderer.domElement;
    const lock = () => {
      try {
        const p = canvas.requestPointerLock?.({ unadjustedMovement: false });
        if (p && p.catch) p.catch(() => { this.locked = false; this.ui.toast('Mouse livre', null, 'clique na tela para travar o mouse · ou arraste com o botão direito para olhar'); });
      } catch (e) { this.locked = false; }
    };
    document.getElementById('play').addEventListener('click', async () => {
      await this.audio.init();
      this.audio.setVolume(this.settings.volume);
      this.ambience = this.audio.play('amb_wind', { loop: true, volume: 0.3, verb: 0 });
      this.ui.showTitle(false);
      this.ui.showHUD(true);
      this.state = 'play';
      lock();
    });
    canvas.addEventListener('click', () => { if (this.state === 'play' && !this.locked) lock(); });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      this.lockT = performance.now();
      if (!this.locked && this.state === 'play' && !this.grimoire.active) this.pause();
    });
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (this.keys[e.code]) { if (e.code !== 'Space') return; }
      const wasDown = this.keys[e.code];
      this.keys[e.code] = true;
      if (this.state !== 'play') { if (e.code === 'Escape' && this.state === 'menu') this.resume(); return; }
      if (wasDown) return;
      if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
      switch (e.code) {
        case 'KeyG': this.aim.cancel(); this.grimoire.open(); break;
        case 'KeyF': this.toggleFly(); break;
        case 'Space': {
          const now = performance.now();
          if (now - this.player.lastSpace < 280) this.toggleFly();
          this.player.lastSpace = now;
          break;
        }
        case 'KeyR': this.spells.cast('rewind', {}); this.ui.toast(SPELLS.rewind.name, this.spells.pal('rewind').main); break;
        case 'KeyN': this.newWorld(); this.ui.toast('Novo mundo', null, `semente “${this.seed}”`); break;
        case 'Escape': this.pause(); break;
        default:
          if (e.code.startsWith('Digit')) {
            const i = (parseInt(e.code.slice(5), 10) + 9) % 10;
            if (HOTBAR[i]) { this.setSelected(HOTBAR[i]); this.audio.play('page', { bus: 'ui', volume: 0.35 }); if (this.aim.active) { this.aim.spell = HOTBAR[i]; this.aim.refresh = 0; } }
          }
      }
    });
    addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
      if (e.code === 'KeyG') this.grimoire.close();
    });
    addEventListener('blur', () => { this.keys = {}; this.grimoire.close(); });
    addEventListener('mousemove', (e) => {
      if (this.state !== 'play') return;
      // browsers report a bogus jump right after the pointer gets locked
      if (performance.now() - (this.lockT || 0) < 120 || Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
      if (this.grimoire.active) {
        this.grimoire.move(e.movementX, e.movementY, this.locked ? null : { x: e.clientX, y: e.clientY });
      } else if (this.locked || this.dragLook) {
        this.player.look(e.movementX, e.movementY, 0.0022 * this.settings.sens * (1 - 0.45 * this.aim.slow), this.settings.invertY);
      }
    });
    addEventListener('mousedown', (e) => {
      if (this.state !== 'play') return;
      if (e.button === 2) { if (this.aim.active) { this.aim.cancel(); return; } if (!this.locked) this.dragLook = true; return; }
      if (e.button !== 0) return;
      if (this.grimoire.active) { this.grimoire.mouseDown(); return; }
      if (!this.locked && e.target !== canvas) return;
      this.aim.start();
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 2) this.dragLook = false;
      if (e.button === 0) { this.grimoire.mouseUp(); this.aim.release(); }
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => {
      if (this.state !== 'play') return;
      if (this.aim.wheel(e.deltaY)) return;
      const i = HOTBAR.indexOf(this.selected);
      this.setSelected(HOTBAR[(i + (e.deltaY > 0 ? 1 : -1) + HOTBAR.length) % HOTBAR.length]);
    }, { passive: true });
  }

  quickCast() {
    const id = this.selected;
    const ok = this.spells.cast(id, { dir: this.camera.getWorldDirection(new THREE.Vector3()), size: 0.3, source: 'quick' });
    if (ok) this.ui.toast(SPELLS[id].name, this.spells.pal(id).main);
  }

  toggleFly() {
    const f = this.player.toggleFly();
    this.ui.toast(f ? 'Voo' : 'Chão', null, f ? 'Espaço sobe · C desce · Shift acelera' : '');
    this.audio.play('whoosh', { bus: 'ui', volume: 0.5, rate: f ? 1.2 : 0.8 });
  }

  pause() {
    if (this.state !== 'play') return;
    this.grimoire.close();
    this.state = 'menu';
    this.ui.showMenu(true);
    this.audio.setMuffle(0.7);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  resume() {
    this.state = 'play';
    this.ui.showMenu(false);
    this.audio.setMuffle(0);
    this.keys = {};
    try { const p = this.renderer.domElement.requestPointerLock?.(); p?.catch?.(() => {}); } catch (e) { /* ignore */ }
  }

  onResize() {
    const w = innerWidth, h = innerHeight, pr = this.settings.quality * (this.dynScale ?? 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.setSize(w, h, pr);
    this.ui?.layoutWheel();
  }

  // ------------------------------------------------------------ loop
  frame(t) {
    requestAnimationFrame((tt) => this.frame(tt));
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    this.adaptResolution(t);
    const playing = this.state === 'play' && this.city;
    if (playing) this.update(dt);
    else this.idle(dt);
    this.post.u.uTime.value = t / 1000;
    this.post.render(this.scene, this.vfx.scene, this.camera);
  }

  // dynamic resolution: drop the render scale while frames run long, creep back when there's headroom
  adaptResolution(t) {
    if (this.state !== 'play' || document.hidden) { this.perf = null; return; }
    const P = (this.perf ||= { last: t, n: 0, sum: 0, next: t + 2000, good: 0, holdUp: 0 });
    const ft = t - P.last; P.last = t;
    if (ft <= 0 || ft > 200) return; // tab switches, hitches from loading
    P.sum += ft; P.n++;
    if (t < P.next) return;
    const avg = P.sum / P.n;
    P.sum = 0; P.n = 0; P.next = t + 1200;
    const s = this.dynScale ?? 1;
    let ns = s;
    if (avg > 21) { ns = Math.max(0.55, s * (avg > 30 ? 0.8 : 0.9)); P.good = 0; P.holdUp = t + 8000; }
    else if (avg < 17.5 && s < 1 && t > P.holdUp) { if (++P.good >= 3) { ns = Math.min(1, s * 1.08); P.good = 0; } }
    else P.good = 0;
    if (Math.abs(ns - s) > 0.01) { this.dynScale = ns; this.onResize(); }
  }

  idle(dt) {
    if (!this.city) return;
    if (this.state === 'title') {
      // slow orbit for the title screen
      this.titleT = (this.titleT || 0) + dt * 0.04;
      const r = this.city.R * 0.95;
      this.camera.position.set(Math.cos(this.titleT) * r, 62, Math.sin(this.titleT) * r);
      this.camera.lookAt(0, 6, 0);
      this.hand.setVisible(false);
    }
    this.fx.update(dt);
    this.vfx.syncCamera(this.camera);
    this.updateSun();
  }

  updateSun() {
    const p = this.camera.position;
    const snap = 150 / 1024;
    const cx = Math.round(p.x / snap) * snap, cz = Math.round(p.z / snap) * snap;
    this.sun.position.set(cx + SUN_DIR.x * 200, p.y + SUN_DIR.y * 200, cz + SUN_DIR.z * 200);
    this.sun.target.position.set(cx, p.y, cz);
    this.sky.position.copy(p);
  }

  update(dt) {
    const fx = this.fx;
    this.hand.setVisible(true);
    // time scale: grimoire slow motion, hitstop freeze
    this.aim.update(dt, this.keys);
    let target = this.grimoire.active && this.settings.slowmo ? 0.18 : 1;
    target = Math.min(target, 1 - 0.88 * this.aim.slow);
    this.hand.setMode(this.grimoire.active ? 'draw' : this.aim.slow > 0.5 ? 'hold' : 'idle');
    this.timeScale = damp(this.timeScale, target, 8, dt);
    let dtW = dt * this.timeScale;
    if (fx.hitstopT > 0) dtW = 0;
    const frozen = this.world.timeStopped;
    const dtWorld = frozen ? 0 : dtW;

    this.player.update(dt, this.grimoire.active && false ? {} : this.keys);
    this.spells.update(dtWorld, dt);
    this.npcs.update(this.world.rewinding ? 0 : dtWorld, this.camera.position);
    this.world.step(this.world.rewinding ? dt : dtWorld);
    this.world.flushChunks(4);
    this.grimoire.update(dt);

    // camera shake + fov kick on top of the player camera
    const tr = fx.trauma * fx.trauma;
    if (tr > 0) {
      const tt = performance.now() / 1000;
      this.camera.rotation.x += (Math.sin(tt * 37.1) + Math.sin(tt * 23.3)) * 0.012 * tr;
      this.camera.rotation.y += (Math.sin(tt * 31.7) + Math.sin(tt * 19.1)) * 0.012 * tr;
      this.camera.rotation.z += Math.sin(tt * 29.3) * 0.02 * tr;
      this.hand.shake = Math.max(this.hand.shake, tr);
    }
    const sprintFov = this.player.sprint && this.player.speed > 4 ? 6 : 0;
    this.camera.fov = this.settings.fov + fx.fovK + sprintFov;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);

    this.vfx.syncCamera(this.camera);
    this.vfx.update(dtWorld, this.camera.position);
    this.hand.update(dt, { speed: this.player.speed, grounded: this.player.grounded || this.player.fly, sprint: this.player.sprint });
    fx.update(dt);
    shared.uniforms.uTime.value = this.world.time;
    shared.uniforms.uBoil.value = Math.floor(performance.now() / 125) % 997;
    this.sky.material.uniforms.uTime.value += dt;
    if (this.burstT > 0) {
      this.burstT += dt / 2.6;
      this.sky.material.uniforms.uBurst.value = Math.min(1, this.burstT);
      if (this.burstT >= 1) this.burstT = 0;
    }
    if (this.eclipse.delay > 0) this.eclipse.delay -= dt;
    else if (Math.abs(this.eclipse.t - this.eclipse.target) > 1e-4) {
      const step = dt / (this.eclipse.target > this.eclipse.t ? 3.0 : 1.6);
      this.eclipse.t = this.eclipse.target > this.eclipse.t ? Math.min(this.eclipse.target, this.eclipse.t + step) : Math.max(this.eclipse.target, this.eclipse.t - step);
      this.applyLook();
    }
    this.audio.updateListener(this.camera);
    this.updateSun();

    this.statT -= dt;
    if (this.statT <= 0) {
      this.statT = 0.3;
      const st = this.world.stats();
      this.ui.setMode(this.player.fly ? 'Voando' : 'Andando');
      this.ui.setStats(`${st.dynamic} peças soltas · ${st.pieces} no total · ${this.npcs.stats()} aldeões`);
    }
  }
}

const game = new Game();
window.__game = game;
game.boot().catch((e) => {
  console.error(e);
  document.getElementById('loading').textContent = 'Erro ao iniciar: ' + e.message;
});
