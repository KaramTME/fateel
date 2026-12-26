"""9-slice frames for panels, buttons, fields and tags, written as CSS variables (data URIs, so nothing flashes in late)."""
import base64, io, os, random
import numpy as np
from PIL import Image
rgb = lambda h, a=255: tuple(int(h.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)) + (a,)

def frame(n, rings, fill, cut=2, lip=0, lipcol=None, noise=0, seed=1, nick=None, tick=None, shadow=0):
    """rings: list of (top/left, bottom/right) colours from the outside in. cut: stepped corner size. lip: extra thickness below."""
    H = n + lip + shadow; im = np.zeros((H, n, 4), np.uint8); rnd = random.Random(seed); body = n
    def depth(x, y):
        a, b, c, d = x, y, n - 1 - x, body - 1 - y; e = min(a, b, c, d); corner = min(a, c) + min(b, d)
        return min(e, corner - cut)
    for y in range(body):
        for x in range(n):
            d = depth(x, y)
            if d < 0: continue
            lit = (y <= n - 1 - y and y <= min(x, n - 1 - x)) or (x < min(y, body - 1 - y) and x < n / 2)
            if d < len(rings): c = rings[d][0 if lit else 1]
            else:
                c = fill
                if noise and rnd.random() < noise: c = rnd.choice(nick or [fill])
            im[y, x] = rgb(c) if c else (0, 0, 0, 0)
    if lip:
        base = im.copy()
        for y in range(H):
            for x in range(n):
                if im[y, x, 3] == 0 or y >= body:
                    for k in range(1, lip + 1):
                        if 0 <= y - k < body and base[y - k, x, 3]: im[y, x] = rgb(rings[0][1] if k == lip or x in (0, n - 1) else lipcol); break
    if shadow:
        a = im[..., 3] > 0; s = np.roll(a, shadow, 0); im[s & ~a] = rgb('#01030a', 150)
    if tick:                       # small bright corner marks
        for x, y in ((cut + 2, 2), (2, cut + 2)):
            for X in (x, n - 1 - x):
                for Y in (y, body - 1 - y): im[Y, X] = rgb(tick)
    return im

def uri(im, k=4):          # stored at 4x so browsers that smooth border images still show square pixels
    im = im.repeat(k, 0).repeat(k, 1); b = io.BytesIO(); Image.fromarray(im).save(b, 'PNG', optimize=True); return 'url(data:image/png;base64,' + base64.b64encode(b.getvalue()).decode() + ')'

def noise(size, seed, base, specks, scan):
    im = np.zeros((size, size, 4), np.uint8); im[:] = rgb(base); r = random.Random(seed)
    for c, n in specks:
        for _ in range(n):
            x, y = r.randrange(size), r.randrange(size)
            for k in range(r.choice([1, 1, 2, 3])): im[y, (x + k) % size] = rgb(c)
    im[::2, :, :3] = np.maximum(0, im[::2, :, :3].astype(int) - scan)
    return im

def build(root):
    V = {}
    O = '#030713'
    V['panel'] = frame(24, [(O, O), ('#2f5c9c', '#1b3a72'), ('#0e1d47', '#0e1d47'), ('#16295c', '#070f28')], None, 3, tick='#4f9bd0', shadow=2)
    V['panel-hot'] = frame(24, [(O, O), ('#ffa23a', '#d63a2e'), ('#3d1420', '#3d1420'), ('#16295c', '#070f28')], None, 3, tick='#fff3c2', shadow=2)
    V['well'] = frame(15, [('#050a1c', '#294a86'), ('#03060f', '#0c1738')], '#070e26', 1)
    V['well-on'] = frame(15, [('#2fe0d0', '#2fe0d0'), ('#03060f', '#0c1738')], '#071430', 1)
    V['well-hot'] = frame(15, [('#ffa23a', '#ffa23a'), ('#2b0a12', '#1c0a20')], '#0d1024', 1)
    def btn(key, hi, face, lo, lip, hoverface, dither):
        V[key] = frame(15, [(O, O), (hi, lo)], face, 2, 3, lip, .06, 3, [dither]); V[key + '-h'] = frame(15, [(O, O), ('#ffffff', hi)], hoverface, 2, 3, lip, .06, 3, [dither])
        d = frame(15, [(O, O), (lo, lo)], face, 2, 1, lip, .06, 3, [dither]); V[key + '-d'] = np.vstack([np.zeros((2, 15, 4), np.uint8), d])
    btn('btn', '#3f77bb', '#17326b', '#122757', '#0a1738', '#20458c', '#1b3a78')
    btn('main', '#ffe389', '#ff9d33', '#e2702a', '#8a2a22', '#ffb648', '#ffab42')
    btn('good', '#93e58b', '#1f8a62', '#176c52', '#0b3a36', '#2aa574', '#239168')
    btn('bad', '#ff8a7a', '#b52a35', '#8c1f30', '#430f1f', '#d63a43', '#c02f3a')
    btn('on', '#c9fbf3', '#1ba7a8', '#14868d', '#0b4f62', '#2cc3bf', '#20b0ae')
    V['off'] = frame(15, [(O, O), ('#1a2a58', '#14224c')], '#0d1838', 2, 3, '#081026')
    V['tag'] = frame(9, [('#03060f', '#03060f'), ('#24407c', '#152a5a')], '#0a1536', 1); V['tag-me'] = frame(9, [('#03060f', '#03060f'), ('#a6fff0', '#1ba7a8')], '#0e5a68', 1); V['tag-hot'] = frame(9, [('#2b0a12', '#2b0a12'), ('#ffe389', '#e2702a')], '#b8381f', 1)
    V['chip'] = frame(9, [('#1d356e', '#132552')], '#0a1536', 1)
    V['tex'] = noise(64, 5, '#0a1433', [('#0c1839', 260), ('#08102b', 240), ('#0f1f48', 46), ('#142a5c', 9)], 2)
    V['tex-deep'] = noise(64, 9, '#060c22', [('#081029', 260), ('#04091b', 200), ('#0b1738', 30)], 1)
    d = np.zeros((2, 6, 4), np.uint8); d[0, :3] = rgb('#2b4f8d'); d[1, :3] = rgb('#050a1c'); V['dash'] = d
    s = np.zeros((2, 1, 4), np.uint8); s[1] = rgb('#000010', 46); V['scan'] = s
    V['nub'] = frame(9, [(O, O), ('#dff6fb', '#4f9bd0')], '#7fc6e4', 1)
    with open(os.path.join(root, 'client/src/frames.css'), 'w') as f:
        f.write('/* generated by art/ui/build.py */\n:root {\n' + ''.join(f'  --f-{k}: {uri(v, 1 if k in ('tex', 'tex-deep', 'dash', 'scan') else 4)};\n' for k, v in V.items()) + '}\n')
