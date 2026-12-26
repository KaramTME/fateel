#!/usr/bin/env python3
"""App icons from the Wick's sprite. Run after art/build.py: python3 art/ui/appicon.py"""
import json, math, os
from PIL import Image
P = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'client/public'); a = json.load(open(P + '/art/atlas.json')); sheet = a['sheets'][a['anims']['wick/uneasy']['sheet']]['image'].split('?')[0]; x, y, w, h = a['anims']['wick/uneasy']['frames'][0]
fish = Image.open(P + '/art/' + sheet).convert('RGBA').crop((x, y, x + w, y + h)); N = 128; im = Image.new('RGBA', (N, N)); T = ['#3574b6', '#265499', '#1a3a7c', '#12295f', '#0c1c46', '#081230']
for j in range(N):
    for i in range(N):
        d = math.hypot(i - 50, j - 48) / 19 + ((i + j) % 2) * .35; c = T[min(5, int(d))].lstrip('#'); im.putpixel((i, j), tuple(int(c[k:k + 2], 16) for k in (0, 2, 4)) + (255,))
sh = Image.new('RGBA', fish.size, (4, 8, 23, 255)); at = ((N - w) // 2, (N - h) // 2)
for dx, dy in ((2, 0), (-2, 0), (0, 2), (0, -2), (1, 1), (-1, 1), (1, -1), (-1, -1), (0, 4)): im.paste(sh, (at[0] + dx, at[1] + dy), fish)
im.paste(fish, at, fish); big = im.resize((512, 512), 0).convert('RGB')
big.save(P + '/icon-512.png', optimize=True)
for s in (180, 192): im.resize((s * 2, s * 2), 0).resize((s, s), Image.BOX).convert('RGB').save(f'{P}/icon-{s}.png', optimize=True)
