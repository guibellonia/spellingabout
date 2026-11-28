// Grimoire mode (hold G): time slows, the hand comes up and you either
// draw a glyph in the air with black ink, or pick a hand gesture from the ring.
import * as THREE from 'three';
import { Ribbon, ribbonMat, SPRITE } from './vfx.js';
import { recognize } from './recognizer.js';
import { SHAPE_TO_SPELL, SPELLS, GESTURES } from './spells.js';
import { damp } from './rng.js';

const DEPTH = 0.3;

export class Grimoire {
  constructor(game) {
    this.g = game;
    this.active = false;
    this.drawing = false;
    this.cursor = { x: 0, y: 0 };
    this.points = [];
    this.amount = 0;
    this.hover = -1;
    this.strokes = []; // fading strokes
    this.speed = 0;
    this.camPt = new THREE.Vector3();
  }

  get W() { return window.innerWidth; }
  get H() { return window.innerHeight; }

  open() {
    if (this.active) return;
    const g = this.g;
    this.active = true;
    this.cursor = { x: this.W / 2, y: this.H / 2 };
    g.audio.play('grimoire_in', { bus: 'ui', volume: 0.8 });
    g.audio.setMuffle(0.55);
    g.hand.setMode('draw');
    g.ui.showWheel(true);
    this.updateHandTarget();
  }

  close() {
    if (!this.active) return;
    const g = this.g;
    if (this.drawing) this.endStroke();
    else if (this.hover >= 0) this.castGesture(this.hover);
    this.active = false;
    this.hover = -1;
    g.audio.play('grimoire_out', { bus: 'ui', volume: 0.6 });
    g.audio.setMuffle(0);
    g.hand.setMode('idle');
    g.ui.showWheel(false);
  }

  move(dx, dy, abs) {
    if (!this.active) return;
    if (abs) { this.cursor.x = abs.x; this.cursor.y = abs.y; } else {
      const s = this.g.settings.drawSens;
      this.cursor.x = Math.max(4, Math.min(this.W - 4, this.cursor.x + dx * s));
      this.cursor.y = Math.max(4, Math.min(this.H - 4, this.cursor.y + dy * s));
    }
    this.updateHandTarget();
    if (this.drawing) {
      const last = this.points[this.points.length - 1];
      const d = Math.hypot(this.cursor.x - last.px, this.cursor.y - last.py);
      if (d > 2.5) {
        this.points.push({ px: this.cursor.x, py: this.cursor.y, t: performance.now() / 1000, cp: this.camPt.clone() });
        this.speed = damp(this.speed, d, 10, 1 / 60);
      }
    } else {
      this.hover = this.g.ui.wheelHit(this.cursor.x, this.cursor.y);
    }
  }

  updateHandTarget() {
    const cam = this.g.camera;
    const src = this.g.screenToSource(this.cursor.x, this.cursor.y);
    const ndcX = src.x, ndcY = src.y;
    const th = Math.tan((cam.fov * Math.PI) / 360);
    this.camPt.set(ndcX * th * cam.aspect * DEPTH, ndcY * th * DEPTH, -DEPTH);
    this.g.hand.drawTarget = this.camPt;
    this.g.hand.drawScreen = src;
    this.g.ui.setCursor(this.cursor.x, this.cursor.y, this.hover);
  }

  mouseDown() {
    if (!this.active) return;
    if (this.hover >= 0) { this.castGesture(this.hover); return; }
    this.drawing = true;
    this.points = [{ px: this.cursor.x, py: this.cursor.y, t: performance.now() / 1000, cp: this.camPt.clone() }];
    const mat = ribbonMat({ map: this.g.vfx.brush });
    const ink = this.g.inkColor();
    mat.uniforms.uColor.value.setRGB(ink[0], ink[1], ink[2]);
    mat.uniforms.uAdd.value = 0;
    this.ribbon = new Ribbon(1024, mat);
    this.g.vfx.camRig.add(this.ribbon.mesh);
    this.drawSnd = this.g.audio.play('ink_draw', { loop: true, volume: 0, bus: 'ui', verb: 0.1 });
    this.g.audio.play('ink_tick', { bus: 'ui', volume: 0.5 });
    this.g.hand.shake = 0.3;
  }

  mouseUp() {
    if (this.drawing) this.endStroke();
  }

