#!/usr/bin/env python3
"""Cuts the game's Arabic pixel face from Handjet (OFL, Rosetta) at two weights.
Letters live on a 17-cell grid per em, so multiples of 17 device pixels are perfectly crisp. Handjet leaves one cell between a dot and
its letter, which closes up in heavy weights, so every glyph is taken apart into cells here and dots, hamzas, shaddas and vowels are
moved until at least one full cell of air is left around them in the bold. A few letters whose eyes would fill in are redrawn.
Needs: pip install fonttools brotli. Run: python3 art/ui/fonts.py"""
import os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); SRC = ROOT + '/node_modules/@fontsource-variable/handjet/files/handjet-%s-full-normal.woff2'
OUT = ROOT + '/client/src/fonts'; os.makedirs(OUT, exist_ok=True); U = 480; AIR = 3  # distance between cell indexes that leaves one empty cell between two bold strokes
inst = lambda part, w: instancer.instantiateVariableFont(TTFont(SRC % part), {'ELGR': 1, 'ELSH': 2, 'wght': w})

def art(rows, top): return [(x, top - r) for r, row in enumerate(rows) for x, ch in enumerate(row) if ch == '#']
HAMZA = ['.###', '#...', '#...', '####']; SHADDA = ['#..#..#', '#..#..#', '.##.##.']; MADDA = ['.##...#', '#..###.']
HEH_MID = art(['..####..', '..#..#..', '..#..#..', '..#..#..', '########', '..#..#..', '..#..#..', '..####..'], 4), 8
HEH_INIT = art(['....####.', '...#.#..#', '..#..#..#', '..#..#..#', '..#..#..#', '..#..#..#', '########.'], 6), 10
MARKS = {0x64b: ['####', '....', '####'], 0x64d: ['####', '....', '####'], 0x64e: ['####'], 0x650: ['####'], 0x64f: ['.##.', '#..#', '.###', '...#', '..#.'], 0x651: SHADDA, 0x652: ['.##.', '#..#', '#..#', '.##.'], 0x653: MADDA, 0x654: HAMZA, 0x655: HAMZA}
BELOW = {0x64d, 0x650, 0x655}

def cells(gs, n):
    pen = DecomposingRecordingPen(gs); gs[n].draw(pen); out, cur = [], []
    for op, a in pen.value:
        if op == 'moveTo': cur = list(a)
        elif op == 'closePath': out.append((min(p[0] for p in cur) / U, min(p[1] for p in cur) / U))
        else: cur += list(a)
    return sorted(set(out))
def parts(cs):
    left, out = set(cs), []
    while left:
        todo = [left.pop()]; comp = []
        while todo:
            c = todo.pop(); comp.append(c); near = [o for o in left if max(abs(o[0] - c[0]), abs(o[1] - c[1])) <= 1.01]
            left.difference_update(near); todo += near
        out.append(comp)
    return sorted(out, key=len, reverse=True)
far = lambda a, b: all(max(abs(x - u), abs(y - v)) >= AIR for x, y in a for u, v in b)
mid = lambda c: (min(x for x, _ in c) + max(x for x, _ in c)) / 2

