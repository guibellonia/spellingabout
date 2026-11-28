#!/usr/bin/env python3
"""
Sound design build for Inkbound.

Every source below is a CC0 (public domain) recording from freesound.org
(see public/sfx/CREDITS.md). This script downloads nothing by itself: run
tools/fetch_sfx.py first, then

    python3 tools/build_sfx.py <source_dir> public/sfx

Each output sound is a layered mix of real recordings: trimmed, pitched,
filtered, delayed, faded, mixed, then peak-normalised and encoded to mp3.
"""
import json, os, subprocess, sys, tempfile

SRC = sys.argv[1] if len(sys.argv) > 1 else "sfx_src"
OUT = sys.argv[2] if len(sys.argv) > 2 else "public/sfx"
os.makedirs(OUT, exist_ok=True)


def L(src, start=0.0, dur=None, gain=0.0, delay=0, rate=1.0, fx="", fin=0.0, fout=0.0, reverse=False):
    return dict(src=src, start=start, dur=dur, gain=gain, delay=delay, rate=rate, fx=fx, fin=fin, fout=fout, rev=reverse)


# name -> (layers, peak_dbfs, extra master filter)
DESIGN = {
    # ---------------------------------------------------------------- SPACE CUT
    "cut_slash": ([
        L("441666", 0.0, 1.35, 0, rate=0.82, fout=0.5),                  # metallic shing, pitched down for weight
        L("370204", 0.0, 0.71, -2, rate=1.05, fout=0.25),                # samurai swish
        L("420674", 0.0, 0.42, -4, rate=0.7, fout=0.2),                  # flesh-y gash -> tearing air
        L("428073", 0.0, 3.0, -1, delay=10, fout=1.2),                   # sub drop
        L("639429", 0.0, 3.0, -6, delay=60, rate=1.25, fx="highpass=f=2500", fout=1.5),  # glassy shimmer tail
    ], -0.8, ""),
    "cut_tear": ([
        L("222521", 0.0, 3.2, 0, rate=0.85, fin=0.05, fout=1.2),         # cracking stone / earth
        L("222517", 0.0, 2.5, -4, rate=0.9, fx="lowpass=f=900", fout=1.4),  # low dramatic hit
        L("843339", 0.11, 0.4, -3, delay=120),
        L("843339", 1.43, 0.45, -5, delay=420),
    ], -1.5, ""),
    "float_drone": ([
        L("202877", 0.5, 7.0, 0, rate=0.55, fx="lowpass=f=1400,highpass=f=40", fin=1.0, fout=2.5),
        L("568574", 0.0, 7.0, 6, rate=0.9, fin=1.0, fout=2.5),
    ], -4.0, ""),
    "impact_frame": ([
        L("402818", 0.0, 3.16, 0, rate=1.6, reverse=False, fx="highpass=f=300", fin=0.0, fout=0.6),
    ], -6.0, ""),

    # ---------------------------------------------------------------- FIRE
    "fire_cast": ([
        L("267887", 0.0, 1.22, 0, fout=0.4),
        L("442872", 0.0, 0.91, -3, rate=0.9),
        L("539972", 0.0, 0.81, -5, rate=0.8),
    ], -1.0, ""),
    "explosion": ([
        L("235968", 0.0, 6.0, 0, fout=2.5),
        L("251759", 0.0, 3.0, -2, fout=1.2),
        L("132929", 0.4, 6.0, -8, delay=250, fout=2.5),
    ], -0.5, ""),
    "explosion_small": ([
        L("431174", 0.0, 1.12, 0, fout=0.3),
        L("215162", 0.0, 0.21, -2),
        L("251759", 0.0, 2.0, -9, rate=1.3, fout=1.0),
    ], -1.0, ""),

    # ---------------------------------------------------------------- ICE
    "ice_cast": ([
        L("685253", 0.0, 2.4, 0, rate=1.15, fout=0.8),
        L("263595", 0.0, 1.0, -6, rate=1.4, fx="highpass=f=1200", fout=0.4),
    ], -1.5, ""),
    "ice_shatter": ([
        L("221528", 0.0, 1.94, 0, fout=0.6),
        L("418194", 0.0, 0.7, -2, rate=0.9),
        L("422623", 0.0, 2.2, 2, rate=1.1, fout=0.8),
        L("452645", 2.0, 2.0, -6, fout=1.2),
    ], -1.0, ""),

    # ---------------------------------------------------------------- LIGHTNING
    "lightning": ([
        L("399656", 0.0, 6.0, 0, fout=2.5),
        L("512471", 0.0, 0.26, -2),
        L("136542", 0.0, 0.78, -6, rate=0.8, fout=0.3),
        L("189630", 0.0, 0.22, -3, delay=40),
    ], -0.5, ""),
    "zap": ([
        L("512471", 0.0, 0.26, 0),
        L("189630", 0.0, 0.22, -2, delay=30),
        L("536741", 0.0, 1.0, -4, rate=1.2, fout=0.4),
    ], -2.0, ""),

    # ---------------------------------------------------------------- GRAVITY
    "blackhole_open": ([
        L("75329", 0.0, 1.62, 0),                                       # reverse bang (inhale)
        L("428073", 0.0, 3.5, -2, delay=1150, fout=1.5),                # sub when it opens
        L("446010", 0.0, 0.71, 0, rate=0.6, delay=300, fx="volume=8dB"),
    ], -1.0, ""),
    "blackhole_loop": ([
        L("202877", 0.6, 7.0, 0, rate=0.7, fx="lowpass=f=2200,highpass=f=35"),
    ], -3.0, ""),
    "blackhole_collapse": ([
        L("259300", 0.0, 7.0, 0, fout=3.0),
        L("255111", 0.0, 6.0, -2, fout=2.0),
        L("402818", 0.0, 3.16, -4, rate=0.7, fout=0.5),
    ], -0.5, ""),

    # ---------------------------------------------------------------- FORCE
    "repulse": ([
        L("263595", 0.0, 1.88, 0, rate=0.75, fout=0.6),
        L("222517", 0.0, 2.5, -3, fout=1.5),
        L("215162", 0.0, 0.21, 0),
    ], -1.0, ""),
    "slam": ([
        L("457531", 0.0, 4.0, 0, fout=1.5),
        L("222517", 0.0, 3.0, -2, rate=0.8, fout=1.5),
        L("222521", 0.0, 3.0, -5, fout=1.5),
    ], -0.5, ""),

    # ---------------------------------------------------------------- TIME
    "timestop": ([
        L("446010", 0.0, 0.71, 6, rate=0.5),
        L("222517", 0.0, 3.0, -1, delay=320, fout=1.5),
        L("639429", 0.0, 4.0, 0, rate=0.6, delay=320, fout=2.0),
        L("351408", 0.0, 4.0, 4, rate=0.8, delay=300, fout=2.0),
    ], -1.0, ""),
    "tick_loop": ([
        L("188033", 0.0, 3.6, 18, fx="highpass=f=200"),
    ], -6.0, ""),
    "timeresume": ([
        L("181889", 0.0, 2.4, 0, rate=1.1, fout=0.5),
        L("402818", 0.0, 3.16, -6, rate=1.3, fout=0.6),
    ], -1.5, ""),
    "rewind": ([
        L("372876", 0.0, 2.93, 0, fout=0.4),
        L("181889", 0.0, 2.4, -4, rate=0.8, reverse=True, fout=0.6),
    ], -2.0, ""),

    # ---------------------------------------------------------------- SPACE
    "teleport": ([
        L("453391", 0.0, 1.91, 0, fout=0.5),
        L("150950", 0.0, 1.23, -3, rate=0.85),
        L("446010", 0.0, 0.71, 2, fx="volume=10dB"),
    ], -1.0, ""),
    "conjure": ([
        L("351408", 0.0, 2.0, 6, rate=0.7, fout=0.8),
        L("457531", 0.0, 4.0, 0, delay=550, fout=1.5),
        L("504626", 0.0, 1.67, -3, delay=550),
    ], -0.8, ""),

    # ---------------------------------------------------------------- INK / UI
    "ink_draw": ([
        L("82610", 0.15, 3.8, 0, fx="highpass=f=500"),
    ], -4.0, ""),
    "ink_tick": ([
        L("257518", 0.0, 1.31, 0, fx="highpass=f=500", fout=0.3),
    ], -6.0, ""),
    "ink_splash": ([
        L("212143", 0.0, 1.2, 0, rate=1.2, fout=0.5),
        L("410335", 0.0, 1.12, 4, rate=0.8),
    ], -3.0, ""),
    "fizzle": ([
        L("512217", 0.0, 0.86, 0),
        L("212143", 0.0, 0.8, -8, rate=1.6, fout=0.3),
    ], -4.0, ""),
    "recognize": ([
        L("351408", 0.0, 2.5, 6, rate=1.3, fout=1.0),
        L("264981", 0.0, 1.99, 6, fout=0.8),
    ], -5.0, ""),
    "grimoire_in": ([
        L("446010", 0.0, 0.71, 6, rate=0.8),
        L("136778", 0.0, 1.2, 0, fout=0.3),
    ], -5.0, ""),
    "grimoire_out": ([
        L("683101", 0.0, 1.0, 8, rate=1.2, fout=0.4),
    ], -7.0, ""),
    "page": ([
        L("397548", 0.0, 0.55, 0),
    ], -6.0, ""),
    "whoosh": ([
        L("683101", 0.0, 1.2, 8, fout=0.4),
    ], -4.0, ""),
    "charge": ([
        L("172631", 0.0, 1.03, 0),
    ], -4.0, ""),

    # ---------------------------------------------------------------- DEBRIS
    "hit_stone_0": ([L("179365", 0.09, 0.7, 0, fout=0.3)], -1.0, ""),
    "hit_stone_1": ([L("179365", 2.90, 0.7, 0, fout=0.3)], -1.0, ""),
    "hit_stone_2": ([L("179365", 4.09, 0.7, 0, fout=0.3)], -1.0, ""),
    "hit_stone_3": ([L("179365", 9.85, 0.7, 0, fout=0.3)], -1.0, ""),
    "hit_stone_4": ([L("179365", 11.42, 0.7, 0, fout=0.3)], -1.0, ""),
    "hit_heavy_0": ([L("397596", 0.29, 0.6, 0, fout=0.25), L("215162", 0, 0.21, -4)], -0.5, ""),
    "hit_heavy_1": ([L("397596", 1.66, 0.5, 0, fout=0.25)], -0.5, ""),
    "hit_heavy_2": ([L("397596", 6.34, 0.6, 0, fout=0.25)], -0.5, ""),
    "hit_heavy_3": ([L("332058", 0.0, 0.94, 0, fout=0.3)], -0.5, ""),
    "hit_wood_0": ([L("443293", 0.0, 0.91, 0, fout=0.3)], -1.0, ""),
    "hit_wood_1": ([L("66780", 0.0, 1.23, 0, fout=0.3)], -1.0, ""),
    "crumble_0": ([L("843339", 0.11, 0.5, 0, fout=0.2)], -1.0, ""),
    "crumble_1": ([L("843339", 3.21, 0.6, 0, fout=0.2)], -1.0, ""),
    "crumble_2": ([L("569510", 0.0, 1.0, 0, fout=0.3)], -1.0, ""),
    "collapse": ([
        L("721600", 0.0, 7.0, 0, fout=2.5),
        L("712918", 0.0, 3.0, -4, delay=300, fout=1.0),
    ], -0.8, ""),

    # ---------------------------------------------------------------- DASH / VELOCIDADE DIVINA
    "dash": ([
        L("877978", 0.1, 0.7, 0, fout=0.25),                              # fast pass-by
        L("730959", 17.4, 1.5, -4, rate=1.3, fout=0.5),                   # heavy whoosh body
        L("428073", 0.0, 1.2, -12, rate=1.4, fout=0.6),                   # sub thump
    ], -2.0, ""),
    "haste_in": ([
        L("680836", 11.4, 0.9, 0, fout=0.3),                              # tape stop: the world slows down
        L("130387", 2.4, 1.6, -6, rate=1.3, fin=0.1, fout=0.6),          # reversed cymbal swell
        L("332820", 1.45, 0.45, -2, delay=320, rate=0.8, fx="lowpass=f=900"),  # one heavy heartbeat
        L("428073", 0.0, 2.0, -6, delay=260, fout=1.0),                   # sub drop
    ], -1.2, ""),
    "haste_loop": ([
        L("332820", 0.0, 6.0, 0, rate=0.72, fx="lowpass=f=700,highpass=f=30"),  # slowed heartbeat
    ], -7.0, ""),
    "haste_out": ([
        L("680836", 11.4, 0.9, 0, reverse=True, fin=0.2),                # tape spinning back up
        L("877978", 0.1, 0.7, -3, rate=1.25, delay=380, fout=0.25),
        L("880771", 0.0, 0.65, -8, delay=520, rate=1.2),                  # sparkle as time snaps back
    ], -1.5, ""),

    # ---------------------------------------------------------------- PERFURAÇÃO / ESCALA / ESTRELA / PLANETAS
    "pierce": ([
        L("610562", 0.0, 1.2, -4, rate=2.0, fout=0.1),                    # quick charge
        L("651108", 0.5, 1.6, 0, delay=280, fout=0.8),                    # energy beam
        L("222517", 0.0, 1.6, -4, delay=280, rate=1.2, fx="lowpass=f=900", fout=0.8),  # weight
        L("402818", 0.0, 1.5, -10, delay=290, rate=1.3, fx="highpass=f=800", fout=0.6),
    ], -1.0, ""),
    "scale_grow": ([
        L("876917", 11.4, 1.0, 0, rate=0.55, fout=0.4),                   # rubber stretch, pitched way down
        L("203281", 2.0, 1.8, -5, fin=0.2, fout=0.8),                     # rumble
        L("880771", 0.0, 0.65, -10, rate=0.6, delay=150),
    ], -1.5, ""),
    "scale_shrink": ([
        L("876917", 12.6, 0.8, 0, rate=1.7, fout=0.2),                    # stretch, pitched up
        L("880771", 0.0, 0.65, -4, rate=1.3, delay=90),                   # sparkle
        L("253327", 18.9, 0.7, -8, rate=2.0, fout=0.2),
    ], -2.0, ""),
    "sun_ignite": ([
        L("879263", 0.0, 4.5, 0, rate=0.8, fout=2.0),                     # boom with rumble
        L("186374", 1.0, 4.0, -1, rate=0.6, fin=0.05, fout=1.5),          # bonfire whoosh, made huge
        L("880771", 0.0, 0.65, -9, rate=0.5, delay=120),
        L("639429", 0.0, 3.0, -9, delay=300, rate=0.9, fx="highpass=f=2000", fout=1.5),  # glassy shimmer
    ], -0.6, ""),
    "planet_crack": ([
        L("879263", 0.0, 4.5, 0, rate=0.6, fout=2.0),
        L("222521", 0.0, 3.2, -3, rate=0.6, fout=1.2),                    # stone cracking, slowed to world size
        L("203281", 5.0, 6.0, -2, delay=500, fin=0.5, fout=3.0),          # long rumble
    ], -0.8, ""),
    "gasp": ([
        L("264376", 0.05, 1.7, 0, fout=0.5),
    ], -4.0, ""),
    "space_amb": ([
        L("870684", 10.0, 30.0, 0, fx="lowpass=f=1200"),
    ], -9.0, ""),

    # ---------------------------------------------------------------- AMBIENCE
    "amb_wind": ([
        L("117136", 2.0, 40.0, 0, fx="lowpass=f=5000"),
    ], -8.0, ""),
}


