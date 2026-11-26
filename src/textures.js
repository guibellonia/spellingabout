// Procedural "hand drawn" textures painted on 2D canvases at start-up:
// tonal hatching layers, facades, roof tiles, paper grain, brush and particle atlas.
// Facade textures encode R = ink line, G = tonal darkness (gets hatched), B = glow mask.
import * as THREE from 'three';
import { RNG } from './rng.js';

const rng = new RNG(1337);

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Draw `fn` at all 9 wrap offsets so the result tiles seamlessly.
function wrap(ctx, w, h, fn) {
  for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
    ctx.save(); ctx.translate(ox, oy); fn(ctx); ctx.restore();
  }
}

// A slightly wobbly, tapered ink stroke.
function stroke(ctx, x0, y0, x1, y1, w, alpha = 1, wob = 0.08) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L;
  const steps = Math.max(3, Math.floor(L / 6));
  const bend = (rng.next() - 0.5) * L * wob;
  ctx.lineCap = 'round';
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, t1 = (i + 1) / steps;
    const b0 = Math.sin(t0 * Math.PI) * bend, b1 = Math.sin(t1 * Math.PI) * bend;
    const taper = Math.min(1, Math.sin(((t0 + t1) / 2) * Math.PI) * 1.6 + 0.25);
    ctx.globalAlpha = alpha;
    ctx.lineWidth = w * taper;
    ctx.beginPath();
    ctx.moveTo(x0 + dx * t0 + nx * b0, y0 + dy * t0 + ny * b0);
    ctx.lineTo(x0 + dx * t1 + nx * b1, y0 + dy * t1 + ny * b1);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function toTexture(c, { repeat = true, srgb = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Build an RGB texture from three greyscale channel painters.
function channels(w, h, painters) {
  const out = canvas(w, h);
  const octx = out.getContext('2d');
  const img = octx.createImageData(w, h);
  painters.forEach((paint, ch) => {
    if (!paint) return;
    const c = canvas(w, h), ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff';
    paint(ctx, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    for (let i = 0; i < w * h; i++) img.data[i * 4 + ch] = d[i * 4];
  });
  for (let i = 0; i < w * h; i++) img.data[i * 4 + 3] = 255;
  octx.putImageData(img, 0, 0);
  return out;
}

// ---------------------------------------------------------------- hatching (tonal art maps)
function hatchLayer(ctx, w, h, count, angle, len, width, jitter = 0.15) {
  for (let i = 0; i < count; i++) {
    const x = rng.next() * w, y = rng.next() * h;
    const a = angle + (rng.next() - 0.5) * jitter;
    const L = len * (0.6 + rng.next() * 0.8);
    const x1 = x + Math.cos(a) * L, y1 = y + Math.sin(a) * L;
    const wd = width * (0.7 + rng.next() * 0.6), al = 0.75 + rng.next() * 0.25;
    wrap(ctx, w, h, (c) => stroke(c, x, y, x1, y1, wd, al));
  }
}

export function makeHatch() {
  const S = 512;
  const d45 = -Math.PI / 4, d135 = Math.PI / 4;
  const A = channels(S, S, [
    (c) => hatchLayer(c, S, S, 70, d45, 150, 2.2),
    (c) => hatchLayer(c, S, S, 110, d45 + 0.08, 140, 2.0),
    (c) => hatchLayer(c, S, S, 110, d135, 140, 2.0),
  ]);
  const B = channels(S, S, [
    (c) => { hatchLayer(c, S, S, 140, d135 - 0.1, 120, 2.0); hatchLayer(c, S, S, 60, d45, 120, 2.0); },
    (c) => hatchLayer(c, S, S, 220, 0.05, 110, 2.1, 0.25),
    (c) => { hatchLayer(c, S, S, 260, Math.PI / 2 - 0.15, 90, 2.3, 0.3); scribbles(c, S, S, 50); },
  ]);
  return { A: toTexture(A), B: toTexture(B) };
}

function scribbles(ctx, w, h, n) {
  for (let i = 0; i < n; i++) {
    const x = rng.next() * w, y = rng.next() * h, r = 6 + rng.next() * 14;
    wrap(ctx, w, h, (c) => {
      c.lineWidth = 1.6; c.globalAlpha = 0.8; c.beginPath();
      for (let k = 0; k < 18; k++) {
        const a = k * 0.9, rr = r * (0.6 + 0.4 * Math.sin(k * 1.7));
        const px = x + Math.cos(a) * rr + k * 1.2, py = y + Math.sin(a) * rr * 0.6;
        if (k === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.stroke(); c.globalAlpha = 1;
    });
  }
}

// ---------------------------------------------------------------- facades
// 2 bays side-by-side (variants), each bay = 2.4m x 3m, painted at 256 px / metre-ish.
const BAY_W = 512, BAY_H = 640;

function frameRect(c, x, y, w, h, lw) {
  stroke(c, x, y, x + w, y, lw, 1, 0.02); stroke(c, x + w, y, x + w, y + h, lw, 1, 0.02);
  stroke(c, x + w, y + h, x, y + h, lw, 1, 0.02); stroke(c, x, y + h, x, y, lw, 1, 0.02);
}

function windowLines(c, x, y, w, h, panes = 2, arched = false) {
  frameRect(c, x, y, w, h, 5);
  frameRect(c, x - 8, y - 8, w + 16, h + 16, 2.5);
  // mullions / leaded panes
  stroke(c, x + w / 2, y, x + w / 2, y + h, 4, 1, 0.01);
  for (let k = 1; k < panes + 1; k++) stroke(c, x, y + (h * k) / (panes + 1), x + w, y + (h * k) / (panes + 1), 2.5, 1, 0.01);
  // sill
  stroke(c, x - 14, y + h + 14, x + w + 14, y + h + 14, 6, 1, 0.01);
  if (arched) {
    c.lineWidth = 5; c.beginPath(); c.arc(x + w / 2, y, w / 2, Math.PI, 0); c.stroke();
  }
  // shutter hatch lines on the sides
  for (let k = 0; k < 8; k++) {
    stroke(c, x - 40, y + (k * h) / 8, x - 16, y + (k * h) / 8 + 6, 1.8, 0.8);
    stroke(c, x + w + 16, y + (k * h) / 8, x + w + 40, y + (k * h) / 8 + 6, 1.8, 0.8);
  }
  frameRect(c, x - 44, y, 30, h, 2.5); frameRect(c, x + w + 14, y, 30, h, 2.5);
}

function plasterSpecks(c, w, h, n) {
  for (let i = 0; i < n; i++) {
    const x = rng.next() * w, y = rng.next() * h, l = 3 + rng.next() * 10, a = rng.next() * Math.PI;
    stroke(c, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 1.2, 0.5);
  }
}

function timberBay(c, ox, variant, withWindow = true) {
  const W = BAY_W, H = BAY_H, bw = 26;
  // posts, sill, head beams
  for (const [x0, y0, x1, y1] of [[ox + 6, 0, ox + 6, H], [ox + W - 6, 0, ox + W - 6, H], [ox, 8, ox + W, 8], [ox, H - 10, ox + W, H - 10]]) {
    stroke(c, x0, y0, x1, y1, 3, 1, 0.01);
    stroke(c, x0 + (x0 === x1 ? bw / 2 : 0), y0 + (y0 === y1 ? bw / 2 : 0), x1 + (x0 === x1 ? bw / 2 : 0), y1 + (y0 === y1 ? bw / 2 : 0), 3, 1, 0.01);
  }
  const wx = ox + W * 0.32, wy = H * 0.26, ww = W * 0.36, wh = H * 0.42;
  if (variant === 0) {
    // braces under the window
    stroke(c, ox + 20, H - 20, wx - 10, wy + wh + 10, 4); stroke(c, ox + 40, H - 20, wx + 10, wy + wh + 10, 3);
    stroke(c, ox + W - 20, H - 20, wx + ww + 10, wy + wh + 10, 4); stroke(c, ox + W - 40, H - 20, wx + ww - 10, wy + wh + 10, 3);
  } else {
    // St Andrew's cross panels
    stroke(c, ox + 20, 20, ox + W * 0.28, H - 20, 4); stroke(c, ox + W * 0.28, 20, ox + 20, H - 20, 4);
    stroke(c, ox + W - 20, 20, ox + W * 0.72, H - 20, 4); stroke(c, ox + W * 0.72, 20, ox + W - 20, H - 20, 4);
  }
  if (withWindow) windowLines(c, wx, wy, ww, wh, 2);
  plasterSpecks(c, W, H, 40);
}

export function makeFacades() {
  const W2 = BAY_W * 2, H = BAY_H;
  const timber = channels(W2, H, [
    (c) => { timberBay(c, 0, 0); timberBay(c, BAY_W, 1); },
    (c) => {
      // dark timbers + window glass
      c.globalAlpha = 0.85;
      for (const ox of [0, BAY_W]) {
        c.fillRect(ox, 0, 18, H); c.fillRect(ox + BAY_W - 18, 0, 18, H);
        c.fillRect(ox, 0, BAY_W, 20); c.fillRect(ox, H - 22, BAY_W, 22);
      }
      c.globalAlpha = 0.7;
      for (const ox of [0, BAY_W]) c.fillRect(ox + BAY_W * 0.32, H * 0.26, BAY_W * 0.36, H * 0.42);
      c.globalAlpha = 0.18; c.fillRect(0, 0, W2, H);
    },
    (c) => { for (const ox of [0, BAY_W]) c.fillRect(ox + BAY_W * 0.32 + 6, H * 0.26 + 6, BAY_W * 0.36 - 12, H * 0.42 - 12); },
  ]);

  const stoneBlocks = (c, w, h, rowH = 56) => {
    let y = 0, row = 0;
    while (y < h + 1) {
      stroke(c, 0, y, w, y, 2.2, 0.9, 0.01);
      let x = (row % 2) * 40 - rng.next() * 30;
      while (x < w) {
        const bw = 70 + rng.next() * 60;
        stroke(c, x, y, x + rng.next() * 3, y + rowH, 2, 0.85, 0.02);
        if (rng.chance(0.3)) stroke(c, x + 10, y + rowH * 0.5, x + bw * 0.6, y + rowH * 0.55, 1, 0.4);
        x += bw;
      }
      y += rowH; row++;
    }
  };

  const stone = channels(W2, H, [
    (c) => {
      stoneBlocks(c, W2, H);
      c.save(); c.globalCompositeOperation = 'source-over';
      for (const ox of [0]) {
        // arched narrow window in variant 0 (left), plain wall right
        c.fillStyle = '#000'; c.fillRect(ox + BAY_W * 0.36 - 18, H * 0.22 - 60, BAY_W * 0.28 + 36, H * 0.48 + 90);
        c.strokeStyle = '#fff';
        windowLines(c, ox + BAY_W * 0.36, H * 0.3, BAY_W * 0.28, H * 0.38, 1, true);
      }
      c.restore();
    },
    (c) => {
      c.globalAlpha = 0.25; c.fillRect(0, 0, W2, H); c.globalAlpha = 0.75;
      c.beginPath(); c.rect(BAY_W * 0.36, H * 0.3, BAY_W * 0.28, H * 0.38); c.arc(BAY_W * 0.5, H * 0.3, BAY_W * 0.14, Math.PI, 0); c.fill();
    },
    (c) => { c.fillRect(BAY_W * 0.36 + 6, H * 0.3, BAY_W * 0.28 - 12, H * 0.38 - 6); },
  ]);

  const base = channels(W2, H, [
    (c) => {
      stoneBlocks(c, W2, H, 64);
      c.save(); c.fillStyle = '#000';
      // door (variant 0)
      const dx = BAY_W * 0.27, dw = BAY_W * 0.46, dy = H * 0.3;
      c.fillRect(dx - 20, dy - dw / 2 - 20, dw + 40, H);
      c.restore();
      c.lineWidth = 6; c.beginPath(); c.arc(dx + dw / 2, dy, dw / 2, Math.PI, 0); c.stroke();
      c.lineWidth = 3; c.beginPath(); c.arc(dx + dw / 2, dy, dw / 2 + 16, Math.PI, 0); c.stroke();
      stroke(c, dx, dy, dx, H, 6, 1, 0.01); stroke(c, dx + dw, dy, dx + dw, H, 6, 1, 0.01);
      for (let k = 1; k < 5; k++) stroke(c, dx + (dw * k) / 5, dy - Math.sqrt(Math.max(0, (dw / 2) ** 2 - (dw * k / 5 - dw / 2) ** 2)), dx + (dw * k) / 5, H, 2, 0.8, 0.01);
      c.beginPath(); c.arc(dx + dw * 0.75, H * 0.66, 6, 0, Math.PI * 2); c.fill();
      // shop window (variant 1)
      c.save(); c.fillStyle = '#000'; c.fillRect(BAY_W + BAY_W * 0.18 - 30, H * 0.3 - 30, BAY_W * 0.64 + 60, H * 0.4 + 60); c.restore();
      windowLines(c, BAY_W + BAY_W * 0.18, H * 0.3, BAY_W * 0.64, H * 0.4, 1);
    },
    (c) => {
      c.globalAlpha = 0.3; c.fillRect(0, 0, W2, H); c.globalAlpha = 0.8;
      const dx = BAY_W * 0.27, dw = BAY_W * 0.46, dy = H * 0.3;
      c.beginPath(); c.rect(dx, dy, dw, H - dy); c.arc(dx + dw / 2, dy, dw / 2, Math.PI, 0); c.fill();
      c.fillRect(BAY_W + BAY_W * 0.18, H * 0.3, BAY_W * 0.64, H * 0.4);
    },
    (c) => { c.fillRect(BAY_W + BAY_W * 0.18 + 6, H * 0.3 + 6, BAY_W * 0.64 - 12, H * 0.4 - 12); },
  ]);

  const cathedral = channels(W2, H * 2, [
    (c) => {
      stoneBlocks(c, W2, H * 2, 70);
      for (const ox of [0, BAY_W]) {
        c.save(); c.fillStyle = '#000';
        const x = ox + BAY_W * 0.3, w = BAY_W * 0.4, y = H * 0.45, h = H * 1.2;
        c.beginPath(); c.moveTo(x - 20, y + h + 20); c.lineTo(x - 20, y); c.quadraticCurveTo(x - 20, y - w * 0.9, x + w / 2, y - w * 1.25);
        c.quadraticCurveTo(x + w + 20, y - w * 0.9, x + w + 20, y); c.lineTo(x + w + 20, y + h + 20); c.fill(); c.restore();
        // lancet window
        c.lineWidth = 6; c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y); c.quadraticCurveTo(x, y - w * 0.8, x + w / 2, y - w * 1.1);
        c.quadraticCurveTo(x + w, y - w * 0.8, x + w, y); c.lineTo(x + w, y + h); c.closePath(); c.stroke();
        stroke(c, x + w / 2, y - w, x + w / 2, y + h, 3, 1, 0.01);
        for (let k = 1; k < 7; k++) stroke(c, x, y + (h * k) / 7, x + w, y + (h * k) / 7, 2, 0.8, 0.01);
        c.lineWidth = 3; c.beginPath(); c.arc(x + w / 2, y - w * 0.35, w * 0.18, 0, Math.PI * 2); c.stroke();
        // buttress shading lines
        for (let k = 0; k < 30; k++) stroke(c, ox + 6, k * 42, ox + 30, k * 42 + 30, 2, 0.7);
      }
    },
    (c) => {
      c.globalAlpha = 0.28; c.fillRect(0, 0, W2, H * 2); c.globalAlpha = 0.8;
      for (const ox of [0, BAY_W]) {
        const x = ox + BAY_W * 0.3, w = BAY_W * 0.4, y = H * 0.45, h = H * 1.2;
        c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y); c.quadraticCurveTo(x, y - w * 0.8, x + w / 2, y - w * 1.1);
        c.quadraticCurveTo(x + w, y - w * 0.8, x + w, y); c.lineTo(x + w, y + h); c.fill();
      }
    },
    (c) => {
      for (const ox of [0, BAY_W]) c.fillRect(ox + BAY_W * 0.3 + 8, H * 0.45 - 20, BAY_W * 0.4 - 16, H * 1.2);
    },
  ]);

  const roof = channels(512, 512, [
    (c) => {
      const rows = 10, rh = 512 / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rh;
        stroke(c, 0, y, 512, y + 2, 2.5, 1, 0.01);
        let x = (r % 2) * 18 + rng.next() * 6;
        while (x < 512) {
          // scalloped tile bottoms
          c.lineWidth = 2; c.beginPath(); c.arc(x + 18, y + rh - 4, 18, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
          stroke(c, x, y, x + 1, y + rh * 0.9, 1.4, 0.8, 0.01);
          x += 36;
        }
        for (let k = 0; k < 24; k++) {
          const hx = rng.next() * 512;
          stroke(c, hx, y + rh * 0.55, hx + 10, y + rh * 0.95, 1.2, 0.6);
        }
      }
    },
    (c) => { c.globalAlpha = 0.45; c.fillRect(0, 0, 512, 512); },
    null,
  ]);

  const wood = channels(512, 512, [
    (c) => {
      for (let y = 0; y < 512; y += 64) {
        stroke(c, 0, y, 512, y, 3, 1, 0.01);
        for (let k = 0; k < 7; k++) {
          const yy = y + 8 + rng.next() * 48, x = rng.next() * 512;
          wrap(c, 512, 512, (cc) => stroke(cc, x, yy, x + 120 + rng.next() * 200, yy + (rng.next() - 0.5) * 6, 1.3, 0.7, 0.05));
        }
        const kx = rng.next() * 512;
        c.lineWidth = 1.5; c.beginPath(); c.ellipse(kx, y + 32, 10, 5, 0, 0, Math.PI * 2); c.stroke();
      }
    },
    (c) => { c.globalAlpha = 0.5; c.fillRect(0, 0, 512, 512); },
    null,
  ]);

  const cut = channels(512, 512, [
    (c) => {
      // rubble / fractured interior
      for (let i = 0; i < 90; i++) {
        const x = rng.next() * 512, y = rng.next() * 512, r = 14 + rng.next() * 34;
        wrap(c, 512, 512, (cc) => {
          cc.lineWidth = 2; cc.beginPath();
          const n = 5 + Math.floor(rng.next() * 3);
          for (let k = 0; k <= n; k++) {
            const a = (k / n) * Math.PI * 2, rr = r * (0.7 + rng.next() * 0.4);
            const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.8;
            if (k === 0) cc.moveTo(px, py); else cc.lineTo(px, py);
          }
          cc.stroke();
        });
      }
      for (let i = 0; i < 25; i++) {
        let x = rng.next() * 512, y = rng.next() * 512;
        for (let k = 0; k < 6; k++) {
          const nx = x + (rng.next() - 0.5) * 60, ny = y + (rng.next() - 0.5) * 60;
          stroke(c, x, y, nx, ny, 1.5, 0.9); x = nx; y = ny;
        }
      }
    },
    (c) => { c.globalAlpha = 0.55; c.fillRect(0, 0, 512, 512); },
    null,
  ]);

  const ground = channels(512, 512, [
    (c) => {
      // cobbles
      for (let i = 0; i < 260; i++) {
        const x = rng.next() * 512, y = rng.next() * 512, r = 10 + rng.next() * 9;
        wrap(c, 512, 512, (cc) => {
          cc.lineWidth = 1.8; cc.globalAlpha = 0.85; cc.beginPath();
          cc.ellipse(x, y, r, r * (0.7 + rng.next() * 0.3), rng.next() * 3, 0, Math.PI * 2); cc.stroke();
          cc.globalAlpha = 1;
        });
      }
    },
    (c) => { c.globalAlpha = 0.3; c.fillRect(0, 0, 512, 512); },
    (c) => {
      // grass tufts in the blue channel (used where there is no street)
      for (let i = 0; i < 380; i++) {
        const x = rng.next() * 512, y = rng.next() * 512;
        wrap(c, 512, 512, (cc) => {
          for (let k = 0; k < 3; k++) stroke(cc, x + k * 3, y, x + k * 4 + (rng.next() - 0.5) * 8, y - 8 - rng.next() * 10, 1.4, 0.9, 0.2);
        });
      }
    },
  ]);

  const foliage = channels(512, 512, [
    (c) => {
      for (let i = 0; i < 160; i++) {
        const x = rng.next() * 512, y = rng.next() * 512, r = 8 + rng.next() * 12;
        wrap(c, 512, 512, (cc) => { cc.lineWidth = 1.8; cc.beginPath(); cc.arc(x, y, r, Math.PI * 0.1, Math.PI * (0.9 + rng.next() * 0.6)); cc.stroke(); });
      }
    },
    (c) => { c.globalAlpha = 0.5; c.fillRect(0, 0, 512, 512); },
    null,
  ]);

  const runes = channels(512, 512, [
    (c) => {
      stoneBlocks(c, 512, 512, 128);
    },
    (c) => { c.globalAlpha = 0.6; c.fillRect(0, 0, 512, 512); },
    (c) => {
      c.lineWidth = 5; c.lineCap = 'round';
      for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
        const cx = 64 + gx * 128, cy = 64 + gy * 128;
        c.beginPath();
        for (let k = 0; k < 4; k++) {
          const a = rng.next() * Math.PI * 2, b = rng.next() * Math.PI * 2;
          c.moveTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34); c.lineTo(cx + Math.cos(b) * 34, cy + Math.sin(b) * 34);
        }
        c.stroke();
        c.beginPath(); c.arc(cx, cy, 42, 0, Math.PI * 2); c.stroke();
      }
    },
  ]);

  return {
    timber: toTexture(timber), stone: toTexture(stone), base: toTexture(base), cathedral: toTexture(cathedral),
    roof: toTexture(roof), wood: toTexture(wood), cut: toTexture(cut), ground: toTexture(ground),
    foliage: toTexture(foliage), runes: toTexture(runes),
  };
}

// ---------------------------------------------------------------- paper & screen overlays
export function makePaper() {
  const S = 512;
  const c = canvas(S, S), ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, S, S);
  const img = ctx.getImageData(0, 0, S, S);
  for (let i = 0; i < S * S; i++) {
    const v = 238 + (rng.next() - 0.5) * 22;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = '#000';
  for (let i = 0; i < 900; i++) {
    const x = rng.next() * S, y = rng.next() * S, a = rng.next() * Math.PI, l = 4 + rng.next() * 18;
    wrap(ctx, S, S, (cc) => stroke(cc, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 0.6, 0.12, 0.3));
  }
  ctx.fillStyle = '#000';
  for (let i = 0; i < 30; i++) {
    const x = rng.next() * S, y = rng.next() * S, r = 20 + rng.next() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(60,40,20,0.05)'); g.addColorStop(1, 'rgba(60,40,20,0)');
    wrap(ctx, S, S, (cc) => { cc.fillStyle = g; cc.beginPath(); cc.arc(x, y, r, 0, Math.PI * 2); cc.fill(); });
  }
  return toTexture(c, { aniso: 1 });
}

// Ink splatter around the frame (alpha), like the edges of a sketchbook page.
export function makeSplatter() {
  const W = 1024, H = 576;
  const c = canvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  const blob = (x, y, r) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    const n = Math.floor(rng.next() * 5);
    for (let k = 0; k < n; k++) {
      const a = rng.next() * Math.PI * 2, d = r * (1.2 + rng.next() * 2.5);
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.1 + rng.next() * 0.3), 0, Math.PI * 2); ctx.fill();
    }
  };
  const corners = [[0, 0], [W, 0], [0, H], [W, H]];
  for (let i = 0; i < 160; i++) {
    const cn = corners[i % 4];
    const ang = rng.next() * Math.PI * 2, d = Math.pow(rng.next(), 2.2) * 260;
    const x = cn[0] + Math.cos(ang) * d, y = cn[1] + Math.sin(ang) * d * 0.7;
    const r = Math.max(0.6, (1 - d / 260) * 7 * Math.pow(rng.next(), 2));
    blob(x, y, r);
  }
  return toTexture(c, { repeat: false, aniso: 1 });
}

