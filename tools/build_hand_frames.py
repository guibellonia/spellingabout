#!/usr/bin/env python3
"""
Cut the first-person hand frames out of the two hand-drawn sprite sheets and redraw them as ink
for the game:

    python3 tools/build_hand_frames.py public/hand [preview.png] --sr EDSR_x4.pb

Sheets (assets-src/):
  fps_hands_sheet.webp         white paper: idle / walk loops and hand poses
  fps_hands_spells_sheet.webp  dark panels: one gesture sequence per spell

Pipeline (after the "existing frames as a region" recipe of alchaincyf/huashu-art-motion §6 and the
stroke-by-stroke drawing of cloveric/claude-drawing-skill):
  1. keep only the hand: background, magic (colour), smoke and motion smears (no fine detail) go
  2. upscale with EDSR super-resolution (opencv-contrib 4.x + EDSR_x4.pb from
     https://github.com/Saafke/EDSR_Tensorflow/tree/master/models), else Lanczos
  3. trace: pen lines found with XDoG are thinned to a skeleton, walked into paths, smoothed and
     redrawn as tapered strokes; shadows get real hatching strokes laid on a jittered grid along the
     form (iso-lines of the tone), cross-hatched where darker
  4. mirror clips drawn with the arm from the left so it is always the same right hand

Atlas (RGBA PNG): R = ink (strokes + hatching), G = tone (wash), B = cleaned original, A = silhouette.
"""
import json, math, os, sys
import numpy as np
import cv2
from PIL import Image

SR = None
W_ATLAS = 4096

# ---------------------------------------------------------------- frame tables
# sheet 1 (white paper): boxes in sheet pixels
B1 = {
 11: (36, 44, 126, 99), 12: (140, 42, 235, 99), 0: (242, 39, 333, 99), 1: (341, 37, 429, 99), 2: (437, 36, 528, 99),
 3: (531, 37, 623, 99), 4: (625, 38, 722, 99), 5: (723, 37, 820, 99),
 18: (5, 125, 85, 174), 13: (88, 119, 170, 174), 19: (169, 121, 251, 174), 20: (251, 120, 329, 174), 21: (328, 120, 406, 174),
 22: (404, 120, 480, 174), 23: (471, 120, 556, 174),
 7: (841, 39, 889, 95), 'relaxed': (889, 36, 952, 95), 8: (958, 36, 1008, 95), 9: (1019, 29, 1062, 96), 10: (1070, 39, 1116, 96),
 59: (4, 364, 63, 413), 60: (54, 361, 118, 413),
}
CLIPS1 = {
 'idle': [11, 12, 0, 1, 2, 3, 4, 5],
 'walk': [18, 13, 19, 20, 21, 22, 23],
 'open': [7], 'relaxed': ['relaxed'], 'pinch': [8], 'point': [9], 'fist': [10],
 'reach': [59, 60],
}
MIRROR1 = {'walk', 'reach'}

# sheet 2 (dark panels): each sequence = (row, [x of each frame number]); cells end just after the number
ROWS2 = {1: (62, 159), 2: (172, 278), 3: (290, 396), 4: (405, 515), 5: (525, 635), 6: (645, 749), 7: (762, 875)}  # y1 stops above the strip frame
SEQ2 = {
 'fireball': (1, [120, 258, 395, 538]),
 'hold': (1, [120, 258]),
 'firestream': (1, [1172, 1322, 1462]),
 'ice': (2, [120, 260, 395]),
 'frost': (2, [1017, 1192, 1352, 1537]),
 'lightning': (3, [120, 252, 400, 540]),
 'thunder': (3, [1034, 1199, 1527]),
 'timestop': (4, [110, 255, 400, 820]),
 'rewind': (4, [972, 1087, 1217, 1357, 1527]),
 'gravity': (5, [110, 255, 340]),
 'repulse': (5, [972, 1125, 1267]),
 'teleport': (6, [100, 210]),
 'slash': (6, [1297, 1402, 1512, 1617, 1732]),
 'shield': (7, [75, 168, 280]),
 'dispel': (7, [660, 760, 870]),
 'absorb': (7, [1267, 1382, 1497, 1612]),
}
CELL_W2 = 138
SHEET2_SCALE = 0.56  # sheet-2 hands are drawn bigger: bring them to sheet-1 size


