import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Tier } from '../../shared/content';
import type { AvatarId, Profile } from '../../shared/protocol';
import { getStore, loadProfile, saveProfile, subscribe } from './net';
import { isMuted, onMute, setMuted } from './sound';
import { Pix } from './stage/sprite';

export const useStore = () => useSyncExternalStore(subscribe, getStore);
/** common bone, kelp, water, violet, gold, legendary coral: six hues that stay apart on navy */
export const TIER_COLORS = ['', '#dbe7f2', '#6fe3a1', '#55c4ff', '#b996ff', '#ffcf4a', '#ff6b86'] as const;
export const tierColor = (t: Tier) => TIER_COLORS[t];
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const AVATAR_NAMES: Record<AvatarId, string> = { crab: 'سلطعون', octopus: 'أخطبوط', seahorse: 'فرس البحر', jelly: 'قنديل البحر', turtle: 'سلحفاة', manta: 'شيطان البحر', nautilus: 'نوتيلوس', eel: 'أنقليس', lobster: 'كركند', slug: 'بزاقة البحر', hammerhead: 'قرش المطرقة', isopod: 'متماثل الأرجل' };

/** One profile for the whole page, so the world shows the creature and name being chosen. */
let profile = loadProfile(); const watchers = new Set<() => void>();
export function useProfile() {
  const me = useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => profile);
  return [me, (p: Partial<Profile>) => { profile = { ...profile, ...p }; saveProfile(profile); watchers.forEach((f) => f()); }] as const;
}

export const Icon = ({ name, size = 1, play, className }: { name: string; size?: number; play?: boolean; className?: string }) => <Pix anim={`icon/${name}`} scale={size} play={play} className={className} />;
export function IconButton({ icon, label, onClick, tone = '', ...rest }: { icon: string; label: string; onClick?: () => void; tone?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`ib ${tone}`} aria-label={label} data-tip={label} onClick={onClick} {...rest}><Icon name={icon} size={1.5} /></button>;
}

/** The next heart: an empty shell that fills with gold from the bottom, one art pixel row at a time. */
export function HeartGauge({ progress, small, size = 1 }: { progress: number; small?: boolean; size?: number }) {
  const s = small ? '_s' : '', art = small ? 9 : 16, first = small ? 0 : 1, rows = small ? 9 : 13, lit = Math.round((Math.max(0, Math.min(100, progress)) / 100) * rows);
  return <span className="gauge" key={lit}><Pix anim={`icon/heart${s}_empty`} scale={size} /><span className="gauge-fill" style={{ clipPath: `inset(${((first + rows - lit) / art) * 100}% 0 0 0)` }}><Pix anim={`icon/heart${s}_gold`} scale={size} /></span></span>;
}
/** Beating hearts that crack when lost and refill in gold when earned. */
export function Hearts({ hearts, progress, small, size = 1, showNext = true, compact }: { hearts: number; progress: number; small?: boolean; size?: number; showNext?: boolean; compact?: boolean }) {
  const before = useRef(hearts), [change, setChange] = useState<{ kind: 'break' | 'refill'; at: number } | null>(null), s = small ? '_s' : '';
  useEffect(() => { const was = before.current; before.current = hearts; if (was === hearts) return; setChange({ kind: hearts < was ? 'break' : 'refill', at: hearts < was ? hearts : hearts - 1 }); const t = setTimeout(() => setChange(null), 900); return () => clearTimeout(t); }, [hearts]);
  const slots = Math.max(hearts, change?.kind === 'break' ? change.at + 1 : 0), show = compact ? Math.min(1, slots) : slots;
  return (
    <span className="hearts" role="img" aria-label={hearts === 1 ? 'قلب واحد' : hearts === 2 ? 'قلبان' : `${hearts} قلوب`}>
      {compact && hearts > 1 && <b className="num">{hearts}</b>}
      {Array.from({ length: show }, (_, i) => { const hit = change && (compact || change.at === i); return <span className="heart" key={i}>{hit ? <span className="heart-fx"><Pix key={change.kind} anim={`icon/heart${s}_${change.kind}`} scale={size} /></span> : null}<Pix anim={`icon/heart${s}`} scale={size} className={hit && !compact ? 'gone' : ''} play={hearts === 1 || i === hearts - 1} /></span>; })}
      {showNext && <HeartGauge progress={progress} small={small} size={size} />}
    </span>
  );
}
export function Logo({ size = 3 }: { size?: number }) {
  return <h1 className="logo" aria-label="فتيل"><Pix anim="logo/word" scale={size} /><span className="logo-spark"><Pix anim="logo/spark" scale={size} /></span></h1>;
}
export function SoundButton() {
  const m = useSyncExternalStore(onMute, isMuted);
  return <IconButton icon={m ? 'mute' : 'sound'} label={m ? 'تشغيل الصوت' : 'كتم الصوت'} aria-pressed={m} onClick={() => setMuted(!m)} onPointerDown={(e) => e.preventDefault()} />;
}
export function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const last = document.activeElement as HTMLElement | null; ref.current?.querySelector<HTMLElement>('.dialog-body button')?.focus(); const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => { removeEventListener('keydown', k); last?.focus?.({ preventScroll: true }); }; }, [onClose]);
  return <div className="veil" onClick={(e) => e.target === e.currentTarget && onClose()}><div className="panel dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref}><h2>{title}</h2><hr /><div className="dialog-body">{children}</div></div></div>;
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
export function useMedia(q: string) {
  return useSyncExternalStore((f) => { const m = matchMedia(q); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, () => matchMedia(q).matches);
}
export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* old browser or no permission */ }
  const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
  const ok = document.execCommand('copy'); t.remove(); return ok;
}