# loudness targets (LUFS) so variants of one family sit at the same level, and nothing shouts
LUFS = {
    **{f"hit_stone_{i}": -21.0 for i in range(5)}, **{f"hit_heavy_{i}": -15.5 for i in range(4)},
    **{f"hit_wood_{i}": -17.5 for i in range(2)}, **{f"crumble_{i}": -18.5 for i in range(3)},
    "pierce": -10.5, "cut_slash": -10.0, "explosion": -9.0, "dash": -15.0, "scale_grow": -15.5, "scale_shrink": -15.5,
    "gasp": -17.0, "grimoire_in": -21.0, "grimoire_out": -21.0, "page": -21.0,
}

# loops: name -> crossfade seconds (their layers must not fade at the ends)
LOOPS = {"ink_draw": 0.4, "blackhole_loop": 1.0, "tick_loop": 0.05, "amb_wind": 3.0, "haste_loop": 0.3, "space_amb": 3.0}


def build(name, layers, peak, master):
    inputs, chains = [], []
    for i, l in enumerate(layers):
        path = os.path.join(SRC, l["src"] + ".mp3")
        inputs += ["-i", path]
        c = f"[{i}:a]aformat=sample_fmts=fltp:channel_layouts=stereo,aresample=44100"
        c += f",atrim=start={l['start']}" + (f":duration={l['dur']}" if l["dur"] else "") + ",asetpts=PTS-STARTPTS"
        if l["rev"]:
            c += ",areverse"
        if l["rate"] != 1.0:
            c += f",asetrate={int(44100 * l['rate'])},aresample=44100"
        if l["fx"]:
            c += "," + l["fx"]
        if l["fin"]:
            c += f",afade=t=in:d={l['fin']}"
        if l["fout"] and l["dur"]:
            d = l["dur"] / l["rate"]
            c += f",afade=t=out:st={max(0, d - l['fout'])}:d={l['fout']}"
        if l["gain"]:
            c += f",volume={l['gain']}dB"
        if l["delay"]:
            c += f",adelay={l['delay']}|{l['delay']}"
        chains.append(c + f"[l{i}]")
    mix = "".join(f"[l{i}]" for i in range(len(layers)))
    graph = ";".join(chains) + f";{mix}amix=inputs={len(layers)}:normalize=0:duration=longest"
    if master:
        graph += "," + master
    graph += ",alimiter=limit=0.97:attack=2:release=60[m]"
    tmp = tempfile.mktemp(suffix=".wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", graph, "-map", "[m]", tmp], check=True)
    # peak normalise
    out = subprocess.run(["ffmpeg", "-hide_banner", "-i", tmp, "-af", "volumedetect", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    mx = float(out.split("max_volume:")[1].split("dB")[0])
    gain = peak - mx
    if name in LUFS:
        eb = subprocess.run(["ffmpeg", "-hide_banner", "-i", tmp, "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True).stderr
        lufs = float(eb.split("I:")[-1].split("LUFS")[0])
        gain = min(LUFS[name] - lufs, -1.0 - mx)  # hit the loudness target, never above -1 dBFS
    dst = os.path.join(OUT, name + ".mp3")
    af = f"volume={gain}dB"
    if name not in LOOPS:
        # no dead air before the hit (reads as lag), none after it either
        af += f",silenceremove=start_periods=1:start_threshold={min(-30.0, mx + gain - 30.0):.1f}dB:start_silence=0.004"
        af += ",areverse,silenceremove=start_periods=1:start_threshold=-65dB,areverse"
    tmp2 = tempfile.mktemp(suffix=".wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-af", af, "-ac", "2", "-ar", "44100", "-c:a", "pcm_f32le", tmp2], check=True)
    if name in LOOPS:
        make_loop(tmp2, LOOPS[name])
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp2, "-b:a", "160k", dst], check=True)
    # mp3 overshoots the PCM peak: check the decoded file and pull it down if it would clip
    for _ in range(2):
        chk = subprocess.run(["ffmpeg", "-hide_banner", "-i", dst, "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
        pk = float(chk.split("max_volume:")[1].split("dB")[0])
        if pk <= -0.6:
            break
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp2, "-af", f"volume={-0.9 - pk}dB", "-b:a", "160k", dst + ".tmp.mp3"], check=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", dst + ".tmp.mp3", "-c", "copy", dst], check=True)
        os.remove(dst + ".tmp.mp3")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp2, "-af", f"volume={-0.9 - pk}dB", "-c:a", "pcm_f32le", tmp2 + ".w.wav"], check=True)
        os.replace(tmp2 + ".w.wav", tmp2)
    os.remove(tmp); os.remove(tmp2)
    return dst


def make_loop(path, xfade):
    """Equal-power crossfade the tail into the head so the file loops seamlessly."""
    import numpy as np, wave, struct
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", "44100", "-"],
                         capture_output=True, check=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).copy()
    n = int(xfade * 44100)
    head, tail = a[:n], a[-n:]
    t = np.linspace(0, 1, n, dtype=np.float32)[:, None]
    head_mixed = head * np.sin(t * np.pi / 2) + tail * np.cos(t * np.pi / 2)
    out = np.concatenate([head_mixed, a[n:-n]])
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", "44100", "-i", "-", "-c:a", "pcm_f32le", path],
                   input=out.astype(np.float32).tobytes(), check=True)


if __name__ == "__main__":
    only = set(sys.argv[3:])
    for name, (layers, peak, master) in DESIGN.items():
        if only and name not in only:
            continue
        p = build(name, layers, peak, master)
        print(f"{name:20s} -> {p} ({os.path.getsize(p)//1024} KB)")
