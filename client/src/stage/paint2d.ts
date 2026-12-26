import type { Art, Painter } from './gpu';
import { FLOATS } from './gpu';

/** Same scene without WebGL: the engine's sprite list drawn with a 2D canvas over the painted sea floor. No dynamic light. */
export class Paint2d implements Painter {
  canvas = document.createElement('canvas'); cap = 420; k = 1; data = new Float32Array(this.cap * FLOATS); shadowData = new Float32Array(80 * FLOATS); oldSize = [1, 1] as const;
  world = { uniforms: Object.fromEntries(['uRes', 'uAmb', 'uWave', 'uWaveC', 'uSpot', 'uRing'].map((k) => [k, new Float32Array(4)]).concat([['uLP', new Float32Array(16)], ['uLC', new Float32Array(16)]])) as Record<string, Float32Array> };
  floor = { uniforms: { uPl: new Float32Array(48), uPl2: new Float32Array(48) } }; fin = { uniforms: Object.fromEntries(['uRes', 'uOut', 'uShock', 'uPost', 'uOldS', 'uSpot', 'uCalm'].map((k) => [k, new Float32Array(4)])) };
  private g = this.canvas.getContext('2d')!; private sheets: (HTMLCanvasElement | ImageBitmap)[]; private sea: HTMLCanvasElement;
  constructor(art: Art) {
    const shade = (src: ImageBitmap, c: string) => { const e = document.createElement('canvas'); e.width = src.width; e.height = src.height; const g = e.getContext('2d')!; g.drawImage(src, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = c; g.fillRect(0, 0, e.width, e.height); g.globalCompositeOperation = 'destination-in'; g.drawImage(src, 0, 0); return e; };
    const img = (k: string) => art.tex[k].resource as ImageBitmap; this.sheets = [shade(img('a0'), '#8fa6cc'), img('a1')]; this.sea = shade(img('floor'), '#5a76a8');
  }
  size(W: number, H: number) { this.canvas.width = W; this.canvas.height = H; this.g.imageSmoothingEnabled = false; }
  render(n: number, shadows: number) {
    const g = this.g, W = this.canvas.width, H = this.canvas.height, hor = this.world.uniforms.uRes[2], d = this.data;
    const w = g.createLinearGradient(0, 0, 0, hor); w.addColorStop(0, '#050c22'); w.addColorStop(1, '#0a2350'); g.fillStyle = w; g.fillRect(0, 0, W, hor + 1); g.drawImage(this.sea, (W >> 1) - 480, hor); if (hor + 528 < H) { g.save(); g.translate(0, (hor + 528) * 2); g.scale(1, -1); g.drawImage(this.sea, (W >> 1) - 480, hor); g.restore(); }
    const f = g.createLinearGradient(0, hor, 0, hor + 90); f.addColorStop(0, '#0a2350ff'); f.addColorStop(1, '#0a235000'); g.fillStyle = f; g.fillRect(0, hor, W, 90);
    let shaded = false; const pools = () => { shaded = true; for (let i = 0; i < shadows; i++) { const o = i * FLOATS, s = this.shadowData; g.fillStyle = `rgba(3,8,24,${s[o + 15] * 0.7})`; g.beginPath(); g.ellipse(s[o] + s[o + 2] / 2, s[o + 1] + s[o + 3] / 2, s[o + 2] / 2, s[o + 3] / 2, 0, 0, 7); g.fill(); } };
    for (let i = 0, o = 0; i < n; i++, o += FLOATS) {
      if (!shaded && d[o + 10] !== 2) pools(); if (d[o + 15] <= 0) continue; g.globalAlpha = Math.min(1, d[o + 15]); const dim = d[o + 16]; if (dim > 0.05 && 'filter' in g) g.filter = `grayscale(${dim}) brightness(${(d[o + 12] + d[o + 13]) / 2})`;
      const flip = d[o + 11] > 0.5; if (flip) { g.save(); g.translate(d[o] * 2 + d[o + 2], 0); g.scale(-1, 1); }
      g.drawImage(this.sheets[d[o + 8] ? 1 : 0], d[o + 4], d[o + 5], d[o + 6], d[o + 7], d[o], d[o + 1], d[o + 2], d[o + 3]); if (flip) g.restore(); if (dim > 0.05 && 'filter' in g) g.filter = 'none';
    }
    g.globalAlpha = 1;
  }
  destroy() { this.canvas.remove(); }
}
