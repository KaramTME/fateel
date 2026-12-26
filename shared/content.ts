export type Tier = 1 | 2 | 3 | 4 | 5 | 6;
export const TIER_NAMES = ['', 'شائعة', 'غير شائعة', 'نادرة', 'نادرة جدًا', 'استثنائية', 'أسطورية'] as const;
/** Progress toward an extra heart, in percent, per rarity tier. */
export const TIER_POINTS = [0, 4, 9, 17, 30, 50, 100] as const;

/** How forgiving the matcher may be for this kind of answer. */
export type AnswerKind = 'thing' | 'person' | 'proper' | 'name' | 'word';

export interface Answer {
  /** Canonical id: every accepted spelling of the same thing resolves to this. */
  id: string;
  text: string;
  aliases: string[];
  tier: Tier;
  /** Accepted when typed, but never shown as a suggestion. */
  quiet?: boolean;
}
export interface WordRule { len?: number; starts?: string; ends?: string; has?: string; nodots?: boolean; triple?: boolean }

export interface Question {
  id: string;
  topic: string;
  /** 1 easy, 2 medium, 3 hard */
  level: 1 | 2 | 3;
  creative?: boolean;
  /** Rarity labels are hidden for this question (e.g. names of prophets). */
  plain?: boolean;
  text: string;
  kind: AnswerKind;
  answers: Answer[];
  /** Verified people whose names we only hold in Latin script; matched by sound. */
  latin?: LatinPerson[];
  rule?: WordRule;
}
export interface LatinPerson { id: string; given: string; family: string }

/** Compact on-disk form: entities are shared between questions. */
export interface ContentPack {
  version: string;
  entities: [id: string, text: string, aliases: string[], quiet: 0 | 1][];
  people: [given: string, family: string][];
  questions: {
    id: string; topic: string; level: 1 | 2 | 3; text: string; kind: AnswerKind;
    /** flattened [entityIndex, tier, entityIndex, tier, ...] */
    a: number[]; l?: number[]; r?: WordRule; c?: 1; p?: 1; size: number;
  }[];
  lexicon: string[];
  dictionary: string;
}

export const TOPICS: { id: string; name: string }[] = [
  { id: 'geo', name: 'دول ومدن' },
  { id: 'football', name: 'كرة القدم' },
  { id: 'sports', name: 'رياضات أخرى' },
  { id: 'screen', name: 'أفلام ومسلسلات' },
  { id: 'games', name: 'ألعاب الفيديو' },
  { id: 'music', name: 'موسيقى وفن' },
  { id: 'nature', name: 'حيوانات وطبيعة' },
  { id: 'science', name: 'علوم وفضاء' },
  { id: 'food', name: 'طعام وشراب' },
  { id: 'home', name: 'الحياة اليومية' },
  { id: 'people', name: 'علماء وأدباء' },
  { id: 'history', name: 'تاريخ وحضارات' },
  { id: 'faith', name: 'ثقافة إسلامية' },
  { id: 'brands', name: 'شركات وماركات' },
  { id: 'tech', name: 'تقنية' },
  { id: 'words', name: 'أسماء وكلمات' },
  { id: 'creative', name: 'أسئلة إبداعية' },
];
