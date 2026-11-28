// Web Audio playback of the designed CC0 samples in /sfx:
// master compressor, a reverb send, a world bus that gets muffled in grimoire
// mode, HRTF positional voices and per-category voice limits.
import * as THREE from 'three';

const FILES = [
  'cut_slash', 'cut_tear', 'float_drone', 'impact_frame', 'fire_cast', 'explosion', 'explosion_small', 'ice_cast',
  'ice_shatter', 'lightning', 'zap', 'blackhole_open', 'blackhole_loop', 'blackhole_collapse', 'repulse', 'slam',
  'timestop', 'tick_loop', 'timeresume', 'rewind', 'teleport', 'conjure', 'ink_draw', 'ink_tick', 'ink_splash',
  'fizzle', 'recognize', 'grimoire_in', 'grimoire_out', 'page', 'whoosh', 'charge',
  'hit_stone_0', 'hit_stone_1', 'hit_stone_2', 'hit_stone_3', 'hit_stone_4',
  'hit_heavy_0', 'hit_heavy_1', 'hit_heavy_2', 'hit_heavy_3', 'hit_wood_0', 'hit_wood_1',
  'crumble_0', 'crumble_1', 'crumble_2', 'collapse', 'amb_wind',
  'dash', 'haste_in', 'haste_loop', 'haste_out', 'pierce', 'scale_grow', 'scale_shrink', 'sun_ignite', 'planet_crack', 'gasp', 'space_amb',
];

export class Audio {
  constructor(base = './sfx/') {
    this.base = base;
    this.ctx = null;
    this.buffers = {};
    this.ready = false;
    this.voices = new Map(); // category -> count
    this.volume = 0.8;
  }

  async init() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.volume;
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.knee.value = 8; this.comp.ratio.value = 5;
    this.comp.attack.value = 0.004; this.comp.release.value = 0.22;
    this.master.connect(this.comp).connect(c.destination);
    // world bus (muffled by the grimoire)
    this.world = c.createGain();
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000; this.lp.Q.value = 0.5;
    this.world.connect(this.lp).connect(this.master);
    this.ui = c.createGain(); this.ui.connect(this.master);
    // reverb send (stone city): impulse response built once from decaying noise
    this.verb = c.createConvolver();
    this.verb.buffer = this.makeIR(2.8, 2.2);
    this.verbSend = c.createGain(); this.verbSend.gain.value = 0.28;
    this.verbSend.connect(this.verb).connect(this.lp);
    await Promise.all(FILES.map((f) => this.load(f)));
    this.ready = true;
  }

  makeIR(dur, decay) {
    const c = this.ctx, n = Math.floor(c.sampleRate * dur);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) {
        const t = i / n;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < 400 ? i / 400 : 1);
      }
    }
    return b;
  }

  async load(name) {
    try {
      const r = await fetch(this.base + name + '.mp3');
      const ab = await r.arrayBuffer();
      this.buffers[name] = await this.ctx.decodeAudioData(ab);
    } catch (e) { console.warn('audio load failed', name, e); }
  }

  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  setMuffle(amount) {
    if (!this.ctx) return;
    const f = 20000 * Math.pow(600 / 20000, amount);
    this.lp.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.06);
  }

  updateListener(camera) {
    if (!this.ctx) return;
    const L = this.ctx.listener;
    const p = camera.getWorldPosition(new THREE.Vector3());
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    const u = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    const t = this.ctx.currentTime;
    if (L.positionX) {
      L.positionX.setValueAtTime(p.x, t); L.positionY.setValueAtTime(p.y, t); L.positionZ.setValueAtTime(p.z, t);
      L.forwardX.setValueAtTime(f.x, t); L.forwardY.setValueAtTime(f.y, t); L.forwardZ.setValueAtTime(f.z, t);
      L.upX.setValueAtTime(u.x, t); L.upY.setValueAtTime(u.y, t); L.upZ.setValueAtTime(u.z, t);
    } else {
      L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
    }
  }

  // play(name, { pos, volume, rate, vary, delay, loop, bus: 'world'|'ui', verb, cat, max, ref })
  play(name, o = {}) {
    if (!this.ready || !this.buffers[name]) return null;
    const c = this.ctx;
    const cat = o.cat;
    if (cat) {
      const n = this.voices.get(cat) || 0;
      if (n >= (o.max ?? 6)) return null;
      this.voices.set(cat, n + 1);
    }
    const src = c.createBufferSource();
    src.buffer = this.buffers[name];
    src.loop = !!o.loop;
    const vary = o.vary ?? 0.06;
    src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * vary);
    const g = c.createGain();
    g.gain.value = o.volume ?? 1;
    let out = g;
    src.connect(g);
    if (o.pos) {
      const pn = c.createPanner();
      pn.panningModel = 'HRTF';
      pn.distanceModel = 'inverse';
      pn.refDistance = o.ref ?? 10;
      pn.rolloffFactor = o.rolloff ?? 1.1;
      pn.maxDistance = 2000;
      if (pn.positionX) { pn.positionX.value = o.pos.x; pn.positionY.value = o.pos.y; pn.positionZ.value = o.pos.z; }
      else pn.setPosition(o.pos.x, o.pos.y, o.pos.z);
      g.connect(pn);
      out = pn;
    }
    const bus = o.bus === 'ui' ? this.ui : this.world;
    out.connect(bus);
    const vs = o.verb ?? 0.6;
    if (vs > 0) { const s = c.createGain(); s.gain.value = vs; out.connect(s); s.connect(this.verbSend); }
    const when = c.currentTime + (o.delay || 0);
    src.start(when, o.offset || 0);
    const h = {
      src, gain: g, panner: out !== g ? out : null,
      stop: (fade = 0.15) => {
        const t = c.currentTime;
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.linearRampToValueAtTime(0, t + fade);
        try { src.stop(t + fade + 0.02); } catch (e) { /* already stopped */ }
      },
      setVolume: (v, tc = 0.05) => g.gain.setTargetAtTime(v, c.currentTime, tc),
      setRate: (r) => src.playbackRate.setTargetAtTime(r, c.currentTime, 0.05),
      setPos: (p) => { if (h.panner?.positionX) { h.panner.positionX.value = p.x; h.panner.positionY.value = p.y; h.panner.positionZ.value = p.z; } },
    };
    src.onended = () => { if (cat) this.voices.set(cat, Math.max(0, (this.voices.get(cat) || 1) - 1)); };
    return h;
  }

  pick(prefix, n) { return `${prefix}_${Math.floor(Math.random() * n)}`; }

  impact(kind, strength, pos, mass) {
    const big = mass > 2500 || strength > 12;
    let name;
    if (kind === 'wood') name = big ? this.pick('hit_heavy', 4) : this.pick('hit_wood', 2);
    else if (kind === 'foliage') name = this.pick('hit_wood', 2);
    else if (kind === 'npc') { // soft, cloth-and-bones thud
      this.play(this.pick('hit_wood', 2), { pos, volume: Math.min(0.6, 0.1 + strength / 22), rate: 0.62, vary: 0.15, cat: 'impact', max: 6, ref: 5 });
      return;
    }
    else name = big ? this.pick('hit_heavy', 4) : Math.random() < 0.3 ? this.pick('crumble', 3) : this.pick('hit_stone', 5);
    const vol = Math.min(1, 0.15 + strength / 18) * Math.min(1, 0.35 + Math.cbrt(mass) / 14);
    this.play(name, { pos, volume: vol, rate: big ? 0.8 : 1.05, vary: 0.12, cat: 'impact', max: 10, ref: 7 });
  }
}
