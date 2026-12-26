import { BufferImageSource, Buffer, BufferUsage, Geometry, ImageSource, RenderTexture, Shader, State, Texture, UniformGroup, WebGLRenderer, type TextureSource } from 'pixi.js';
import { BACK_FRAG, BLOOM_FRAG, FINAL_FRAG, FULL_VERT, SHADOW_FRAG, SPRITE_FRAG, SPRITE_VERT } from './shaders';
import { PALETTE } from './contract';

export type Frame = [number, number, number, number, number, number]; // x, y, w, h, anchor x, anchor y
export interface Anim { tex: 0 | 1; fps: number; loop: boolean; frames: Frame[] }
export type Anims = Map<string, Anim>;
export const FLOATS = 24;

async function bitmap(url: string, repeat = false, smooth = false): Promise<TextureSource> {
  const r = await fetch(url); if (!r.ok) throw new Error(url);
  const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  return new ImageSource({ resource: b, alphaMode: 'no-premultiply-alpha', scaleMode: smooth ? 'linear' : 'nearest', addressMode: repeat ? 'repeat' : 'clamp-to-edge', autoGenerateMipmaps: smooth, mipmapFilter: 'linear' });
}
export interface Art { anims: Anims; tex: Record<string, TextureSource>; real: boolean }

export async function loadArt(base = '/art/'): Promise<Art> {
  const anims: Anims = new Map(), tex: Record<string, TextureSource> = {};
  // the table of rectangles is always revalidated and names the exact pictures it was made with
  const table = async (f: string) => { const r = await fetch(base + f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); const t = await r.text(); let v = 5381; for (let i = 0; i < t.length; i++) v = (v * 33 + t.charCodeAt(i)) >>> 0; return [JSON.parse(t), `?v=${v.toString(36)}`] as const; };
  const [w, wv] = await table('world.json') as readonly [{ anims: Record<string, { fps: number; frames: Frame[] }> }, string];
  const crowd = (async () => {
    try {
      const [a, v] = await table('atlas.json') as readonly [import('./contract').Atlas, string], s = Object.values(a.sheets)[0];
      const [c, n, e] = await Promise.all([bitmap(base + s.image + v), bitmap(base + s.n! + v), bitmap(base + s.e! + v)]);
      tex.a1 = c; tex.n1 = n; tex.e1 = e;
      for (const [k, v] of Object.entries(a.anims)) anims.set(k, { tex: 1, fps: v.fps, loop: v.loop, frames: v.frames.map((f) => [f[0], f[1], f[2], f[3], v.ax, v.ay]) });
      return true;
    } catch { return false; }
  })();
  const [real] = await Promise.all([crowd, ...([['a0', 'world.webp'], ['n0', 'world_n.webp'], ['e0', 'world_e.webp'], ['floor', 'floor.webp'], ['floorN', 'floor_n.webp']] as const).map(async ([k, f]) => { tex[k] = await bitmap(base + f + wv); }), bitmap(base + 'caustics.webp' + wv, true, true).then((t) => { tex.caus = t; })]);
  for (const [k, v] of Object.entries(w.anims)) anims.set(k, { tex: 0, fps: v.fps, loop: true, frames: v.frames });
  if (!real) { tex.a1 = tex.a0; tex.n1 = tex.n0; tex.e1 = tex.e0; }
  return { anims, tex, real };
}

