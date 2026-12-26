"""Builds client/public/art/world*.png + world.json. `python3 art/world/build.py [props|floor|all]`"""
import sys, os, json, math, random, numpy as np
from PIL import Image
from sculpt import *; from pix import *; import pix
OUT = os.path.join(D, '../../client/public/art/'); T = '/tmp/world/'; os.makedirs(T, exist_ok=True)
SP = {}   # name -> (frames, ax, ay, fps)
def put(name, frames, ax, ay, fps=8): SP[name] = (frames if isinstance(frames, list) else [frames], ax, ay, fps)
rnd = random.Random(7)
def tint(sp, fn): o, n, e = sp; o = o.copy(); o[..., :3] = np.clip(fn(o[..., :3].astype(np.float32)), 0, 255); return o, n, e
def ramped(raw, r, gain=1., dith=.3):
    """map shade straight on a custom ramp (silhouettes in fog)"""
    a = raw[..., 7] > 0; r = hx(r); idx = clean(ramp(np.clip(raw[..., 0] * gain, 0, 1), r, dith)); o = np.zeros(raw.shape[:2] + (4,), np.uint8); o[a, :3] = r[idx[a]]; o[a, 3] = 255; return o, raw[..., 2:5], np.zeros(raw.shape[:2] + (3,), np.uint8)

def deco(s, r, cx, cy, z, n):
    """tiny growths: barnacles, sprigs, sponges"""
    for _ in range(n):
        a = r.uniform(0, 6.28); q = r.uniform(.72, .98); x, y = cx + math.cos(a) * 36 * q, cy + math.sin(a) * 32 * q; k = r.random()
        if k < .35:
            for i in range(3): s.ball(r.choice(['shell', 'white']), (x + r.uniform(-3, 3), y + r.uniform(-3, 3), z(q) + .4), r.uniform(1.1, 1.9))
        elif k < .7:
            m = r.choice(['coralr', 'coralt', 'coralv'])
            for i in range(5): t = r.uniform(0, 6.28); s.cap(m, (x, y, z(q) - 1), (x + math.cos(t) * 3.5, y + math.sin(t) * 3, z(q) + r.uniform(5, 9)), 1.1, .7)
        else:
            for i in range(3): s.ball(r.choice(['corala', 'coralv']), (x + r.uniform(-3, 3), y + r.uniform(-2, 2), z(q) + 1), (r.uniform(1.4, 2.4),) * 2 + (r.uniform(2, 3.6),))
def platforms():
    for i in range(8):
        r = random.Random(40 + i); s = Sculpt().add(2, 'basalt', (0, 0, 26), (39, 36, 17), r0=19, r1=4, seed=[10, 11, 12, 14, 17, 19, 23, 29][i], x=.6)
        deco(s, r, 0, 0, lambda q: 26 - 15 * max(0, q - .55), 4); put(f'platform/{i}', s.draw(108, 82, 54, 48, mossy={'basalt': [.18, .05, .25, .1, .2, .0, .28, .12][i]}), 54, 48)
        r = random.Random(80 + i); s = Sculpt().add(2, 'basalt', (0, 0, 18), (30, 28, 11), r0=15.5, r1=3, seed=[10, 11, 12, 14, 17, 19, 23, 29][i], x=.62)
        for _ in range(2): a = r.uniform(3.4, 6); s.ball(r.choice(['shell', 'corala', 'coralv']), (math.cos(a) * 29, math.sin(a) * 26, 12), (2, 2, 3))
        put(f'platform/s{i}', s.draw(88, 66, 44, 38, mossy={'basalt': [.18, .05, .25, .1, .2, .0, .28, .12][i]}), 44, 38)
    s = Sculpt().add(2, 'basalt', (0, 0, 74), (41, 37, 56), r0=19, r1=9, seed=33, x=.56); deco(s, random.Random(3), 0, 0, lambda q: 74 - 50 * max(0, q - .5), 5)
    put('platform/win', s.draw(116, 128, 58, 92, mossy={'basalt': .15}), 58, 92)
