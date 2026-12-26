#!/usr/bin/env python3
"""Cuts two crisp static weights from Handjet (OFL, Rosetta) for Arabic. Its letters are built from a 17-cell grid per em, so
at multiples of 17 device pixels every stroke lands exactly on the pixel grid once the outlines are nudged by half the extra weight.
Needs: pip install fonttools brotli. Run: python3 art/ui/fonts.py"""
import os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); SRC = ROOT + '/node_modules/@fontsource-variable/handjet/files/handjet-%s-full-normal.woff2'
OUT = ROOT + '/client/src/fonts'; os.makedirs(OUT, exist_ok=True)
ABOVE = [0x64b, 0x64c, 0x64e, 0x64f, 0x651, 0x652, 0x653, 0x654, 0x658]; BELOW = [0x64d, 0x650, 0x655, 0x656]
HEH = ['..###..', '..#.#..', '..#.#..', '..#.#..', '#######', '..#.#..', '..#.#..', '..###..']  # joined on both sides: two clear eyes, one on each side of the line (the original reads like a feh)
thin = {}
def cut(f, name, w):
    glyf, cmap, gs = f['glyf'], f.getBestCmap(), f.getGlyphSet()
    for code in ABOVE + BELOW:      # marks: one cell further from the letter, and never heavier than the regular weight
        if code not in cmap: continue
        n = cmap[code]
        if name == 'regular': rec = DecomposingRecordingPen(gs); gs[n].draw(rec); thin[n] = rec.value
        pen = TTGlyphPen(None); dy = 480 if code in ABOVE else -480
        for op, pts in thin[n]: getattr(pen, op)(*[(round(x), round(y + dy)) for x, y in pts])
        glyf[n] = pen.glyph()
    n = cmap[0xfeec]; pen = TTGlyphPen(None); side = 480 * (1 + (w - 400) / 500); o = (side - 480) / 2; d = 0
    for r, row in enumerate(HEH):
        for c, ch in enumerate(row):
            if ch != '#': continue
            x, y = c * 480 - o, (4 - r) * 480 - o; x0, y0, x1, y1 = (round(v) for v in (x, y, x + side, y + side)); pen.moveTo((x0, y0)); pen.lineTo((x0, y1)); pen.lineTo((x1, y1)); pen.lineTo((x1, y0)); pen.closePath()
    glyf[n] = pen.glyph(); f['hmtx'][n] = (480 * len(HEH[0]), 0)
for part in ('arabic', 'latin'):
    for name, w in (('regular', 650), ('bold', 900)):
        if part == 'latin': w -= 200          # punctuation stays lighter, or the gap above the dot of ! and : closes up
        f = instancer.instantiateVariableFont(TTFont(SRC % part), {'ELGR': 1, 'ELSH': 2, 'wght': w}); d = round((w - 400) * .48); g = f['glyf']
        if part == 'arabic': cut(f, name, w)
        for n in f.getGlyphOrder():
            gl = g[n]
            if gl.numberOfContours > 0: gl.coordinates.translate((d, d)); gl.coordinates.toInt(); gl.recalcBounds(g)
        sp = f.getBestCmap().get(0x20)
        if sp: f['hmtx'][sp] = (1440, 0)      # three cells: the original word space is loose for short interface text
        if part == 'latin':                   # only the punctuation that sits inside Arabic sentences
            from fontTools import subset
            o = subset.Options(); o.layout_features = ['*']; s = subset.Subsetter(o); s.populate(unicodes=[0x21, 0x28, 0x29, 0x2d, 0x2e, 0x3a, 0xab, 0xbb, 0x2026, 0x22]); s.subset(f); bang = f.getBestCmap()[0x21]; f['hmtx'][bang] = (f['hmtx'][bang][0] + 480, f['hmtx'][bang][1])  # room on the side of the word
        for r in f['name'].names:
            if r.nameID in (1, 3, 4, 6, 16): r.string = 'Fateel Pixel' if r.nameID != 6 else 'FateelPixel'
        f.flavor = 'woff2'; f.save(f'{OUT}/fateel-{part}-{name}.woff2')