  endStroke() {
    const g = this.g;
    this.drawing = false;
    this.drawSnd?.stop(0.12);
    const minDim = Math.min(this.W, this.H);
    const pts = this.points.map((p) => ({ x: p.px / minDim, y: -p.py / minDim }));
    const res = recognize(pts);
    const spellId = SHAPE_TO_SPELL[res.shape];
    const stroke = { r: this.ribbon, t: 0, max: 0.9, ignite: !!spellId };
    this.strokes.push(stroke);
    this.ribbon = null;
    if (!spellId) {
      g.audio.play('fizzle', { bus: 'ui', volume: 0.7 });
      g.audio.play('ink_splash', { bus: 'ui', volume: 0.6 });
      g.ui.toast('…', [0.3, 0.3, 0.3], 'Forma não reconhecida');
      stroke.max = 0.6;
      const tip = g.hand.tipWorld();
      g.vfx.burst(tip, 12, { sprite: SPRITE.DROP, color: g.inkColor(), size: 0.012, size1: 0.004, speed: 0.6, life: 0.8, add: 0, grav: 3 });
      return;
    }
    const pal = g.spells.pal(spellId);
    stroke.r.mat.uniforms.uCore.value.setRGB(...pal.main);
    g.audio.play('recognize', { bus: 'ui', volume: 0.7 });
    g.ui.toast(SPELLS[spellId].name, pal.main);
    // build cast context from the stroke
    const toNDC = (p) => g.screenToSource(p.px, p.py);
    const a = this.points[0], b = this.points[this.points.length - 1];
    let cx = 0, cy = 0;
    for (const p of this.points) { cx += p.px; cy += p.py; }
    cx /= this.points.length; cy /= this.points.length;
    const ndcC = toNDC({ px: cx, py: cy });
    const ctx = {
      ndcA: toNDC(a), ndcB: toNDC(b), ndcCenter: ndcC, size: res.size, source: 'draw',
      dir: g.spells.rayFromNDC(spellId === 'cut' || spellId === 'blackhole' || spellId === 'monolith' ? ndcC : new THREE.Vector2(0, 0)),
    };
    // directional spells fire where the glyph was drawn; the rest at the crosshair
    if (['fireball', 'ice', 'lightning', 'meteor', 'blink', 'repulse', 'pierce', 'scale'].includes(spellId)) ctx.dir = g.spells.rayFromNDC(ndcC);
    if (spellId === 'pierce' || spellId === 'scale') ctx.size = g.aim.size;
    if (g.spells.cast(spellId, ctx)) g.setSelected(spellId);
    if (spellId === 'cut') g.aim.setAngleFromNDC(ctx.ndcA, ctx.ndcB);
  }

  castGesture(i) {
    const G = GESTURES[i];
    if (!G) return;
    const g = this.g;
    g.hand.gesture(G.pose, G.place, 0.6, 0.6);
    const pal = g.spells.pal(G.spell);
    g.ui.toast(SPELLS[G.spell].name, pal.main, G.label);
    g.spells.cast(G.spell, { dir: g.camera.getWorldDirection(new THREE.Vector3()), source: 'gesture' });
    this.hover = -1;
  }

  update(dtReal) {
    const g = this.g;
    this.amount = damp(this.amount, this.active ? 1 : 0, 10, dtReal);
    // live stroke
    if (this.drawing && this.ribbon) {
      const pts = this.points.map((p) => p.cp);
      if (pts.length === 1) pts.push(pts[0].clone().add(new THREE.Vector3(0.0005, 0, 0)));
      const n = pts.length;
      const widths = pts.map((_, i) => {
        const taper = Math.min(1, i / 4) * Math.min(1, (n - 1 - i) / 3 + 0.35);
        return 0.0042 * (0.45 + 0.75 * taper);
      });
      this.ribbon.set(pts, widths, new THREE.Vector3(0, 0, 0), null, 60);
      this.speed = damp(this.speed, 0, 6, dtReal);
      this.drawSnd?.setVolume(Math.min(0.9, this.speed / 14), 0.04);
      this.drawSnd?.setRate(0.85 + Math.min(0.5, this.speed / 40));
      // ink drips from the fingertip into the world
      if (Math.random() < dtReal * 6) {
        const tip = g.hand.tipWorld();
        g.vfx.emit({ pos: tip, vel: new THREE.Vector3(0, -0.2, 0), sprite: SPRITE.DROP, color: g.inkColor(), size: 0.006, size1: 0.003, life: 1.2, add: 0, grav: 4 });
      }
    }
    // fading strokes: ignite to spell colour then burn away
    this.strokes = this.strokes.filter((s) => {
      s.t += dtReal;
      const k = s.t / s.max;
      if (k >= 1) { s.r.mesh.parent?.remove(s.r.mesh); s.r.geo.dispose(); s.r.mat.dispose(); return false; }
      if (s.ignite) s.r.mat.uniforms.uIgnite.value = Math.min(1, s.t * 8);
      s.r.mat.uniforms.uAlpha.value = 1 - k * k;
      return true;
    });
  }
}
