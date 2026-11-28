// Spell definitions and their effects on the world.
import * as THREE from 'three';
import { SPRITE } from './vfx.js';
import { MAT, box, cylinder } from './convex.js';
import { SPELL_SKINS } from './skins.js';

export const SPELLS = {
  cut: { name: 'Corte Espacial', el: 'void', shape: 'line', desc: 'Uma linha reta. Fatia TUDO no plano traçado — prédios, torres, árvores — e as partes flutuam antes de desabar.' },
  fireball: { name: 'Bola de Fogo', el: 'fire', shape: 'tri_up', desc: 'Triângulo ▲ (símbolo alquímico do fogo). Projétil que explode e estilhaça.' },
  ice: { name: 'Lança de Gelo', el: 'ice', shape: 'tri_down', desc: 'Triângulo ▽ (símbolo da água). Atravessa e estilhaça várias peças em linha.' },
  blackhole: { name: 'Singularidade', el: 'void', shape: 'circle', desc: 'Um círculo. Abre um buraco negro que suga e esmaga; colapsa numa explosão. O tamanho do círculo importa.' },
  lightning: { name: 'Relâmpago', el: 'storm', shape: 'zigzag', desc: 'Zigue-zague. Um raio do céu atinge o alvo e salta para peças próximas.' },
  monolith: { name: 'Monólito', el: 'earth', shape: 'square', desc: 'Quadrado. Conjura um bloco rúnico que despenca do céu. Desenhe maior para um bloco maior.' },
  timestop: { name: 'Parar o Tempo', el: 'time', shape: 'spiral', desc: 'Espiral. Congela o mundo; feitiços lançados ficam suspensos até o tempo voltar.' },
  repulse: { name: 'Repulsão', el: 'force', shape: 'arc', desc: 'Um arco "(". Onda de força em cone que arremessa tudo à frente.' },
  meteor: { name: 'Chuva de Meteoros', el: 'fire', shape: 'vee', desc: 'Um "V". Meteoros caem do céu sobre o ponto mirado.' },
  blink: { name: 'Dobra Espacial', el: 'void', shape: 'caret', desc: 'Um "Λ". Teleporta você para onde está mirando.' },
  slam: { name: 'Impacto Sísmico', el: 'force', shape: null, desc: 'Gesto do punho. Onda de choque ao seu redor que lança tudo para cima.' },
  pull: { name: 'Atração', el: 'force', shape: null, desc: 'Gesto da garra. Puxa peças à frente até você; elas pairam e caem.' },
  rewind: { name: 'Rebobinar', el: 'time', shape: null, desc: 'Gesto da pinça (ou tecla R). Tudo volta ao lugar original.' },
};

export const SHAPE_TO_SPELL = {
  line: 'cut', tri_up: 'fireball', tri_down: 'ice', circle: 'blackhole', zigzag: 'lightning',
  square: 'monolith', spiral: 'timestop', arc: 'repulse', vee: 'meteor', caret: 'blink',
};

export const GESTURES = [
  { id: 'push', spell: 'repulse', pose: 'open', place: 'push', label: 'Empurrar' },
  { id: 'point', spell: 'lightning', pose: 'point', place: 'cast', label: 'Apontar' },
  { id: 'snap', spell: 'timestop', pose: 'snap', place: 'cast', label: 'Estalar' },
  { id: 'fold', spell: 'blink', pose: 'two', place: 'cast', label: 'Dobrar' },
  { id: 'fist', spell: 'slam', pose: 'fist', place: 'push', label: 'Punho' },
  { id: 'raise', spell: 'meteor', pose: 'open', place: 'raise', label: 'Erguer' },
  { id: 'claw', spell: 'pull', pose: 'claw', place: 'cast', label: 'Garra' },
  { id: 'pinch', spell: 'rewind', pose: 'pinch', place: 'cast', label: 'Pinça' },
];

export const HOTBAR = ['cut', 'fireball', 'ice', 'blackhole', 'lightning', 'repulse', 'meteor', 'monolith', 'timestop', 'blink'];

const COOLDOWN = { cut: 0.25, fireball: 0.18, ice: 0.15, blackhole: 0.8, lightning: 0.3, monolith: 0.4, timestop: 1.0, repulse: 0.4, meteor: 1.2, blink: 0.3, slam: 0.8, pull: 0.5, rewind: 1.0 };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const UP = V(0, 1, 0);

export class Spells {
  constructor(game) {
    this.g = game;
    this.projectiles = [];
    this.holes = [];
    this.timers = [];
    this.cool = {};
    this.timeStop = null;
    this.skin = 'classic';
    this.lastCut = { a: new THREE.Vector2(-0.18, 0.12), b: new THREE.Vector2(0.18, -0.1) };
  }

  pal(id) {
    const el = SPELLS[id]?.el || 'void';
    return SPELL_SKINS[this.skin].pal[el];
  }

  reset() {
    for (const p of this.projectiles) p.trail && (p.trail.dead = true);
    for (const h of this.holes) { h.loop?.stop(0.2); }
    this.projectiles = []; this.holes = []; this.timers = [];
    if (this.timeStop) { this.timeStop.tick?.stop(0.1); this.timeStop = null; }
    this.g.fx.setLens(null);
  }

  after(sec, fn) { this.timers.push({ t: sec, fn }); }

  rayFromNDC(ndc) {
    const cam = this.g.camera;
    return V(ndc.x, ndc.y, 0.5).unproject(cam).sub(cam.position).normalize();
  }

  aim(dir, max = 220, fallback = 40) {
    const g = this.g;
    const hit = g.world.raycast(g.camera.position, dir, max, g.player.collider);
    if (hit) return hit;
    return { point: g.camera.position.clone().addScaledVector(dir, fallback), normal: UP.clone(), piece: null, dist: fallback, miss: true };
  }


  // ------------------------------------------------------------ shared targeting (cast + aim preview)
  firePath(from, target, speed = 48, gravity = 2, maxT = 5) {
    const g = this.g;
    const dir = target.clone().sub(from).normalize();
    const vel = dir.multiplyScalar(speed);
    const pos = from.clone(), pts = [pos.clone()];
    const dt = 0.035;
    for (let t = 0; t < maxT; t += dt) {
      const prev = pos.clone();
      vel.y -= gravity * dt;
      pos.addScaledVector(vel, dt);
      const seg = pos.clone().sub(prev), len = seg.length();
      const hit = g.world.raycast(prev, seg.multiplyScalar(1 / len), len, g.player.collider);
      if (hit) { pts.push(hit.point.clone()); return { pts, hit }; }
      pts.push(pos.clone());
    }
    return { pts, hit: { point: pos.clone(), normal: UP.clone(), miss: true } };
  }

