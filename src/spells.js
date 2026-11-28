// Spell definitions and their effects on the world.
import * as THREE from 'three';
import { SPRITE } from './vfx.js';
import { MAT, box, cylinder } from './convex.js';
import { SPELL_SKINS } from './skins.js';
import { PLANET } from './planet.js';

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
  slice: { name: 'Talho', el: 'void', shape: 'short_line', desc: 'Uma linha curta. Um corte pequeno e preciso: só o que está perto do ponto mirado.' },
  pierce: { name: 'Perfuração Espacial', el: 'void', shape: 'dot', desc: 'Um ponto. Abre um túnel reto através de tudo à frente — casas, torres, até planetas. A roda do mouse alarga o túnel.' },
  haste: { name: 'Velocidade Divina', el: 'time', shape: 'scurve', desc: 'Um "S". Você dispara e o mundo quase para; um rastro de ecos coloridos fica para trás.' },
  scale: { name: 'Encolher / Aumentar', el: 'earth', shape: null, desc: 'Gesto "Crescer". Mire em algo para mudar o tamanho dele; mirando o céu, muda o seu. A roda escolhe o fator.' },
};

export const SHAPE_TO_SPELL = {
  line: 'cut', tri_up: 'fireball', tri_down: 'ice', circle: 'blackhole', zigzag: 'lightning',
  square: 'monolith', spiral: 'timestop', arc: 'repulse', vee: 'meteor', caret: 'blink',
  short_line: 'slice', dot: 'pierce', scurve: 'haste',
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
  { id: 'grow', spell: 'scale', pose: 'grow', place: 'cast', label: 'Crescer' },
  { id: 'run', spell: 'haste', pose: 'run', place: 'cast', label: 'Correr' },
];

export const HOTBAR = ['cut', 'slice', 'fireball', 'ice', 'blackhole', 'lightning', 'pierce', 'repulse', 'meteor', 'monolith', 'timestop', 'haste', 'scale', 'blink'];
export const HOTKEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'Z', 'X', 'V', 'B'];
// shrink / grow factors the wheel cycles through
export const SCALE_STEPS = [0.3, 0.5, 2, 3];