# ---------------------------------------------------------------- masks
def fill(seed, allowed):
    m = seed & allowed
    while True:
        n = m.copy(); n[1:] |= m[:-1]; n[:-1] |= m[1:]; n[:, 1:] |= m[:, :-1]; n[:, :-1] |= m[:, 1:]; n &= allowed
        if (n == m).all(): return m
        m = n


def largest(mask, conn=4, prefer_bottom=False):
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), connectivity=conn)
    if n <= 1: return mask
    score = st[1:, cv2.CC_STAT_AREA].astype(np.float64)
    if prefer_bottom:
        bottom = st[1:, cv2.CC_STAT_TOP] + st[1:, cv2.CC_STAT_HEIGHT] >= mask.shape[0] - 3
        score = score * np.where(bottom, 3.0, 1.0)
    return lab == 1 + int(np.argmax(score))


def fill_holes(m):
    border = np.zeros_like(m); border[0] = border[-1] = True; border[:, 0] = border[:, -1] = True
    out = fill(border & ~m, ~m)
    return m | (~out & ~m)


def drop_smears(g, fg, rgb):
    """smoke and motion smears have no fine pencil detail; glows are coloured"""
    hp = np.abs(g - cv2.GaussianBlur(g, (0, 0), 1.0))
    energy = cv2.GaussianBlur(hp, (0, 0), 1.6)
    sat = rgb.max(-1) - rgb.min(-1)
    yy = np.arange(g.shape[0])[:, None] / g.shape[0]
    drop = fg & (((energy < 8) & (g < 222) & (yy < 0.72)) | (sat > 28))
    keep = cv2.morphologyEx((fg & ~drop).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    keep = largest(keep)
    keep = cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    return fill_holes(keep) & fg


def cut_white(sheet, box):
    x0, y0, x1, y1 = box
    rgb = sheet[y0:y1, x0:x1].astype(np.float32)
    lum = rgb.mean(-1); sat = rgb.max(-1) - rgb.min(-1)
    bgish = ((lum > 212) & (sat < 35)) | ((sat > 55) & (lum > 110))
    border = np.zeros_like(bgish); border[0] = border[-1] = True; border[:, 0] = border[:, -1] = True
    fg = ~fill(border, bgish)
    fg = cv2.morphologyEx(fg.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    fg = largest(fg)
    fg = drop_smears(lum, fg, rgb)
    return np.where(fg, lum / 255.0, 1.0), fg.astype(np.float32), None


def cut_dark(sheet, box):
    """dark strip: box = (label_x, y0, y1). The hand is the big, pale, colourless region just left of its
    number; the sleeve is the pale region it touches that runs off the bottom of the strip."""
    nx, y0, y1 = box
    x0, x1 = max(0, nx - 160), min(sheet.shape[1], nx + 50)
    rgb = sheet[y0:y1, x0:x1].astype(np.float32)
    lum = rgb.mean(-1); sat = rgb.max(-1) - rgb.min(-1)
    h, w = lum.shape
    fg = (lum > 58) & (sat < 34)
    cols = fg.mean(0) > 0.6                                    # vertical panel borders
    cols = cv2.dilate(cols.astype(np.uint8)[None], np.ones((1, 7), np.uint8))[0] > 0
    fg[:, cols] = False
    fg = cv2.morphologyEx(fg.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    n, lab, st, _ = cv2.connectedComponentsWithStats(fg.astype(np.uint8), connectivity=4)
    core = np.zeros((h, w), bool)
    cx = nx - x0
    core[int(h * 0.3):, max(0, cx - 115):cx + 4] = True
    best, score = 0, 0.0
    for i in range(1, n):
        top, hh, ww, area = st[i, cv2.CC_STAT_TOP], st[i, cv2.CC_STAT_HEIGHT], st[i, cv2.CC_STAT_WIDTH], st[i, cv2.CC_STAT_AREA]
        if top + hh < h * 0.3 or area < 300: continue          # title text, number, sparks
        if area / float(hh * ww) < 0.14: continue             # frame lines, rings
        sc = float((core & (lab == i)).sum())
        if sc > score: best, score = i, sc
    if not best: return None
    hand = lab == best
    hand = fill_holes(cv2.morphologyEx(hand.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0)
    # sleeve: the strip's own drawing inside a band that continues the forearm from the cuff down-left
    ys, xs = np.nonzero(hand)
    P = np.stack([xs, ys], 1).astype(np.float32)
    d0 = np.array([-0.62, 0.78], np.float32)
    pr = P @ d0
    cuff = P[pr > pr.max() - 10]
    cen = P.mean(0)
    d = cuff.mean(0) - cen; d /= np.linalg.norm(d) + 1e-6
    d = d * 0.5 + d0 * 0.5; d /= np.linalg.norm(d)
    nrm = np.array([-d[1], d[0]], np.float32)
    q = (cuff - cuff.mean(0)) @ nrm
    c0 = cuff.mean(0)
    half = max(10.0, (q.max() - q.min()) * 0.5 + 2)
    gy, gx = np.mgrid[0:h, 0:w].astype(np.float32)
    rel = np.stack([gx - c0[0], gy - c0[1]], -1)
    along, across = rel @ d, rel @ nrm
    band = (along > -6) & (np.abs(across) < half + along * 0.12)
    sl = cv2.morphologyEx((band & (lum > 46)).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)) > 0
    sl = cv2.morphologyEx(fill_holes(sl).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)) > 0
    keep = hand | (sl & band)
    keep[-8:] |= band[-8:] & keep[-9:-8].any()                  # clean cut where the strip ends
    keep = cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    keep = fill_holes(keep)
    keep = cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    keep = largest(keep)
    # paint the drawing as dark-on-white like sheet 1 (the hand already is light with dark lines)
    hi = np.percentile(lum[keep], 97)
    L = np.where(keep, np.clip((lum - 34) / max(hi - 34, 40), 0, 1) ** 0.75, 1.0)
    return L, keep.astype(np.float32), (float(nx - x0), float(h))  # the frame number: same spot in every frame of a strip


# ---------------------------------------------------------------- tracing
def skeleton_paths(sk):
    """walk a 1-px skeleton into polylines"""
    ys, xs = np.nonzero(sk)
    pts = set(zip(ys.tolist(), xs.tolist()))
    nb = lambda p: [(p[0] + dy, p[1] + dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dy or dx) and (p[0] + dy, p[1] + dx) in pts]
    deg = {p: len(nb(p)) for p in pts}
    used = set()
    paths = []
    def walk(a, b):
        path = [a, b]; used.add((a, b)); used.add((b, a))
        prev, cur = a, b
        while deg[cur] == 2:
            nxt = [q for q in nb(cur) if q != prev and (cur, q) not in used]
            if not nxt: break
            q = nxt[0]; used.add((cur, q)); used.add((q, cur))
            path.append(q); prev, cur = cur, q
        return path
    for p in pts:
        if deg[p] != 2:
            for q in nb(p):
                if (p, q) not in used: paths.append(walk(p, q))
    for p in pts:  # loops
        for q in nb(p):
            if (p, q) not in used: paths.append(walk(p, q))
    return paths


def smooth(path, k=2):
    P = np.array(path, np.float32)
    if len(P) < 5: return P
    out = P.copy()
    for i in range(len(P)):
        a, b = max(0, i - k), min(len(P), i + k + 1)
        out[i] = P[a:b].mean(0)
    return out


def stamp_stroke(canvas, P, widths, ss):
    """tapered stroke drawn as dense AA circles on a supersampled canvas"""
    if len(P) < 2: return
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]
        d = max(1, int(np.hypot(*(b - a)) * 2))
        for t in np.linspace(0, 1, d, endpoint=False):
            y, x = a + (b - a) * t
            w = widths[i] + (widths[i + 1] - widths[i]) * t
            cv2.circle(canvas, (int(round(x * ss * 4)), int(round(y * ss * 4))), max(1, int(round(w * ss * 4))), 255, -1, cv2.LINE_AA, shift=2)


def trace(L4, A4, rng):
    L8 = (np.clip(L4, 0, 1) * 255).astype(np.uint8)
    den = cv2.bilateralFilter(L8, 7, 30, 4).astype(np.float32) / 255
    g1 = cv2.GaussianBlur(den, (0, 0), 1.1); g2 = cv2.GaussianBlur(den, (0, 0), 2.0)
    D = g1 - 0.985 * g2
    soft = np.clip((-D - 0.003) / 0.02, 0, 1)
    # only the very blackest accents stay solid; the rest of the shadow is left to the hatching
    dark = cv2.GaussianBlur(den, (0, 0), 2.5) < 0.07
    inside = A4 > 0.5
    m = (soft > 0.5) & inside
    n, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    keep = np.zeros(n, bool); keep[1:] = st[1:, cv2.CC_STAT_AREA] >= 22
    m = keep[lab]
    sk = cv2.ximgproc.thinning(m.astype(np.uint8) * 255) > 0
    H, W = L4.shape
    ss = 2
    canvas = np.zeros((H * ss, W * ss), np.uint8)
    weight = 1.0 - g1
    for path in skeleton_paths(sk):
        if len(path) < 3: continue
        P = smooth(path, 2)
        n = len(P)
        wv = np.array([0.55 + 1.3 * np.clip((weight[int(p[0]), int(p[1])] - 0.3) / 0.5, 0, 1) for p in P])
        taper = np.minimum(1.0, np.minimum(np.arange(n) + 1, n - np.arange(n)) / 4.0) ** 0.6
        stamp_stroke(canvas, P, wv * (0.45 + 0.55 * taper), ss)
    lines = cv2.resize(canvas, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    acc = cv2.morphologyEx(dark.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(np.float32)
    lines = np.maximum(lines, (cv2.GaussianBlur(acc, (0, 0), 0.8) > 0.5) * inside * 0.95)

    # hatching along the form: strokes follow iso-lines of the tone, cross-hatched in deeper shadow
    tone = cv2.GaussianBlur(den, (0, 0), 3.5)
    gx = cv2.Sobel(tone, cv2.CV_32F, 1, 0, ksize=5); gy = cv2.Sobel(tone, cv2.CV_32F, 0, 1, ksize=5)
    hat = np.zeros((H * ss, W * ss), np.uint8)
    step = 6.0
    for layer, (thr, rot, sp) in enumerate([(0.66, 0.0, 1.0), (0.48, 0.95, 1.0), (0.32, -0.6, 0.75)]):
        s = step * sp
        for gy0 in np.arange(rng.uniform(0, s), H, s):
            for gx0 in np.arange(rng.uniform(0, s), W, s):
                y = gy0 + rng.uniform(-s * 0.35, s * 0.35); x = gx0 + rng.uniform(-s * 0.35, s * 0.35)
                iy, ix = int(y), int(x)
                if iy < 0 or ix < 0 or iy >= H or ix >= W or not inside[iy, ix] or tone[iy, ix] > thr: continue
                ang = math.atan2(gy[iy, ix], gx[iy, ix]) + math.pi / 2 + rot + rng.uniform(-0.18, 0.18)
                if abs(gx[iy, ix]) + abs(gy[iy, ix]) < 1e-3: ang = -0.8 + rot
                ln = rng.uniform(4.5, 7.5) * (1.0 + (thr - tone[iy, ix]))
                dx, dy = math.cos(ang) * ln, math.sin(ang) * ln
                p0 = (int((x - dx) * ss * 4), int((y - dy) * ss * 4)); p1 = (int((x + dx) * ss * 4), int((y + dy) * ss * 4))
                cv2.line(hat, p0, p1, 200 + layer * 18, max(1, int(ss * rng.uniform(0.7, 1.0))), cv2.LINE_AA, shift=2)
    hatch = cv2.resize(hat, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    # keep hatching off the very edge and away from the lines' thickness
    hatch *= cv2.erode(inside.astype(np.uint8), np.ones((3, 3), np.uint8))
    # traced silhouette
    out = np.zeros((H * ss, W * ss), np.uint8)
    cs, _ = cv2.findContours(inside.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    for c in cs:
        c = c[:, 0, :].astype(np.float32)
        k = 5
        sm = np.stack([np.convolve(np.r_[c[-k:, i], c[:, i], c[:k, i]], np.ones(2 * k + 1) / (2 * k + 1), 'valid') for i in (0, 1)], 1)
        cv2.polylines(out, [np.round(sm * ss * 4).astype(np.int32)], True, 255, int(3.2 * ss), cv2.LINE_AA, shift=2)
    sil = cv2.resize(out, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    ink = np.clip(np.maximum(np.maximum(lines, hatch * 0.85), sil), 0, 1)
    return ink, tone, den


# ---------------------------------------------------------------- build
def upscale(L, A, up):
    g = (L * 255).astype(np.uint8)
    h, w = L.shape
    if SR is not None:
        u = SR.upsample(np.dstack([g, g, g])).mean(-1)
        if up != 4: u = cv2.resize(u, (w * up, h * up), interpolation=cv2.INTER_AREA)
    else:
        u = cv2.resize(g.astype(np.float32), (w * up, h * up), interpolation=cv2.INTER_LANCZOS4)
    a = cv2.resize(A, (w * up, h * up), interpolation=cv2.INTER_LINEAR)
    a = cv2.GaussianBlur(a, (0, 0), 0.6 * up / 2)
    return np.clip(u / 255.0, 0, 1), np.clip(a, 0, 1)


def frame_meta(a, W2, H2):
    ys, xs = np.nonzero(a > 0.5)
    pts = np.stack([xs, ys], 1).astype(np.float32)
    tips = {}
    for name, d in {'ul': (-1, -1), 'u': (0, -1), 'ur': (1, -1), 'l': (-1, 0), 'r': (1, 0)}.items():
        dv = np.array(d, np.float32); dv /= np.linalg.norm(dv)
        i = int(np.argmax(pts @ dv)); tips[name] = [round(float(pts[i, 0]) / W2, 4), round(float(pts[i, 1]) / H2, 4)]
    m = 4
    def first(v): nz = np.nonzero(v > 0.5)[0]; return nz
    bot, lc, rc = first(a[-1]), first(a[:, 0]), first(a[:, -1])
    exits = {'left': bool((a[:, :m] > 0.5).any()), 'right': bool((a[:, -m:] > 0.5).any()), 'bottom': bool((a[-m:] > 0.5).any()),
             'bx': round(float(bot.mean() / W2), 4) if len(bot) else 0.5,
             'ly': round(float(lc.min() / H2), 4) if len(lc) else 1.0, 'ry': round(float(rc.min() / H2), 4) if len(rc) else 1.0}
    return tips, exits, [round(float(xs.mean()) / W2, 4), round(float(ys.mean()) / H2, 4)]


def load_sheet(path, bg):
    im = Image.open(path).convert('RGBA')
    base = Image.new('RGBA', im.size, bg + (255,))
    return np.asarray(Image.alpha_composite(base, im).convert('RGB'))


def main(out, preview=None):
    os.makedirs(out, exist_ok=True)
    rng = np.random.default_rng(7)
    s1 = load_sheet('assets-src/fps_hands_sheet.webp', (255, 255, 255))
    s2 = load_sheet('assets-src/fps_hands_spells_sheet.webp', (0, 0, 0))
    jobs = []
    for clip, ids in CLIPS1.items():
        for fid in ids: jobs.append((clip, 'w', B1[fid], clip in MIRROR1, 3, 1.0))
    for clip, (row, xs) in SEQ2.items():
        y0, y1 = ROWS2[row]
        for k, nx in enumerate(xs):
            jobs.append((clip, 'd', (nx, y0, y1), True, 2, SHEET2_SCALE))
    frames = []
    for clip, kind, box, mirror, up, scale in jobs:
        res = (cut_white if kind == 'w' else cut_dark)(s1 if kind == 'w' else s2, box)
        if res is None: print('empty', clip, box); continue
        L, A, ref = res
        if mirror:
            L, A = L[:, ::-1].copy(), A[:, ::-1].copy()
            if ref: ref = (A.shape[1] - 1 - ref[0], ref[1])
        # trim to the silhouette
        ys, xs = np.nonzero(A > 0.5)
        if len(ys) < 50: print('empty', clip, box); continue
        y0, y1, x0, x1 = max(0, ys.min() - 2), min(A.shape[0], ys.max() + 3), max(0, xs.min() - 2), min(A.shape[1], xs.max() + 3)
        L, A = L[y0:y1, x0:x1], A[y0:y1, x0:x1]
        if ref: ref = ((ref[0] - x0) / (x1 - x0), (ref[1] - y0) / (y1 - y0))
        L4, A4 = upscale(L, A, up)
        ink, tone, orig = trace(L4, A4, rng)
        H2, W2 = L4.shape
        tips, exits, c = frame_meta(A4, W2, H2)
        to8 = lambda v: (np.clip(v, 0, 1) * 255).astype(np.uint8)
        frames.append(dict(clip=clip, R=to8(ink), G=to8(tone), B=to8(orig), A=to8(A4), w=W2, h=H2, s=round(scale / up, 5),
                           tips=tips, exits=exits, c=c, ref=[round(ref[0], 4), round(ref[1], 4)] if ref else c))
        print(f'{clip:11s} {W2}x{H2}')
    x = y = rowh = 0
    for f in frames:
        if x + f['w'] + 2 > W_ATLAS: x = 0; y += rowh + 2; rowh = 0
        f['x'], f['y'] = x, y
        x += f['w'] + 2; rowh = max(rowh, f['h'])
    H = y + rowh
    atlas = np.zeros((H, W_ATLAS, 4), np.uint8)
    for f in frames:
        sl = (slice(f['y'], f['y'] + f['h']), slice(f['x'], f['x'] + f['w']))
        for ch, key in enumerate('RGBA'): atlas[sl + (ch,)] = f[key]
    Image.fromarray(atlas, 'RGBA').save(os.path.join(out, 'hand_atlas.png'), optimize=True)
    meta = {'size': [W_ATLAS, H], 'clips': {}}
    for f in frames:
        meta['clips'].setdefault(f['clip'], []).append({k: f[k] for k in ('x', 'y', 'w', 'h', 's', 'tips', 'exits', 'c', 'ref')})
    json.dump(meta, open(os.path.join(out, 'hand.json'), 'w'))
    if preview:
        ink = atlas[..., 0] / 255.0; tone = atlas[..., 1] / 255.0
        v = np.maximum(ink, np.clip((0.8 - tone) / 0.42, 0, 1) * 0.22)
        rgb = (np.array([236, 228, 208]) * (1 - v[..., None]) + np.array([24, 20, 18]) * v[..., None])
        a = atlas[..., 3:4] / 255.0
        img = (rgb * a + np.array([200, 194, 180]) * (1 - a)).astype(np.uint8)
        Image.fromarray(img).save(preview)
    print(len(frames), 'frames, atlas', W_ATLAS, 'x', H)


if __name__ == '__main__':
    args = sys.argv[1:]
    if '--sr' in args:
        i = args.index('--sr'); path = args[i + 1]; del args[i:i + 2]
        SR = cv2.dnn_superres.DnnSuperResImpl_create(); SR.readModel(path); SR.setModel('edsr', 4)
    main(args[0], args[1] if len(args) > 1 else None)