  holePlan(dir, size = 0.25) {
    const hit = this.aim(dir, 120, 40);
    const r = Math.min(5.5, 1.4 + size * 7);
    const pos = hit.miss ? hit.point : hit.point.clone().addScaledVector(hit.normal, r * 1.6).add(V(0, r * 0.8, 0));
    return { pos, r, R: r * 7.5 };
  }

  monolithPlan(dir, size = 0.25) {
    const hit = this.aim(dir, 250, 30);
    const s = Math.max(2.2, Math.min(7.5, 1.8 + size * 12));
    return { ground: hit.point.clone(), s };
  }

  blinkPlan(dir) {
    const hit = this.aim(dir, 80, 40);
    if (hit.miss) return hit.point.clone();
    return hit.point.clone().addScaledVector(hit.normal, 1.0).add(V(0, hit.normal.y > 0.5 ? 0.2 : 0, 0));
  }

  coneTargets(dir, R, ang, inner = 6) {
    const g = this.g, w = g.world, eye = g.camera.position.clone(), cosA = Math.cos(ang), out = [];
    for (const p of w.piecesInSphere(eye, R)) {
      const v = w.pos(p).sub(eye);
      const d = v.length();
      if (d < 0.5) continue;
      const c = v.multiplyScalar(1 / d).dot(dir);
      if (c < cosA && d > inner) continue;
      out.push(p);
    }
    return out;
  }

  // what a spell will do if released now (used by the aim mode markers)
  preview(id, ctx) {
    const g = this.g, w = g.world, dir = ctx.dir;
    const out = { pieces: [], plane: null, rings: [], path: null, sphere: null, box: null, ghost: null };
    const near = (c, r) => w.piecesInSphere(c, r);
    switch (id) {
      case 'cut': {
        const pl = this.cutPlan(ctx.ndcA, ctx.ndcB);
        out.pieces = this.cutTargets(pl, 220);
        out.plane = { n: pl.n, d: pl.d };
        out.sun = this.cutsSun(pl);
        break;
      }
      case 'fireball': {
        const fp = this.firePath(g.hand.tipWorld(), this.aim(dir, 300, 120).point);
        out.path = fp.pts; out.rings.push({ pos: fp.hit.point, normal: fp.hit.normal, r: 7.5 });
        out.pieces = near(fp.hit.point, 7.5);
        break;
      }
      case 'ice': {
        const from = g.hand.tipWorld(), hit = this.aim(dir, 300, 150);
        out.path = [from, hit.point.clone()];
        const d = hit.point.clone().sub(from).normalize();
        const skip = new Set();
        let o = from.clone();
        for (let i = 0; i < 6; i++) {
          const h = w.raycastFilter(o, d, 300, g.player.collider, (h) => !skip.has(h));
          if (!h) break;
          if (h.piece) { out.pieces.push(h.piece); skip.add(h.piece.collider.handle); }
          else { out.rings.push({ pos: h.point, normal: h.normal, r: 3.5 }); break; }
          o = h.point.clone().addScaledVector(d, 0.05);
        }
        break;
      }
      case 'lightning': {
        const hit = this.aim(dir, 400, 70);
        out.rings.push({ pos: hit.point, normal: hit.normal, r: 4.5 }, { pos: hit.point, normal: UP, r: 16, faint: true });
        out.pieces = near(hit.point, 4.5);
        break;
      }
      case 'meteor': {
        const hit = this.aim(dir, 400, 60);
        out.rings.push({ pos: hit.point, normal: UP, r: 12 }, { pos: hit.point, normal: UP, r: 20, faint: true });
        out.pieces = near(hit.point, 14);
        break;
      }
      case 'blackhole': {
        const h = this.holePlan(dir, ctx.size);
        out.sphere = { pos: h.pos, r: h.r };
        out.rings.push({ pos: h.pos, normal: UP, r: h.R });
        out.pieces = near(h.pos, h.R);
        break;
      }
      case 'monolith': {
        const m = this.monolithPlan(dir, ctx.size);
        out.box = { pos: m.ground.clone().add(V(0, m.s / 2, 0)), s: m.s };
        out.rings.push({ pos: m.ground, normal: UP, r: m.s * 1.6 });
        out.pieces = near(m.ground, m.s);
        break;
      }
      case 'blink': {
        const dest = this.blinkPlan(dir);
        out.ghost = dest;
        out.path = [g.player.feet().add(V(0, 1, 0)), dest.clone().add(V(0, 1, 0))];
        break;
      }
      case 'repulse': out.pieces = this.coneTargets(dir, 42, 0.75); out.rings.push({ pos: g.camera.position.clone().addScaledVector(dir, 10), normal: dir, r: 7, faint: true }); break;
      case 'pull': out.pieces = this.coneTargets(dir, 60, 0.5, 0); break;
      case 'slam': { const f = g.player.feet(); out.rings.push({ pos: f, normal: UP, r: 24 }); out.pieces = near(f, 24); break; }
      default: break;
    }
    if (out.pieces.length > 200) out.pieces.length = 200;
    return out;
  }

  canCast(id) {
    const now = performance.now() / 1000;
    if ((this.cool[id] || 0) > now) return false;
    this.cool[id] = now + (COOLDOWN[id] || 0.2);
    return true;
  }

  // ctx: { dir, ndcA, ndcB, ndcCenter, size, source }
  cast(id, ctx = {}) {
    const g = this.g;
    if (!SPELLS[id]) return false;
    if (!this.canCast(id)) return false;
    ctx.dir ||= g.camera.getWorldDirection(V());
    const fn = this['cast_' + id];
    fn.call(this, ctx);
    g.hand.play?.(id);
    g.npcs?.alarm(g.camera.position, 30, 0.5); // villagers nearby see the magic
    g.ui.setActiveSpell?.(id);
    return true;
  }

