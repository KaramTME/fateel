/** Everything that crosses the wire. The server is authoritative; clients only send intents. */
import type { Tier } from './content';

export const LIMITS = { minPlayers: 2, maxPlayers: 10, maxSpectators: 20, nameMax: 14, answerMax: 50, maxHearts: 5 } as const;

/** Room codes: four Latin letters, no vowels or look-alikes, so they never spell words. Accepted in any case. */
export const CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
export const CODE_RE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}$/;

export const AVATARS = ['crab', 'octopus', 'seahorse', 'jelly', 'turtle', 'manta', 'nautilus', 'eel', 'lobster', 'slug', 'hammerhead', 'isopod'] as const;
export type AvatarId = (typeof AVATARS)[number];

export const REACTIONS = ['😂', '🔥', '😱', '👏', '💀', '😴'] as const;

export type FuseMode = 'calm' | 'normal' | 'hot';
/** Fuse length range and the least time a receiving player always gets, in ms. */
export const FUSE: Record<FuseMode, { min: number; max: number; grace: number }> = {
  calm: { min: 18000, max: 35000, grace: 11000 },
  normal: { min: 10000, max: 30000, grace: 8000 },
  hot: { min: 10000, max: 18000, grace: 8000 },
};

export interface Settings {
  maxPlayers: number; // 2..10
  hearts: number; // 1..5
  fuse: FuseMode;
  /** allowed question levels; empty never happens */
  levels: (1 | 2 | 3)[];
  /** allowed topic ids; empty = all topics */
  topics: string[];
  rarity: 'off' | 'normal' | 'generous';
  isPublic: boolean;
  locked: boolean;
}
export const DEFAULT_SETTINGS: Settings = { maxPlayers: 10, hearts: 3, fuse: 'normal', levels: [1, 2], topics: [], rarity: 'normal', isPublic: false, locked: false };

export type Phase = 'lobby' | 'intro' | 'play' | 'boom' | 'results';

export interface PlayerView {
  id: string; // public id, not a secret
  name: string;
  avatar: AvatarId;
  connected: boolean;
  spectator: boolean; // joined to watch; becomes a player at the next lobby if there is room
  hearts: number;
  progress: number; // 0..100 toward the next heart
  alive: boolean;
  ready: boolean; // pressed "play again" on the results screen
  left?: boolean; // left mid-match (kept for seating and results)
}
export interface UsedAnswer { text: string; tier: Tier; by: string }
export interface QuestionView { id: string; text: string; topic: string; level: 1 | 2 | 3; plain?: boolean }

export type Mood = 'winner' | 'rare' | 'fast' | 'boom' | 'brain' | 'nerves' | 'butter' | 'echo' | 'steady' | 'peace';
export interface Award { player: string; mood: Mood; title: string; detail: string }
export interface Results {
  winner: string | null;
  ranking: { id: string; place: number; correct: number; explosions: number; wrong: number; bestTier: Tier | 0; fastestMs: number | null }[];
  totalCorrect: number;
  rarest: { player: string; text: string; tier: Tier; question: string } | null;
  fastest: { player: string; text: string; ms: number } | null;
  mostExplosions: { player: string; count: number } | null;
  awards: Award[]; // at most one per player, everyone gets one
}

export interface RoomState {
  code: string;
  phase: Phase;
  hostId: string;
  quick: boolean; // matchmaking room: starts by itself
  settings: Settings;
  players: PlayerView[]; // seat order; the bomb travels down this list
  round: number;
  question: QuestionView | null;
  used: UsedAnswer[]; // oldest first, current question only
  holder: string | null;
  turn: number; // increases on every pass; answers must quote it
  /** 0 calm .. 3 about to blow. Thresholds are random, so this never reveals the time left. */
  heat: 0 | 1 | 2 | 3;
  /** ms until the phase moves on by itself (intro, boom, results/lobby auto-start). null = waits for people */
  phaseMs: number | null;
  boom: { player: string; missed: string[]; out: boolean } | null;
  results: Results | null;
  you: string; // your own public id
}