/** 32x32x32 nearest-colour table over the shared palette, with in-between steps, as one 1024x32 strip. */
function lut(seen: TextureSource) {
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), pal: number[][] = [];
  const extra = [['#040a24', '#071335', '#0a1f4d', '#0d2e68', '#124184', '#1b579c', '#2a72b2', '#4391c5', '#6cb6d8', '#a6dcea', '#dff6f8'], ['#060a1c', '#0c1532', '#152349', '#203a68', '#32568a', '#4f7ba8', '#79a4c4', '#aecfde', '#e0f2f4'], ['#04070f', '#070d1c', '#0b1530', '#0f1f45', '#142c5c', '#1b3c75', '#24508f', '#3168a8', '#4684bf', '#62a2d1', '#8bc2e0', '#bfe2ee', '#f2fbff'],
    ['#080a18', '#111731', '#1b2547', '#28365e', '#3a4a74', '#50628b', '#6c7fa2', '#8d9db8', '#b4c0d0', '#dde5ea'], ['#07141f', '#0a2432', '#0e3a48', '#14545b', '#1f7070', '#339084', '#5bb39a', '#96d3b4', '#d2f0d4'],
    ['#140a1c', '#2a1430', '#472049', '#6d2f62', '#99467a', '#c46a92', '#e59aad', '#f7cfd0'], ['#120a14', '#2c141c', '#4c2024', '#74322a', '#a04c32', '#cb7440', '#eba35c', '#f9d08c', '#fff0ce'], ['#201c1c', '#3a3532', '#5c5549', '#857b66', '#b0a588', '#d8cdb0']];
  for (const r of [...Object.values(PALETTE), ...extra]) { const c = r.map(hex); c.forEach((a, i) => { pal.push(a); const b = c[i + 1]; if (b) pal.push(a.map((v, j) => Math.round((v + b[j]) / 2))); }); }
  const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingEnabled = false; g.drawImage(seen.resource as ImageBitmap, 0, 0, 192, 192); const px = g.getImageData(0, 0, 192, 192).data, count = new Map<number, number>();
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 127) { const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4); count.set(k, (count.get(k) ?? 0) + 1); }
  for (const [k] of [...count].sort((a, b) => b[1] - a[1]).slice(0, 110)) pal.push([(k >> 8) * 17, ((k >> 4) & 15) * 17, (k & 15) * 17]);
  const out = new Uint8Array(1024 * 32 * 4);
  for (let b = 0; b < 32; b++) for (let g = 0; g < 32; g++) for (let r = 0; r < 32; r++) {
    const R = r * 8.23, G = g * 8.23, B = b * 8.23; let best = 1e9, at = pal[0];
    for (const p of pal) { const dr = p[0] - R, dg = p[1] - G, db = p[2] - B, m = (p[0] + R) / 2, d = (2 + m / 256) * dr * dr + 4 * dg * dg + (2.99 - m / 256) * db * db; if (d < best) { best = d; at = p; } }
    out.set([at[0], at[1], at[2], 255], ((g * 1024) + b * 32 + r) * 4);
  }
  return new BufferImageSource({ resource: out, width: 1024, height: 32, format: 'rgba8unorm', scaleMode: 'nearest', alphaMode: 'no-premultiply-alpha' });
}
const v4 = () => ({ value: new Float32Array(4), type: 'vec4<f32>' as const });
const arr = (n: number) => ({ value: new Float32Array(n * 4), type: 'vec4<f32>' as const, size: n });

/** What the engine needs from whoever puts sprites on screen */
export interface Painter {
  readonly canvas: HTMLCanvasElement; readonly cap: number; k: number; data: Float32Array; shadowData: Float32Array; readonly oldSize: readonly [number, number];
  world: { uniforms: object }; floor: { uniforms: object }; fin: { uniforms: object };
  size(W: number, H: number, k: number, keep?: boolean): void; render(n: number, shadows: number, bloom: boolean): void; destroy(): void;
}
/** Four passes: world into a small target at 1 texel per art pixel, bloom, then palette + screen texture. */
export class Gpu implements Painter {
  r = new WebGLRenderer(); uw = 0; W = 1; H = 1; k = 1; data: Float32Array<ArrayBuffer>; shadowData: Float32Array<ArrayBuffer>;
  private inst!: Buffer; private sinst!: Buffer; private quad!: Geometry; private sprites!: Geometry; private shades!: Geometry;
  world = new UniformGroup({ uRes: v4(), uAmb: v4(), uLP: arr(4), uLC: arr(4), uWave: v4(), uWaveC: v4(), uSpot: v4(), uRing: v4(), uFlip: { value: new Float32Array([1, 0, 0, 0]), type: 'vec4<f32>' } });
  floor = new UniformGroup({ uPl: arr(12), uPl2: arr(12) });
  fin = new UniformGroup({ uRes: v4(), uOut: v4(), uShock: v4(), uPost: v4(), uOldS: v4(), uSpot: v4(), uCalm: v4(), uFlip: { value: new Float32Array([1, 0, 0, 0]), type: 'vec4<f32>' } });
  private back!: Shader; private spr!: Shader; private sha!: Shader; private blooms: { s: Shader; u: UniformGroup }[] = []; private final!: Shader;
  private scene!: RenderTexture; private old!: RenderTexture; private b1!: RenderTexture; private b2!: RenderTexture;
  private opaque = new State(); private blend = State.for2d();
  constructor(readonly cap: number) { this.data = new Float32Array(cap * FLOATS); this.shadowData = new Float32Array(80 * FLOATS); }

