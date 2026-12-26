/** One JSON object per line: what every hosting provider's log viewer expects. */
type Level = 'info' | 'warn' | 'error';
export function log(level: Level, msg: string, extra: Record<string, unknown> = {}) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...extra });
  (level === 'error' ? console.error : console.log)(line);
}
export const errInfo = (e: unknown) => (e instanceof Error ? { error: e.message, stack: e.stack?.split('\n').slice(0, 6).join(' | ') } : { error: String(e) });