/** One-off effects delivered together with the state they led to. */
export type Fx =
  | { t: 'pass'; from: string; to: string; text: string; tier: Tier; points: number }
  | { t: 'heart'; player: string }
  | { t: 'boom'; player: string; out: boolean }
  | { t: 'heat'; level: 1 | 2 | 3 }
  | { t: 'start' }
  | { t: 'newQuestion'; reason: 'round' | 'exhausted' }
  | { t: 'wrong'; player: string; why: 'wrong' | 'used' | 'close' | 'ambiguous'; text?: string } // text only in private rooms
  | { t: 'join' | 'leave'; player: string }
  | { t: 'host'; player: string }
  | { t: 'win'; player: string };

export type AnswerReply =
  | { ok: true; tier: Tier; points: number; text: string }
  | { ok: false; why: 'wrong' | 'close' | 'ambiguous' | 'stale' | 'slow'; canReport?: boolean }
  | { ok: false; why: 'used'; by: string; text: string };

export type ErrorCode = 'not_found' | 'full' | 'locked' | 'kicked' | 'bad_name' | 'bad_input' | 'rate' | 'not_host' | 'need_players' | 'replaced' | 'server';
export type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: ErrorCode };

export interface PublicRoom { code: string; host: string; hostAvatar: AvatarId; players: number; max: number; phase: Phase; levels: (1 | 2 | 3)[] }
export interface Profile { name: string; avatar: AvatarId }

/**
 * Identity: the client generates a random `uid` (kept in localStorage + sessionStorage) and sends it in the
 * socket handshake `auth: { uid }`. It is a secret. Reconnecting with the same uid puts the player back in their seat.
 * If the same uid connects from a second tab the older socket gets 'kicked' with 'replaced'.
 */
export interface ClientToServer {
  'room:create': (p: Profile & { settings?: Partial<Settings> }, ack: (r: Ack<{ code: string }>) => void) => void;
  'room:join': (p: Profile & { code: string; spectate?: boolean }, ack: (r: Ack<{ code: string }>) => void) => void;
  /** Ask whether this uid still has a seat somewhere (page refresh). */
  'room:resume': (ack: (r: Ack<{ code: string | null }>) => void) => void;
  'room:quick': (p: Profile, ack: (r: Ack<{ code: string }>) => void) => void;
  'room:leave': () => void;
  'room:settings': (patch: Partial<Settings>, ack: (r: Ack) => void) => void;
  'room:start': (ack: (r: Ack) => void) => void; // host, from lobby or results (instant rematch)
  'room:lobby': (ack: (r: Ack) => void) => void; // host: send everyone back to the lobby from results
  'room:ready': () => void; // non-host "play again"; when everyone connected is ready the match restarts
  'room:kick': (p: { id: string }, ack: (r: Ack) => void) => void;
  'room:host': (p: { id: string }, ack: (r: Ack) => void) => void; // transfer host
  'room:profile': (p: Profile) => void;
  'rooms:list': (ack: (r: PublicRoom[]) => void) => void;
  'game:typing': (p: { text: string }) => void; // throttled by the client to ~8/s
  'game:answer': (p: { text: string; turn: number }, ack: (r: AnswerReply) => void) => void;
  'game:report': (p: { questionId: string; text: string }, ack: (r: Ack) => void) => void; // "my answer was right"
  react: (p: { emoji: string }) => void;
  ping_: (ack: () => void) => void;
}
export interface ServerToClient {
  sync: (state: RoomState, fx: Fx[]) => void;
  typing: (p: { player: string; text: string | null }) => void; // text null in public rooms: just show dots
  react: (p: { player: string; emoji: string }) => void;
  kicked: (p: { reason: 'kicked' | 'replaced' | 'closed' }) => void;
}