def respace(cs, adv):
    """-> body cells, thin cells (hamza, madda), advance, how far the letter moved right"""
    comps = [q for p in parts(cs) for q in ([[c] for c in p] if len(p) == 3 and len({y for _, y in p}) == 2 else [p])]  # three dots touch corner to corner in the original
    body = [c for p in comps for c in p if len(p) >= 4 or len(comps) == 1]; dots = [p[0] for p in comps if len(p) == 1 and len(comps) > 1]; body += [c for p in comps for c in p if 1 < len(p) < 4]
    big = comps[0]; top, bot = max(y for _, y in big), min(y for _, y in big); thin = []; move = 0
    for p in comps[1:]:                                    # hamza or madda drawn into the letter
        if 4 <= len(p) <= 9 and (min(y for _, y in p) > top - 1 or max(y for _, y in p) < bot + 1 or len(comps) == 2 and min(y for _, y in p) >= top - 2):
            up = sum(y for _, y in p) / len(p) > (top + bot) / 2; body = [c for c in body if c not in p]; shape = art(MADDA if max(x for x, _ in p) - min(x for x, _ in p) >= 4 else HAMZA, 0)
            dx = round(mid(p) - mid(shape)); k = 0; place = lambda k: [(x + dx, (top + 2 + k - min(b for _, b in shape) + y) if up else (bot - 2 - k + y)) for x, y in shape]
            while not all(max(abs(x - u), abs(y - v)) >= (2.5 if abs(x - u) > 1 else AIR) for x, y in place(k) for u, v in body) and k < 9: k += 1
            thin += place(k)
    rows = {}
    for x, y in dots: rows.setdefault(y, []).append(x)
    above = {y: xs for y, xs in rows.items() if y > (0 if bot >= 0 else -1)}; below = {y: xs for y, xs in rows.items() if y not in above}; out = []
    for grp, sgn in ((above, 1), (below, -1)):
        if not grp: continue
        pts = [(x, y) for y, xs in grp.items() for x in xs]; pair = next((sorted(xs) for xs in grp.values() if len(xs) == 2), None)
        if pair and pair[1] - pair[0] < AIR:               # two and three dots: spread the pair, lift the third
            y0 = next(y for y, xs in grp.items() if len(xs) == 2); a = pair[0]; pts = [(a, y0), (a + 3, y0)] + [(a + 1.5, y0 + 3 * (1 if y > y0 else -1)) for y, xs in grp.items() if len(xs) == 1]
        if sgn < 0 and any(v < min(y for _, y in pts) - 0.5 for u, v in body):  # jeem: the dot sits inside the bowl, so make the bowl deeper
            cut = min(y for _, y in pts); col = {u for u, v in body if v == cut}; body = [(u, v - 2 if v < cut else v) for u, v in body] + [(u, cut - k) for u in col for k in (0, 1, 2) if (u, cut - k) not in body]; body = sorted(set(body)); pts = [(x, y - 1) for x, y in pts]
            pts = min(([(x + d, y) for x, y in pts] for d in (0, 1, 2)), key=lambda q: not far(q, body))
        else:
            for _ in range(5):
                if far(pts, body): break
                pts = [(x, y + sgn) for x, y in pts]
        out.append(pts)
    dots = [p for g in out for p in g]
    if dots and adv <= 5 and any(len({x for x, _ in g}) > 1 for g in out):  # narrow teeth get one more cell of line so neighbours' dots stay apart
        body = [(x + 1, y) for x, y in body] + [(0, 0)]; dots = [(x + 1, y) for x, y in dots]; adv += 1; move = 1
        lo = min(x for x, _ in dots); dots = [(x - (lo - 1), y) for x, y in dots]
    return body, dots, thin, adv, move

