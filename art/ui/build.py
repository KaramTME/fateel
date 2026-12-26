#!/usr/bin/env python3
"""Interface art: icons, hearts, reaction faces, logo, panel frames. Run: python3 art/ui/build.py
Writes client/public/art/ui.png + ui.json (Atlas shape) and client/src/frames.css (9-slice frames as data URIs)."""
import json, math, os, random, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
def rgb(h, a=255): h = h.lstrip('#'); return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)
OUT = rgb('#040817')
RAMP = {  # five tones each: shadow, dark, base, light, glint
    'c': ['#0b4f62', '#12808d', '#2fe0d0', '#7df5e4', '#e4fffa'], 'b': ['#0c1c46', '#1a3a7c', '#3574b6', '#7fc6e4', '#dff6fb'],
    's': ['#1c2544', '#4c5a82', '#8794b3', '#bcc6d8', '#f2f6fb'], 'w': ['#1c2544', '#7b88a8', '#cfdcea', '#f1fbff', '#ffffff'],
    'g': ['#4a2a12', '#a8662a', '#f0b13f', '#ffd766', '#fff3c2'], 'e': ['#5c1320', '#b52a26', '#f56a2c', '#ffa23a', '#ffeaa0'],
    'r': ['#5c1320', '#96202a', '#e2413a', '#ff7d6b', '#ffd3c6'], 'k': ['#0b3a36', '#16705a', '#3fbf78', '#93e58b', '#e2ffd0'],
}
RAMP = {k: [rgb(x) for x in v] for k, v in RAMP.items()}

def blank(w, h): return np.zeros((h, w, 4), np.uint8)
def shade(rows, mats):
    """Letters are materials lit from the upper left; digits pick a fixed tone of the first material."""
    h, w = len(rows), max(map(len, rows)); g = [r.ljust(w, '.') for r in rows]; im = blank(w, h)
    at = lambda x, y: g[y][x] if 0 <= x < w and 0 <= y < h else '.'
    for y in range(h):
        for x in range(w):
            c = g[y][x]
            if c == '.': continue
            if c == 'o': im[y, x] = OUT; continue
            if c.isdigit(): im[y, x] = RAMP[mats[0]][int(c) - 1]; continue
            diff = lambda n: n in '.o1' or (n != c and not n.isdigit())
            u, l, d, r = diff(at(x, y - 1)), diff(at(x - 1, y)), diff(at(x, y + 1)), diff(at(x + 1, y))
            t = 1 if d or r else 2
            if u or l: t = 2 if d and r else 3
            if u and l: t = 3 if d or r else 4
            im[y, x] = RAMP[c][t]
    return edge(im)
def edge(im, col=OUT):
    a = im[..., 3] > 0; p = np.pad(a, 1); n = p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    out = im.copy(); out[n & ~a] = col; return out
def put(dst, src, x, y):
    h, w = src.shape[:2]; H, W = dst.shape[:2]; x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
    if x1 <= x0 or y1 <= y0: return dst
    s = src[y0 - y:y1 - y, x0 - x:x1 - x]; m = s[..., 3] > 0; dst[y0:y1, x0:x1][m] = s[m]; return dst
def tones(rows, cols):
    im = blank(max(map(len, rows)), len(rows))
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c in cols: im[y, x] = rgb(cols[c])
    return im

