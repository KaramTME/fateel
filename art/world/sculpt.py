"""Python side of props.c: build primitive lists, get pixel sprites (rgba, normals, emissive)."""
import ctypes, os, subprocess, math, numpy as np
from pix import R, hx, clean, ramp
D = os.path.dirname(os.path.abspath(__file__)); SO = '/tmp/world_props.so'
if not os.path.exists(SO) or os.path.getmtime(SO) < max(os.path.getmtime(D + '/props.c'), os.path.getmtime(D + '/common.h')):
    subprocess.check_call(['gcc', '-O3', '-march=native', '-ffast-math', '-fopenmp', '-shared', '-fPIC', D + '/props.c', '-o', SO, '-lm'])
lib = ctypes.CDLL(SO); FP = ctypes.POINTER(ctypes.c_float)
R.update({
 'coralr': hx('1c0a2c 3c1140 661a58 96246d c93f7e ec6a92 ffa3b4'), 'corala': hx('1c1024 40182e 6e2a34 a44634 d6713a f3a350 ffd98a'),
 'coralv': hx('0e0f33 1f1a52 35297a 553fa3 7a5fca a48be8 d3c0fa'), 'coralt': hx('061a2c 0a3346 0f5663 188484 2fb5a4 74e0c4 c6fbe4'),
 'chim': hx('0c0a1a 1a1430 2c2144 413357 5b4a6c 7c6a82 a4949c'), 'white': hx('14183a 2c3563 4f5f92 7f93bb b2c4d8 e4eef2'),
 'whale': hx('071029 0c1d42 14305f 1f4980 32689f 5590bd 8dbdd6'), 'kelp': hx('051a22 08302f 0f4b40 1b6e50 34955f 66bb70 a9dc8c'),
 'wood': hx('0a0c1c 16182c 262640 3a3650 544a5c 74665e 988a72'),
})
R['ped'] = hx('060a1c 0a1430 112450 1b3d75 2f619b 5190ba 86bfd4 c9ecee')
MATS = ['basalt', 'moss', 'shell', 'coralr', 'corala', 'coralv', 'coralt', 'chim', 'white', 'whale', 'kelp', 'wood', 'pebble', 'ped']
class Sculpt:
    def __init__(s): s.p = []
    def add(s, t, mat, a, b=(0, 0, 0), r0=0, r1=0, k=0, amp=0, freq=.1, seed=1, x=0):
        if t == 0: c, rad = a, max(b) + amp * 2
        elif t == 1: c = [(a[i] + b[i]) / 2 for i in range(3)]; rad = math.dist(a, b) / 2 + max(r0, r1) + amp * 2
        elif t == 2: c = (a[0], a[1], a[2] / 2); rad = math.hypot(max(b[0], b[1]) + r0, a[2] / 2 + r1) + 3
        elif t == 3: c, rad = a, r0 + r1 + amp * 2
        elif t == 4: c, rad = a, math.sqrt(sum(q * q for q in b)) + r0 + amp * 2
        elif t == 6: c = (a[0], a[1], a[2] / 2); rad = math.hypot(b[0] * 1.2, a[2] / 2) + 3
        else: c = (a[0] + b[0] / 2, a[1], a[2] + b[2] / 2); rad = math.hypot(r0 + abs(b[0]), b[2] / 2 + 3) + 3
        s.p.append([t, MATS.index(mat), k, amp, freq, *a, *b, r0, r1, seed, x, 0, *c, rad]); return s
    def ball(s, m, c, r, **k): return s.add(0, m, c, (r, r, r) if np.isscalar(r) else r, **k)
    def cap(s, m, a, b, r0, r1=None, **k): return s.add(1, m, a, b, r0, r0 if r1 is None else r1, **k)
    def raw(s, W, H, ax, ay, Q=3, pitch=math.pi / 4, ground=1, mossy=None):
        P = np.array(s.p, np.float32); assert P.shape[1] == 20; out = np.zeros((H, W, 9), np.float32); mo = np.zeros(16, np.float32)
        for k, v in (mossy or {}).items(): mo[MATS.index(k)] = v
        lib.render(P.ctypes.data_as(FP), len(P), W, H, ctypes.c_float(ax), ctypes.c_float(ay), Q, ctypes.c_float(pitch), ground, mo.ctypes.data_as(FP), out.ctypes.data_as(FP)); return out
    def draw(s, W, H, ax, ay, gain=1., dith=.35, **k): return shade(s.raw(W, H, ax, ay, **k), gain, dith)
def shade(d, gain=1., dith=.35, em='5c1320 96202a d63a2e f56a2c ffa23a ffd766', cl=1):
    h, w = d.shape[:2]; a = d[..., 7] > 0; m = d[..., 1].astype(int); out = np.zeros((h, w, 4), np.uint8); e = np.zeros((h, w, 3), np.uint8)
    for k in np.unique(m[a]):
        r = R[MATS[k]]; idx = ramp(np.clip(d[..., 0] * gain, 0, 1), r, dith); idx = clean(idx, cl) if cl else idx; q = a & (m == k); out[q, :3] = r[idx[q]]
    out[a, 3] = 255; E = hx(em); q = a & (d[..., 5] > .12); c = E[np.clip((d[..., 5] * len(E)).astype(int), 0, len(E) - 1)][q]; out[q, :3] = c; e[q] = c
    return out, d[..., 2:5].copy(), e
