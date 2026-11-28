// Single-stroke shape recognizer for drawn spells.
// Points are in screen units normalised by the smaller viewport side, y pointing up.
// Uses resampling + corner detection + circularity + total turning.

function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

function pathLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  return L;
}

export function resample(pts, n) {
  const I = pathLength(pts) / (n - 1);
  if (I <= 0) return pts.slice(0, 1);
  const src = pts.map((p) => ({ x: p.x, y: p.y }));
  const out = [src[0]];
  let D = 0;
  for (let i = 1; i < src.length; i++) {
    const d = dist(src[i - 1], src[i]);
    if (D + d >= I && d > 0) {
      const t = (I - D) / d;
      const q = { x: src[i - 1].x + t * (src[i].x - src[i - 1].x), y: src[i - 1].y + t * (src[i].y - src[i - 1].y) };
      out.push(q);
      src.splice(i, 0, q);
      D = 0;
    } else D += d;
  }
  while (out.length < n) out.push(src[src.length - 1]);
  return out.slice(0, n);
}

// light moving-average smoothing (endpoints kept) to remove mouse jitter
function smooth(pts, passes) {
  let p = pts;
  for (let k = 0; k < passes; k++) {
    const q = p.map((v) => ({ x: v.x, y: v.y }));
    for (let i = 1; i < p.length - 1; i++) {
      q[i].x = (p[i - 1].x + p[i].x * 2 + p[i + 1].x) / 4;
      q[i].y = (p[i - 1].y + p[i].y * 2 + p[i + 1].y) / 4;
    }
    p = q;
  }
  return p;
}

function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// corner detection on resampled points; cyclic for closed strokes
function corners(pts, closed, k = 3, thresh = 0.95) {
  const n = pts.length;
  const turn = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let a, b;
    if (closed) { a = pts[(i - k + n) % n]; b = pts[(i + k) % n]; } else {
      if (i - k < 0 || i + k >= n) continue;
      a = pts[i - k]; b = pts[i + k];
    }
    const p = pts[i];
    const a1 = Math.atan2(p.y - a.y, p.x - a.x), a2 = Math.atan2(b.y - p.y, b.x - p.x);
    turn[i] = angDiff(a1, a2);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = Math.abs(turn[i]);
    if (t < thresh) continue;
    let isMax = true;
    for (let j = -4; j <= 4; j++) {
      if (!j) continue;
      const q = closed ? (i + j + n) % n : i + j;
      if (q < 0 || q >= n) continue;
      if (Math.abs(turn[q]) > t || (Math.abs(turn[q]) === t && j < 0)) { isMax = false; break; }
    }
    if (isMax) out.push({ i, p: pts[i], turn: turn[i] });
  }
  // suppress corners too close to each other (cyclic)
  const res = [];
  for (const c of out) {
    if (res.some((r) => { const d = Math.abs(r.i - c.i); return Math.min(d, n - d) < 6; })) continue;
    res.push(c);
  }
  return res;
}

function totalTurning(pts) {
  let s = 0;
  for (let i = 2; i < pts.length; i++) {
    const a1 = Math.atan2(pts[i - 1].y - pts[i - 2].y, pts[i - 1].x - pts[i - 2].x);
    const a2 = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    s += angDiff(a1, a2);
  }
  return s;
}

function polyArea(pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const c = p.x * q.y - q.x * p.y;
    a += c; cx += (p.x + q.x) * c; cy += (p.y + q.y) * c;
  }
  a *= 0.5;
  if (Math.abs(a) < 1e-9) return { area: 0, cx: 0, cy: 0 };
  return { area: a, cx: cx / (6 * a), cy: cy / (6 * a) };
}

// positive and negative turning, separately (an "S" turns a lot both ways)
function turnSums(pts) {
  let pos = 0, neg = 0;
  for (let i = 2; i < pts.length; i++) {
    const a1 = Math.atan2(pts[i - 1].y - pts[i - 2].y, pts[i - 1].x - pts[i - 2].x);
    const a2 = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    const d = angDiff(a1, a2);
    if (d > 0) pos += d; else neg -= d;
  }
  return { pos, neg };
}

