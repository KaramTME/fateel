/**
 * The seam between the painted world (PixiJS), the sprite pipeline (art/) and the DOM interface.
 * World: a volcanic trench. Basalt columns, hydrothermal vents, kelp, light falling from far above.
 * The danger is "the Wick": an original deep-sea fish whose lure is a burning fuse and whose belly is a furnace.
 */
import type { AvatarId, Fx } from '../../../shared/protocol';

export const PALETTE = {
  abyss: ['#050a1c', '#081230', '#0c1c46', '#12295f', '#1a3a7c', '#265499', '#3574b6', '#4f9bd0', '#7fc6e4', '#bfeaf2'],
  basalt: ['#0b0d1e', '#151a33', '#232b4a', '#364265', '#525f86', '#7b88a8', '#a9b3c8'],
  kelp: ['#06201f', '#0b3a36', '#12594c', '#1f7f62', '#45ab74', '#93d68b'],
  ember: ['#2b0a12', '#5c1320', '#96202a', '#d63a2e', '#f56a2c', '#ffa23a', '#ffd766', '#fff3c2'],
  coral: ['#2a0c33', '#5a1650', '#96246d', '#d43f83', '#f4719c', '#ffb0bf'],
  neon: ['#0b4f62', '#1296a0', '#2fe0d0', '#a6fff0'],
  violet: ['#1c1140', '#35206f', '#5a3aa6', '#8a63da', '#c09cf5'],
  gold: ['#4a2a12', '#8a5420', '#c98a34', '#f0c25a', '#ffeaa0'],
} as const;

/** client/public/art/atlas.json. All art is authored at 1 art-pixel = 1 texel and drawn with nearest sampling. */
export interface Atlas {
  /** image files next to atlas.json. `n` = tangent normals for dynamic light, `e` = emissive (glow) layer */
  sheets: Record<string, { image: string; n?: string; e?: string; w: number; h: number }>;
  /** frames are [x, y, w, h]; ax/ay = anchor in art pixels (feet / base centre) */
  anims: Record<string, { sheet: string; fps: number; loop: boolean; ax: number; ay: number; frames: [number, number, number, number][] }>;
}
/**
 * Animation names
 *   `${AvatarId}/${CreatureMood}`                 72x72 cells, 3/4 view facing the viewer, 8+ frames for loops
 *   `wick/calm|uneasy|tense|critical|leap|burst`  112x112 cells (heat 0..3, thrown, exploding)
 *   `platform/0..7` 104x64, `column/0..5`, `rock/0..7`, `vent/0..2` (animated), `kelp/0..3` (animated), `coral/0..5`,
 *   `anemone/0..2` (animated), `far/wreck`, `far/whale` (animated), `far/ridge0..2`, `far/shoal` (animated), `far/ray` (animated)
 *   `icon/<name>` 16x16: heart, heart_empty, heart_gold, crown, lock, unlock, copy, share, whatsapp, qr, sound, mute, exit, kick, send,
 *      smile, eye, check, cross, flag, plus, minus, gear, people, globe, back, trophy, bolt, skull, star, timer, refresh, play
 *   `react/0..5` 24x24 animated faces for REACTIONS in order (laugh, fire, scream, clap, skull, sleep)
 */
export type CreatureMood = 'idle' | 'typing' | 'scared' | 'happy' | 'hurt' | 'out' | 'win';

export interface StagePlayer { id: string; avatar: AvatarId; mood: CreatureMood; me: boolean; alive: boolean; connected: boolean }
export interface StageState {
  mode: 'home' | 'lobby' | 'game' | 'results';
  /** seat order. home: up to 6 decorative creatures or just the chosen avatar */
  players: StagePlayer[];
  holder: string | null;
  heat: 0 | 1 | 2 | 3;
  winner?: string | null;
  /** CSS px of the viewport covered by interface on each side; the ring of platforms stays inside what is left */
  safe: { top: number; bottom: number; left: number; right: number };
  reducedMotion: boolean;
}
export interface SeatLayout { id: string; x: number; y: number; w: number; h: number; scale: number } // CSS px; x,y = base centre of the platform
export interface Stage {
  set(state: StageState): void;
  fx(fx: Fx[]): void;
  /** called with fresh seat positions whenever layout changes; the DOM hangs name tags and hearts there */
  onLayout(cb: (seats: SeatLayout[], wick: { x: number; y: number }) => void): void;
  destroy(): void;
}
/** Exported by stage/index.ts. Must resolve even if WebGL is missing (falls back to a static painted background). */
export type CreateStage = (host: HTMLElement) => Promise<Stage>;

/** Exported by stage/sprite.tsx for DOM use: <Pix anim="icon/heart" scale={2} /> draws one atlas animation in a canvas/CSS sprite. */
export interface PixProps { anim: string; scale?: number; className?: string; play?: boolean; title?: string }
