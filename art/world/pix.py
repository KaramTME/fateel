"""Raw shaded buffers -> palette-limited pixel art."""
import numpy as np
from PIL import Image
hx = lambda s: np.array([[int(c[i:i+2], 16) for i in (0, 2, 4)] for c in s.split()], np.float32)
R = {
 'silt':   hx('040a24 071335 0a1f4d 0d2e68 124184 1b579c 2a72b2 4391c5 6cb6d8 a6dcea'),
 'basalt': hx('070a1f 0c1437 14224f 1e3367 2d497f 416395 5b80ab 7fa3c2 b0cddb'),
 'pebble': hx('0a0d22 141a3a 212a52 34406b 4f5b80 717d98 98a3b2 c3cccf'),
 'shell':  hx('1a1836 34305a 5d5480 8d7e9c bba7ae dfd0c4 f6eedc'),
 'moss':   hx('07192a 0a2a3c 0e4150 155a5f 23786e 459a80 86c79a'),
}
FLOOR = ['silt', 'basalt', 'pebble', 'shell', 'moss', 'pebble']
B4 = (np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]]) + .5) / 16 - .5
def bayer(h, w): return np.tile(B4, (h // 4 + 1, w // 4 + 1))[:h, :w]
def ramp(shade, r, dith=.42):
    n = len(r); t = shade * (n - 1) + bayer(*shade.shape) * dith; return np.clip(np.rint(t), 0, n - 1).astype(int)
def clean(idx, it=1):
    """remove orphan pixels so shading reads as hand-placed clusters"""
    for _ in range(it):
        p = np.pad(idx, 1, mode='edge'); nb = np.stack([p[:-2,1:-1], p[2:,1:-1], p[1:-1,:-2], p[1:-1,2:]])
        lone = (nb != idx).all(0); s = np.sort(nb, 0); med = s[1]; idx = np.where(lone, med, idx)
    return idx
def save8(path, rgb, colors=256):
    im = Image.fromarray(rgb.astype(np.uint8)); u = np.unique(rgb.reshape(-1, rgb.shape[-1]), axis=0)
    if len(u) <= 256:
        im = im.quantize(256, method=Image.Quantize.FASTOCTREE if rgb.shape[-1] == 4 else Image.Quantize.MEDIANCUT, dither=0) if False else exact(rgb, u)
    im = im.convert('RGBA' if rgb.shape[-1] == 4 else 'RGB'); im.save(path, lossless=True, quality=100, method=6, exact=True)
def exact(rgb, u):
    c = rgb.shape[-1]; k = np.zeros(rgb.shape[:2], np.int64)
    for i in range(c): k = k * 256 + rgb[..., i].astype(np.int64)
    ku = np.zeros(len(u), np.int64)
    for i in range(c): ku = ku * 256 + u[:, i].astype(np.int64)
    o = np.argsort(ku); idx = np.searchsorted(ku[o], k); im = Image.fromarray(idx.astype(np.uint8), 'P'); us = u[o]
    im.putpalette(us[:, :3].astype(np.uint8).tobytes(), 'RGB')
    if c == 4: im.info['transparency'] = bytes(us[:, 3].astype(np.uint8).tolist())
    return im
def normals(n):
    """16x16-level normals, 256 colours: x right, y up"""
    q = lambda a: np.clip(np.rint((a * .5 + .5) * 15), 0, 15) * 17
    o = np.zeros(n.shape[:2] + (3,), np.uint8); o[..., 0] = q(n[..., 0]); o[..., 1] = q(n[..., 1]); return o
def floor(raw, w):
    d = np.fromfile(raw, np.float32).reshape(-1, w, 8); h = d.shape[0]; m = d[..., 1].astype(int); sh = d[..., 0]
    out = np.zeros((h, w, 3), np.float32)
    for k, name in enumerate(FLOOR):
        r = R[name]; g = {0: 1.02, 1: .8, 2: .8, 3: 1.05, 4: 1.0, 5: .9}[k]
        idx = clean(ramp(np.clip(sh * g, 0, 1), r)); out = np.where((m == k)[..., None], r[idx], out)
    e = np.clip(d[..., 5], 0, 1); em = np.where((e > .3)[..., None], hx('5c1320 96202a d63a2e f56a2c ffa23a')[np.clip((e * 5).astype(int), 0, 4)], 0)
    return out, d[..., 2:5], em
if __name__ == '__main__':
    import sys
    o, n, e = floor(sys.argv[1], int(sys.argv[2])); Image.fromarray(np.maximum(o, e).astype(np.uint8)).resize((o.shape[1]*2, o.shape[0]*2), 0).save(sys.argv[3])