// Dry-brush stroke mask for ink ribbons: u along the stroke, v across it.
export function makeBrush() {
  const W = 512, H = 128;
  const c = canvas(W, H), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#fff';
  const img = ctx.createImageData(W, H);
  const rows = [];
  for (let y = 0; y < H; y++) rows.push(0.55 + rng.next() * 0.45);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const edge = 1 - Math.pow(Math.abs(v - 0.5) * 2, 3);
    for (let x = 0; x < W; x++) {
      const streak = rows[y] * (0.75 + 0.25 * Math.sin(x * 0.05 + y));
      const rough = Math.abs(v - 0.5) * 2 > 0.82 + 0.15 * Math.sin(x * 0.21 + y * 0.3) * rng.next() ? 0 : 1;
      const a = Math.max(0, Math.min(1, edge * 1.5 * streak * rough));
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = toTexture(c, { aniso: 4 });
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// 4x4 particle atlas (white on transparent; tinted in the shader).
export const SPRITE = {
  GLOW: 0, SPARK: 1, INK: 2, SMOKE: 3, RING: 4, SHARD: 5, STAR: 6, DROP: 7,
  FLAME: 8, RUNE: 9, HATCHPUFF: 10, CRACKLE: 11, CLOCK: 12, DOT: 13, SWIRL: 14, FLARE: 15,
};

export function makeAtlas() {
  const S = 1024, C = 256;
  const c = canvas(S, S), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  const cell = (i, fn) => {
    ctx.save(); ctx.translate((i % 4) * C + C / 2, Math.floor(i / 4) * C + C / 2);
    ctx.beginPath(); ctx.rect(-C / 2, -C / 2, C, C); ctx.clip();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; fn(ctx); ctx.restore();
  };
  const radial = (r, stops) => {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    stops.forEach(([o, a]) => g.addColorStop(o, `rgba(255,255,255,${a})`));
    return g;
  };
  cell(SPRITE.GLOW, (x) => { x.fillStyle = radial(124, [[0, 1], [0.2, 0.75], [0.5, 0.22], [1, 0]]); x.fillRect(-128, -128, 256, 256); });
  cell(SPRITE.SPARK, (x) => { x.scale(1, 0.12); x.fillStyle = radial(124, [[0, 1], [0.4, 0.6], [1, 0]]); x.fillRect(-128, -128, 256, 256); });
  cell(SPRITE.INK, (x) => {
    x.beginPath();
    for (let k = 0; k <= 24; k++) {
      const a = (k / 24) * Math.PI * 2, r = 70 + rng.next() * 30 + (k % 3 === 0 ? rng.next() * 30 : 0);
      if (k === 0) x.moveTo(Math.cos(a) * r, Math.sin(a) * r); else x.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    x.fill();
    for (let k = 0; k < 12; k++) {
      const a = rng.next() * Math.PI * 2, d = 95 + rng.next() * 25;
      x.beginPath(); x.arc(Math.cos(a) * d, Math.sin(a) * d, 3 + rng.next() * 8, 0, Math.PI * 2); x.fill();
    }
  });
  cell(SPRITE.SMOKE, (x) => {
    for (let k = 0; k < 14; k++) {
      const a = rng.next() * Math.PI * 2, d = rng.next() * 50, r = 40 + rng.next() * 40;
      x.save(); x.translate(Math.cos(a) * d, Math.sin(a) * d);
      x.fillStyle = radial(r, [[0, 0.35], [1, 0]]); x.fillRect(-r, -r, r * 2, r * 2); x.restore();
    }
  });
  cell(SPRITE.RING, (x) => { x.lineWidth = 10; x.beginPath(); x.arc(0, 0, 110, 0, Math.PI * 2); x.stroke(); x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 96, 0, Math.PI * 2); x.stroke(); });
  cell(SPRITE.SHARD, (x) => {
    x.beginPath(); x.moveTo(0, -120); x.lineTo(28, -10); x.lineTo(0, 120); x.lineTo(-28, -10); x.closePath(); x.globalAlpha = 0.85; x.fill();
    x.globalAlpha = 1; x.lineWidth = 4; x.stroke(); x.beginPath(); x.moveTo(0, -120); x.lineTo(0, 120); x.stroke();
  });
  cell(SPRITE.STAR, (x) => {
    x.fillStyle = radial(40, [[0, 1], [1, 0]]); x.fillRect(-60, -60, 120, 120);
    x.save(); x.scale(1, 0.06); x.fillStyle = radial(124, [[0, 1], [1, 0]]); x.fillRect(-128, -128, 256, 256); x.restore();
    x.save(); x.scale(0.06, 1); x.fillStyle = radial(124, [[0, 1], [1, 0]]); x.fillRect(-128, -128, 256, 256); x.restore();
  });
  cell(SPRITE.DROP, (x) => { x.beginPath(); x.arc(0, 0, 70, 0, Math.PI * 2); x.fill(); x.beginPath(); x.arc(70, -40, 14, 0, Math.PI * 2); x.fill(); });
  cell(SPRITE.FLAME, (x) => {
    x.beginPath(); x.moveTo(0, -120);
    x.bezierCurveTo(60, -40, 80, 40, 0, 100); x.bezierCurveTo(-80, 40, -60, -40, 0, -120); x.closePath();
    x.fillStyle = radial(120, [[0, 1], [0.6, 0.7], [1, 0.1]]); x.fill();
  });
  cell(SPRITE.RUNE, (x) => {
    x.lineWidth = 9; x.lineCap = 'round'; x.beginPath(); x.arc(0, 0, 100, 0, Math.PI * 2); x.stroke();
    x.lineWidth = 7; x.beginPath();
    x.moveTo(-50, -60); x.lineTo(0, 60); x.lineTo(50, -60); x.moveTo(-60, 10); x.lineTo(60, 10); x.moveTo(0, -80); x.lineTo(0, -30);
    x.stroke();
  });
  cell(SPRITE.HATCHPUFF, (x) => {
    x.beginPath(); x.arc(0, 0, 112, 0, Math.PI * 2); x.clip();
    x.lineWidth = 5;
    for (let k = -14; k < 14; k++) { x.beginPath(); x.moveTo(k * 18 - 120, -130); x.lineTo(k * 18 + 120, 130); x.stroke(); }
    x.lineWidth = 3;
    for (let k = -14; k < 14; k++) { x.beginPath(); x.moveTo(k * 22 + 120, -130); x.lineTo(k * 22 - 120, 130); x.globalAlpha = 0.6; x.stroke(); }
    x.globalAlpha = 1; x.lineWidth = 7; x.beginPath(); x.arc(0, 0, 108, 0, Math.PI * 2); x.stroke();
  });
  cell(SPRITE.CRACKLE, (x) => {
    x.lineWidth = 6; x.lineCap = 'round';
    for (let b = 0; b < 4; b++) {
      let px = 0, py = 0; const a0 = rng.next() * Math.PI * 2;
      x.beginPath(); x.moveTo(0, 0);
      for (let k = 0; k < 6; k++) { px += Math.cos(a0 + (rng.next() - 0.5) * 1.6) * 22; py += Math.sin(a0 + (rng.next() - 0.5) * 1.6) * 22; x.lineTo(px, py); }
      x.stroke();
    }
  });
  cell(SPRITE.CLOCK, (x) => {
    x.lineWidth = 8; x.beginPath(); x.arc(0, 0, 112, 0, Math.PI * 2); x.stroke();
    x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 92, 0, Math.PI * 2); x.stroke();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      x.lineWidth = k % 3 === 0 ? 8 : 4;
      x.beginPath(); x.moveTo(Math.cos(a) * 92, Math.sin(a) * 92); x.lineTo(Math.cos(a) * 74, Math.sin(a) * 74); x.stroke();
    }
    x.lineWidth = 7; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -70); x.moveTo(0, 0); x.lineTo(44, 20); x.stroke();
  });
  cell(SPRITE.DOT, (x) => { x.beginPath(); x.arc(0, 0, 100, 0, Math.PI * 2); x.fill(); });
  cell(SPRITE.SWIRL, (x) => {
    x.lineWidth = 7; x.lineCap = 'round'; x.beginPath();
    for (let k = 0; k < 200; k++) { const a = k * 0.09, r = 8 + k * 0.52; if (k === 0) x.moveTo(Math.cos(a) * r, Math.sin(a) * r); else x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    x.stroke();
  });
  cell(SPRITE.FLARE, (x) => { x.fillStyle = radial(124, [[0, 1], [0.08, 0.9], [0.25, 0.25], [1, 0]]); x.fillRect(-128, -128, 256, 256); });
  const t = toTexture(c, { repeat: false, aniso: 1 });
  return t;
}