  async init(art: Art) {
    await this.r.init({ width: 8, height: 8, antialias: false, backgroundAlpha: 1, preferWebGLVersion: 2, powerPreference: 'high-performance', clearBeforeRender: false, autoDensity: false, resolution: 1 } as never);
    if (!(this.r.gl instanceof WebGL2RenderingContext)) throw new Error('webgl2');
    this.opaque.blend = false; this.opaque.depthTest = false; this.opaque.culling = false;
    const q = new Buffer({ data: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), usage: BufferUsage.VERTEX | BufferUsage.COPY_DST }), ix = new Uint16Array([0, 1, 2, 0, 2, 3]);
    this.quad = new Geometry({ attributes: { aQ: { buffer: q, format: 'float32x2' } }, indexBuffer: ix });
    const make = (data: Float32Array<ArrayBuffer>) => {
      const b = new Buffer({ data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST, shrinkToFit: false }), at: Record<string, unknown> = { aQ: { buffer: q, format: 'float32x2', stride: 8, offset: 0 } };
      for (let i = 0; i < 6; i++) at[`i${i}`] = { buffer: b, format: 'float32x4', stride: FLOATS * 4, offset: i * 16, instance: true };
      return [b, new Geometry({ attributes: at as never, indexBuffer: ix })] as const;
    };
    [this.inst, this.sprites] = make(this.data); [this.sinst, this.shades] = make(this.shadowData);
    const t = art.tex; this.size(8, 8, 1);
    this.back = Shader.from({ gl: { vertex: FULL_VERT, fragment: BACK_FRAG }, resources: { w: this.world, f: this.floor, uFloor: t.floor, uFloorN: t.floorN, uCaus: t.caus } });
    this.spr = Shader.from({ gl: { vertex: SPRITE_VERT, fragment: SPRITE_FRAG }, resources: { w: this.world, uCaus: t.caus, uA0: t.a0, uN0: t.n0, uE0: t.e0, uA1: t.a1, uN1: t.n1, uE1: t.e1 } });
    this.sha = Shader.from({ gl: { vertex: SPRITE_VERT, fragment: SHADOW_FRAG }, resources: { w: this.world } });
    for (let i = 0; i < 3; i++) { const u = new UniformGroup({ uDir: v4(), uFlip: { value: new Float32Array([1, 0, 0, 0]), type: 'vec4<f32>' } }); this.blooms.push({ u, s: Shader.from({ gl: { vertex: FULL_VERT, fragment: BLOOM_FRAG }, resources: { u, uSrc: this.scene.source } }) }); }
    this.final = Shader.from({ gl: { vertex: FULL_VERT, fragment: FINAL_FRAG }, resources: { u: this.fin, uScene: this.scene.source, uOld: this.old.source, uBloom: this.b1.source, uLut: lut(t.a1), uCaus: t.caus } });
  }
  /** W x H art pixels shown at k canvas pixels each; keeps the last picture for a dithered dissolve */
  size(W: number, H: number, k: number, keep = false) {
    const rt = (w: number, h: number, linear = false) => RenderTexture.create({ width: w, height: h, scaleMode: linear ? 'linear' : 'nearest', antialias: false });
    if (!this.scene) { this.scene = rt(W, H); this.old = rt(W, H); this.b1 = rt(2, 2, true); this.b2 = rt(2, 2, true); }
    if (keep) { const o = this.old; this.old = this.scene; this.scene = o; }
    if (W !== this.scene.width || H !== this.scene.height) this.scene.resize(W, H, 1);
    const w = Math.ceil(W / 4), h = Math.ceil(H / 4); if (this.b1.width !== w || this.b1.height !== h) { this.b1.resize(w, h, 1); this.b2.resize(w, h, 1); }
    this.W = W; this.H = H; this.k = k; if (this.r.canvas && (this.r.canvas.width !== W * k || this.r.canvas.height !== H * k)) this.r.resize(W * k, H * k, 1);
    if (this.final) { this.final.resources.uScene = this.scene.source; this.final.resources.uOld = this.old.source; this.final.resources.uBloom = this.b1.source; }
  }
  get canvas() { return this.r.canvas as HTMLCanvasElement; }
  get oldSize() { return [this.old.width, this.old.height] as const; }
  private pass(target: unknown, g: Geometry, s: Shader, state: State, clear: boolean, count?: number) {
    this.r.renderTarget.bind({ target, clear: clear ? 1 : 0, clearColor: [0, 0, 0, 1] } as never);
    this.r.encoder.draw({ geometry: g, shader: s, state, topology: 'triangle-list', instanceCount: count } as never);
  }
  render(n: number, shadows: number, bloom: boolean) {
    this.inst.setDataWithSize(this.data, n * FLOATS, true); this.sinst.setDataWithSize(this.shadowData, shadows * FLOATS, true);
    this.pass(this.scene, this.quad, this.back, this.opaque, false);
    if (shadows) this.pass(this.scene, this.shades, this.sha, this.blend, false, shadows);
    if (n) this.pass(this.scene, this.sprites, this.spr, this.opaque, false, n);
    if (bloom) {
      const [a, b, c] = this.blooms, w = this.b1.width, h = this.b1.height, set = (x: typeof a, src: RenderTexture, v: number[]) => { x.s.resources.uSrc = src.source; (x.u.uniforms.uDir as Float32Array).set(v); };
      set(a, this.scene, [1 / w, 1 / h, 0, 1]); this.pass(this.b1, this.quad, a.s, this.opaque, false);
      set(b, this.b1, [1 / w, 1 / h, 1, 0]); this.pass(this.b2, this.quad, b.s, this.opaque, false);
      set(c, this.b2, [1 / w, 1 / h, 0, 0]); this.pass(this.b1, this.quad, c.s, this.opaque, false);
    }
    this.pass(this.r.view.texture, this.quad, this.final, this.opaque, false);
  }
  destroy() { this.r.destroy({ removeView: true }); }
}
export { Texture };