def columns():
    for i, (rx, ry, h, dr, cs) in enumerate([(46, 36, 176, 110, 25), (34, 30, 118, 80, 21), (58, 40, 82, 50, 24), (40, 30, 226, 120, 27), (30, 26, 60, 40, 18), (66, 44, 138, 110, 26)]):
        s = Sculpt().add(2, 'basalt', (0, 0, h), (rx, ry, dr), r0=cs, r1=h * .16, seed=60 + i * 3, x=.12)
        W = int(rx * 2 + cs * 1.2 + 8); H = int((h * 1.1 + ry * 2 + cs) * .72 + 14); ay = H - int((ry + cs * .5) * .71) - 5
        r = random.Random(i); 
        for _ in range(5): a = r.uniform(3.6, 5.8); s.ball(r.choice(['coralv', 'corala', 'shell']), (math.cos(a) * rx, math.sin(a) * ry * .95, r.uniform(4, 22)), r.uniform(2, 4))
        put(f'column/{i}', s.draw(W, H, W / 2, ay, mossy={'basalt': .2}), W // 2, ay)
def rocks():
    for i in range(8):
        r = random.Random(100 + i); k = [1.5, 1.15, .9, .7, .52, .4, 1.25, .8][i]; s = Sculpt(); a = 26 * k
        s.ball('basalt', (0, 0, a * .3), (a * r.uniform(.95, 1.25), a * .85, a * r.uniform(.7, 1)), amp=a * .2, freq=1.5 / a, seed=i * 5)
        for j in range(r.randint(1, 3)): t = r.uniform(3.2, 6.4); s.ball('basalt', (math.cos(t) * a, math.sin(t) * a * .7, a * .12), (a * r.uniform(.35, .55),) * 2 + (a * .4,), k=2, amp=a * .12, freq=2 / a, seed=i * 7 + j)
        for j in range(int(5 * k)): t = r.uniform(3.4, 6); x, y = math.cos(t) * a * .95, math.sin(t) * a * .8; s.ball('shell', (x, y, r.uniform(2, a * .5)), r.uniform(1.2, 2.2))
        W, H = int(a * 3.4 + 8), int(a * 2.4 + 10); ay = int(H * .6); put(f'rock/{i}', s.draw(W, H, W / 2, ay, mossy={'basalt': .3 if i % 2 else .12}), W // 2, ay)
def branch(s, m, p, d, l, w, n, r, flat=1.):
    q = tuple(p[i] + d[i] * l for i in range(3)); s.cap(m, p, q, w, w * .8, k=1.2)
    if n == 0: return
    for sg in (-1, 1) if r.random() < .85 else (-1, 0, 1):
        a = sg * r.uniform(.35, .75); c, z = math.cos(a), math.sin(a); e = (d[0] * c + d[2] * z, d[1] + r.uniform(-.35, .35) * flat, d[2] * c - d[0] * z); L = math.hypot(*e); e = tuple(x / L for x in e)
        if e[2] < .1: e = (e[0], e[1], .25)
        branch(s, m, q, e, l * r.uniform(.72, .92), w * .8, n - 1, r, flat)
def corals():
    for i, (m, l, w, n, sd) in enumerate([('coralr', 13, 2.9, 4, 3), ('coralv', 11, 2.0, 5, 8)]):
        r = random.Random(sd); s = Sculpt(); s.ball('basalt', (0, 0, 0), (11, 9, 5), amp=1.5, freq=.15)
        for x in (-1, 1): branch(s, m, (x * 3, 0, 1), (x * .3, 0, .95), l, w, n, r, 1 if i == 0 else .25)
        put(f'coral/{i}', s.draw(116, 92, 58, 80), 58, 80)
    r = random.Random(5); s = Sculpt()
    for j in range(11): x, y = r.uniform(-17, 17), r.uniform(-11, 11); h = r.uniform(10, 34) * (1 - abs(x) / 36); R0 = r.uniform(2.6, 4.2); s.cap('coralt', (x * .7, y * .7, 0), (x * 1.15, y * 1.1, h), R0 * .75, R0, amp=.3, freq=.3); s.ball('basalt', (x * 1.17, y * 1.11, h + R0 * .7), (R0 * .62, R0 * .62, R0 * .5))
    put('coral/2', s.draw(64, 58, 32, 44), 32, 44)
    s = Sculpt().ball('corala', (0, 0, 6), (19, 16, 15), amp=1.6, freq=.42, seed=3).ball('corala', (15, -9, 2), (9, 8, 8), amp=1.2, freq=.5, seed=4); put('coral/3', s.draw(66, 46, 30, 28), 30, 28)
    s = Sculpt(); r = random.Random(9)
    for j in range(4): z = 8 + j * 8; a = r.uniform(0, 6.28); x, y = math.cos(a) * 7, math.sin(a) * 5; s.cap('coralv', (0, 0, 0), (x, y, z), 3, 2.4, k=2); s.ball('coralv', (x, y, z), (17 - j * 2, 14 - j * 2, 2.4), amp=1, freq=.2, seed=j)
    put('coral/4', s.draw(66, 60, 33, 46), 33, 46)
    s = Sculpt(); r = random.Random(12)
    for j in range(26): a = r.uniform(0, 6.28); q = r.uniform(.2, 1); s.cap('coralr' if j % 6 else 'shell', (math.cos(a) * 6 * q, math.sin(a) * 5 * q, 0), (math.cos(a) * 15 * q, math.sin(a) * 12 * q, 21 * (1.15 - q * .6) + r.uniform(-3, 3)), 1.7, 1.2)
    put('coral/5', s.draw(48, 44, 24, 32), 24, 32)
def anemones():
    for i, (m, tm) in enumerate([('coralv', 'coralt'), ('corala', 'coralr'), ('coralt', 'coralv')]):
        fr = []
        for f in range(8):
            r = random.Random(20 + i); s = Sculpt(); br = math.sin(f / 8 * 6.283); H0 = 11 + i * 2; s.cap(m, (0, 0, 0), (0, 0, H0), 6.5, 7.5 + br * .4, k=1)
            for j in range(26):
                a = j * 2.4; q = math.sqrt((j + .5) / 26); ph = f / 8 * 6.283 + a * 1.3; R0 = 6.5 * q; R1 = (9 + 5 * q) * q + 4 * q + br * 1.2 * q; z1 = H0 + 13 - q * 7 + r.uniform(-2, 2) - br * q
                p0 = (math.cos(a) * R0, math.sin(a) * R0, H0 + 4); p1 = (math.cos(a) * R1 * .8 + math.sin(ph) * 1, math.sin(a) * R1 * .8, (H0 + 4 + z1) / 2 + 3); p2 = (math.cos(a) * R1 * 1.15 + math.sin(ph - .8) * 2.4, math.sin(a) * R1 * 1.1, z1 + 2)
                s.cap(tm, p0, p1, 1.6, 1.4); s.cap(tm, p1, p2, 1.4, 1.); s.ball('white', p2, 1.5)
            fr.append(s.draw(56, 52, 28, 42))
        put(f'anemone/{i}', fr, 28, 42, 7)
def vents():
    for i, L in enumerate([[(0, 0, 62, 21, 7, 5)], [(-13, 5, 88, 23, 7.5, 6), (15, -5, 46, 16, 6, -4)], [(0, 7, 124, 27, 9, 8), (-23, -4, 58, 17, 6, -6), (22, -7, 72, 18, 6.5, 5)]]):
        s = Sculpt(); 
        for j, (x, y, h, r0, r1, lean) in enumerate(L): s.add(5, 'chim', (x, y, 0), (lean, 0, h), r0=r0, r1=r1, amp=1.1, freq=.13, seed=4 + j + i * 3)
        r = random.Random(i + 2)
        for j in range(9): a = r.uniform(3.3, 6.1); s.ball('basalt', (math.cos(a) * (24 + i * 8), math.sin(a) * 17, 1), r.uniform(3, 6), amp=1, freq=.2, seed=j)
        for j in range(10 + 5 * i): a = r.uniform(3.4, 6); q = 19 + i * 9 + r.uniform(-4, 4); x, y = math.cos(a) * q, math.sin(a) * 15; s.cap('white', (x, y, 0), (x + r.uniform(-3, 3), y, r.uniform(7, 14)), .9, .9); s.ball('coralr', (x + r.uniform(-1, 1), y - .5, 13), (1.3, 1.3, 2))
        W, H = [80, 104, 136][i], [76, 96, 128][i]; put(f'vent/{i}', s.draw(W, H, W / 2, H - 24), W // 2, H - 24)
def kelp():
    for i, h in enumerate([196, 150, 104, 66]):
        r = random.Random(30 + i); s = Sculpt(); n = [4, 4, 4, 5][i]; W, H = [92, 84, 70, 56][i], int(h * .74 + 30)
        for b in range(n):
            x0 = (b - (n - 1) / 2) * 7 + r.uniform(-2, 2); hh = h * r.uniform(.62, 1); ph = r.uniform(0, 6); k = int(hh / 8); pts = []
            for j in range(k + 1): z = j * 8; pts.append((x0 * (1 + z / 260) + math.sin(z * .035 + ph) * 5 * (z / 90) ** .7, r.uniform(-1, 1) + b * 2 - 3, z))
            for j in range(k):
                s.cap('kelp', pts[j], pts[j + 1], 1.5, 1.3, x=.25 / k); sd = 1 if j % 2 else -1; L = 10.5 * math.sin(math.pi * min(1, (j + 1.5) / (k + 1))) ** .6 + 3; p = pts[j + 1]
                q = (p[0] + sd * L, p[1] + r.uniform(-2, 1), p[2] + L * .55); m = tuple((p[c] + q[c]) / 2 for c in range(3)); s.cap('kelp', p, m, 1.0, 2.1); s.cap('kelp', m, q, 2.1, .5)
                if j % 3 == 0: s.ball('corala', (p[0] + sd * 2, p[1] - 1, p[2] + 1), 1.5)
        put(f'kelp/{i}', s.draw(W, H, W / 2, H - 12), W // 2, H - 12)
def far():
    F = ['0b2352 0e2a5e 123269 173b74 1d4680', '091c45 0c2350 102b5d 15356a 1b4078', '07163a 0a1c45 0d2450 122d5d 18386b']
    for i in range(3):
        r = random.Random(70 + i); s = Sculpt(); W = 960; H = [96, 84, 60][i]; x = -500
        while x < 500:
            e = abs(x) / 480; hh = (r.uniform(.25, .75) + e ** 1.6 * .8) * [78, 66, 44][i]; R0 = r.uniform(16, 40); s.add(2, 'basalt', (x, r.uniform(-10, 10), hh), (R0, 18, hh * .7), r0=[9, 11, 13][i], r1=hh * .3, seed=r.randint(1, 999), x=.1); x += R0 * r.uniform(.9, 1.5)
        put(f'far/ridge{i}', ramped(s.raw(W, H, W / 2, H - 5, Q=2, pitch=.22, ground=0), F[i], 1.15), W // 2, H - 5)
    s = Sculpt() # broken ship: keel, ribs, leaning masts, torn planking
    for x in range(-60, 62, 8):
        t = (x + 60) / 120; hb = 26 + 16 * (2 * t - 1) ** 2 * (1 if x > 0 else .8); 
        if x in (-12, 4): hb *= .45
        for sd in (-1, 1):
            p = None
            for j in range(7): a = j / 6; q = (x + 6 * a * a, sd * 15 * math.sin(a * 1.5) * (1 - .5 * abs(2 * t - 1)), a * hb); 
            pts = [(x + 6 * (j / 6) ** 2, sd * 15 * math.sin(j / 6 * 1.5) * (1 - .5 * abs(2 * t - 1)), j / 6 * hb) for j in range(7)]
            for j in range(6): s.cap('wood', pts[j], pts[j + 1], 1.3)
    for z in (6, 12, 18): s.cap('wood', (-58, -9 - z * .3, z), (-20, -13 - z * .2, z), 2.6); s.cap('wood', (12, -13 - z * .2, z), (62, -9, z + 2), 2.6)
    s.cap('wood', (-62, 0, 2), (64, 0, 3), 3); s.cap('wood', (64, 0, 3), (92, 0, 44), 2.2, 1.2); s.cap('wood', (-24, 0, 4), (-44, 0, 92), 2.2, 1.2); s.cap('wood', (-62, 0, 66), (-18, 0, 74), 1.2); s.cap('wood', (26, 0, 4), (38, 0, 62), 2, 1.4); s.cap('wood', (-44, 0, 90), (-62, 0, 40), .5)
    put('far/wreck', ramped(s.raw(176, 104, 84, 98, pitch=.2, ground=0), '0a1c45 0c2350 102b5c 163668 1d4376 275588', 1.15), 84, 98)
    s = Sculpt().ball('whale', (10, 0, 0), (52, 17, 19)).ball('whale', (38, 0, -3), (28, 15, 15), k=9).cap('whale', (-20, 0, 2), (-84, 0, 8), 13, 2.6, k=9)
    s.ball('whale', (-91, 0, 9), (9, 17, 2), k=3).ball('whale', (-98, -8, 10), (8, 8, 1.6), k=2).ball('whale', (-98, 8, 10), (8, 8, 1.6), k=2).cap('whale', (22, -15, -10), (4, -30, -26), 5, 2, k=3).ball('whale', (-30, 0, 15), (7, 1.5, 4), k=3)
    for j in range(4): s.cap('white', (62, -9 - j * .5, -8 - j * 2.4), (24, -13, -11 - j * 1.8), .55)
    put('far/whale', ramped(s.raw(196, 72, 116, 36, pitch=.25, ground=0), '0a1d48 0e2857 143566 1c4678 285a8c 3b75a3', 1.2), 116, 36)
    s = Sculpt().ball('whale', (0, 0, 0), (9, 14, 3)).cap('whale', (0, -12, 0), (0, -42, 0), 1.2, .5, k=2)
    for sd in (-1, 1): s.cap('whale', (sd * 4, 2, 0), (sd * 24, -4, 3), 6, 1, k=6); s.cap('whale', (sd * 2, 12, 0), (sd * 4, 17, 0), 1.5, 1)
    put('far/ray', ramped(s.raw(60, 60, 30, 22, pitch=1.1, ground=0), '0a1d48 0e2857 143566 1c4678 285a8c', 1.1), 30, 22)
def vent_decal():
    """the fissure in the middle of the ring, flat on the floor"""
    W, H = 168, 100; o = np.zeros((H, W, 4), np.uint8); e = np.zeros((H, W, 3), np.uint8); n = np.zeros((H, W, 3), np.float32); n[..., 1] = n[..., 2] = .707; r = random.Random(5); lev = np.zeros((H, W), np.float32)
    def crack(x, y, a, l, w):
        while l > 0:
            for q in range(-int(w), int(w) + 1):
                X, Y = int(x + q * abs(math.sin(a))), int(y + q * abs(math.cos(a)) * .8)
                if 0 <= X < W and 0 <= Y < H: lev[Y, X] = max(lev[Y, X], (1 - abs(q) / (w + 1)) * min(1, l / 34 + .12))
            x += math.cos(a); y += math.sin(a) * .7; a += r.uniform(-.3, .3); l -= 1; w = max(.2, w * .985)
            if r.random() < .035 and l > 12: crack(x, y, a + r.choice([-1, 1]) * r.uniform(.5, 1.), l * .55, w * .6)
    for k in range(7): a = k / 7 * 6.283 + r.uniform(-.3, .3); crack(W / 2 + math.cos(a) * 5, H / 2 + math.sin(a) * 3, a, r.uniform(34, 70), 2.1)
    E = hx('2b0a12 5c1320 96202a d63a2e f56a2c ffa23a'); yy, xx = np.mgrid[0:H, 0:W]; core = 1 - np.hypot((xx - W / 2) / 13, (yy - H / 2) / 8); lev = np.maximum(lev, np.clip(core * 1.6, 0, 1))
    q = lev > .05; o[q, :3] = E[np.clip((lev[q] * 6).astype(int), 0, 5)]; o[q, 3] = 255; e[lev > .3] = o[lev > .3][:, :3]
    rim = np.roll(q, 1, 0) & ~q; o[rim] = (42, 96, 154, 255); rim = np.roll(q, -1, 0) & ~q; o[rim] = (8, 17, 45, 255); put('decal/vent', (o, n, e), W // 2, H // 2)
def bits():
    """particles: 1..7 px hand-set shapes"""
    def g(name, rows, cols, em=0):
        h, w = len(rows), len(rows[0]); o = np.zeros((h, w, 4), np.uint8); n = np.zeros((h, w, 3), np.float32); n[..., 2] = 1; e = np.zeros((h, w, 3), np.uint8)
        for y, row in enumerate(rows):
            for x, c in enumerate(row):
                if c in cols: v = hx(cols[c])[0]; o[y, x] = (*v, 255); 
                if c in cols and em: e[y, x] = v * em
        return o, n, e
    B = {'a': '3f7cb0', 'b': '7fc6e4', 'w': 'e8fbff', 'd': '1d4983'}
    put('bit/bubble', [g('', ['.bb.', 'bw.b', 'b..a', '.aa.'], B), g('', ['.bbb.', 'bw..b', 'bw..a', 'b...a', '.aaa.'], B), g('', ['bw', 'ab'], B), g('', ['..bbb..', '.bw..b.', 'bw....a', 'bw....a', 'b.....a', '.b...a.', '..aaa..'], B)], 2, 2)
    E = {'r': '96202a', 'o': 'f56a2c', 'y': 'ffd766', 'w': 'fff3c2'}
    put('bit/ember', [g('', ['yw', 'oy'], E, 1), g('', ['.y.', 'ywy', '.o.'], E, 1), g('', ['o'], E, 1), g('', ['r'], E, .7)], 1, 1)
    G = {'t': '1296a0', 'c': '2fe0d0', 'w': 'a6fff0'}; put('bit/glint', [g('', ['w'], G, 1), g('', ['.c.', 'cwc', '.c.'], G, 1), g('', ['..t..', '..c..', 'tcwct', '..c..', '..t..'], G, 1), g('', ['c'], G, .8)], 1, 1)
    H = {'t': '96246d', 'c': 'f4719c', 'w': 'ffe0e6'}; put('bit/heart', [g('', ['.c.c.', 'cwccc', 'ccccc', '.ccc.', '..c..'], H, .8), g('', ['c.c', 'ccc', '.c.'], H, .8)], 2, 2)
    Y = {'t': 'c98a34', 'c': 'ffd766', 'w': 'fffbe0'}; put('bit/gold', [g('', ['w'], Y, 1), g('', ['.c.', 'cwc', '.c.'], Y, 1), g('', ['..t..', '..c..', 'tcwct', '..c..', '..t..'], Y, 1), g('', ['c'], Y, .8)], 1, 1)
    VV = {'t': '5a3aa6', 'c': 'c09cf5', 'w': 'f3e8ff'}; put('bit/violet', [g('', ['w'], VV, 1), g('', ['.c.', 'cwc', '.c.'], VV, 1), g('', ['..t..', '..c..', 'tcwct', '..c..', '..t..'], VV, 1), g('', ['c'], VV, .8)], 1, 1)
    S = {'a': '1d4983', 'b': '2a609a', 'c': '64a0c6'}
    put('bit/silt', [g('', ['.bb.', 'bcbb', 'abba', '.aa.'], S), g('', ['..bbb..', '.bccbb.', 'bccbbba', 'bbbbbaa', '.abbaa.', '..aaa..'], S), g('', ['bb', 'aa'], S), g('', ['....bbb...', '..bbccbb..', '.bccccbbb.', 'bbcccbbbba', 'bbbcbbbbaa', 'abbbbbbaa.', '.aabbbaaa.', '...aaaa...'], S)], 3, 3)
    FI = {'a': '14305f', 'b': '1f4980', 'c': '5590bd'}; put('bit/fish', [g('', ['a..bb.', 'abbbcb', 'a..bb.'], FI), g('', ['.a.bb.', '.bbbcb', '.a.bb.'], FI), g('', ['a.b', 'abc'], FI), g('', ['.ab', 'abc'], FI)], 3, 1, 6)
    SN = {'a': '2a609a', 'b': '64a0c6'}; put('bit/snow', [g('', ['b'], SN), g('', ['a'], SN), g('', ['ab', 'ba'], SN), g('', ['ba'], SN)], 0, 0)
    SM = {'a': '0c0a1a', 'b': '1a1430', 'c': '2c2144', 'd': '413357'}
    put('bit/smoke', [g('', ['.cc.', 'cdcb', 'bccb', '.bb.'], SM), g('', ['..ccc..', '.cddcc.', 'cddccbb', 'cccccbb', '.bbcbb.', '..bbb..'], SM), g('', ['...cccc...', '.ccddccc..', '.cdddcccb.', 'cdddccccbb', 'ccccccbbbb', '.bcccbbbb.', '.bbbbbbb..', '...bbb....'], SM)], 3, 3)
def blob():
    o = np.zeros((17, 46, 4), np.uint8); yy, xx = np.mgrid[0:17, 0:46]; q = ((xx - 22.5) / 23) ** 2 + ((yy - 8) / 8.5) ** 2 < 1; o[q] = (8, 12, 30, 255); n = np.zeros((17, 46, 3), np.float32); n[..., 1] = n[..., 2] = .707; put('bit/blob', (o, n, np.zeros((17, 46, 3), np.uint8)), 23, 8)
def pack(W=1024):
    fr = []
    for name, (F, ax, ay, fps) in SP.items():
        for i, (o, n, e) in enumerate(F):
            a = np.argwhere(o[..., 3] > 0); y0, x0 = a.min(0); y1, x1 = a.max(0) + 1; fr.append([name, i, o[y0:y1, x0:x1], n[y0:y1, x0:x1], e[y0:y1, x0:x1], ax - x0, ay - y0])
    fr.sort(key=lambda f: -f[2].shape[0]); x = y = 0; row = 0; pos = []; free = []
    for f in fr:
        h, w = f[2].shape[0] + 1, f[2].shape[1] + 1
        for sh in free:
            if sh[0] + w <= W and h <= sh[2]: pos.append((sh[0], sh[1])); sh[0] += w; break
        else: pos.append((0, y)); free.append([w, y, h]); y += h
    H = (y + 3) // 4 * 4; A = np.zeros((H, W, 4), np.uint8); N = np.zeros((H, W, 3), np.float32); E = np.zeros((H, W, 3), np.uint8); an = {}
    for f, (x, y) in zip(fr, pos): h, w = f[2].shape[:2]; A[y:y+h, x:x+w] = f[2]; N[y:y+h, x:x+w] = f[3]; E[y:y+h, x:x+w] = f[4]; an.setdefault(f[0], {})[f[1]] = [x, y, w, h, int(f[5]), int(f[6])]
    save8(OUT + 'world.png', A); save8(OUT + 'world_n.png', normals(N)); save8(OUT + 'world_e.png', E)
    J = {'sheet': {'image': 'world.png', 'n': 'world_n.png', 'e': 'world_e.png', 'w': W, 'h': H}, 'anims': {k: {'fps': SP[k][3], 'frames': [v[i] for i in sorted(v)]} for k, v in an.items()}}
    json.dump(J, open(OUT + 'world.json', 'w'), separators=(',', ':')); print('world', W, H, len(fr))
def caustics(S=128):
    """real caustics: photons refracted through a periodic wave surface, accumulated on a tile"""
    r = np.random.default_rng(4); n = 1400; g = (np.arange(n) + .5) / n * S; X, Y = np.meshgrid(g, g); dx = np.zeros_like(X); dy = np.zeros_like(X); 
    for _ in range(26): kx, ky = r.integers(-6, 7), r.integers(-6, 7); k = math.hypot(kx, ky); 
    for _ in range(30):
        kx, ky = r.integers(-6, 7), r.integers(-6, 7); k = math.hypot(kx, ky)
        if k < 1.5: continue
        a = 7.5 / k ** 1.25; p = np.cos((X * kx + Y * ky) / S * 6.2832 + r.uniform(0, 6.28)); dx += a * kx / k * p; dy += a * ky / k * p
    acc = np.histogram2d(((Y + dy) % S).ravel(), ((X + dx) % S).ravel(), bins=S, range=[[0, S], [0, S]])[0]; acc = acc / acc.mean(); v = np.clip((acc - .55) / 3.4, 0, 1) ** .7
    Image.fromarray((v * 15).round().astype(np.uint8) * 17).save(OUT + 'caustics.png', optimize=True)
def build_floor():
    raw = np.concatenate([np.fromfile(T + f, np.float32) for f in ('fa.raw', 'fb.raw')]); raw.tofile(T + 'full.raw'); o, n, e = pix.floor(T + 'full.raw', 960); q = e.max(-1) > 0; o[q] = e[q]
    a = np.dstack([o, np.where(q, 0, 255)]).astype(np.uint8); a = np.dstack([o, np.full(q.shape, 255)]).astype(np.uint8)[..., :3]; save8(OUT + 'floor.png', a); nn = normals(n); nn[..., 2] = np.where(q, 255, 0); save8(OUT + 'floor_n.png', nn)
if __name__ == '__main__':
    w = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if w in ('all', 'floor'): build_floor()
    fams = (platforms, columns, rocks, corals, anemones, vents, kelp, far, vent_decal, bits, blob)
    if w != 'floor':
        import pickle; C = T + 'props.pkl'; only = sys.argv[2:] if w == 'only' else None
        if only and os.path.exists(C): SP.update(pickle.load(open(C, 'rb')))
        else: caustics()
        for f in fams:
            if not only or f.__name__ in only: f()
        pickle.dump(SP, open(C, 'wb')); pack()
