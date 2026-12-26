import { useEffect, useState } from 'react';
import { AVATARS, DEFAULT_SETTINGS, type RoomState } from '../../shared/protocol';
import App from './App';
import { apply, emitFx, emitReact, set, useFake } from './net';

/** Dev only: renders the real screens from a made-up room, no server needed. */
const NAMES = ['ليلى', 'عبد الرحمن', 'يوسف', 'نور', 'خالد', 'سلمى', 'Omar', 'مريم', 'زياد', 'هدى'];
const q = new URLSearchParams(location.search);
function make(kind: string): RoomState {
  const n = Number(q.get('n') ?? 6), heat = Number(q.get('heat') ?? 1) as 0 | 1 | 2 | 3, holder = `p${q.get('holder') ?? 0}`, out = Number(q.get('out') ?? (n > 5 ? 2 : 0));
  const play = kind === 'play' || kind === 'boom' || kind === 'intro';
  const texts = ['فرنسا', 'إيطاليا', 'ألمانيا', 'البرتغال', 'منغوليا', 'سان مارينو', 'ليختنشتاين', 'هولندا', 'اليونان', 'بلجيكا', 'المجر'];
  return {
    code: 'BKRT', phase: kind === 'play' ? 'play' : (kind as RoomState['phase']), hostId: q.has('guest') ? 'p1' : 'p0', quick: false,
    settings: { ...DEFAULT_SETTINGS, maxPlayers: 10 },
    players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: NAMES[i], avatar: AVATARS[i], connected: i !== 4, spectator: q.has('watch') && i === 0, hearts: i === 0 ? 3 : (i % 3) + 1, progress: (i * 23) % 100, alive: !(play && i >= n - out), ready: i % 2 === 1 })),
    round: 3, question: { id: 'q', text: q.get('q') ?? 'اذكر دولة أوروبية', topic: 'geo', level: 1 },
    used: play ? texts.map((text, i) => ({ text, tier: ((i % 6) + 1) as 1, by: `p${i % n}` })) : [],
    holder: play ? holder : null, turn: 5, heat, phaseMs: null,
    boom: kind === 'boom' ? { player: holder, missed: ['إستونيا', 'سلوفينيا', 'مالطا'], out: q.has('final') } : null,
    results: kind === 'results' ? {
      winner: 'p1', totalCorrect: 47, rarest: { player: 'p2', text: 'ليختنشتاين', tier: 6, question: 'اذكر دولة أوروبية' }, fastest: { player: 'p0', text: 'فرنسا', ms: 1340 }, mostExplosions: { player: 'p3', count: 3 },
      ranking: Array.from({ length: n }, (_, i) => ({ id: `p${(i + 1) % n}`, place: i + 1, correct: 14 - i, explosions: i, wrong: i * 2, bestTier: 4, fastestMs: i === 5 ? null : 1300 + i * 420 })),
      awards: Array.from({ length: n }, (_, i) => ({ player: `p${i}`, mood: 'fast', title: ['سريع البديهة', 'سيد الموقف', 'صائد النوادر', 'صديق الانفجارات', 'أعصاب من حديد', 'موسوعة متنقلة', 'أصابع زلقة', 'صدى الصوت', 'خطوة بخطوة', 'رسول السلام'][i], detail: ['أجاب خلال 1.3 ثانية', 'بقي صامدًا حتى النهاية', 'وجد إجابة أسطورية', 'انفجرت عنده ثلاث مرات', 'أجاب ووهّاج على وشك الانفجار', 'أكثر من أجاب', 'أكثر المحاولات الخاطئة', 'كرر إجابات غيره', 'لم يخطئ أبدًا', 'لم يؤذِ أحدًا'][i] })),
    } : null,
    you: 'p0',
  };
}
export default function Demo() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    useFake(); const kind = q.get('demo') || 'play';
    if (kind === 'home') set({ link: 'online', invite: null }); else if (kind === 'invite') set({ link: 'online', invite: 'BKRT' });
    else { const s = make(kind); apply(s, []); set({ link: q.has('offline') ? 'offline' : 'online', typing: q.has('typing') ? { [s.holder!]: 'لوكسمبو' } : {} }); setTimeout(() => {
      if (q.has('cheer')) emitFx({ t: 'pass', from: 'p1', to: 'p0', text: 'ليختنشتاين', tier: Number(q.get('cheer')) as 5, points: 50 }, s);
      if (q.has('react')) emitReact({ player: 'p1', emoji: '😂' });
      if (q.has('fly')) apply({ ...s, holder: 'p3', turn: 6 }, []);
    }, Number(q.get('at') ?? 300)); }
    setOk(true);
  }, []);
  return ok ? <App live={false} /> : null;
}
