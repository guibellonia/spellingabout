#!/usr/bin/env python3
"""
Cut the first-person hand frames out of the hand-drawn sprite sheet (assets-src/fps_hands_sheet.webp)
and pack them for the game:

    python3 tools/build_hand_frames.py assets-src/fps_hands_sheet.webp public/hand

Following the "existing frames as a region" recipe (alchaincyf/huashu-art-motion, references/18 §6):
each frame becomes a silhouette (region) plus a luminance map. The game re-inks it at screen resolution
(outline, hatching, inner lines from the luminance, a little of the original blended back) and makes
the lines boil like a re-traced cartoon (cloveric/claude-drawing-skill, lib/cartoon.py `boil`).

Each frame is then *traced*: pencil grain is removed (bilateral filter), pen lines are found with XDoG,
thinned to their skeleton and redrawn as clean pen strokes whose weight follows the original line
darkness; the silhouette is traced as a smoothed contour. Frames whose arm enters from the left are
mirrored so every frame shows the same right hand coming in from the bottom-right corner.

Atlas (RGBA PNG): R = traced ink, G = smoothed tone (for hatching / wash), B = original drawing
(blended back faintly), A = silhouette. Frames are upscaled 4x
with EDSR super-resolution when the model is given (--sr EDSR_x4.pb, from
https://github.com/Saafke/EDSR_Tensorflow/tree/master/models, needs opencv-contrib-python 4.x),
otherwise with Lanczos.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageFilter

# (x0, y0, x1, y1) boxes in sheet pixels, grouped into clips. Boxes come from a connected-component
# pass over the sheet (see git history) and were checked by eye.
B = {
 11: (36, 44, 126, 99), 12: (140, 42, 235, 99), 0: (242, 39, 333, 99), 1: (341, 37, 429, 99), 2: (437, 36, 528, 99),
 3: (531, 37, 623, 99), 4: (625, 38, 722, 99), 5: (723, 37, 820, 99),
 18: (5, 125, 85, 174), 13: (88, 119, 170, 174), 19: (169, 121, 251, 174), 20: (251, 120, 329, 174), 21: (328, 120, 406, 174),
 22: (404, 120, 480, 174), 23: (471, 120, 556, 174),
 24: (581, 128, 668, 174), 14: (672, 119, 755, 174), 15: (762, 117, 837, 174), 16: (843, 117, 920, 174), 25: (923, 120, 1004, 174),
 17: (1009, 118, 1108, 174),
 26: (7, 199, 91, 255), 36: (104, 201, 193, 254),
 7: (841, 39, 889, 95), 'relaxed': (889, 36, 952, 95), 8: (958, 36, 1008, 95), 9: (1019, 29, 1062, 96), 10: (1070, 39, 1116, 96),
 59: (4, 364, 63, 413), 60: (54, 361, 118, 413), 61: (355, 362, 412, 413), 37: (9, 277, 102, 333),
 77: (3, 441, 61, 486), 63: (55, 435, 117, 486), 64: (112, 433, 175, 486), 65: (171, 426, 238, 486),
 78: (250, 442, 302, 486), 66: (300, 434, 368, 486), 67: (362, 429, 431, 486),
 69: (596, 434, 657, 486), 70: (649, 428, 712, 486),
 73: (838, 435, 912, 486), 74: (909, 423, 998, 486), 76: (1047, 428, 1119, 486),
 81: (89, 507, 138, 558), 82: (143, 505, 193, 558), 83: (204, 500, 248, 558), 84: (263, 493, 330, 558),
}
CLIPS = {
 'idle': [11, 12, 0, 1, 2, 3, 4, 5],
 'walk': [18, 13, 19, 20, 21, 22, 23],
 'draw': [26, 36],
 'open': [7], 'relaxed': ['relaxed'], 'pinch': [8], 'point': [9], 'fist': [10],
 'reach': [59, 60], 'claw': [61], 'charge': [37],
 'interact': [77, 63, 64, 65],
 'push': [78, 66, 67],
 'pull': [69, 70],
 'cancel': [73, 74],
 'raise': [81, 82, 83, 84],
}
# clips drawn with the arm coming in from the left in the sheet: mirrored so every frame is the
# same right hand entering from the bottom-right (checked by eye on the sheet)
MIRROR = {'walk', 'draw', 'reach', 'claw', 'charge', 'interact', 'push', 'pull', 'cancel', 'raise'}
UP = 4  # offline upscale factor
SR = None


def neighbours_fill(seed, allowed):
    """flood fill (4-connected) from the seed mask through allowed pixels"""
    m = seed & allowed
    while True:
        n = m.copy()
        n[1:] |= m[:-1]; n[:-1] |= m[1:]; n[:, 1:] |= m[:, :-1]; n[:, :-1] |= m[:, 1:]
        n &= allowed
        if (n == m).all(): return m
        m = n


def components(mask):
    H, W = mask.shape
    lab = np.zeros((H, W), np.int32); sizes = [0]
    cur = 0
    for y in range(H):
        for x in range(W):
            if mask[y, x] and not lab[y, x]:
                cur += 1; st = [(y, x)]; lab[y, x] = cur; n = 0
                while st:
                    cy, cx = st.pop(); n += 1
                    for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                        if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not lab[ny, nx]:
                            lab[ny, nx] = cur; st.append((ny, nx))
                sizes.append(n)
    return lab, sizes


def erode(m):
    o = m.copy(); o[1:] &= m[:-1]; o[:-1] &= m[1:]; o[:, 1:] &= m[:, :-1]; o[:, :-1] &= m[:, 1:]; return o


def dilate(m):
    o = m.copy(); o[1:] |= m[:-1]; o[:-1] |= m[1:]; o[:, 1:] |= m[:, :-1]; o[:, :-1] |= m[:, 1:]; return o


def hand_only(lum, fg, rgb):
    """Drop smoke, motion smears and glow halos, keep only the hand.
    The hand is a sharp pencil drawing (lots of fine detail); smears and smoke are blurry grey,
    glows are coloured. Pale smooth skin is kept by its brightness."""
    import cv2
    g = lum.astype(np.float32)
    hp = np.abs(g - cv2.GaussianBlur(g, (0, 0), 1.0))
    energy = cv2.GaussianBlur(hp, (0, 0), 1.6)
    sat = rgb.max(-1) - rgb.min(-1)
    yy = np.arange(g.shape[0])[:, None] / g.shape[0]
    drop = fg & (((energy < 8) & (g < 222) & (yy < 0.72)) | (sat > 28))
    keep = fg & ~drop
    keep = cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    n, lab, st, _ = cv2.connectedComponentsWithStats(keep.astype(np.uint8), connectivity=4)
    if n <= 1: return fg
    keep = lab == (1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])))
    keep = cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    border = np.zeros_like(fg); border[0] = border[-1] = True; border[:, 0] = border[:, -1] = True
    holes = ~neighbours_fill(border & ~keep, ~keep) & ~keep
    return (keep | holes) & fg


def cut(sheet, box):
    x0, y0, x1, y1 = box
    rgb = sheet[y0:y1, x0:x1].astype(np.float32)
    lum = rgb.mean(-1); sat = rgb.max(-1) - rgb.min(-1)
    bgish = ((lum > 212) & (sat < 35)) | ((sat > 55) & (lum > 110))
    border = np.zeros_like(bgish); border[0] = border[-1] = True; border[:, 0] = border[:, -1] = True
    bg = neighbours_fill(border, bgish)
    fg = ~bg
    fg = dilate(erode(fg))  # opening: drops 1-px panel lines and specks
    lab, sizes = components(fg)
    keep = int(np.argmax(sizes[1:]) + 1) if len(sizes) > 1 else 0
    fg = lab == keep
    # tidy: close tiny notches
    fg = erode(dilate(fg)) | fg
    fg = hand_only(lum, fg, rgb)
    L = np.where(fg, lum / 255.0, 1.0)
    L = np.where((sat > 55) & fg, np.minimum(L, 0.85), L)  # tame any leftover glow inside
    return L, fg.astype(np.float32)


def trace(L4, A4):
    """redraw the frame as pen strokes: returns (ink 0..1, tone 0..1, cleaned original 0..1)"""
    import cv2
    L8 = (np.clip(L4, 0, 1) * 255).astype(np.uint8)
    den = cv2.bilateralFilter(L8, 7, 30, 4).astype(np.float32) / 255
    g1 = cv2.GaussianBlur(den, (0, 0), 1.1); g2 = cv2.GaussianBlur(den, (0, 0), 2.0)
    D = g1 - 0.985 * g2
    soft = np.clip((-D - 0.003) / 0.02, 0, 1)
    dark = cv2.GaussianBlur(den, (0, 0), 2.5) < 0.2
    m = ((soft > 0.5) | dark) & (A4 > 0.5)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    keep = np.zeros(n, bool); keep[1:] = st[1:, cv2.CC_STAT_AREA] >= 22
    m = keep[lab]
    sk = cv2.ximgproc.thinning(m.astype(np.uint8) * 255) > 0
    weight = 1.0 - g1
    out = np.zeros(L4.shape, np.uint8)
    for y, x in zip(*np.nonzero(sk)):
        r = 0.8 + 1.7 * np.clip((weight[y, x] - 0.3) / 0.5, 0, 1)
        cv2.circle(out, (int(x), int(y)), int(round(r)), 255, -1, lineType=cv2.LINE_AA)
    out = np.maximum(out, (dark & (A4 > 0.5)).astype(np.uint8) * 255)
    cs, _ = cv2.findContours((A4 > 0.5).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    for c in cs:
        c = c[:, 0, :].astype(np.float32)
        k = 5
        sm = np.stack([np.convolve(np.r_[c[-k:, i], c[:, i], c[:k, i]], np.ones(2 * k + 1) / (2 * k + 1), 'valid') for i in (0, 1)], 1)
        cv2.polylines(out, [np.round(sm * 4).astype(np.int32)], True, 255, 7, cv2.LINE_AA, shift=2)
    tone = cv2.GaussianBlur(den, (0, 0), 3.5)
    return out.astype(np.float32) / 255, tone, den


def arm_from_left(A):
    """does the sleeve leave the frame on the left side (or bottom-left)?"""
    h, w = A.shape
    m = 3
    left = A[:, :m].sum(); right = A[:, -m:].sum()
    bottom = np.nonzero(A[-m:].max(0) > 0.5)[0]
    bx = bottom.mean() / w if len(bottom) else 0.5
    return left > right + 2 or (left == right and bx < 0.42)


def main(src, out):
    os.makedirs(out, exist_ok=True)
    im = Image.open(src).convert('RGBA')
    white = Image.new('RGBA', im.size, (255, 255, 255, 255))
    sheet = np.asarray(Image.alpha_composite(white, im).convert('RGB'))
    frames = []
    for clip, ids in CLIPS.items():
        for k, fid in enumerate(ids):
            L, A = cut(sheet, B[fid])
            mirrored = clip in MIRROR
            if mirrored: L, A = L[:, ::-1].copy(), A[:, ::-1].copy()
            h, w = L.shape
            if SR is not None:
                g = (L * 255).astype(np.uint8)
                up = SR.upsample(np.dstack([g, g, g]))
                Li = Image.fromarray(up.mean(-1).clip(0, 255).astype(np.uint8))
            else:
                Li = Image.fromarray((L * 255).astype(np.uint8)).resize((w * UP, h * UP), Image.LANCZOS)
            Ai = Image.fromarray((A * 255).astype(np.uint8)).resize((w * UP, h * UP), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.2))
            a = np.asarray(Ai) / 255.0
            ink, tone, orig = trace(np.asarray(Li).astype(np.float32) / 255, a)
            ys, xs = np.nonzero(a > 0.5)
            pts = np.stack([xs, ys], 1).astype(np.float32)
            W2, H2 = w * UP, h * UP
            tips = {}
            for name, d in {'ul': (-1, -1), 'u': (0, -1), 'ur': (1, -1), 'l': (-1, 0), 'r': (1, 0)}.items():
                dv = np.array(d, np.float32); dv /= np.linalg.norm(dv)
                i = int(np.argmax(pts @ dv)); tips[name] = [round(float(pts[i, 0]) / W2, 4), round(float(pts[i, 1]) / H2, 4)]
            m = 3 * UP
            def touch(sl):
                return bool((sl > 0.5).any())
            exits = {
                'left': touch(a[:, :m]), 'right': touch(a[:, -m:]), 'bottom': touch(a[-m:, :]),
                # where the sleeve leaves the frame along the bottom edge (0..1)
                'bx': round(float(np.mean(np.nonzero(a[-1] > 0.5)[0]) / W2) if (a[-1] > 0.5).any() else 0.5, 4),
                # highest point of the silhouette on the left edge (0..1), for frames cut on the left
                'ly': round(float(np.min(np.nonzero(a[:, 0] > 0.5)[0]) / H2) if (a[:, 0] > 0.5).any() else 1.0, 4),
                'ry': round(float(np.min(np.nonzero(a[:, -1] > 0.5)[0]) / H2) if (a[:, -1] > 0.5).any() else 1.0, 4),
            }
            cx, cy = float(xs.mean()) / W2, float(ys.mean()) / H2
            to8 = lambda v: (np.clip(v, 0, 1) * 255).astype(np.uint8)
            frames.append(dict(clip=clip, i=k, src=fid, R=to8(ink), G=to8(tone), Bc=to8(orig), A=np.asarray(Ai), w=W2, h=H2,
                               tips=tips, exits=exits, c=[round(cx, 4), round(cy, 4)], mirrored=mirrored))
    # pack rows (simple shelf packing)
    maxw = 2048
    x = y = rowh = 0
    for f in frames:
        if x + f['w'] + 2 > maxw: x = 0; y += rowh + 2; rowh = 0
        f['x'], f['y'] = x, y
        x += f['w'] + 2; rowh = max(rowh, f['h'])
    H = y + rowh
    atlas = np.zeros((H, maxw, 4), np.uint8)
    for f in frames:
        sl = (slice(f['y'], f['y'] + f['h']), slice(f['x'], f['x'] + f['w']))
        atlas[sl + (0,)] = f['R']; atlas[sl + (1,)] = f['G']; atlas[sl + (2,)] = f['Bc']; atlas[sl + (3,)] = f['A']
    Image.fromarray(atlas, 'RGBA').save(os.path.join(out, 'hand_atlas.png'), optimize=True)
    meta = {'size': [maxw, H], 'up': UP, 'clips': {}}
    for f in frames:
        meta['clips'].setdefault(f['clip'], []).append({k: f[k] for k in ('x', 'y', 'w', 'h', 'tips', 'exits', 'c', 'src', 'mirrored')})
    json.dump(meta, open(os.path.join(out, 'hand.json'), 'w'), indent=1, default=str)
    # preview on paper: traced ink + mid-tone wash
    ink = atlas[..., 0] / 255.0; tone = atlas[..., 1] / 255.0
    v = np.maximum(ink, np.clip((0.78 - tone) / 0.4, 0, 1) * 0.3)
    rgb = (np.array([236, 228, 208]) * (1 - v[..., None]) + np.array([24, 20, 18]) * v[..., None]).astype(np.uint8)
    prev = Image.new('RGB', (maxw, H), (200, 194, 180))
    prev.paste(Image.fromarray(rgb), (0, 0), Image.fromarray(atlas[..., 3]))
    return prev, frames


if __name__ == '__main__':
    args = sys.argv[1:]
    if '--sr' in args:
        i = args.index('--sr'); path = args[i + 1]; del args[i:i + 2]
        import cv2
        SR = cv2.dnn_superres.DnnSuperResImpl_create(); SR.readModel(path); SR.setModel('edsr', 4)
    prev, frames = main(args[0], args[1])
    if len(args) > 2: prev.save(args[2])
    print(len(frames), 'frames')