ANIMS = {}  # name -> (fps, loop, ax, ay, [frames])
def add(name, frames, fps=1, loop=True):
    frames = frames if isinstance(frames, list) else [frames]; h, w = frames[0].shape[:2]; ANIMS[name] = (fps, loop, w // 2, h, frames)

def icons():
    name = mats = None; rows = []
    for line in open(os.path.join(HERE, 'icons.txt'), encoding='utf8').read().split('\n') + ['@']:
        if line.startswith('#') or not line: continue
        if not line.startswith('@'): rows.append(line); continue
        if name: add('icon/' + name, shade(rows, mats))
        p = line[1:].split(); name, mats, rows = (p[0], p[1:], []) if p else (None, None, [])

HEART = ['................', '...ooo...ooo....', '..o444o.o333o...', '.o45543o33332o..', '.o45443333332o..', '.o44333333322o..', '.o43333333322o..', '.o33333333222o..',
         '..o333333222o...', '...o3333221o....', '....o33221o.....', '.....o321o......', '......o1o.......', '.......o........', '................', '................']
BIG = ['..oooo...oooo...', '.o4444o.o3333o..', 'o4555443o33333o.', 'o4554433333333o.', 'o4544333333332o.', 'o4433333333332o.', 'o4333333333322o.', 'o3333333333322o.',
       '.o33333333322o..', '..o333333322o...', '...o3333322o....', '....o33322o.....', '.....o332o......', '......o2o.......', '.......o........', '................']
SMALL = ['.ooo.ooo.', 'o455o333o', 'o5443333o', 'o4333332o', 'o3333322o', '.o33322o.', '..o322o..', '...o2o...', '....o....']
pal = lambda *c: dict(zip('o12345', c))
RED = pal('#23060f', '#6d1526', '#a8222e', '#e8413c', '#ff8272', '#fff0e6'); HOT = pal('#3a0a14', '#a8222e', '#e8413c', '#ff6a55', '#ffb09a', '#ffffff')
GOLD = pal('#2a1607', '#8a5420', '#c98a34', '#f5bd45', '#ffe389', '#fffbe0'); EMPTY = pal('#04081a', '#2a3d78', '#24356b', '#13204a', '#0d1738', '#0a1230')
def hearts():
    for tag, rows, big, size in (('', HEART, BIG, 24), ('_s', SMALL, SMALL, 17)):
        n = tones(rows, RED); add(f'icon/heart{tag}', [n, tones(big, HOT), n, tones(big, RED if big is BIG else HOT)] + [n] * 7, 9)
        add(f'icon/heart{tag}_empty' if tag else 'icon/heart_empty', tones(rows, EMPTY)); add(f'icon/heart{tag}_gold' if tag else 'icon/heart_gold', tones(rows, GOLD))
        hot = tones(rows, HOT); w = n.shape[1]; off = (size - w) // 2; mid, k = (7, 1) if w == 16 else (4, .6); crack = [0, 1, 0, -1, 0, 1, 1, 0, -1, 0, 0, 1, 0, 0, 0, 0]
        white = n.copy(); white[white[..., 3] > 0] = rgb('#ffffff'); fr = [put(blank(size, size), white, off, off), put(blank(size, size), hot, off, off)]
        for i in range(8):
            f = blank(size, size); gap = [1, 1, 2, 3, 4, 5, 6, 7][i]; drop = [0, 0, 0, 1, 2, 4, 6, 9][i]; L, R = n.copy(), n.copy()
            for y in range(n.shape[0]): m = mid + crack[y]; L[y, m:] = 0; R[y, :m] = 0
            L, R = edge(L), edge(R)
            if i >= 4: q = np.indices(L.shape[:2]).sum(0); keep = q % 2 == 0 if i >= 6 else q % 4 != 0; L[~keep] = 0; R[~keep] = 0
            put(f, L, off - round(gap * k), off + round(drop * k)); fr.append(put(f, R, off + round(gap * k), off + round(drop * k * 1.3)))
        add(f'icon/heart{tag}_break', fr + [blank(size, size)], 14, False)
        fr = []; gold, empty = tones(rows, GOLD), tones(rows, EMPTY); hh = gold.shape[0]
        for i in range(12):
            f = blank(size, size); b = empty.copy(); cut = hh - round(hh * min(1, (i + 1) / 6)); b[cut:] = gold[cut:]
            if i == 6: b = white
            if i > 6: b = hot if i < 9 else n
            put(f, b, off, off - (1 if 5 < i < 9 else 0))
            if 5 < i < 11:
                r = (i - 5) * size / 12; c = size / 2 - .5
                for a in range(8):
                    x, y = round(c + math.cos(a * math.pi / 4 + .2) * r), round(c + math.sin(a * math.pi / 4 + .2) * r)
                    if 0 <= x < size and 0 <= y < size: f[y, x] = rgb(['#fff3c2', '#ffd766', '#ffa23a', '#f56a2c', '#96202a'][i - 6])
            fr.append(f)
        add(f'icon/heart{tag}_refill', fr, 14, False)

def ball(cx, cy, rx, ry, ramp, w=24, h=24):
    im = blank(w, h); T = [rgb(x) for x in ramp]
    for y in range(h):
        for x in range(w):
            u, v = (x + .5 - cx) / rx, (y + .5 - cy) / ry; d = u * u + v * v
            if d > 1: continue
            q = (-.5 * u - .7 * v + math.sqrt(1 - d) * .75) / 1.14 * 4.2 + ((x + y) % 2 - .5) * .28; im[y, x] = T[max(0, min(4, int(q + .8)))]
    return im
INK = '#0a0c20'
FC = {'k': INK, 'w': '#ffffff', 'r': '#d63a5a', 't': '#8fe6ff', 'T': '#e8fdff', 'm': '#5c1320'}
stamp = lambda im, x, y, rows, cols=FC: put(im, tones(rows, cols), x, y)
def faces():
    """A family of small trench dwellers, 24x24: pufferfish, vent flame, pale eel, crab, anglerfish skull, sleeping slug."""
    fr = []
    for i in range(6):
        dy = [0, 1, 2, 1, 0, -1][i]; im = blank(24, 24)
        for a in range(10):
            t = a * math.pi / 5 + .3; im[int(max(0, min(23, 13 + dy + math.sin(t) * 9.6))), int(max(0, min(23, 12 + math.cos(t) * 10.6)))] = rgb('#c9762a')
        put(im, ball(12, 13 + dy, 9.6, 8.6 - .3 * dy, ['#7a3f12', '#c9762a', '#f5b23c', '#ffd766', '#fff3c2']), 0, 0)
        stamp(im, 5, 9 + dy, ['.kk.', 'k..k']); stamp(im, 15, 9 + dy, ['.kk.', 'k..k']); stamp(im, 7, 13 + dy, ['kkkkkkkkkk', 'kwwwwwwwwk', '.kmmmmmmk.', '.kmrrrrmk.', '..kkkkkk..'])
        for s in (2, 20): stamp(im, s, 11 + dy + (i % 3), ['tT', 'tt'])
        fr.append(edge(im))
    add('react/0', fr, 10); fr = []
    for i in range(8):
        im = blank(24, 24)
        for y in range(2, 23):
            for x in range(24):
                v = (22.5 - y) / 21; sway = math.sin(i * math.pi / 4 + v * 5) * 2.2 * v
                half = 8.4 * math.sqrt(max(0, 1 - v)) * (.72 + .5 * math.sin(math.pi * min(1, v * 1.5 + .25))) + (1.1 * math.sin(i * math.pi / 2 + y * 1.3) if v > .3 else 0)
                d = abs(x + .5 - 12 - sway) / max(.6, half)
                if d < 1: q = d * .85 + v * .55; im[y, x] = rgb('#fff3c2' if q < .3 else '#ffd766' if q < .55 else '#ffa23a' if q < .78 else '#f56a2c' if q < 1.02 else '#d63a2e')
        stamp(im, 8, 13, ['kk..kk', 'kk..kk', 'wk..wk', '......', '.kkkk.', '..kk..'], {'k': '#5c1320', 'w': '#ffffff'}); fr.append(edge(im, rgb('#2b0a12')))
    add('react/1', fr, 11); fr = []
    for i in range(4):
        j = [-1, 0, 1, 0][i]; im = put(blank(24, 24), ball(12 + j * .5, 11.5, 7.6, 10.4, ['#1a3a7c', '#3574b6', '#7fc6e4', '#c6f0f4', '#ffffff']), 0, 0); s = 1 if j > 0 else 0
        stamp(im, 7 + s, 5, ['.www..www.', 'wwwwwwwwww', 'wkkwwwwkkw', 'wkkw..wkkw', '.ww....ww.']); stamp(im, 9 + s, 12 - (i % 2), ['.kkkk.', 'kmmmmk', 'kmmmmk', 'kmmmmk', 'kmrrmk', 'kmrrmk', '.kkkk.'])
        A = ['.bb.', 'bBBb', 'bBBb', 'bBb.', '.bb.', '.bb.', '.bb.']; stamp(im, 2, 12 + i % 2, A, {'b': '#3574b6', 'B': '#c6f0f4'}); stamp(im, 18, 12 + i % 2, [r[::-1] for r in A], {'b': '#3574b6', 'B': '#c6f0f4'}); fr.append(edge(im))
    add('react/2', fr, 14); fr = []
    CL = ['.rr..rr.', 'rRr..rRr', 'rRRr.rRr', 'rRRRrRRr', '.rRRRRr.', '..rrrr..', '..rRr...', '...rr...']; CR = [r[::-1] for r in CL]; C = {'r': '#b52a26', 'R': '#ff7d4c'}
    for i in range(6):
        g = [5, 3, 1, 0, 1, 3][i]; im = put(blank(24, 24), ball(12, 17.5, 8, 5.6, ['#5c1320', '#96202a', '#e2413a', '#ff8a5c', '#ffd3a0']), 0, 0)
        stamp(im, 7, 14, ['ww......ww', 'wk......kw', '..........', '...kkkk...', '....kk....']); stamp(im, 4 - g, 3 + (g > 3), CL, C); stamp(im, 12 + g, 3 + (g > 3), CR, C)
        if g == 0:
            for x, y in ((11, 0), (12, 0), (7, 1), (16, 1), (2, 5), (21, 5)): im[y, x] = rgb('#ffeaa0')
        fr.append(edge(im))
    add('react/3', fr, 12); fr = []
    for i in range(6):
        jaw = [0, 1, 2, 1, 2, 1][i]; im = put(blank(24, 24), ball(12, 9.5, 9.2, 8.2, ['#364265', '#7b88a8', '#cfdcea', '#f1fbff', '#ffffff']), 0, 0)
        stamp(im, 6, 16, ['BBBBBBBBBBBB', 'bBkBBkBBkBBb'], {'B': '#cfdcea', 'b': '#7b88a8', 'k': INK}); stamp(im, 6, 18 + jaw, ['bBkBBkBBkBBb', '.bBBBBBBBBb.', '..bbbbbbbb..'], {'B': '#a9b3c8', 'b': '#7b88a8', 'k': INK})
        for x in (5, 14): stamp(im, x, 7, ['.kkk.', 'kkkkk', 'kkkkk', 'kkkkk', '.kkk.']); im[9, x + 2] = rgb('#ffa23a' if i % 3 else '#ffeaa0'); im[10, x + 2] = rgb('#d63a2e')
        stamp(im, 11, 13, ['kk', 'kk']); fr.append(edge(im))
    add('react/4', fr, 9); fr = []
    for i in range(8):
        b = [0, 0, 1, 1, 2, 2, 1, 1][i]; im = put(blank(24, 24), ball(11, 16 - b * .3, 9.4, 6.4 + b * .35, ['#1c1140', '#35206f', '#7a55cc', '#a983ea', '#dcc4ff']), 0, 0)
        stamp(im, 5, 14, ['k..k...k..k', '.kk.....kk.']); stamp(im, 10, 18, ['kk']); im = edge(im); r = [1.2, 1.6, 2.2, 2.8, 3.2, 2.8, 2.2, 1.6][i]
        put(im, ball(15.5 + r * .6, 18.5, r, r, ['#2a7fa0', '#4f9bd0', '#7fe0ee', '#c8f8ff', '#ffffff']), 0, 0)
        for k in range(2): t = (i + k * 4) % 8; stamp(im, 15 + t // 3 + t % 2, 7 - t, ['zzz', '..z', '.z.', 'zzz'], {'z': '#c8f8ff' if t < 6 else '#4f9bd0'})
        fr.append(im)
    add('react/5', fr, 6)

def lettering():
    """The wordmark: fateel means wick, so the stem of its last letter burns."""
    W, H = 132, 69; m = np.zeros((H, W), bool); T = 9; base = 52
    def box(x0, y0, x1, y1, cut=2):
        for y in range(y0, y1):
            for x in range(x0, x1): m[y, x] |= min(x - x0, x1 - 1 - x) + min(y - y0, y1 - 1 - y) >= cut
    box(100, 26, 126, base, 4); m[34:41, 108:118] = False; m[33:42, 109:117] = False   # feh and its eye
    box(30, base - T, 124, base, 0); box(78, 30, 87, base); box(55, 34, 64, base)        # the line, teh, yeh
    box(30, 6, 39, 66); box(6, 57, 39, 68, 3); box(6, 44, 15, 68, 3)                     # lam: stem and bowl
    box(109, 13, 117, 21, 1); box(72, 16, 80, 24, 1); box(85, 16, 93, 24, 1); box(49, base + 7, 57, base + 15, 1); box(62, base + 7, 70, base + 15, 1)
    p, D = 6, 5; M = np.pad(m, p); H, W = M.shape; im = blank(W, H + D); full = np.zeros((H + D, W), bool)
    for d in range(D + 1): full[d:H + d] |= M
    mv = lambda a, dx, dy: np.roll(np.roll(a, dy, 0), dx, 1); fat = lambda a: a | mv(a, 1, 0) | mv(a, -1, 0) | mv(a, 0, 1) | mv(a, 0, -1)
    im[mv(full, 3, 0)] = rgb('#d63a5a'); im[mv(full, -3, 0)] = rgb('#1296a0'); im[fat(full)] = rgb('#040817'); rnd = random.Random(7)
    T5 = ['#f4fffd', '#c9fbf3', '#8df0e4', '#52dcd4', '#35b9c4', '#2790b0']
    for y in range(H + D):
        for x in range(W):
            if not full[y, x]: continue
            if y >= H or not M[y, x]: im[y, x] = rgb('#0e3a5c' if (y + x) % 7 else '#0b2d4a'); continue
            v = (y - p) / (H - 2 * p); c = T5[max(0, min(5, int(v * 5 + (x + y) % 2 * .35)))]
            if not M[y - 1, x]: c = '#ffffff'
            elif not M[y, x - 1]: c = '#d8fff8' if v < .6 else '#7de6e2'
            elif not M[y + 1, x]: c = '#1f7a9c'
            elif not M[y, x + 1]: c = '#2f9fb4'
            elif rnd.random() < .025: c = '#2f9fb4' if v < .7 else '#1f7a9c'
            t = (y - p - 6) / 30 + (x + y) % 2 * .1
            if p + 30 <= x < p + 39 and t < .95: c = '#fff3c2' if t < .16 else '#ffd766' if t < .36 else '#ffa23a' if t < .6 else '#f56a2c'
            im[y, x] = rgb(c)
    add('logo/word', im); fr = []
    for i in range(8):
        f = blank(33, 33); rnd = random.Random(i + 3)
        for a in range(12):
            t = a * math.pi / 6 + (i % 3) * .26
            for r in range(3, int((13 if a % 3 == 0 else 8) * (.7 + .4 * rnd.random()))):
                if (r + i) % 4 != 3: f[round(16 + math.sin(t) * r), round(16 + math.cos(t) * r)] = rgb('#fff3c2' if r < 5 else '#ffd766' if r < 8 else '#ffa23a' if r < 10 else '#f56a2c')
        fr.append(put(f, ball(16.5, 16.5, 4.4, 4.4, ['#ffa23a', '#ffd766', '#fff3c2', '#ffffff', '#ffffff'], 33, 33), 0, 0))
    add('logo/spark', fr, 14)

def pack():
    order = sorted(((n, i, f) for n, a in ANIMS.items() for i, f in enumerate(a[4])), key=lambda t: (-t[2].shape[0], t[0], t[1])); W = 512; x = y = row = 0; pos = {}
    for n, i, f in order:
        h, w = f.shape[:2]
        if x + w > W: x, y, row = 0, y + row, 0
        pos[n, i] = (x, y, w, h); x += w; row = max(row, h)
    sheet = blank(W, y + row)
    for n, i, f in order: x, yy, w, h = pos[n, i]; sheet[yy:yy + h, x:x + w] = f
    out = os.path.join(ROOT, 'client/public/art'); Image.fromarray(sheet).save(os.path.join(out, 'ui.png'), optimize=True)
    js = {'sheets': {'ui': {'image': 'ui.png', 'w': W, 'h': int(sheet.shape[0])}}, 'anims': {n: {'sheet': 'ui', 'fps': a[0], 'loop': a[1], 'ax': a[2], 'ay': a[3], 'frames': [list(pos[n, i]) for i in range(len(a[4]))]} for n, a in ANIMS.items()}}
    json.dump(js, open(os.path.join(out, 'ui.json'), 'w'), separators=(',', ':')); return sheet

if __name__ == '__main__':
    icons(); hearts(); faces(); lettering(); s = pack()
    import frames; frames.build(ROOT)
    if len(sys.argv) > 1:
        im = Image.new('RGBA', (s.shape[1], s.shape[0]), rgb('#0c1c46')); im.alpha_composite(Image.fromarray(s)); im.resize((im.width * 3, im.height * 3), 0).convert('RGB').save(sys.argv[1])