const COOLDOWN = { cut: 0.25, fireball: 0.18, ice: 0.15, blackhole: 0.8, lightning: 0.3, monolith: 0.4, timestop: 1.0, repulse: 0.4, meteor: 1.2, blink: 0.3, slam: 0.8, pull: 0.5, rewind: 1.0, slice: 0.1, pierce: 0.6, haste: 1.0, scale: 0.45 };
// size 0..1 from the wheel -> damage multiplier (0.3 is the old default)
export const sizeK = (size = 0.3) => 0.55 + size * 1.5;
export const STAR_SIZE = 0.95;

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
// "up" on a round world: away from the centre of whatever pulls hardest at that point
const upAt = (p) => PLANET.up(p, V());
// a random offset of length up to r in the ground plane at p
const tangent = (p, r) => {
  const u = upAt(p), t = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1));
  t.addScaledVector(u, -t.dot(u));
  return t.normalize().multiplyScalar(rnd(0, r));
};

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
    const point = g.camera.position.clone().addScaledVector(dir, fallback);
    return { point, normal: upAt(point), piece: null, dist: fallback, miss: true };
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
      vel.addScaledVector(upAt(pos), -gravity * dt);
      pos.addScaledVector(vel, dt);
      const seg = pos.clone().sub(prev), len = seg.length();
      const hit = g.world.raycast(prev, seg.multiplyScalar(1 / len), len, g.player.collider);
      if (hit) { pts.push(hit.point.clone()); return { pts, hit }; }
      pts.push(pos.clone());
    }
    return { pts, hit: { point: pos.clone(), normal: upAt(pos), miss: true } };
  }

  holePlan(dir, size = 0.25) {
    const hit = this.aim(dir, 120, 40);
    const r = Math.min(5.5, 1.4 + size * 7);
    const pos = hit.miss ? hit.point : hit.point.clone().addScaledVector(hit.normal, r * 1.6).addScaledVector(upAt(hit.point), r * 0.8);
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
    const u = upAt(hit.point);
    return hit.point.clone().addScaledVector(hit.normal, 1.0).addScaledVector(u, hit.normal.dot(u) > 0.5 ? 0.2 : 0);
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
        out.planetBlocked = !!this.blockedPlanet;
        break;
      }
      case 'fireball': {
        const size = ctx.size ?? 0.3, k = sizeK(size);
        if (size >= STAR_SIZE) {
          const skyward = dir.dot(upAt(g.camera.position)) > 0.12;
          const from = g.hand.tipWorld();
          out.path = [from, from.clone().addScaledVector(dir, 60)];
          out.star = skyward ? 'sun' : 'boom';
          if (!skyward) { const h = this.aim(dir, 300, 120); out.rings.push({ pos: h.point, normal: h.normal, r: 24 }); out.pieces = near(h.point, 24); }
          break;
        }
        const fp = this.firePath(g.hand.tipWorld(), this.aim(dir, 300, 120).point);
        out.path = fp.pts; out.rings.push({ pos: fp.hit.point, normal: fp.hit.normal, r: 7.5 * k });
        out.pieces = near(fp.hit.point, 7.5 * k);
        break;
      }
      case 'slice': {
        const e = ctx.ndcA ? { a: ctx.ndcA, b: ctx.ndcB } : g.aim.cutNDC(0.16);
        const sp = this.slicePlan(e.a, e.b);
        out.pieces = sp.pieces;
        out.plane = { n: sp.pl.n, d: sp.pl.d };
        if (!sp.hit.miss) out.rings.push({ pos: sp.focus, normal: sp.hit.normal, r: 3.2, faint: true });
        break;
      }
      case 'pierce': {
        const pp = this.piercePlan(dir, ctx.size ?? 0.3);
        out.pieces = pp.list.map((o) => o.p);
        out.path = [g.hand.tipWorld(), pp.end];
        out.rings.push({ pos: g.camera.position.clone().addScaledVector(dir, 6), normal: dir, r: pp.r, faint: true });
        if (pp.ground) out.rings.push({ pos: pp.ground.point, normal: pp.ground.normal, r: pp.r });
        break;
      }
      case 'scale': {
        const T = this.scaleTarget(dir);
        out.pieces = T.self || T.none ? [] : T.pieces;
        if (T.self) out.ghost = g.player.feet();
        out.self = !!T.self;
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
        out.rings.push({ pos: hit.point, normal: hit.normal, r: 4.5 }, { pos: hit.point, normal: upAt(hit.point), r: 16, faint: true });
        out.pieces = near(hit.point, 4.5);
        break;
      }
      case 'meteor': {
        const hit = this.aim(dir, 400, 60);
        out.rings.push({ pos: hit.point, normal: upAt(hit.point), r: 12 }, { pos: hit.point, normal: upAt(hit.point), r: 20, faint: true });
        out.pieces = near(hit.point, 14);
        break;
      }
      case 'blackhole': {
        const h = this.holePlan(dir, ctx.size);
        out.sphere = { pos: h.pos, r: h.r };
        out.rings.push({ pos: h.pos, normal: upAt(h.pos), r: h.R });
        out.pieces = near(h.pos, h.R);
        break;
      }
      case 'monolith': {
        const m = this.monolithPlan(dir, ctx.size);
        out.box = { pos: m.ground.clone().addScaledVector(upAt(m.ground), m.s / 2), s: m.s };
        out.rings.push({ pos: m.ground, normal: upAt(m.ground), r: m.s * 1.6 });
        out.pieces = near(m.ground, m.s);
        break;
      }
      case 'blink': {
        const dest = this.blinkPlan(dir);
        out.ghost = dest;
        out.path = [g.player.feet().addScaledVector(g.player.up, 1), dest.clone().addScaledVector(upAt(dest), 1)];
        break;
      }
      case 'repulse': out.pieces = this.coneTargets(dir, 42, 0.75); out.rings.push({ pos: g.camera.position.clone().addScaledVector(dir, 10), normal: dir, r: 7, faint: true }); break;
      case 'pull': out.pieces = this.coneTargets(dir, 60, 0.5, 0); break;
      case 'slam': { const f = g.player.feet(); out.rings.push({ pos: f, normal: upAt(f), r: 24 }); out.pieces = near(f, 24); break; }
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

  // planets (their hulls) can only be cut from orbit: off the ground, high above the body you're
  // circling, and close enough to the target world
  planetCuttable(p) {
    const g = this.g, pos = g.player.pos;
    const b = g.planets?.bodyOf(p.building);
    if (!b) return true;
    if (pos.distanceTo(b.c) > b.r * 9) return false;
    if (g.player.grounded && !g.player.fly) return false;
    const { body } = PLANET.attractor(pos);
    const R = body === PLANET ? PLANET.R : body.r;
    const alt = body === PLANET ? PLANET.homeAltitude(pos) : pos.distanceTo(body.c) - body.r;
    return alt > Math.max(60, R * 0.6);
  }

  cutTargets(pl, limit = 260) {
    const w = this.g.world, out = [], tmp = V();
    this.blockedPlanet = null;
    for (const p of w.pieces) {
      w.pos(p, tmp).sub(pl.eye);
      const dist = tmp.length();
      const hull = w.isPlanetHull(p);
      // planet hulls can be cut from far away (in orbit); everything else within the drawn range
      if ((dist > 950 && !hull) || dist > 40000 || dist < 0.3) continue;
      const sd = pl.n.dot(tmp);
      if (Math.abs(sd) > p.radius) continue;
      tmp.addScaledVector(pl.n, -sd);
      const ql = tmp.length();
      const th = Math.atan2(tmp.dot(pl.e2), tmp.dot(pl.e1));
      const m = Math.asin(Math.min(1, p.radius / Math.max(ql, 0.01)));
      if (th + m < pl.lo || th - m > pl.hi) continue;
      if (hull && !this.planetCuttable(p)) { this.blockedPlanet = p; continue; }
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
    w.allowPlanets = true;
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
        const vel = n.clone().multiplyScalar(side * rnd(1.2, 2.6)).add(V(rnd(-0.4, 0.4), rnd(-0.4, 0.4), rnd(-0.4, 0.4))).addScaledVector(upAt(pp), rnd(0.7, 1.8) * (side > 0 ? 1.2 : 0.7));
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
      g.vfx.emit({ pos: c, sprite: SPRITE.HATCHPUFF, color: pal.dark, size: 1.2, size1: 3.2, life: 1.6, alpha: 0.35, alpha1: 0, add: 0, vel: upAt(c).multiplyScalar(0.6) });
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
    w.allowPlanets = false;
    if (this.blockedPlanet && !this.planetHint) {
      this.planetHint = true;
      this.after(0.6, () => { this.planetHint = false; });
      g.ui.toast('Planetas só se cortam em órbita', [0.5, 0.6, 1], 'voe até perto dele e fique acima da superfície');
    }
  }

  // ------------------------------------------------------------ TALHO (small cut)
  // the same exact plane cut, but only what sits near the aimed point, and only a handful of pieces
  slicePlan(A, B) {
    const pl = this.cutPlan(A, B);
    const mid = new THREE.Vector2((A.x + B.x) / 2, (A.y + B.y) / 2);
    const hit = this.aim(this.rayFromNDC(mid), 140, 30);
    const w = this.g.world, focus = hit.point, R = 3.2;
    const list = [];
    if (!hit.miss) {
      for (const p of w.piecesInSphere(focus, R)) {
        const c = w.pos(p);
        if (Math.abs(pl.n.dot(c) - pl.d) > p.radius) continue;
        list.push({ p, d: c.distanceTo(focus) });
      }
      list.sort((a, b) => a.d - b.d);
    }
    return { pl, focus, hit, pieces: list.slice(0, 8).map((o) => o.p) };
  }

  cast_slice(ctx) {
    const g = this.g, w = g.world, pal = this.pal('slice');
    let A = ctx.ndcA, B = ctx.ndcB;
    if (!A || !B) { const e = g.aim.cutNDC(0.16); A = e.a; B = e.b; }
    const plan = this.slicePlan(A, B);
    const { n, d } = plan.pl;
    const birth = w.time;
    let sliced = 0;
    for (const p of plan.pieces) {
      const c = w.pos(p);
      const res = w.slice(p, n, d, birth);
      if (!res) continue;
      sliced++;
      for (const k of res) {
        if (!k) continue;
        const side = Math.sign(n.dot(w.pos(k)) - d) || 1;
        w.setFloat(k, rnd(0.4, 0.8), n.clone().multiplyScalar(side * rnd(0.8, 1.6)).addScaledVector(upAt(c), rnd(0.3, 0.8)), V(rnd(-0.6, 0.6), rnd(-0.6, 0.6), rnd(-0.6, 0.6)));
      }
      g.vfx.burst(c, 8, { sprite: SPRITE.SPARK, color: pal.core, color1: pal.main, size: 0.2, size1: 0.04, speed: 7, life: 0.5, add: pal.add, stretch: 0.25, drag: 2, dir: n.clone().multiplyScalar(Math.random() < 0.5 ? 1 : -1), cone: 1 });
    }
    const toUV = (v) => new THREE.Vector2(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
    g.fx.impact({ a: toUV(A), b: toUV(B), color: pal.main, dur: sliced ? 0.07 : 0.04 });
    g.fx.hitstop(sliced ? 0.07 : 0.02);
    g.fx.shake(sliced ? 0.3 : 0.1);
    g.fx.chroma(0.6);
    g.hand.gesture('point', 'cast', 0.25, 0.7);
    if (!plan.hit.miss) g.vfx.ring(plan.focus.clone().addScaledVector(plan.hit.normal, 0.1), plan.hit.normal, { color: pal.main, radius: 1.6, life: 0.35, width: 0.2, add: pal.add });
    g.audio.play('cut_slash', { volume: 0.75, rate: 1.45, verb: 0.3 });
    if (sliced) g.audio.play('cut_tear', { pos: plan.focus, volume: 0.7, rate: 1.5, delay: 0.06, ref: 12 });
    g.ui.toastCount?.(sliced);
  }

  // ------------------------------------------------------------ PERFURAÇÃO ESPACIAL
  piercePlan(dir, size = 0.3) {
    const g = this.g, w = g.world, eye = g.camera.position.clone();
    const r = 0.8 + size * 3.4, range = 900;
    const list = [];
    for (const p of w.pieces) {
      const v = w.pos(p).sub(eye);
      const t = v.dot(dir);
      const hull = w.isPlanetHull(p);
      if (t < 0.6 - p.radius || (t > range + p.radius && !hull) || t > 40000) continue;
      if (v.addScaledVector(dir, -t).length() > r + p.radius) continue;
      if (hull && !this.planetCuttable(p)) continue;
      list.push({ p, t });
    }
    list.sort((a, b) => a.t - b.t);
    const ground = w.raycastFilter(eye, dir, range, g.player.collider, (h) => !w.byCollider.has(h));
    return { eye, r, list: list.slice(0, 140), end: ground ? ground.point : eye.clone().addScaledVector(dir, Math.min(range, list.length ? list[list.length - 1].t + 20 : 160)), ground };
  }

  cast_pierce(ctx) {
    const g = this.g, w = g.world, pal = this.pal('pierce');
    const dir = ctx.dir.clone().normalize();
    const plan = this.piercePlan(dir, ctx.size ?? 0.3);
    const birth = w.time;
    w.allowPlanets = true;
    let bored = 0, far = 0;
    for (const { p, t } of plan.list) {
      const res = w.carve(p, plan.eye, dir, plan.r, 8, birth);
      if (!res) continue;
      bored++;
      far = Math.max(far, t);
      g.vfx.burst(res.core, 10, { sprite: SPRITE.SPARK, color: pal.core, color1: pal.main, size: 0.3, size1: 0.05, speed: 8, life: 0.6, add: 1, stretch: 0.3, dir: dir.clone().negate(), cone: 1.2 });
      g.vfx.emit({ pos: res.core, sprite: SPRITE.HATCHPUFF, color: pal.dark, size: plan.r, size1: plan.r * 2.5, life: 1.2, alpha: 0.45, add: 0, vel: dir.clone().multiplyScalar(2) });
    }
    const from = g.hand.tipWorld();
    const end = bored && !plan.ground ? plan.eye.clone().addScaledVector(dir, far + 25) : plan.end;
    // the beam: a straight, blinding rule with rings sliding down it
    g.vfx.bolt(from, end, { color: pal.main, core: pal.core, width: plan.r * 0.9, life: 0.5, branches: 0, jag: 0.0 });
    g.vfx.bolt(from, end, { color: [1, 1, 1], core: [1, 1, 1], width: plan.r * 0.25, life: 0.25, branches: 0, jag: 0.0 });
    const L = from.distanceTo(end);
    for (let i = 1; i <= 7; i++) {
      const at = from.clone().lerp(end, Math.min(1, (i * i * 4) / L));
      g.vfx.ring(at, dir, { color: pal.main, radius: plan.r * (1.6 + i * 0.25), life: 0.4 + i * 0.06, width: 0.12, add: pal.add });
    }
    if (plan.ground) {
      g.vfx.burst(plan.ground.point, 30, { sprite: SPRITE.SPARK, color: pal.core, color1: pal.main, size: 0.35, size1: 0.08, speed: 14, life: 0.8, add: 1, stretch: 0.2, up: 0.4 });
      g.vfx.ring(plan.ground.point.clone().addScaledVector(plan.ground.normal, 0.1), plan.ground.normal, { color: pal.core, radius: plan.r * 2.2, life: 0.6, width: 0.15, add: 1 });
    }
    g.vfx.light(end, pal.main, 220, 0.5, 60);
    const toUV = (v) => { const s2 = v.clone().project(g.camera); return new THREE.Vector2(s2.x * 0.5 + 0.5, s2.y * 0.5 + 0.5); };
    g.fx.impact({ a: new THREE.Vector2(0.5, 0.5), b: toUV(end), color: pal.main, dur: bored ? 0.12 : 0.06 });
    g.fx.hitstop(bored ? 0.12 : 0.04);
    g.fx.shake(bored ? 0.55 : 0.2); g.fx.chroma(1.6); g.fx.fov(-7);
    g.hand.gesture('point', 'cast', 0.35, 1.3);
    g.audio.play('pierce', { volume: 1, verb: 0.5 });
    if (bored) g.audio.play('cut_tear', { pos: end, volume: 0.8, rate: 0.8, delay: 0.3, ref: 30 });
    if (bored) g.ui.toast(SPELLS.pierce.name, pal.main, `${bored} ${bored === 1 ? 'peça perfurada' : 'peças perfuradas'}`);
    w.allowPlanets = false;
  }

  // ------------------------------------------------------------ VELOCIDADE DIVINA
  cast_haste() {
    const g = this.g, pal = this.pal('haste');
    if (g.haste) { g.endHaste(); return; }
    g.startHaste(pal);
  }

  // ------------------------------------------------------------ ENCOLHER / AUMENTAR
  scaleTarget(dir) {
    const g = this.g, w = g.world;
    const hit = this.aim(dir, 160, 40);
    if (hit.miss) return { self: true, hit }; // at the sky: yourself
    if (!hit.piece) return { none: true, hit }; // bare ground: nothing to resize
    const p = hit.piece;
    if (p.kind === 'planet' && p.building?.kind === 'planet') return { self: true, hit };
    if (p.building?.kind === 'npc') {
      const npc = g.npcs.list.find((n) => n.B === p.building && !n.dead);
      if (npc) return { npc, hit, pieces: npc.parts.map((o) => o.p) };
    }
    // a whole static building at once; loose debris one piece at a time
    const pieces = p.building && !p.dynamic ? [...p.building.pieces].filter((q) => !q.dead && !q.dynamic) : [p];
    return { pieces: pieces.slice(0, 400), hit };
  }

  cast_scale(ctx) {
    const g = this.g, w = g.world, pal = this.pal('scale');
    const k = ctx.factor ?? SCALE_STEPS[g.aim.scaleIdx ?? 2];
    const T = this.scaleTarget(ctx.dir);
    const grow = k > 1;
    let center;
    if (T.none) {
      g.audio.play('fizzle', { bus: 'ui', volume: 0.6 });
      g.ui.toast(SPELLS.scale.name, pal.main, 'mire em algo — ou no céu para mudar o seu tamanho');
      return;
    }
    if (T.self) {
      const ns = Math.max(0.12, Math.min(8, g.player.scale * k));
      if (Math.abs(ns - g.player.scale) < 1e-3) { g.audio.play('fizzle', { bus: 'ui', volume: 0.5 }); return; }
      g.player.setScale(ns);
      center = g.player.feet();
      g.ui.toast(grow ? 'Gigante' : 'Miúdo', pal.main, `seu tamanho ×${ns.toFixed(2).replace(/\.?0+$/, '')}`);
    } else if (T.npc) {
      g.npcs.rescale(T.npc, k);
      center = T.npc.wp.clone();
    } else {
      // pivot: the footprint centre, down at the lowest point along "up"
      const pcs = T.pieces;
      const c = V();
      for (const p of pcs) c.add(w.pos(p));
      c.multiplyScalar(1 / pcs.length);
      const up = upAt(c);
      let lo = Infinity;
      for (const p of pcs) lo = Math.min(lo, w.pos(p).sub(c).dot(up) - p.radius * 0.5);
      const pivot = c.clone().addScaledVector(up, lo);
      for (const p of pcs) w.rescale(p, k, pivot);
      center = pivot;
      g.ui.toast(grow ? 'Aumentar' : 'Encolher', pal.main, `${pcs.length} ${pcs.length === 1 ? 'peça' : 'peças'} ×${k}`);
    }
    // feedback: a pop, rings rushing out (grow) or in (shrink), an ink burst and a stretched sound
    const up = upAt(center);
    this.bigImpact(center.clone().addScaledVector(up, 1), pal, 0.07);
    g.fx.shake(grow ? 0.45 : 0.25); g.fx.fov(grow ? -9 : 9); g.fx.chroma(1);
    for (let i = 0; i < 3; i++) {
      this.after(i * 0.06, () => g.vfx.ring(center.clone().addScaledVector(up, 0.2), up, { color: i ? pal.main : pal.core, radius: grow ? 6 + i * 4 : 14 - i * 4, life: 0.5, width: 0.15, add: pal.add }));
    }
    g.vfx.burst(center.clone().addScaledVector(up, 1), 26, { sprite: SPRITE.INK, color: pal.dark, size: 0.6, size1: 0.1, speed: grow ? 9 : 4, life: 0.9, add: 0, grav: 6, up: 0.6 });
    g.vfx.burst(center.clone().addScaledVector(up, 1), 20, { sprite: SPRITE.RUNE, color: pal.core, color1: pal.main, size: 0.7, size1: 0.1, speed: 6, life: 0.8, add: pal.add, radius: 2 });
    g.hand.gesture('open', 'raise', 0.5, 0.6);
    g.audio.play(grow ? 'scale_grow' : 'scale_shrink', { volume: 1, verb: 0.4 });
    g.audio.play('conjure', { volume: 0.35, rate: grow ? 0.6 : 1.7 });
    if (grow) g.audio.play('collapse', { pos: center, volume: 0.4, rate: 1.3, delay: 0.15, ref: 20 });
  }

  // ------------------------------------------------------------ projectiles
  spawnProjectile(o) {
    const pr = { life: 5, gravity: 0, pierce: 0, hits: 0, ...o };
    this.projectiles.push(pr);
    return pr;
  }

  cast_fireball(ctx) {
    const g = this.g, pal = this.pal('fireball');
    const size = ctx.size ?? 0.3;
    if (size >= STAR_SIZE) { this.castStar(ctx); return; }
    const k = sizeK(size);
    const from = g.hand.tipWorld();
    const target = this.aim(ctx.dir, 300, 120).point;
    const dir = target.clone().sub(from).normalize();
    g.hand.gesture('open', 'push', 0.35, 1);
    g.audio.play('fire_cast', { volume: Math.min(1, 0.7 + k * 0.2), rate: 1.15 / Math.sqrt(k), verb: 0.3 });
    if (k > 1.5) { g.fx.shake(0.2 * k); g.fx.fov(-3 * k); g.audio.play('charge', { volume: 0.4, rate: 0.7 }); }
    const R = 7.5 * k, power = 18 * Math.sqrt(k);
    const pr = this.spawnProjectile({
      kind: 'fire', pos: from, vel: dir.multiplyScalar(48 / Math.sqrt(k)), gravity: 2, life: 5, pal,
      trail: g.vfx.trail({ color: pal.main, core: pal.core, width: 0.9 * k, len: 22, add: pal.add }),
      light: g.vfx.light(from, pal.main, 40 * k, 5, 22 * k),
      onHit: (pos) => {
        this.explode(pos, R, power, pal, 'explosion', { fractureMax: Math.round(14 * k) });
        if (k > 1.6) this.bigImpact(pos, pal, 0.1);
      },
      emit: (p) => {
        g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.FLAME, color: pal.core, color1: pal.main, size: 1.1 * k, size1: 0.2 * k, life: 0.35, add: pal.add, vel: V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)) });
        if (Math.random() < 0.6) g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.HATCHPUFF, color: pal.dark, size: 0.5 * k, size1: 1.6 * k, life: 0.9, alpha: 0.5, add: 0, vel: upAt(p.pos) });
      },
    });
    pr.light.userData.follow = pr.pos;
  }

  // screen-space impact frame centred on a world point
  bigImpact(pos, pal, dur = 0.12) {
    const g = this.g;
    const s = pos.clone().project(g.camera);
    if (s.z > 1) return;
    const c = new THREE.Vector2(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
    g.fx.impact({ a: c.clone().add(new THREE.Vector2(-0.001, 0)), b: c.clone().add(new THREE.Vector2(0.001, 0)), color: pal.main, dur });
    g.fx.hitstop(dur * 0.9);
    g.fx.chroma(1.4);
  }

  // a fireball charged to the limit is a small star: hurl it at the ground for a cataclysm,
  // or into the sky to make it the new sun
  castStar(ctx) {
    const g = this.g, pal = this.pal('fireball');
    const from = g.hand.tipWorld();
    const dir = ctx.dir.clone().normalize();
    const skyward = dir.dot(upAt(g.camera.position)) > 0.12;
    g.hand.gesture('open', 'raise', 0.6, 1.2);
    g.audio.play('fire_cast', { volume: 1, rate: 0.45, verb: 0.8 });
    g.audio.play('charge', { volume: 0.9, rate: 0.45 });
    g.fx.shake(0.5); g.fx.fov(-10); g.fx.flash(pal.core, 0.35); g.fx.chroma(1.5);
    const start = from.clone().addScaledVector(dir, 2.5);
    const pr = this.spawnProjectile({
      kind: 'star', pos: start, vel: dir.clone().multiplyScalar(36), gravity: 0, life: skyward ? 1.7 : 4, pal, dir,
      trail: g.vfx.trail({ color: [1, 0.75, 0.3], core: [1, 1, 0.9], width: 4.5, len: 46, add: 1 }),
      light: g.vfx.light(start, [1, 0.85, 0.55], 200, skyward ? 2 : 4.5, 90),
      onHit: (pos, hit) => {
        if (!hit && skyward) { g.newSun(pr.dir, pos); return; }
        // cataclysm
        this.explode(pos, 24, 48, pal, 'explosion', { fractureMax: 60 });
        this.bigImpact(pos, pal, 0.18);
        g.vfx.emit({ pos, sprite: SPRITE.FLARE, color: [1, 0.95, 0.8], size: 60, size1: 140, life: 0.6, add: 1 });
        g.vfx.ring(pos.clone().addScaledVector(upAt(pos), 0.6), upAt(pos), { color: [1, 0.7, 0.3], radius: 90, life: 1.2, width: 0.05, add: 1 });
        g.audio.play('explosion', { pos, volume: 1, rate: 0.5, ref: 60, verb: 1 });
        g.audio.play('blackhole_collapse', { pos, volume: 0.8, rate: 1.4, ref: 60, delay: 0.1 });
        g.fx.shake(1.2); g.fx.flash([1, 0.9, 0.7], 0.8);
      },
      emit: (p) => {
        for (let i = 0; i < 3; i++) g.vfx.emit({ pos: p.pos.clone().add(V(rnd(-1.5, 1.5), rnd(-1.5, 1.5), rnd(-1.5, 1.5))), sprite: SPRITE.FLAME, color: [1, 0.98, 0.85], color1: [1, 0.45, 0.08], size: 4.5, size1: 0.8, life: 0.5, add: 1 });
        g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.FLARE, color: [1, 0.95, 0.8], size: 9, size1: 7, life: 0.08, add: 1 });
        if (Math.random() < 0.5) g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.SPARK, color: [1, 1, 0.9], color1: [1, 0.5, 0.1], size: 0.5, size1: 0.1, life: 0.7, add: 1, vel: V(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8)), stretch: 0.2 });
      },
    });
    pr.light.userData.follow = pr.pos;
    g.ui.toast(skyward ? 'Estrela' : 'Cataclismo', [1, 0.75, 0.3], skyward ? 'ela sobe para virar o Sol' : 'segura firme');
  }

  cast_meteor(ctx) {
    const g = this.g, pal = this.pal('meteor');
    const hit = this.aim(ctx.dir, 400, 60);
    const target = hit.point.clone();
    g.hand.gesture('open', 'raise', 0.6, 0.3);
    g.audio.play('charge', { volume: 0.7, rate: 0.6 });
    g.vfx.ring(target.clone().addScaledVector(upAt(target), 0.3), upAt(target), { color: pal.main, radius: 12, life: 1.6, width: 0.12, add: pal.add });
    for (let i = 0; i < 7; i++) {
      this.after(0.15 + i * 0.22, () => {
        const off = tangent(target, 11);
        const end = target.clone().add(off);
        const start = end.clone().addScaledVector(upAt(end), 90).add(tangent(end, 25));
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
    const k = sizeK(ctx.size ?? 0.3);
    const from = g.hand.tipWorld();
    const target = this.aim(ctx.dir, 300, 150).point;
    const dir = target.clone().sub(from).normalize();
    g.hand.gesture('point', 'cast', 0.3, 1.2);
    g.audio.play('ice_cast', { volume: Math.min(1, 0.75 + k * 0.15), rate: 1.1 / Math.sqrt(k) });
    if (k > 1.5) { g.fx.shake(0.15 * k); g.fx.fov(-3 * k); }
    this.spawnProjectile({
      kind: 'ice', pos: from, vel: dir.clone().multiplyScalar(95), life: 3, pierce: Math.round(2 + k * 4), pal, dir,
      trail: g.vfx.trail({ color: pal.main, core: pal.core, width: 0.35 * k, len: Math.round(16 * Math.sqrt(k)), add: pal.add }),
      onPierce: (hit, pr) => {
        const w = g.world;
        if (hit.piece) {
          const kids = hit.piece.volume > 0.08 ? w.fracture(hit.piece, hit.point, Math.min(10, 3 + Math.floor(Math.cbrt(hit.piece.volume) * 2 * Math.sqrt(k))), w.time) : [hit.piece];
          for (const kk of kids) w.kick(kk, pr.dir.clone().multiplyScalar(rnd(8, 18) * Math.sqrt(k)).add(V(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3))), V(rnd(-4, 4), rnd(-4, 4), rnd(-4, 4)));
          // a big lance shatters a cone of pieces around its path
          if (k > 1.4) for (const q of w.piecesInSphere(hit.point, 1.2 * k)) if (q !== hit.piece && !q.dead) w.kick(q, pr.dir.clone().multiplyScalar(rnd(4, 10)), V(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)));
        }
        g.audio.play('ice_shatter', { pos: hit.point, volume: 0.8, rate: 1.1 / Math.sqrt(k), cat: 'ice', max: 4 });
        g.vfx.burst(hit.point, Math.round(16 * k), { sprite: SPRITE.SHARD, color: pal.core, color1: pal.main, size: 0.5 * k, size1: 0.1, speed: 12, life: 0.9, add: pal.add * 0.6, grav: 12, dir: pr.dir, cone: 1.3, spinAmt: 12 });
        g.vfx.emit({ pos: hit.point, sprite: SPRITE.SMOKE, color: pal.main, size: 1.5 * k, size1: 4 * k, life: 1.0, alpha: 0.5, add: 0.3 });
        g.fx.shake(0.15 * k);
      },
      onHit: (pos) => {
        g.vfx.burst(pos, Math.round(24 * k), { sprite: SPRITE.SHARD, color: pal.core, color1: pal.main, size: 0.6 * k, size1: 0.1, speed: 10 * Math.sqrt(k), life: 1.0, add: pal.add * 0.6, grav: 12, up: 0.5, spinAmt: 12 });
        g.audio.play('ice_shatter', { pos, volume: 0.9, rate: 1 / Math.sqrt(k) });
        this.explode(pos, 3.5 * k, 8 * Math.sqrt(k), pal, null, { fractureMax: Math.round(3 * k), noFire: true });
        if (k > 1.6) {
          this.bigImpact(pos, pal, 0.09);
          g.vfx.ring(pos.clone().addScaledVector(upAt(pos), 0.3), upAt(pos), { color: pal.core, radius: 5 * k, life: 0.7, width: 0.12, add: pal.add });
        }
      },
      emit: (p) => {
        g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.SHARD, color: pal.core, size: 0.9 * k, life: 0.06, add: pal.add, vel: p.vel.clone().multiplyScalar(0.02), stretch: 1.5 });
        if (Math.random() < 0.7) g.vfx.emit({ pos: p.pos.clone(), sprite: SPRITE.STAR, color: pal.core, color1: pal.main, size: 0.3 * k, size1: 0, life: 0.5, add: pal.add, vel: V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)) });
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
        dir.addScaledVector(upAt(pos), 0.45);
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
    g.vfx.ring(pos.clone().addScaledVector(upAt(pos), 0.4), upAt(pos), { color: pal.main, radius: R * 2.2, life: 0.55, width: 0.15, add: pal.add });
  }

  // ------------------------------------------------------------ LIGHTNING
  cast_lightning(ctx) {
    const g = this.g, w = g.world, pal = this.pal('lightning');
    const hit = this.aim(ctx.dir, 400, 70);
    const tgt = hit.point.clone();
    const sky = tgt.clone().addScaledVector(upAt(tgt), 80).add(tangent(tgt, 8));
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
        for (const k of kids) w.kick(k, w.pos(k).sub(tgt).normalize().multiplyScalar(6).addScaledVector(upAt(q), 6), V(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)));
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
      pos, r, R: r * 7.5, life: 0, max: 5.5, pal, captured: new Set(), crushT: 0, up: upAt(pos),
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
      const swirl = V().crossVectors(to, h.up).normalize();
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
      const tang = V().crossVectors(dir, h.up).normalize().multiplyScalar(rnd(6, 14));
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
      dir.addScaledVector(h.up, 0.35);
      w.kick(p, dir.multiplyScalar(Math.min(40, 260 / (d + 4)) * rnd(0.6, 1.1)), V(rnd(-5, 5), rnd(-5, 5), rnd(-5, 5)));
    }
    g.vfx.removeHole(h.vis);
    g.audio.play('blackhole_collapse', { pos: h.pos, volume: 1, ref: 30, verb: 0.8 });
    g.vfx.emit({ pos: h.pos, sprite: SPRITE.FLARE, color: h.pal.core, size: h.r * 4, size1: h.r * 16, life: 0.35, add: 1 });
    g.vfx.ring(h.pos, g.camera.position.clone().sub(h.pos).normalize(), { color: h.pal.main, radius: h.R * 1.4, life: 0.7, width: 0.1, add: h.pal.add });
    g.vfx.ring(h.pos, h.up, { color: h.pal.core, radius: h.R * 2.0, life: 0.9, width: 0.06, add: 1 });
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
    const mUp = upAt(hit.point);
    const pos = hit.point.clone().addScaledVector(mUp, s * tall * 0.5 + 16);
    const faces = box(-s / 2, -s * tall / 2, -s / 2, s / 2, s * tall / 2, s / 2, MAT.MONOLITH);
    const B = { id: -1, kind: 'monolith', active: true, pieces: new Set(), seed: Math.random(), sound: 'stone' };
    const q = PLANET.alignUp(new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.15, 0.15), rnd(0, 6.28), rnd(-0.15, 0.15))), mUp);
    w.addPiece({ faces, pos, quat: q, building: B, dynamic: true, home: null, vel: { x: -mUp.x * 14, y: -mUp.y * 14, z: -mUp.z * 14 } });
    g.hand.gesture('open', 'raise', 0.5, 0.2);
    g.audio.play('conjure', { pos: hit.point, volume: 1, ref: 25 });
    g.vfx.ring(hit.point.clone().addScaledVector(mUp, 0.3), mUp, { color: pal.main, radius: s * 1.6, life: 1.3, width: 0.25, add: pal.add });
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
    for (const b of g.planets?.list || []) b.alive = true;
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
      w.kick(p, v.clone().add(dir).normalize().multiplyScalar(28 * f + 3).addScaledVector(g.player.up, 6 * f), V(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)).multiplyScalar(f));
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
    const sUp = g.player.up.clone();
    const R = 24;
    for (const p of w.piecesInSphere(feet, R)) {
      const pp = w.pos(p);
      const v = pp.clone().sub(feet); v.addScaledVector(sUp, -v.dot(sUp));
      const d = v.length() + 0.1;
      const f = Math.max(0, 1 - d / R);
      v.normalize();
      w.kick(p, v.multiplyScalar(10 * f).addScaledVector(sUp, 13 * f + 2), V(rnd(-4, 4), rnd(-4, 4), rnd(-4, 4)).multiplyScalar(f));
    }
    g.hand.gesture('fist', 'push', 0.5, 1.2);
    g.audio.play('slam', { volume: 1, verb: 0.6 });
    g.fx.shake(1); g.fx.chroma(1);
    g.vfx.ring(feet.clone().addScaledVector(sUp, 0.2), sUp, { color: pal.main, radius: R * 1.1, life: 0.8, width: 0.2, add: pal.add });
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const { fwd, right } = g.player.basis();
      const d = fwd.multiplyScalar(Math.cos(a)).addScaledVector(right, Math.sin(a));
      g.vfx.emit({ pos: feet.clone().addScaledVector(d, 1.5).addScaledVector(sUp, 0.3), vel: d.multiplyScalar(rnd(14, 22)).addScaledVector(sUp, rnd(0, 2)), sprite: SPRITE.HATCHPUFF, color: pal.dark, size: 0.8, size1: 3.2, life: 1.3, alpha: 0.6, add: 0, drag: 2.2 });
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
      const vel = to.normalize().multiplyScalar(Math.min(26, dist * 1.4)).addScaledVector(g.player.up, 3);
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
    g.vfx.burst(from.clone().addScaledVector(g.player.up, 1), 30, { sprite: SPRITE.INK, color: pal.dark, size: 0.6, size1: 0.1, speed: 6, life: 0.9, add: 0, grav: 4 });
    g.vfx.burst(from.clone().addScaledVector(g.player.up, 1), 20, { sprite: SPRITE.SPARK, color: pal.core, color1: pal.main, size: 0.3, size1: 0.05, speed: 10, life: 0.6, add: pal.add, stretch: 0.3 });
    g.player.teleport(dest);
    g.hand.gesture('two', 'cast', 0.35, 0.6);
    g.audio.play('teleport', { volume: 1, bus: 'ui' });
    g.fx.fov(18); g.fx.chroma(2); g.fx.flash(pal.main, 0.2);
    this.after(0.02, () => g.vfx.burst(g.player.feet().addScaledVector(g.player.up, 1), 30, { sprite: SPRITE.INK, color: pal.dark, size: 0.5, size1: 0.1, speed: 7, life: 0.8, add: 0, grav: 4 }));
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
      if (p.gravity) p.vel.addScaledVector(upAt(p.pos), -p.gravity * dtW);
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
