#!/usr/bin/env python3
"""Cuts two crisp static weights from Handjet (OFL, Rosetta) for Arabic. Its letters are built from a 17-cell grid per em, so
at multiples of 17 device pixels every stroke lands exactly on the pixel grid once the outlines are nudged by half the extra weight.
Needs: pip install fonttools brotli. Run: python3 art/ui/fonts.py"""
import os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); SRC = ROOT + '/node_modules/@fontsource-variable/handjet/files/handjet-%s-full-normal.woff2'
OUT = ROOT + '/client/src/fonts'; os.makedirs(OUT, exist_ok=True)
for part in ('arabic', 'latin'):
    for name, w in (('regular', 650), ('bold', 900)):
        f = instancer.instantiateVariableFont(TTFont(SRC % part), {'ELGR': 1, 'ELSH': 2, 'wght': w}); d = round((w - 400) * .48); g = f['glyf']
        for n in f.getGlyphOrder():
            gl = g[n]
            if gl.numberOfContours > 0: gl.coordinates.translate((d, d)); gl.coordinates.toInt(); gl.recalcBounds(g)
        sp = f.getBestCmap().get(0x20)
        if sp: f['hmtx'][sp] = (1440, 0)      # three cells: the original word space is loose for short interface text
        if part == 'latin':                   # only the punctuation that sits inside Arabic sentences
            from fontTools import subset
            o = subset.Options(); o.layout_features = ['*']; s = subset.Subsetter(o); s.populate(unicodes=[0x21, 0x28, 0x29, 0x2d, 0x2e, 0x3a, 0xab, 0xbb, 0x2026, 0x22]); s.subset(f)
        for r in f['name'].names:
            if r.nameID in (1, 3, 4, 6, 16): r.string = 'Fateel Pixel' if r.nameID != 6 else 'FateelPixel'
        f.flavor = 'woff2'; f.save(f'{OUT}/fateel-{part}-{name}.woff2')