/** Marks a scrolling box with "more" while something waits below its edge, so a hint can be drawn there. */
export function useMore(also?: (el: HTMLElement | null) => void) {
  const off = useRef<(() => void) | null>(null);
  return useCallback((el: HTMLElement | null) => {
    off.current?.(); off.current = null; also?.(el); if (!el) return;
    const look = () => el.classList.toggle('more', el.scrollHeight - el.scrollTop - el.clientHeight > 12), ro = new ResizeObserver(look), mo = new MutationObserver(look);
    el.addEventListener('scroll', look, { passive: true }); ro.observe(el); mo.observe(el, { childList: true, subtree: true }); look(); off.current = () => { el.removeEventListener('scroll', look); ro.disconnect(); mo.disconnect(); };
  }, [also]);
}

/** Interface that covers an edge of the world registers here; the stage keeps its creatures out from under it. */
export type Edge = 'top' | 'bottom' | 'left' | 'right';
const edges = new Map<HTMLElement, Edge>(), edgeSubs = new Set<() => void>(), shout = () => edgeSubs.forEach((f) => f());
const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(shout);
export const onEdges = (f: () => void) => { edgeSubs.add(f); return () => { edgeSubs.delete(f); }; };
export function measureEdges(host: HTMLElement) {
  const h = host.getBoundingClientRect(), s = { top: 0, bottom: 0, left: 0, right: 0 };
  edges.forEach((edge, el) => {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    s[edge] = Math.max(s[edge], edge === 'top' ? r.bottom - h.top : edge === 'bottom' ? h.bottom - r.top : edge === 'left' ? r.right - h.left : h.right - r.left);
  });
  return s;
}
/** Which edge an element covers can depend on the screen shape; null means none. */
export function useEdge(edge: Edge | null) {
  const last = useRef<HTMLElement | null>(null);
  return useCallback((el: HTMLElement | null) => {
    if (last.current) { edges.delete(last.current); watch?.unobserve(last.current); }
    last.current = el; if (el && edge) { edges.set(el, edge); watch?.observe(el); } shout();
  }, [edge]);
}
