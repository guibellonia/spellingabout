// DOM user interface: title, HUD, hotbar, gesture wheel, toasts, clock, menus.
import { SPELLS, GESTURES, HOTBAR, HOTKEYS } from './spells.js';
import { MAP_SKINS, HAND_SKINS, SPELL_SKINS } from './skins.js';

const $ = (s) => document.querySelector(s);

function spiralPath() {
  let d = '';
  for (let i = 0; i <= 120; i++) {
    const a = i * 0.16, r = 4 + i * 0.32;
    d += `${i ? 'L' : 'M'}${(50 + Math.cos(a) * r).toFixed(1)} ${(50 + Math.sin(a) * r).toFixed(1)} `;
  }
  return d;
}

export const GLYPHS = {
  line: '<path d="M14 82 L86 18"/>',
  tri_up: '<path d="M50 14 L88 82 L12 82 Z"/>',
  tri_down: '<path d="M12 18 L88 18 L50 86 Z"/>',
  circle: '<circle cx="50" cy="50" r="34"/>',
  zigzag: '<path d="M28 8 L72 36 L30 60 L74 92"/>',
  square: '<path d="M18 18 H82 V82 H18 Z"/>',
  spiral: `<path d="${spiralPath()}"/>`,
  arc: '<path d="M68 12 A42 42 0 0 0 68 88"/>',
  vee: '<path d="M14 16 L50 84 L86 16"/>',
  caret: '<path d="M14 84 L50 16 L86 84"/>',
  short_line: '<path d="M36 62 L64 38"/><path d="M20 80 L28 73 M72 27 L80 20" stroke-dasharray="2 6"/>',
  dot: '<circle cx="50" cy="50" r="7" fill="currentColor"/><circle cx="50" cy="50" r="26" stroke-dasharray="4 7"/>',
  scurve: '<path d="M72 14 Q22 20 34 48 Q46 76 26 88"/><path d="M80 30 L90 30 M82 44 L94 44" stroke-dasharray="3 5"/>',
  grow: '<path d="M30 70 H50 V50 M50 70 L22 42 M64 36 H84 V16 M84 36 L58 10" /><rect x="12" y="56" width="26" height="30"/>',
  run: '<path d="M54 18 a7 7 0 1 0 0.1 0 M48 30 L40 56 L56 66 L52 90 M40 56 L24 74 M46 38 L64 48 L76 40 M46 38 L28 44"/><path d="M8 50 H20 M4 62 H16 M10 74 H22" stroke-dasharray="3 4"/>',
  // gestures
  open: '<path d="M30 88 Q50 96 70 88 M30 88 L20 38 M40 86 L37 18 M50 86 L52 12 M60 86 L65 18 M70 88 L84 46"/>',
  point: '<path d="M44 90 L44 52 L50 10 M44 52 Q66 44 68 62 Q68 80 54 90"/>',
  snap: '<path d="M40 90 Q30 60 44 46 Q56 38 60 52 M60 52 L70 30 M76 20 L82 12 M82 30 L92 28 M70 14 L68 6"/>',
  two: '<path d="M40 90 L38 50 L30 12 M38 50 L52 10 M38 50 Q62 46 64 64 Q64 82 52 90"/>',
  fist: '<path d="M26 40 Q26 26 40 28 L70 28 Q80 30 78 44 L78 70 Q76 86 60 86 L40 86 Q26 84 26 70 Z M40 28 L40 46 M52 28 L52 46 M64 28 L64 46"/>',
  raise: '<path d="M50 92 L50 40 M30 56 L50 14 L70 56 M24 90 Q50 76 76 90"/>',
  claw: '<path d="M24 86 Q22 50 36 40 M36 40 Q40 22 28 16 M50 86 Q50 40 56 30 Q60 18 48 12 M74 86 Q78 50 70 40 Q66 26 78 18"/>',
  pinch: '<path d="M30 90 Q24 60 40 48 Q54 38 66 46 Q78 56 70 70 Q62 80 50 72 M62 30 A16 16 0 1 1 78 46"/>',
};

const SPELL_GLYPH = { slam: 'fist', pull: 'claw', rewind: 'pinch', scale: 'grow' };
export const glyphFor = (id) => GLYPHS[SPELLS[id]?.shape] || GLYPHS[SPELL_GLYPH[id]] || GLYPHS.circle;
const svg = (inner, cls = 'glyph') => `<svg class="${cls}" viewBox="0 0 100 100">${inner}</svg>`;
const rgb = (c) => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;

export class UI {
  constructor(game) {
    this.g = game;
    this.toastTimer = 0;
    this.wheelPos = [];
    this.buildHotbar();
    this.buildWheel();
    this.buildBook();
    this.buildSkins();
    this.bindMenu();
    this.buildClock();
    window.addEventListener('resize', () => this.layoutWheel());
  }