def build(name, e):
    f = inst('arabic', 400); gs, glyf, hmtx = f.getGlyphSet(), f['glyf'], f['hmtx']; cmap = f.getBestCmap(); names = {n: u for u, n in cmap.items()}; made = {}; shift = {}
    marks = {cmap[u]: u for u in MARKS if u in cmap}; low = {cmap[u] for u in BELOW if u in cmap}
    def write(n, fat, slim, adv):
        pen = TTGlyphPen(None)
        for cs, g in ((fat, e), (slim, 0)):
            for x, y in sorted(set(cs)):
                x0, y0, x1, y1 = (round(v * U) for v in (x - g + e, y - g + e, x + 1 + g + e, y + 1 + g + e)); pen.moveTo((x0, y0)); pen.lineTo((x0, y1)); pen.lineTo((x1, y1)); pen.lineTo((x1, y0)); pen.closePath()
        glyf[n] = pen.glyph(); g = glyf[n]; g.recalcBounds(glyf); hmtx[n] = (round(adv * U), g.xMin if g.numberOfContours else 0); made[n] = fat + slim
    src = {n: (cells(gs, n), hmtx[n][0] / U) for n in f.getGlyphOrder()}
    for n, (cs, adv) in src.items():
        if not cs: continue
        if n in marks:
            shape = art(MARKS[marks[n]], 0); h = -min(y for _, y in shape); c = round(mid(cs) - mid(shape)); base = -2 if n in low else 7
            write(n, [], [(x + c, y + (base if n in low else base + h)) for x, y in shape], 0); continue
        if names.get(n) == 0xfeec: write(n, *[HEH_MID[0], [], HEH_MID[1]]); continue
        if names.get(n) == 0xfeeb: write(n, *[HEH_INIT[0], [], HEH_INIT[1]]); continue
        if adv == 0: write(n, [], cs, 0); continue
        body, dots, thin, adv, shift[n] = respace(cs, adv); write(n, body + dots, thin, adv)
    hmtx[cmap[0x20]] = (3 * U, 0)
    for lk in f['GPOS'].table.LookupList.Lookup:            # vowels clear whatever the letter carries
        for st in lk.SubTable:
            st = getattr(st, 'ExtSubTable', st)
            if st.LookupType != 4: continue
            cls = {}
            for n, r in zip(st.MarkCoverage.glyphs, st.MarkArray.MarkRecord): cls.setdefault(r.Class, (n, r.MarkAnchor))
            for n, rec in zip(st.BaseCoverage.glyphs, st.BaseArray.BaseRecord):
                for k, a in enumerate(rec.BaseAnchor):
                    if a is None or k not in cls or n not in made or cls[k][0] not in made: continue
                    m, ma = cls[k]; a.XCoordinate += shift.get(n, 0) * U; ax = a.XCoordinate / U; ys = [y for x, y in made[n] if abs(x - ax) <= 4] or [y for _, y in made[n]]; mys = [y for _, y in made[m]]
                    a.YCoordinate = round((min(ys) - 3 - max(mys) if m in low else max(ys) + 3 - min(mys)) * U + ma.YCoordinate)
    finish(f, name)
def finish(f, name):
    f['hhea'].ascent = f['OS/2'].sTypoAscender = f['OS/2'].usWinAscent = 14 * U; f['hhea'].descent = f['OS/2'].sTypoDescender = -6 * U; f['OS/2'].usWinDescent = 6 * U; f['hhea'].lineGap = f['OS/2'].sTypoLineGap = 0
    for r in f['name'].names:
        if r.nameID in (1, 3, 4, 6, 16): r.string = 'Fateel Pixel' if r.nameID != 6 else 'FateelPixel'
    f.flavor = 'woff2'; f.save(f'{OUT}/fateel-{name}.woff2')
if __name__ == '__main__':
    build('arabic-regular', .25); build('arabic-bold', .5)
    from fontTools import subset
    for name, w in (('latin-regular', 500), ('latin-bold', 700)):  # only the punctuation inside Arabic sentences; light enough to keep the gap above the dot of ! and :
        f = inst('latin', w); o = subset.Options(); o.layout_features = ['*']; s = subset.Subsetter(o); s.populate(unicodes=[0x21, 0x22, 0x28, 0x29, 0x2d, 0x2e, 0x3a, 0xab, 0xbb, 0x2026]); s.subset(f); d = round((w - 400) * .48)
        for n in f.getGlyphOrder():
            g = f['glyf'][n]
            if g.numberOfContours > 0: g.coordinates.translate((d, d)); g.coordinates.toInt(); g.recalcBounds(f['glyf'])
        for u, rows, adv in ((0x21, [0, 3, 4, 5, 6, 7, 8], 5), (0x3a, [0, 4], 4), (0x2e, [0], 4)):
            n = f.getBestCmap()[u]; pen = TTGlyphPen(None); e = .25 if w == 500 else .5
            for y in rows:
                x0, y0, x1, y1 = (round(v * U) for v in (1, y, 2 + 2 * e, y + 1 + 2 * e)); pen.moveTo((x0, y0)); pen.lineTo((x0, y1)); pen.lineTo((x1, y1)); pen.lineTo((x1, y0)); pen.closePath()
            f['glyf'][n] = pen.glyph(); f['glyf'][n].recalcBounds(f['glyf']); f['hmtx'][n] = (adv * U, U)
        finish(f, name)
