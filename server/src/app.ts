import { existsSync, readFileSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { join, resolve } from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Server } from 'socket.io';
import type { ContentPack } from '../../shared/content';
import { CODE_RE } from '../../shared/protocol';
import { Hub, type IO } from './hub';
import { errInfo, log } from './log';
import { LiveRarity } from './rarity';
import { loadPack, QuestionBank } from './questions';
import { Snapshots } from './snapshots';
import { openStore } from './store';
import { studio } from './studio';

export interface AppOptions { env?: NodeJS.ProcessEnv; pack?: ContentPack }
export interface App { http: HttpServer; hub: Hub; bank: QuestionBank; close(): Promise<void> }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function createApp({ env = process.env, pack }: AppOptions = {}): Promise<App> {
  const root = resolve(env.APP_ROOT || '.'), clientDir = join(root, 'dist/client'), dataDir = env.DATA_DIR || 'data';
  const content = pack ?? loadPack(env.CONTENT_FILE || join(root, 'knowledge/build/content.json'));
  const store = await openStore({ ...env, DATA_DIR: dataDir });
  const rarity = new LiveRarity((d) => store.addStat(d));
  const bank = new QuestionBank(content, rarity);
  try { rarity.load(await store.stats()); bank.setOverrides(await store.overrides()); } catch (e) { log('error', 'could not load statistics', errInfo(e)); }
  bank.onRejected = (q, text) => { const t = text.replace(/\s+/g, ' ').trim(); if (t.length >= 2 && t.length <= 40) store.addRejected(q, t); };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY ? Number(env.TRUST_PROXY) : 1);
  app.use((_q, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy': "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; media-src 'self' data: blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
    });
    next();
  });

  const http = createServer(app);
  const io: IO = new Server(http, {
    serveClient: false, maxHttpBufferSize: 8_000, perMessageDeflate: false,
    pingInterval: 10_000, pingTimeout: 12_000, connectTimeout: 15_000,
    cors: env.NODE_ENV === 'production' ? undefined : { origin: true },
  });
  const hub = new Hub(io, bank, store, { maxRooms: Number(env.MAX_ROOMS) || 500, limits: env.RATE_LIMIT !== 'off' });
  const snaps = new Snapshots(env.REDIS_URL, dataDir);
  const restored = await snaps.restore(hub.deps, (r) => hub.adopt(r));
  if (restored) log('info', 'rooms restored', { restored });
  hub.onDirty = (r) => snaps.mark(r); hub.onGone = (c) => snaps.drop(c);

  app.get('/healthz', (_q, res) => { res.set('Cache-Control', 'no-store').json({ ok: true, uptime: Math.round(process.uptime()), store: store.kind, questions: content.questions.length, content: content.version, ...hub.stats }); });
  if (env.ADMIN_TOKEN && env.ADMIN_TOKEN.length >= 12) app.use('/studio', studio(env.ADMIN_TOKEN, bank, store, join(root, 'knowledge/build/report.json')));
  else app.use('/studio', (_q, res) => void res.status(404).send('Not found'));

  app.use(express.static(clientDir, { index: false, setHeaders: (res, file) => { res.setHeader('Cache-Control', /[\\/]assets[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'); } }));

  let html: string | null = null;
  const shell = () => (html ??= existsSync(join(clientDir, 'index.html')) ? readFileSync(join(clientDir, 'index.html'), 'utf8').replace(/\s*<meta[^>]+(?:property="og:|name="twitter:)[^>]*>/g, '') : '<!doctype html><html lang="ar" dir="rtl"><head><title>فتيل</title></head><body>لم تُبنَ الواجهة بعد.</body></html>');
  /** WhatsApp and friends read these tags to draw the invitation preview. */
  const send = (req: Request, res: Response, title: string, text: string) => {
    const base = (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || (env.RAILWAY_PUBLIC_DOMAIN && `https://${env.RAILWAY_PUBLIC_DOMAIN}`) || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const tags = [['og:type', 'website'], ['og:site_name', 'فتيل'], ['og:locale', 'ar_AR'], ['og:title', title], ['og:description', text], ['og:url', base + req.path], ['og:image', base + '/og.png'], ['og:image:width', '1200'], ['og:image:height', '630']]
      .map(([p, c]) => `<meta property="${p}" content="${esc(c)}">`).join('') + '<meta name="twitter:card" content="summary_large_image">';
    res.set('Cache-Control', 'no-cache').type('html').send(shell().replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`).replace('</head>', () => `${tags}</head>`));
  };
  const HOME = ['فتيل: لعبة المعلومات والقنبلة', 'سؤال واحد، وقنبلة تنتقل بينكم. أجب قبل أن تنفجر! العب مع أصدقائك مباشرة من المتصفح، بلا تسجيل.'] as const;
  app.get('/room/:code', (req, res) => {
    const code = String(req.params.code).toUpperCase(), room = CODE_RE.test(code) ? hub.rooms.get(code) : undefined, host = room?.byId(room.hostId);
    if (host) send(req, res, `${host.name} يدعوك إلى تحدي فتيل`, 'افتح الرابط، اكتب اسمك، وابدأ اللعب فورًا. بلا تسجيل ولا تحميل.');
    else send(req, res, ...HOME);
  });
  app.get(/^\/(?!socket\.io)[^.]*$/, (req, res) => send(req, res, ...HOME));
  app.use((_q, res) => void res.status(404).type('text').send('Not found'));
  app.use((e: unknown, req: Request, res: Response, _n: NextFunction) => { log('error', 'request failed', { path: req.path, ...errInfo(e) }); if (!res.headersSent) res.status(500).type('text').send('Server error'); });

  let closing: Promise<void> | null = null;
  const close = () => (closing ??= (async () => {
    hub.stop();
    await snaps.close(hub.rooms.values());
    await new Promise<void>((r) => { io.close(() => r()); });
    await store.close();
  })());
  return { http, hub, bank, close };
}