  // ---------------------------------------------------------- HUD
  buildHotbar() {
    const hb = $('#hotbar');
    hb.innerHTML = HOTBAR.map((id, i) => `<div class="slot" data-id="${id}" title="${SPELLS[id].name}"><span class="k">${HOTKEYS[i]}</span>${svg(glyphFor(id))}</div>`).join('');
  }

  setActiveSpell(id) {
    document.querySelectorAll('.slot').forEach((s) => s.classList.toggle('on', s.dataset.id === id));
  }

  setMode(text) { $('#mode').textContent = text; }
  setStats(text) { $('#stats').textContent = text; }

  toast(name, color, sub = '') {
    const t = $('#toast');
    t.querySelector('.t-name').textContent = name;
    t.querySelector('.t-name').style.color = color ? rgb(color.map((c) => c * 0.75)) : '';
    t.querySelector('.t-sub').textContent = sub;
    t.classList.remove('show');
    void t.offsetWidth;
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), 1100);
  }

  toastCount(n) {
    if (n > 0) $('#toast .t-sub').textContent = `${n} ${n === 1 ? 'peça cortada' : 'peças cortadas'}`;
  }

  buildClock() {
    const g = $('#ticks');
    let s = '';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2, r0 = i % 5 === 0 ? 68 : 74;
      s += `<line x1="${Math.sin(a) * r0}" y1="${-Math.cos(a) * r0}" x2="${Math.sin(a) * 80}" y2="${-Math.cos(a) * 80}" stroke-width="${i % 5 === 0 ? 3 : 1}"/>`;
    }
    g.innerHTML = s;
  }

  aimHint(name, label, count, adjustable) {
    const el = $('#aimhint');
    if (!name) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.innerHTML = `<b>${name}</b>${label ? ` · ${label}` : ''} · ${count} ${count === 1 ? 'alvo' : 'alvos'}<br><span>${adjustable ? 'Q/E ou roda: ajustar · ' : ''}solte para lançar · botão direito cancela</span>`;
  }

  clock(on) { $('#clock').classList.toggle('hidden', !on); }
  clockProgress(k) {
    const a = k * 360;
    $('#hand-m').setAttribute('transform', `rotate(${a})`);
    $('#hand-h').setAttribute('transform', `rotate(${a / 12})`);
  }

  // ---------------------------------------------------------- wheel
  buildWheel() {
    $('#wheel-items').innerHTML = GESTURES.map((G, i) =>
      `<div class="gitem" data-i="${i}">${svg(GLYPHS[G.pose === 'open' && G.place === 'raise' ? 'raise' : G.pose])}<div class="lb">${G.label}</div><div class="sp">${SPELLS[G.spell].name}</div></div>`).join('');
    const shapes = ['line', 'short_line', 'tri_up', 'tri_down', 'circle', 'zigzag', 'dot', 'square', 'spiral', 'scurve', 'arc', 'vee', 'caret'];
    const map = { line: 'cut', short_line: 'slice', tri_up: 'fireball', tri_down: 'ice', circle: 'blackhole', zigzag: 'lightning', dot: 'pierce', square: 'monolith', spiral: 'timestop', scurve: 'haste', arc: 'repulse', vee: 'meteor', caret: 'blink' };
    $('#shapes').innerHTML = shapes.map((s) => `<div class="s">${svg(GLYPHS[s])}<span>${SPELLS[map[s]].name}</span></div>`).join('');
    this.layoutWheel();
  }

  layoutWheel() {
    const W = window.innerWidth, H = window.innerHeight;
    const R = Math.min(W, H) * 0.36;
    this.wheelPos = GESTURES.map((_, i) => {
      const a = -Math.PI / 2 + (i / GESTURES.length) * Math.PI * 2;
      return { x: W / 2 + Math.cos(a) * R, y: H / 2 + Math.sin(a) * R };
    });
    document.querySelectorAll('.gitem').forEach((el, i) => { el.style.left = this.wheelPos[i].x + 'px'; el.style.top = this.wheelPos[i].y + 'px'; });
  }

  showWheel(on) {
    $('#wheel').classList.toggle('hidden', !on);
    $('#nib').classList.toggle('hidden', !on);
    $('#crosshair').style.opacity = on ? 0 : 1;
    if (on) this.layoutWheel();
  }

  wheelHit(x, y) {
    for (let i = 0; i < this.wheelPos.length; i++) if (Math.hypot(x - this.wheelPos[i].x, y - this.wheelPos[i].y) < 50) return i;
    return -1;
  }

  setCursor(x, y, hover) {
    const n = $('#nib');
    n.style.left = x + 'px'; n.style.top = y + 'px';
    document.querySelectorAll('.gitem').forEach((el, i) => el.classList.toggle('on', i === hover));
  }

  // ---------------------------------------------------------- menus
  buildBook() {
    const order = ['cut', 'fireball', 'ice', 'blackhole', 'lightning', 'monolith', 'timestop', 'repulse', 'meteor', 'blink', 'slam', 'pull', 'rewind'];
    $('#book').innerHTML = order.map((id) => {
      const k = HOTBAR.indexOf(id);
      return `<div class="spell">${svg(glyphFor(id))}<div><div class="nm">${SPELLS[id].name}</div><div class="ds">${SPELLS[id].desc}</div>${k >= 0 ? `<div class="k">Tecla ${(k + 1) % 10}</div>` : id === 'rewind' ? '<div class="k">Tecla R</div>' : ''}</div></div>`;
    }).join('');
  }

  buildSkins() {
    const make = (sel, skins, current, apply) => {
      const el = $(sel);
      el.innerHTML = Object.entries(skins).map(([k, s]) =>
        `<button class="card${k === current ? ' on' : ''}" data-k="${k}"><div class="sw">${(s.swatch || []).map((c) => `<span style="background:${c}"></span>`).join('')}</div><div class="nm">${s.name}</div><div class="ds">${s.desc}</div></button>`).join('');
      el.querySelectorAll('.card').forEach((c) => c.addEventListener('click', () => {
        el.querySelectorAll('.card').forEach((x) => x.classList.remove('on'));
        c.classList.add('on');
        apply(c.dataset.k);
        this.g.audio.play('page', { bus: 'ui', volume: 0.6 });
      }));
    };
    const st = this.g.settings;
    make('#skins-map', MAP_SKINS, st.mapSkin, (k) => this.g.applyMapSkin(k));
    make('#skins-hand', HAND_SKINS, st.handSkin, (k) => this.g.applyHandSkin(k));
    make('#skins-spell', SPELL_SKINS, st.spellSkin, (k) => this.g.applySpellSkin(k));
  }

  bindMenu() {
    const g = this.g, st = g.settings;
    document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('section[data-panel]').forEach((p) => p.classList.toggle('on', p.dataset.panel === b.dataset.tab));
      g.audio.play('page', { bus: 'ui', volume: 0.5 });
    }));
    $('#resume').addEventListener('click', () => g.resume());
    $('#newworld').addEventListener('click', () => { g.newWorld(); g.resume(); });
    $('#resetworld').addEventListener('click', () => { g.newWorld(g.seed); g.resume(); });
    $('#reseed').addEventListener('click', () => { g.newWorld($('#seed').value || undefined); g.resume(); });
    $('#size').addEventListener('change', (e) => { st.size = e.target.value; g.saveSettings(); });
    const bindRange = (id, key, fn) => {
      const el = $(id); el.value = st[key];
      el.addEventListener('input', () => { st[key] = parseFloat(el.value); fn?.(st[key]); g.saveSettings(); });
    };
    const bindCheck = (id, key, fn) => {
      const el = $(id); el.checked = !!st[key];
      el.addEventListener('change', () => { st[key] = el.checked; fn?.(st[key]); g.saveSettings(); });
    };
    bindRange('#sens', 'sens');
    bindRange('#dsens', 'drawSens');
    bindRange('#vol', 'volume', (v) => g.audio.setVolume(v));
    bindRange('#fov', 'fov', () => g.onResize());
    bindRange('#quality', 'quality', () => g.onResize());
    bindCheck('#shadows', 'shadows', (v) => g.setShadows(v));
    bindCheck('#invert', 'invertY');
    bindCheck('#slowmo', 'slowmo');
    bindRange('#barrel', 'barrel', (v) => { g.post.u.uBarrel.value = v; });
    bindCheck('#scribble', 'scribble', (v) => { g.post.u.uScribble.value = v ? 1 : 0; });
    $('#size').value = st.size;
    fetch('./sfx/credits.json').then((r) => r.json()).then((list) => {
      $('#credits-list').innerHTML = list.map((c) => `<div>“${c.title}” — <a href="${c.page}" target="_blank" rel="noopener">${c.author}</a> (CC0)</div>`).join('');
    }).catch(() => {});
  }

  showMenu(on) {
    $('#menu').classList.toggle('hidden', !on);
    if (on) { $('#seed').value = this.g.seed; $('#worldinfo').textContent = this.g.worldInfo(); }
  }

  showTitle(on) { $('#title').classList.toggle('hidden', !on); }
  setLoading(text, ready) {
    $('#loading').textContent = text;
    $('#loading').classList.toggle('hidden', !!ready);
    $('#play').classList.toggle('hidden', !ready);
  }
  showHUD(on) { $('#hud').classList.toggle('hidden', !on); }
}