// Returns { shape, ...info }. Shapes: line, short_line, dot, circle, tri_up, tri_down, square, zigzag,
// spiral, scurve, arc, vee, caret, none
export function recognize(raw) {
  if (!raw || !raw.length) return { shape: 'none' };
  const dotInfo = () => ({ shape: 'dot', size: 0.02, center: { x: raw[0].x, y: raw[0].y }, a: raw[0], b: raw[raw.length - 1] });
  if (raw.length < 3) return dotInfo();
  const L = pathLength(raw);
  const bb = bbox(raw);
  const S = Math.max(bb.w, bb.h);
  if (S < 0.035 || L < 0.05) return dotInfo();
  const pts = smooth(resample(raw, 64), 2);
  const first = raw[0], last = raw[raw.length - 1];
  const endDist = dist(first, last);
  const straight = endDist / L;
  const info = { size: S, center: { x: bb.cx, y: bb.cy }, a: first, b: last, bbox: bb, length: L };

  if (straight > 0.86) return { shape: S < 0.17 ? 'short_line' : 'line', ...info };

  const turnTotal = totalTurning(pts);
  const absTurn = Math.abs(turnTotal) * 180 / Math.PI;
  if (absTurn > 560) return { shape: 'spiral', ...info, dir: Math.sign(turnTotal) };

  const closed = endDist < 0.3 * S && L > S * 2.0;
  if (closed) {
    const ring = pts.slice(0, -1);
    const cs = corners(ring, true, 3, 0.95);
    const { area, cx, cy } = polyArea(ring);
    const per = pathLength(pts) + dist(pts[pts.length - 1], pts[0]);
    const circ = (4 * Math.PI * Math.abs(area)) / (per * per);
    const base = { ...info, corners: cs.length, circularity: circ, centroid: { x: cx, y: cy } };
    const triUp = () => (cy < bb.cy ? 'tri_up' : 'tri_down');
    if (cs.length === 3 && circ < 0.82) return { shape: triUp(), ...base };
    if (cs.length === 4 && circ < 0.9) return { shape: 'square', ...base };
    if (circ >= 0.8 && cs.length <= 2) return { shape: 'circle', ...base, radius: S / 2 };
    if (circ < 0.66) return { shape: triUp(), ...base };
    if (cs.length >= 4) return { shape: 'square', ...base };
    if (circ >= 0.74) return { shape: 'circle', ...base, radius: S / 2 };
    return { shape: 'square', ...base };
  }

  const cs = corners(pts, false, 3, 1.0);
  if (cs.length >= 2) {
    // zigzag: turning directions should alternate at least once
    let alt = 0;
    for (let i = 1; i < cs.length; i++) if (Math.sign(cs[i].turn) !== Math.sign(cs[i - 1].turn)) alt++;
    if (alt >= 1 || cs.length >= 3) return { shape: 'zigzag', ...info, corners: cs.length };
  }
  if (cs.length === 1) {
    const c = cs[0].p;
    if (c.y < first.y && c.y < last.y) return { shape: 'vee', ...info, apex: c };
    if (c.y > first.y && c.y > last.y) return { shape: 'caret', ...info, apex: c };
  }
  // an "S": smooth turns in both directions, no sharp corners
  const ts = turnSums(pts);
  if (cs.length <= 1 && ts.pos > 1.5 && ts.neg > 1.5 && Math.min(ts.pos, ts.neg) > 0.4 * Math.max(ts.pos, ts.neg)) return { shape: 'scurve', ...info };
  if (absTurn > 100 && cs.length <= 1) return { shape: 'arc', ...info, dir: Math.sign(turnTotal) };
  if (straight > 0.62) return { shape: S < 0.17 ? 'short_line' : 'line', ...info };
  if (cs.length >= 2) return { shape: 'zigzag', ...info, corners: cs.length };
  return { shape: 'none', ...info };
}
