import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Tier } from '../../shared/content';
import { getStore, subscribe } from './net';
import { isMuted, onMute, setMuted } from './sound';
import { Bomb } from './bomb';

export const useStore = () => useSyncExternalStore(subscribe, getStore);
export const TIER_COLORS = ['', '#FFFFFF', '#A6F0D8', '#8FD0FF', '#FFB0CB', '#FFC02E', '#FF9A6B'] as const;
export const tierColor = (t: Tier) => TIER_COLORS[t];
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const PATHS = {
  close: 'M6 6l12 12M18 6L6 18', send: 'M20 12H5M11 5l-7 7l7 7', copy: 'M9 9h10v11H9zM15 9V4H5v11h4', check: 'M5 13l5 5L20 7',
  share: 'M12 15V4M7 8l5 -5l5 5M5 13v7h14v-7', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', unlock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 6.700 -1.400',
  sound: 'M4 10v4h4l5 4V6L8 10zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11', mute: 'M4 10v4h4l5 4V6L8 10zM17 10l5 5M22 10l-5 5',
  crown: 'M4 18h16l1 -10l-5 4l-4 -7l-4 7l-5 -4z', kick: 'M6 6l12 12M18 6L6 18', smile: 'M12 3a9 9 0 1 0 .01 0zM8.500 14q3.500 4 7 0M9 9.500v.01M15 9.500v.01', next: 'M14 6l-6 6l6 6', prev: 'M10 6l6 6l-6 6',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v.01M20 20v-2M16 20h.01M18 17h.01', eye: 'M2.500 12q9.500 -13 19 0q-9.500 13 -19 0zM12 9.500a2.500 2.500 0 1 0 .01 0z', globe: 'M12 3a9 9 0 1 0 .01 0zM3 12h18M12 3q-7 9 0 18M12 3q7 9 0 18',
} as const;
export const Icon = ({ name, size = 22, fill }: { name: keyof typeof PATHS; size?: number; fill?: boolean }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
export const WhatsApp = () => <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.600 15L2 22l5.200-1.400A10 10 0 1 0 12 2zm0 18a8 8 0 0 1-4.200-1.200l-.3-.2-3 .8.800-2.900-.2-.3A8 8 0 1 1 12 20zm4.500-6c-.2-.1-1.500-.7-1.700-.8s-.4-.1-.6.100-.6.800-.8 1-.3.200-.5.100a6.600 6.600 0 0 1-3.300-2.900c-.2-.4.200-.4.700-1.300a.5.500 0 0 0 0-.4l-.8-1.800c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.300 3 3 0 0 0-.9 2.200 5.200 5.200 0 0 0 1.100 2.700 11.800 11.800 0 0 0 4.500 4c1.700.7 2.300.8 3.200.6a2.700 2.700 0 0 0 1.800-1.200 2.200 2.200 0 0 0 .1-1.300c0-.1-.2-.2-.5-.3z" /></svg>;

const HEART = 'M12 21C5 15.500 1.500 12 1.500 7.500A5.500 5.500 0 0 1 12 5a5.500 5.500 0 0 1 10.500 2.500C22.500 12 19 15.500 12 21z';
/** Full hearts plus the next one filling up with rare answers. */
export function Hearts({ hearts, progress, size = 10, showNext = true }: { hearts: number; progress: number; size?: number; showNext?: boolean }) {
  return (
    <span className="hearts" role="img" aria-label={`${hearts} قلوب`} style={{ gap: Math.max(1, size * 0.1) }}>
      {Array.from({ length: hearts }, (_, i) => <svg key={i} viewBox="0 0 24 24" width={size} height={size}><path d={HEART} fill="#FF5A47" /></svg>)}
      {showNext && <HeartGauge progress={progress} size={size} />}
    </span>
  );
}
export function HeartGauge({ progress, size }: { progress: number; size: number }) {
  const top = 21 - (Math.max(0, Math.min(100, progress)) / 100) * 18.500;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className="gauge">
      <path d={HEART} fill="#7A6689" />
      <path d={HEART} fill="#FFC02E" style={{ clipPath: `inset(${(top / 24) * 100}% 0 0 0)`, transition: 'clip-path .6s' }} />
    </svg>
  );
}
export function Logo({ width = 280, bomb = true }: { width?: number | string; bomb?: boolean }) {
  return (
    <h1 className="logo" style={{ width }} aria-label="فتيل">
      <svg viewBox="0 0 400 190" aria-hidden="true"><text x="262" y="138" textAnchor="middle" direction="rtl" className="logo-word">فتيل</text></svg>
      {bomb && <span className="logo-bomb"><Bomb heat={0} size="100%" /></span>}
    </h1>
  );
}
export function SoundButton() {
  const m = useSyncExternalStore(onMute, isMuted);
  return <button className="icon-btn" onClick={() => setMuted(!m)} aria-pressed={m} aria-label={m ? 'تشغيل الصوت' : 'كتم الصوت'}><Icon name={m ? 'mute' : 'sound'} /></button>;
}
export function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const last = document.activeElement as HTMLElement | null; ref.current?.querySelector<HTMLElement>('button')?.focus(); const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => { removeEventListener('keydown', k); last?.focus?.({ preventScroll: true }); }; }, [onClose]);
  return <div className="veil" onClick={(e) => e.target === e.currentTarget && onClose()}><div className="dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref}><h2>{title}</h2>{children}</div></div>;
}
export function useCountdown(until: number | null) {
  const [, tick] = useState(0);
  useEffect(() => { if (until === null) return; const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t); }, [until]);
  return until === null ? null : Math.max(0, Math.ceil((until - Date.now()) / 1000));
}
/** Keeps the app exactly as tall as what is visible, so an open keyboard never covers the game. */
export function useViewport() {
  useEffect(() => {
    const vv = window.visualViewport, root = document.documentElement.style;
    const fit = () => { root.setProperty('--vh', `${Math.round(vv?.height ?? innerHeight)}px`); root.setProperty('--vt', `${Math.max(0, Math.round(vv?.offsetTop ?? 0))}px`); };
    fit(); vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); addEventListener('resize', fit); addEventListener('orientationchange', fit);
    return () => { vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit); removeEventListener('resize', fit); removeEventListener('orientationchange', fit); };
  }, []);
}
export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* old browser or no permission */ }
  const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
  const ok = document.execCommand('copy'); t.remove(); return ok;
}