  // ------------------------------------------------------------ SPACE CUT
  // the cutting plane through the eye and two screen points (NDC)
  cutPlan(A, B) {
    const cam = this.g.camera;
    const dA = this.rayFromNDC(A), dB = this.rayFromNDC(B);
    const eye = cam.position.clone();
    const n = V().crossVectors(dA, dB);
    if (n.lengthSq() < 1e-8) {
      const right = V(1, 0, 0).applyQuaternion(cam.quaternion), up = V(0, 1, 0).applyQuaternion(cam.quaternion);
      const sd = right.multiplyScalar(B.x - A.x).add(up.multiplyScalar(B.y - A.y));
      n.crossVectors(cam.getWorldDirection(V()), sd);
    }
    n.normalize();
    const e1 = dA.clone(), e2 = V().crossVectors(n, dA).normalize();
    const thB = Math.atan2(dB.dot(e2), dB.dot(e1));
    const ext = Math.abs(thB) * 0.3 + 0.06;
    return { A, B, dA, dB, eye, n, d: n.dot(eye), e1, e2, lo: Math.min(0, thB) - ext, hi: Math.max(0, thB) + ext };
  }

  cutTargets(pl, limit = 260) {
    const w = this.g.world, out = [], tmp = V();
    for (const p of w.pieces) {
      w.pos(p, tmp).sub(pl.eye);
      const dist = tmp.length();
      if (dist > 950 || dist < 0.3) continue;
      const sd = pl.n.dot(tmp);
      if (Math.abs(sd) > p.radius) continue;
      tmp.addScaledVector(pl.n, -sd);
      const ql = tmp.length();
      const th = Math.atan2(tmp.dot(pl.e2), tmp.dot(pl.e1));
      const m = Math.asin(Math.min(1, p.radius / Math.max(ql, 0.01)));
      if (th + m < pl.lo || th - m > pl.hi) continue;
      out.push({ p, dist });
    }
    out.sort((a, b) => a.dist - b.dist);
    return out.slice(0, limit).map((o) => o.p);
  }

  // does the cutting plane pass through the sun disc, inside the drawn wedge?
  cutsSun(pl) {
    const g = this.g;
    if (!g.sunAlive || !g.sunDir) return false;
    const sd = pl.n.dot(g.sunDir);
    if (Math.abs(sd) > 0.05) return false;
    const q = g.sunDir.clone().addScaledVector(pl.n, -sd);
    const th = Math.atan2(q.dot(pl.e2), q.dot(pl.e1));
    return th > pl.lo - 0.05 && th < pl.hi + 0.05 && g.sunDir.dot(g.camera.getWorldDirection(V())) > 0;
  }

  cast_cut(ctx) {
    const g = this.g, w = g.world, cam = g.camera;
    let A = ctx.ndcA, B = ctx.ndcB;
    if (!A || !B) { A = this.lastCut.a.clone(); B = this.lastCut.b.clone(); }
    else this.lastCut = { a: A.clone(), b: B.clone() };
    const pl = this.cutPlan(A, B);
    const { dA, dB, eye, n, d } = pl;
    if (this.cutsSun(pl)) this.after(0.2, () => g.explodeSun());
    const birth = w.time;
    const pal = this.pal('cut');
    const targets = this.cutTargets(pl).map((p) => ({ p }));
    const affected = new Set();
    const capCenters = [];
    let sliced = 0;
    for (const { p } of targets) {
      const c = w.pos(p);
      const res = w.slice(p, n, d, birth);
      if (!res) continue;
      sliced++;
      if (p.building) affected.add(p.building);
      for (const k of res) if (k) affected.add(k.building || k);
      capCenters.push(c.addScaledVector(n, -(n.dot(c) - d)));
    }

    // everything touched floats, split along the plane
    const centroid = V();
    let cnt = 0;
    const floatDur = rnd(3.0, 3.8);
    for (const B of affected) {
      const list = B.pieces ? [...B.pieces] : [B];
      for (const p of list) {
        if (p.dead) continue;
        const pp = w.pos(p);
        const side = Math.sign(n.dot(pp) - d) || 1;
        const vel = n.clone().multiplyScalar(side * rnd(1.2, 2.6)).add(V(rnd(-0.4, 0.4), rnd(0.7, 1.8) * (side > 0 ? 1.2 : 0.7), rnd(-0.4, 0.4)));
        const spin = V(rnd(-0.5, 0.5), rnd(-0.5, 0.5), rnd(-0.5, 0.5));
        w.setFloat(p, floatDur + rnd(0, 0.9), vel, spin);
        centroid.add(pp); cnt++;
      }
    }
    if (cnt) centroid.multiplyScalar(1 / cnt);

    // ---- feedback: impact frame, hitstop, slash, sheet, sparks, sound
    const toUV = (v) => new THREE.Vector2(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
    const ea = A.clone().sub(B).multiplyScalar(0.25).add(A), eb = B.clone().sub(A).multiplyScalar(0.25).add(B);
    g.fx.impact({ a: toUV(ea), b: toUV(eb), color: pal.main, dur: sliced ? 0.13 : 0.07 });
    g.fx.hitstop(sliced ? 0.16 : 0.05);
    g.fx.shake(sliced ? 0.75 : 0.25);
    g.fx.chroma(1.2);
    g.fx.fov(-6);
    g.hand.gesture('point', 'cast', 0.3, 1);
    g.vfx.sheet(eye, dA.clone().lerp(dB, -0.25).normalize(), dB.clone().lerp(dA, -0.25).normalize(), { color: pal.main, life: 1.1 });
    for (const c of capCenters.slice(0, 80)) {
      g.vfx.burst(c, 6, { sprite: SPRITE.SPARK, color: pal.core, color1: pal.main, size: 0.25, size1: 0.05, speed: 9, life: 0.7, add: pal.add, stretch: 0.25, drag: 2, dir: n.clone().multiplyScalar(Math.random() < 0.5 ? 1 : -1), cone: 1.2 });
      g.vfx.burst(c, 3, { sprite: SPRITE.DROP, color: pal.dark, size: 0.12, size1: 0.05, speed: 4, life: 1.2, add: 0, grav: 9, alpha: 0.9 });
      g.vfx.emit({ pos: c, sprite: SPRITE.HATCHPUFF, color: pal.dark, size: 1.2, size1: 3.2, life: 1.6, alpha: 0.35, alpha1: 0, add: 0, vel: V(0, 0.6, 0) });
    }
    const au = g.audio;
    au.play('cut_slash', { volume: 1.0, verb: 0.5, bus: 'world' });
    au.play('impact_frame', { volume: 0.5, verb: 0.2 });
    if (sliced) {
      au.play('cut_tear', { pos: centroid, volume: 1.0, delay: 0.14, ref: 25 });
      au.play('float_drone', { volume: Math.min(0.7, 0.25 + sliced / 60), delay: 0.25, verb: 0.4 });
      const big = cnt > 6;
      this.after(floatDur + 0.6, () => { if (big) au.play('collapse', { pos: centroid, volume: Math.min(1, 0.4 + cnt / 40), ref: 30 }); });
    }
    g.ui.toastCount?.(sliced);
  }

  // ------------------------------------------------------------ projectiles
  spawnProjectile(o) {
    const pr = { life: 5, gravity: 0, pierce: 0, hits: 0, ...o };
    this.projectiles.push(pr);
    return pr;
  }

  cast_fireball(ctx) {
    const g = this.g, pal = this.pal('fireball');
    const from = g.hand.tipWorld();
    const target = this.aim(ctx.dir, 300, 120).point;
    const dir = target.clone().sub(from).normalize();
    g.hand.gesture('open', 'push', 0.35, 1);
    g.audio.play('fire_cast', { volume: 0.9, verb: 0.3 });
    const pr = this.spawnProjectile({
      kind: 'fire', pos: from, vel: dir.multiplyScalar(48), gravity: 2, life: 5, pal,
      trail: g.vfx.trail({ color: pal.main, core: pal.core, width: 0.9, len: 22, add: pal.add }),
      light: g.vfx.light(from, pal.main, 40, 5, 22),
      onHit: (pos) => this.explode(pos, 7.5, 18, pal, 'explosion'),
      emit: (p, dt) => {
        g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.FLAME, color: pal.core, color1: pal.main, size: 1.1, size1: 0.2, life: 0.35, add: pal.add, vel: V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)) });
        if (Math.random() < 0.6) g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.HATCHPUFF, color: pal.dark, size: 0.5, size1: 1.6, life: 0.9, alpha: 0.5, add: 0, vel: V(0, 1, 0) });
      },
    });
    pr.light.userData.follow = pr.pos;
  }

  cast_meteor(ctx) {
    const g = this.g, pal = this.pal('meteor');
    const hit = this.aim(ctx.dir, 400, 60);
    const target = hit.point.clone();
    g.hand.gesture('open', 'raise', 0.6, 0.3);
    g.audio.play('charge', { volume: 0.7, rate: 0.6 });
    g.vfx.ring(target.clone().add(V(0, 0.3, 0)), UP, { color: pal.main, radius: 12, life: 1.6, width: 0.12, add: pal.add });
    for (let i = 0; i < 7; i++) {
      this.after(0.15 + i * 0.22, () => {
        const off = V(rnd(-11, 11), 0, rnd(-11, 11));
        const end = target.clone().add(off);
        const start = end.clone().add(V(rnd(-25, 25), 90, rnd(-25, 25)));
        const dir = end.clone().sub(start).normalize();
        g.audio.play('fire_cast', { pos: start, volume: 0.6, rate: 0.55, ref: 40 });
        this.spawnProjectile({
          kind: 'meteor', pos: start, vel: dir.multiplyScalar(70), life: 4, pal,
          trail: g.vfx.trail({ color: pal.main, core: pal.core, width: 2.4, len: 30, add: pal.add }),
          onHit: (pos) => this.explode(pos, 8.5, 22, pal, 'explosion'),
          emit: (p) => {
            g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.FLAME, color: pal.core, color1: pal.main, size: 2.6, size1: 0.6, life: 0.4, add: pal.add });
            g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.HATCHPUFF, color: pal.dark, size: 1.2, size1: 3.5, life: 1.4, alpha: 0.55, add: 0, vel: V(rnd(-1, 1), 1, rnd(-1, 1)) });
          },
        });
      });
    }
  }

  cast_ice(ctx) {
    const g = this.g, pal = this.pal('ice');
    const from = g.hand.tipWorld();
    const target = this.aim(ctx.dir, 300, 150).point;
    const dir = target.clone().sub(from).normalize();
    g.hand.gesture('point', 'cast', 0.3, 1.2);
    g.audio.play('ice_cast', { volume: 0.9 });
    this.spawnProjectile({
      kind: 'ice', pos: from, vel: dir.clone().multiplyScalar(95), life: 3, pierce: 5, pal, dir,
      trail: g.vfx.trail({ color: pal.main, core: pal.core, width: 0.35, len: 16, add: pal.add }),
      onPierce: (hit, pr) => {
        const w = g.world;
        if (hit.piece) {
          const kids = hit.piece.volume > 0.08 ? w.fracture(hit.piece, hit.point, Math.min(7, 3 + Math.floor(Math.cbrt(hit.piece.volume) * 2)), w.time) : [hit.piece];
          for (const k of kids) w.kick(k, pr.dir.clone().multiplyScalar(rnd(8, 18)).add(V(rnd(-3, 3), rnd(0, 4), rnd(-3, 3))), V(rnd(-4, 4), rnd(-4, 4), rnd(-4, 4)));
        }
        g.audio.play('ice_shatter', { pos: hit.point, volume: 0.8, cat: 'ice', max: 4 });
        g.vfx.burst(hit.point, 16, { sprite: SPRITE.SHARD, color: pal.core, color1: pal.main, size: 0.5, size1: 0.1, speed: 12, life: 0.9, add: pal.add * 0.6, grav: 12, dir: pr.dir, cone: 1.3, spinAmt: 12 });
        g.vfx.emit({ pos: hit.point, sprite: SPRITE.SMOKE, color: pal.main, size: 1.5, size1: 4, life: 1.0, alpha: 0.5, add: 0.3 });
        g.fx.shake(0.15);
      },
      onHit: (pos) => {
        g.vfx.burst(pos, 24, { sprite: SPRITE.SHARD, color: pal.core, color1: pal.main, size: 0.6, size1: 0.1, speed: 10, life: 1.0, add: pal.add * 0.6, grav: 12, up: 0.5, spinAmt: 12 });
        g.audio.play('ice_shatter', { pos, volume: 0.9 });
        this.explode(pos, 3.5, 8, pal, null, { fractureMax: 3, noFire: true });
      },
      emit: (p) => {
        g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.SHARD, color: pal.core, size: 0.9, life: 0.06, add: pal.add, vel: p.vel.clone().multiplyScalar(0.02), stretch: 1.5 });
        if (Math.random() < 0.7) g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.STAR, color: pal.core, color1: pal.main, size: 0.3, size1: 0, life: 0.5, add: pal.add, vel: V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)) });
      },
    });
  }

  // generic explosion: fracture close pieces, push everything in range
  explode(pos, R, power, pal, sound = 'explosion', o = {}) {
    const g = this.g, w = g.world;
    g.npcs?.alarm(pos, R * 4 + 12, 1);
    const near = w.piecesInSphere(pos, R).map((p) => ({ p, d: w.pos(p).distanceTo(pos) })).sort((a, b) => a.d - b.d);
    let fractured = 0;
    const fmax = o.fractureMax ?? 14;
    for (const { p, d } of near) {
      if (p.dead) continue;
      const f = Math.max(0, 1 - Math.max(0, d - p.radius * 0.5) / R);
      let list = [p];
      if (d < R * 0.6 && p.volume > 0.25 && fractured < fmax) {
        list = w.fracture(p, pos, Math.max(3, Math.min(9, Math.round(Math.sqrt(p.volume) * 1.6))), w.time);
        fractured++;
      }
      for (const k of list) {
        const dir = w.pos(k).sub(pos);
        const len = dir.length() || 1;
        dir.multiplyScalar(1 / len);
        dir.y += 0.45;
        w.kick(k, dir.multiplyScalar(power * f * rnd(0.6, 1.1)), V(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)).multiplyScalar(f));
      }
    }
    const camDist = g.camera.position.distanceTo(pos);
    g.fx.shake(Math.min(1, (R * 2.2) / (camDist + 4)));
    if (sound) g.audio.play(sound, { pos, volume: 1, ref: 18, verb: 0.7 });
    if (o.noFire) return;
    g.vfx.light(pos, pal.main, 160, 0.7, R * 5);
    g.vfx.emit({ pos, sprite: SPRITE.FLARE, color: pal.core, size: R * 2.6, size1: R * 3.4, life: 0.25, add: 1 });
    g.vfx.burst(pos, 26, { sprite: SPRITE.FLAME, color: pal.core, color1: pal.main, size: R * 0.45, size1: R * 0.1, speed: R * 2.2, life: 0.7, add: pal.add, drag: 2.5, spinAmt: 3 });
    g.vfx.burst(pos, 18, { sprite: SPRITE.HATCHPUFF, color: pal.dark, color1: pal.dark, size: R * 0.3, size1: R * 0.9, speed: R * 0.9, life: 2.2, alpha: 0.75, alpha1: 0, add: 0, drag: 1.5, up: 0.4, radius: R * 0.4 });
    g.vfx.burst(pos, 30, { sprite: SPRITE.SPARK, color: pal.core, color1: pal.main, size: 0.35, size1: 0.1, speed: R * 4, life: 0.9, add: 1, grav: 10, stretch: 0.2, up: 0.2 });
    g.vfx.burst(pos, 14, { sprite: SPRITE.DROP, color: [0.05, 0.05, 0.05], size: 0.25, size1: 0.1, speed: R * 2, life: 1.4, add: 0, grav: 14, up: 0.6 });
    g.vfx.ring(pos.clone().add(V(0, 0.4, 0)), UP, { color: pal.main, radius: R * 2.2, life: 0.55, width: 0.15, add: pal.add });
  }

  // ------------------------------------------------------------ LIGHTNING
  cast_lightning(ctx) {
    const g = this.g, w = g.world, pal = this.pal('lightning');
    const hit = this.aim(ctx.dir, 400, 70);
    const tgt = hit.point.clone();
    const sky = tgt.clone().add(V(rnd(-8, 8), 80, rnd(-8, 8)));
    g.hand.gesture('point', 'cast', 0.4, 0.8);
    g.vfx.bolt(sky, tgt, { color: pal.main, core: pal.core, width: 1.4, life: 0.45, branches: 4 });
    g.vfx.bolt(g.hand.tipWorld(), tgt, { color: pal.main, core: pal.core, width: 0.25, life: 0.25, branches: 1, jag: 0.1 });
    g.vfx.light(tgt, pal.core, 260, 0.5, 70);
    g.fx.flash(pal.core, 0.45);
    g.fx.shake(0.5);
    g.audio.play('lightning', { pos: tgt, volume: 1, ref: 40, verb: 0.8 });
    g.audio.play('zap', { volume: 0.6 });
    this.explode(tgt, 4.5, 14, pal, null, { fractureMax: 5, noFire: true });
    g.vfx.burst(tgt, 30, { sprite: SPRITE.SPARK, color: pal.core, color1: pal.main, size: 0.4, size1: 0.1, speed: 18, life: 0.8, add: 1, grav: 12, stretch: 0.25, up: 0.6 });
    g.vfx.burst(tgt, 8, { sprite: SPRITE.CRACKLE, color: pal.core, size: 1.5, size1: 0.5, speed: 2, life: 0.3, add: 1 });
    g.vfx.burst(tgt, 10, { sprite: SPRITE.HATCHPUFF, color: pal.dark, size: 1, size1: 3, speed: 3, life: 1.8, alpha: 0.6, add: 0, up: 0.6 });
    // chain to nearby pieces
    const near = w.piecesInSphere(tgt, 16).filter((p) => !p.dead).sort(() => Math.random() - 0.5).slice(0, 6);
    let i = 0;
    for (const p of near) {
      const pp = w.pos(p);
      if (pp.distanceTo(tgt) < 4) continue;
      const delay = 0.06 + i++ * 0.05;
      this.after(delay, () => {
        if (p.dead) return;
        const q = w.pos(p);
        g.vfx.bolt(tgt, q, { color: pal.main, core: pal.core, width: 0.45, life: 0.3, branches: 1, jag: 0.25 });
        g.audio.play('zap', { pos: q, volume: 0.5, cat: 'zap', max: 3 });
        const kids = p.volume > 0.5 ? w.fracture(p, q, 3, w.time) : [p];
        for (const k of kids) w.kick(k, w.pos(k).sub(tgt).normalize().multiplyScalar(6).add(V(0, 6, 0)), V(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)));
        g.vfx.burst(q, 10, { sprite: SPRITE.SPARK, color: pal.core, color1: pal.main, size: 0.3, size1: 0.05, speed: 10, life: 0.5, add: 1, stretch: 0.2 });
      });
    }
  }

  // ------------------------------------------------------------ BLACK HOLE
  cast_blackhole(ctx) {
    const g = this.g, pal = this.pal('blackhole');
    if (this.holes.length >= 2) this.collapseHole(this.holes[0]);
    const { pos, r } = this.holePlan(ctx.dir, ctx.size ?? 0.25);
    g.hand.gesture('claw', 'cast', 0.7, 0.4);
    const h = {
      pos, r, R: r * 7.5, life: 0, max: 5.5, pal, captured: new Set(), crushT: 0,
      vis: g.vfx.hole(pos, r, pal.main),
    };
    g.audio.play('blackhole_open', { pos, volume: 1, ref: 25 });
    h.loop = g.audio.play('blackhole_loop', { pos, loop: true, volume: 0, ref: 18, verb: 0.3 });
    h.loop?.setVolume(0.9, 0.5);
    g.fx.shake(0.3);
    this.holes.push(h);
  }

  updateHole(h, dt) {
    const g = this.g, w = g.world;
    h.life += dt;
    if (h.life > h.max) { this.collapseHole(h); return; }
    const grow = Math.min(1, h.life * 1.5);
    const R = h.R * grow;
    const pieces = w.piecesInSphere(h.pos, R);
    h.crushT -= dt;
    for (const p of pieces) {
      if (p.dead) continue;
      const pp = w.pos(p);
      const to = h.pos.clone().sub(pp);
      const d = to.length() + 1e-3;
      to.multiplyScalar(1 / d);
      if (!h.captured.has(p)) {
        w.activate(p);
        p.body.setGravityScale(0, true);
        p.body.setLinearDamping(0.6);
        h.captured.add(p);
      }
      const strength = 70 / (d / h.r + 0.6);
      const swirl = V().crossVectors(to, UP).normalize();
      const dv = to.clone().multiplyScalar(strength * dt).addScaledVector(swirl, strength * 0.55 * dt);
      w.kick(p, dv);
      const v = p.body.linvel();
      const sp = Math.hypot(v.x, v.y, v.z);
      if (sp > 32) p.body.setLinvel({ x: (v.x / sp) * 32, y: (v.y / sp) * 32, z: (v.z / sp) * 32 }, true);
      if (d < h.r * 1.6 && p.volume > 0.12 && h.crushT <= 0) {
        h.crushT = 0.08;
        const kids = w.fracture(p, h.pos, 3, w.time);
        for (const k of kids) { k.body.setGravityScale(0, true); h.captured.add(k); }
        g.audio.play(Math.random() < 0.5 ? 'crumble_0' : 'crumble_1', { pos: pp, volume: 0.5, cat: 'crush', max: 3, rate: 0.7 });
      }
    }
    // swirling particles
    const n = Math.floor(dt * 160);
    for (let i = 0; i < n; i++) {
      const dir = V(rnd(-1, 1), rnd(-0.4, 0.4), rnd(-1, 1)).normalize();
      const start = h.pos.clone().addScaledVector(dir, R * rnd(0.4, 0.9));
      const tang = V().crossVectors(dir, UP).normalize().multiplyScalar(rnd(6, 14));
      g.vfx.emit({ pos: start, vel: tang, sprite: SPRITE.SPARK, color: h.pal.core, color1: h.pal.main, size: 0.3, size1: 0.05, life: 1.2, add: h.pal.add, stretch: 0.3, attract: { x: h.pos.x, y: h.pos.y, z: h.pos.z, strength: 220 }, drag: 0.6, fadeIn: 0.2, alpha: 0.9 });
    }
    if (Math.random() < dt * 20) {
      g.vfx.emit({ pos: h.pos.clone().add(V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(h.r * 3)), sprite: SPRITE.HATCHPUFF, color: h.pal.dark, size: h.r * 1.5, size1: 0.2, life: 1, alpha: 0.6, add: 0, attract: { x: h.pos.x, y: h.pos.y, z: h.pos.z, strength: 120 } });
    }
  }

  collapseHole(h) {
    const g = this.g, w = g.world;
    if (h.dead) return;
    h.dead = true;
    this.holes = this.holes.filter((x) => x !== h);
    h.loop?.stop(0.3);
    for (const p of h.captured) {
      if (p.dead) continue;
      p.body.setGravityScale(1, true);
      p.body.setLinearDamping(0.05);
      const dir = w.pos(p).sub(h.pos);
      const d = dir.length() + 0.5;
      dir.normalize();
      dir.y += 0.35;
      w.kick(p, dir.multiplyScalar(Math.min(40, 260 / (d + 4)) * rnd(0.6, 1.1)), V(rnd(-5, 5), rnd(-5, 5), rnd(-5, 5)));
    }
    g.vfx.removeHole(h.vis);
    g.audio.play('blackhole_collapse', { pos: h.pos, volume: 1, ref: 30, verb: 0.8 });
    g.vfx.emit({ pos: h.pos, sprite: SPRITE.FLARE, color: h.pal.core, size: h.r * 4, size1: h.r * 16, life: 0.35, add: 1 });
    g.vfx.ring(h.pos, g.camera.position.clone().sub(h.pos).normalize(), { color: h.pal.main, radius: h.R * 1.4, life: 0.7, width: 0.1, add: h.pal.add });
    g.vfx.ring(h.pos, UP, { color: h.pal.core, radius: h.R * 2.0, life: 0.9, width: 0.06, add: 1 });
    g.vfx.burst(h.pos, 60, { sprite: SPRITE.SPARK, color: h.pal.core, color1: h.pal.main, size: 0.5, size1: 0.1, speed: 40, life: 1.0, add: 1, stretch: 0.2, drag: 1.5 });
    g.vfx.light(h.pos, h.pal.main, 300, 0.6, 90);
    g.fx.flash(h.pal.core, 0.35);
    g.fx.shake(0.9);
    g.fx.chroma(1.5);
    g.fx.setLens(null);
  }

  // ------------------------------------------------------------ MONOLITH
  cast_monolith(ctx) {
    const g = this.g, w = g.world, pal = this.pal('monolith');
    const plan = this.monolithPlan(ctx.dir, ctx.size ?? 0.25);
    const hit = { point: plan.ground };
    const s = plan.s;
    const tall = ctx.tall ? 2.2 : 1;
    const pos = hit.point.clone().add(V(0, s * tall * 0.5 + 16, 0));
    const faces = box(-s / 2, -s * tall / 2, -s / 2, s / 2, s * tall / 2, s / 2, MAT.MONOLITH);
    const B = { id: -1, kind: 'monolith', active: true, pieces: new Set(), seed: Math.random(), sound: 'stone' };
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.15, 0.15), rnd(0, 6.28), rnd(-0.15, 0.15)));
    w.addPiece({ faces, pos, quat: q, building: B, dynamic: true, home: null, vel: { x: 0, y: -14, z: 0 } });
    g.hand.gesture('open', 'raise', 0.5, 0.2);
    g.audio.play('conjure', { pos: hit.point, volume: 1, ref: 25 });
    g.vfx.ring(hit.point.clone().add(V(0, 0.3, 0)), UP, { color: pal.main, radius: s * 1.6, life: 1.3, width: 0.25, add: pal.add });
    g.vfx.burst(pos, 30, { sprite: SPRITE.RUNE, color: pal.core, color1: pal.main, size: 0.8, size1: 0.1, speed: 6, life: 1.0, add: pal.add, radius: s });
    g.vfx.burst(pos, 14, { sprite: SPRITE.INK, color: pal.dark, size: 1.2, size1: 0.2, speed: 4, life: 1.0, add: 0, grav: 6 });
  }

  // ------------------------------------------------------------ TIME
  cast_timestop() {
    const g = this.g, pal = this.pal('timestop');
    if (this.timeStop) { this.endTimeStop(); return; }
    g.world.setTimeStopped(true);
    g.hand.gesture('snap', 'cast', 0.5, 0.3);
    g.audio.play('timestop', { volume: 1, bus: 'ui', verb: 0.6 });
    const tick = g.audio.play('tick_loop', { loop: true, volume: 0.7, bus: 'ui', verb: 0.3 });
    this.timeStop = { t: 0, max: 6.5, tick };
    g.fx.timeStop(1);
    g.fx.flash(pal.core, 0.35);
    g.fx.chroma(1);
    g.ui.clock?.(true);
  }

  endTimeStop() {
    const g = this.g;
    if (!this.timeStop) return;
    this.timeStop.tick?.stop(0.2);
    this.timeStop = null;
    g.world.setTimeStopped(false);
    g.audio.play('timeresume', { volume: 0.9, bus: 'ui' });
    g.fx.timeStop(0);
    g.fx.flash([1, 1, 1], 0.25);
    g.fx.shake(0.35);
    g.ui.clock?.(false);
  }

  cast_rewind() {
    const g = this.g, pal = this.pal('rewind');
    if (this.timeStop) this.endTimeStop();
    for (const h of [...this.holes]) { h.dead = true; h.loop?.stop(0.2); g.vfx.removeHole(h.vis); }
    this.holes = [];
    g.fx.setLens(null);
    for (const p of this.projectiles) p.trail && (p.trail.dead = true);
    this.projectiles = [];
    const n = g.world.rewind(1.8);
    g.npcs?.onRewind();
    if (!g.sunAlive) g.restoreSun();
    g.hand.gesture('pinch', 'cast', 0.8, 0.2);
    g.audio.play('rewind', { volume: 1, bus: 'ui' });
    g.fx.rewind(1.9);
    let k = 0;
    for (const p of g.world.dynamic) {
      if (k++ > 120) break;
      g.vfx.emit({ pos: g.world.pos(p), sprite: SPRITE.CLOCK, color: pal.core, color1: pal.main, size: 0.6, size1: 1.6, life: 0.9, add: pal.add, spin: 3 });
    }
    return n;
  }

  // ------------------------------------------------------------ FORCE
  cast_repulse(ctx) {
    const g = this.g, w = g.world, pal = this.pal('repulse');
    const eye = g.camera.position.clone();
    const dir = ctx.dir.clone().normalize();
    const R = 42, cosA = Math.cos(0.75);
    for (const p of w.piecesInSphere(eye, R)) {
      const pp = w.pos(p);
      const v = pp.clone().sub(eye);
      const d = v.length();
      if (d < 0.5) continue;
      v.multiplyScalar(1 / d);
      const c = v.dot(dir);
      if (c < cosA && d > 6) continue;
      const f = (1 - d / R) * (c < cosA ? 0.4 : 1);
      w.kick(p, v.clone().add(dir).normalize().multiplyScalar(28 * f + 3).add(V(0, 6 * f, 0)), V(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)).multiplyScalar(f));
    }
    g.hand.gesture('open', 'push', 0.45, 1.5);
    g.audio.play('repulse', { volume: 1, verb: 0.5 });
    g.fx.shake(0.4); g.fx.fov(8); g.fx.chroma(0.8);
    const fwd = eye.clone().addScaledVector(dir, 3);
    g.vfx.ring(fwd, dir, { color: pal.main, radius: 7, life: 0.45, width: 0.3, add: pal.add });
    g.vfx.ring(eye.clone().addScaledVector(dir, 8), dir, { color: pal.core, radius: 16, life: 0.6, width: 0.12, add: pal.add });
    for (let i = 0; i < 60; i++) {
      const sp = dir.clone().add(V(rnd(-0.6, 0.6), rnd(-0.4, 0.4), rnd(-0.6, 0.6))).normalize();
      g.vfx.emit({ pos: eye.clone().addScaledVector(sp, rnd(2, 5)), vel: sp.multiplyScalar(rnd(30, 60)), sprite: SPRITE.SPARK, color: pal.core, color1: pal.main, size: 0.25, size1: 0.05, life: 0.5, add: pal.add, stretch: 0.4, drag: 2 });
    }
  }

  cast_slam() {
    const g = this.g, w = g.world, pal = this.pal('slam');
    const feet = g.player.feet();
    const R = 24;
    for (const p of w.piecesInSphere(feet, R)) {
      const pp = w.pos(p);
      const v = pp.clone().sub(feet); v.y = 0;
      const d = v.length() + 0.1;
      const f = Math.max(0, 1 - d / R);
      v.normalize();
      w.kick(p, v.multiplyScalar(10 * f).add(V(0, 13 * f + 2, 0)), V(rnd(-4, 4), rnd(-4, 4), rnd(-4, 4)).multiplyScalar(f));
    }
    g.hand.gesture('fist', 'push', 0.5, 1.2);
    g.audio.play('slam', { volume: 1, verb: 0.6 });
    g.fx.shake(1); g.fx.chroma(1);
    g.vfx.ring(feet.clone().add(V(0, 0.2, 0)), UP, { color: pal.main, radius: R * 1.1, life: 0.8, width: 0.2, add: pal.add });
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const d = V(Math.cos(a), 0, Math.sin(a));
      g.vfx.emit({ pos: feet.clone().addScaledVector(d, 1.5).add(V(0, 0.3, 0)), vel: d.multiplyScalar(rnd(14, 22)).add(V(0, rnd(0, 2), 0)), sprite: SPRITE.HATCHPUFF, color: pal.dark, size: 0.8, size1: 3.2, life: 1.3, alpha: 0.6, add: 0, drag: 2.2 });
    }
  }

  cast_pull(ctx) {
    const g = this.g, w = g.world, pal = this.pal('pull');
    const eye = g.camera.position.clone();
    const dir = ctx.dir.clone().normalize();
    const hold = eye.clone().addScaledVector(dir, 9);
    const R = 60, cosA = Math.cos(0.5);
    let n = 0;
    for (const p of w.piecesInSphere(eye, R)) {
      const pp = w.pos(p);
      const v = pp.clone().sub(eye);
      const d = v.length();
      if (d < 4 || v.normalize().dot(dir) < cosA) continue;
      if (++n > 90) break;
      const to = hold.clone().sub(pp);
      const dist = to.length();
      const vel = to.normalize().multiplyScalar(Math.min(26, dist * 1.4)).add(V(0, 3, 0));
      w.setFloat(p, Math.min(1.6, dist / 18) + 0.6, vel, V(rnd(-2, 2), rnd(-2, 2), rnd(-2, 2)));
      p.body.setLinearDamping(0.4);
    }
    g.hand.gesture('claw', 'cast', 0.6, -0.6);
    g.audio.play('blackhole_open', { volume: 0.6, rate: 1.3 });
    for (let i = 0; i < 60; i++) {
      const sp = dir.clone().add(V(rnd(-0.4, 0.4), rnd(-0.3, 0.3), rnd(-0.4, 0.4))).normalize();
      const start = eye.clone().addScaledVector(sp, rnd(20, 45));
      g.vfx.emit({ pos: start, vel: sp.multiplyScalar(-rnd(30, 45)), sprite: SPRITE.SPARK, color: pal.core, color1: pal.main, size: 0.3, size1: 0.05, life: 0.8, add: pal.add, stretch: 0.4 });
    }
  }

  // ------------------------------------------------------------ BLINK
  cast_blink(ctx) {
    const g = this.g, pal = this.pal('blink');
    const dest = this.blinkPlan(ctx.dir);
    const from = g.player.feet();
    g.vfx.burst(from.clone().add(V(0, 1, 0)), 30, { sprite: SPRITE.INK, color: pal.dark, size: 0.6, size1: 0.1, speed: 6, life: 0.9, add: 0, grav: 4 });
    g.vfx.burst(from.clone().add(V(0, 1, 0)), 20, { sprite: SPRITE.SPARK, color: pal.core, color1: pal.main, size: 0.3, size1: 0.05, speed: 10, life: 0.6, add: pal.add, stretch: 0.3 });
    g.player.teleport(dest);
    g.hand.gesture('two', 'cast', 0.35, 0.6);
    g.audio.play('teleport', { volume: 1, bus: 'ui' });
    g.fx.fov(18); g.fx.chroma(2); g.fx.flash(pal.main, 0.2);
    this.after(0.02, () => g.vfx.burst(g.player.feet().add(V(0, 1, 0)), 30, { sprite: SPRITE.INK, color: pal.dark, size: 0.5, size1: 0.1, speed: 7, life: 0.8, add: 0, grav: 4 }));
  }

  // ------------------------------------------------------------ update
  update(dtW, dtR) {
    const g = this.g, w = g.world;
    // timers run on world time (so they freeze with time stop)
    if (dtW > 0) {
      for (const t of this.timers) t.t -= dtW;
      const due = this.timers.filter((t) => t.t <= 0);
      this.timers = this.timers.filter((t) => t.t > 0);
      for (const t of due) t.fn();
    }
    if (this.timeStop) {
      this.timeStop.t += dtR;
      g.ui.clockProgress?.(this.timeStop.t / this.timeStop.max);
      if (this.timeStop.t > this.timeStop.max) this.endTimeStop();
    }
    // projectiles
    for (const p of this.projectiles) {
      if (dtW <= 0) { if (p.trail) p.trail.pts.length && p.trail.pts.push(p.pos.clone()); continue; }
      p.life -= dtW;
      const prev = p.pos.clone();
      p.vel.y -= p.gravity * dtW;
      p.pos.addScaledVector(p.vel, dtW);
      const seg = p.pos.clone().sub(prev);
      const len = seg.length();
      if (len > 1e-5) {
        const hit = w.raycast(prev, seg.multiplyScalar(1 / len), len, g.player.collider);
        if (hit) {
          if (p.onPierce && p.hits < p.pierce && hit.piece) {
            p.hits++;
            p.onPierce(hit, p);
            p.pos.copy(hit.point).addScaledVector(p.dir, 0.8);
          } else {
            p.pos.copy(hit.point);
            p.dead = true;
            p.onHit?.(hit.point.clone().addScaledVector(hit.normal, 0.3), hit);
          }
        }
      }
      if (!p.dead && p.life <= 0) { p.dead = true; p.onHit?.(p.pos.clone()); }
      if (p.trail) p.trail.pts.push(p.pos.clone());
      if (!p.dead) p.emit?.(p, dtW);
    }
    for (const p of this.projectiles) if (p.dead) { if (p.trail) p.trail.dead = true; if (p.light) { p.light.userData.follow = null; } }
    this.projectiles = this.projectiles.filter((p) => !p.dead);
    // black holes
    if (dtW > 0) for (const h of [...this.holes]) this.updateHole(h, dtW);
    const h = this.holes[this.holes.length - 1];
    if (h) {
      const s = h.pos.clone().project(g.camera);
      const dist = g.camera.position.distanceTo(h.pos);
      const rScreen = h.r / (dist * Math.tan((g.camera.fov * Math.PI) / 360));
      if (s.z < 1) g.fx.setLens({ x: s.x * 0.5 + 0.5, y: s.y * 0.5 + 0.5, r: rScreen * 0.5, k: 0.9 * Math.min(1, h.life * 2) });
      else g.fx.setLens(null);
    }
  }
}
