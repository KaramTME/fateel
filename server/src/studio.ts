/** /studio: internal content desk. Off unless ADMIN_TOKEN is set. Plain server-rendered HTML. */
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import express, { Router, type Request } from 'express';
import type { QuestionBank } from './questions';
import { Limiter } from './guard';
import type { Store } from './store';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n: unknown) => (typeof n === 'number' ? n.toLocaleString('en-US', { maximumFractionDigits: 1 }) : esc(n));
const hash = (s: string) => createHash('sha256').update('studio:' + s).digest();

const LABELS: Record<string, string> = {
  questions: 'الأسئلة الفعّالة', entities: 'الكيانات الفريدة', answers: 'الإجابات المقبولة', aliases: 'المرادفات والتهجئات', relations: 'علاقات سؤال-إجابة',
  averageAnswers: 'متوسط الإجابات للسؤال', quarantined: 'أسئلة في الحجر', duplicates: 'أسئلة مكررة محذوفة', ambiguous: 'إجابات ملتبسة', missingTranslations: 'أسماء بلا ترجمة عربية',
  insufficient: 'أسئلة إجاباتها قليلة', verified: 'موثّق', sources: 'تغطية المصادر', topics: 'المواضيع', totals: 'الإجماليات', version: 'إصدار المحتوى', levels: 'المستويات', status: 'حالة التحقق',
};
const label = (k: string) => LABELS[k] ?? k;

/** Shows whatever the content build reported, without needing to know its exact shape. */
function render(v: unknown, depth = 0): string {
  if (v === null || v === undefined) return '<i>لا يوجد</i>';
  if (Array.isArray(v)) {
    if (!v.length) return '<i>لا يوجد</i>';
    const rows = v.slice(0, 60), more = v.length > 60 ? `<p><small>و${num(v.length - 60)} غيرها</small></p>` : '';
    if (typeof rows[0] === 'object' && rows[0] && !Array.isArray(rows[0])) {
      const cols = [...new Set(rows.flatMap((r) => Object.keys(r as object)))];
      return `<table><tr>${cols.map((c) => `<th>${esc(label(c))}</th>`).join('')}</tr>${rows.map((r) => `<tr>${cols.map((c) => `<td>${cell((r as Record<string, unknown>)[c])}</td>`).join('')}</tr>`).join('')}</table>${more}`;
    }
    return `<p>${rows.map(cell).join('، ')}</p>${more}`;
  }
  if (typeof v === 'object') {
    const e = Object.entries(v as object), flat = e.filter(([, x]) => typeof x !== 'object' || x === null), deep = e.filter(([, x]) => typeof x === 'object' && x !== null);
    return (flat.length ? `<table>${flat.map(([k, x]) => `<tr><th>${esc(label(k))}</th><td>${cell(x)}</td></tr>`).join('')}</table>` : '') +
      deep.map(([k, x]) => (depth ? `<details><summary>${esc(label(k))}${Array.isArray(x) ? ` (${num(x.length)})` : ''}</summary>${render(x, depth + 1)}</details>` : `<h2>${esc(label(k))}${Array.isArray(x) ? ` (${num(x.length)})` : ''}</h2>${render(x, depth + 1)}`)).join('');
  }
  return cell(v);
}
const cell = (x: unknown) => (typeof x === 'number' ? num(x) : Array.isArray(x) ? esc(x.slice(0, 12).join('، ')) : typeof x === 'object' && x ? esc(JSON.stringify(x)) : typeof x === 'boolean' ? (x ? 'نعم' : 'لا') : esc(x));

const page = (title: string, body: string) => `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>
body{font:16px/1.7 system-ui,"Segoe UI",Tahoma,sans-serif;margin:0 auto;padding:24px 20px 80px;max-width:1050px;color:#1d2b2a;background:#f4f7f6}
h1{font-size:26px;margin:0 0 4px}h2{font-size:19px;margin:36px 0 8px}nav a{margin-inline-end:18px;color:#0b6b66;font-weight:600}
table{border-collapse:collapse;width:100%;background:#fff}th,td{padding:7px 12px;border-bottom:1px solid #dde6e4;text-align:start;vertical-align:top}th{font-weight:600;color:#43605d}
button,input,select{font:inherit;padding:5px 12px;border:1px solid #b9cbc8;border-radius:6px;background:#fff}button{cursor:pointer}button.go{background:#0b6b66;border-color:#0b6b66;color:#fff}
form{display:inline-flex;gap:8px;flex-wrap:wrap;margin:2px 0}details{margin:8px 0}summary{cursor:pointer}small{color:#5c7471}</style><body>${body}`;

export function studio(token: string, bank: QuestionBank, store: Store, reportFile: string): Router {
  const r = Router(), want = hash(token), tries = new Limiter(8, 0.1);
  const cookie = (req: Request) => /(?:^|; )studio=([a-f0-9]{64})/.exec(req.headers.cookie ?? '')?.[1];
  const signedIn = (req: Request) => { const c = cookie(req); return !!c && timingSafeEqual(Buffer.from(c, 'hex'), want); };
  r.use(express.urlencoded({ extended: false, limit: '8kb' }));
  r.use((_q, s, next) => { s.set('Cache-Control', 'no-store'); next(); });

  r.post('/login', (req, res) => {
    if (!tries.take(req.ip ?? '')) return void res.status(429).send(page('الاستوديو', '<p>محاولات كثيرة. انتظر دقيقة.</p>'));
    if (!timingSafeEqual(hash(String(req.body?.token ?? '')), want)) return void res.status(401).send(page('الاستوديو', '<p>الرمز غير صحيح.</p><p><a href="/studio">عودة</a></p>'));
    res.cookie('studio', want.toString('hex'), { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: 12 * 3600_000, path: '/studio' }).redirect('/studio');
  });
  r.use((req, res, next) => (signedIn(req) ? next() : void res.status(401).send(page('الاستوديو', '<h1>استوديو المحتوى</h1><form method="post" action="/studio/login"><input type="password" name="token" placeholder="رمز الإدارة" autofocus required><button class="go">دخول</button></form>'))));

  const nav = '<nav><a href="/studio">التقرير</a><a href="/studio/reports">بلاغات اللاعبين</a><a href="/studio/rejected">الأكثر رفضًا</a></nav>';
  const qText = (id: string) => bank.meta(id)?.text ?? id;

  r.get('/', async (_q, res, next) => {
    try {
      const t = await store.totals();
      let report = '<p>لم يُبنَ تقرير المحتوى بعد.</p>';
      try { report = render(JSON.parse(readFileSync(reportFile, 'utf8'))); } catch { /* not built */ }
      res.send(page('استوديو المحتوى', `<h1>استوديو المحتوى</h1>${nav}<h2>اللعب الفعلي</h2><table><tr><th>المباريات</th><td>${num(t.matches)}</td></tr><tr><th>الإجابات الصحيحة</th><td>${num(t.answers)}</td></tr><tr><th>بلاغات مفتوحة</th><td>${num(t.openReports)}</td></tr><tr><th>التخزين</th><td>${store.kind === 'postgres' ? 'PostgreSQL' : 'ملف محلي'}</td></tr></table>${report}`));
    } catch (e) { next(e); }
  });

  r.get('/reports', async (_q, res, next) => {
    try {
      const list = await store.reports('open', 100);
      const rows = list.map((x) => {
        const opts = bank.answersOf(x.question).slice(0, 1500).map((a) => `<option value="${esc(a.text)}">`).join('');
        return `<tr><td><b>${esc(x.text)}</b><br><small>${num(x.count)} بلاغ</small></td><td>${esc(qText(x.question))}</td><td>
<form method="post" action="/studio/reports/${esc(x.id)}"><input type="hidden" name="do" value="alias"><input name="answer" list="a${esc(x.id)}" placeholder="مرادف لإجابة موجودة" required><datalist id="a${esc(x.id)}">${opts}</datalist><button>أضف كمرادف</button></form>
<form method="post" action="/studio/reports/${esc(x.id)}"><input type="hidden" name="do" value="answer"><input name="text" value="${esc(x.text)}" required><button class="go">أضف كإجابة جديدة</button></form>
<form method="post" action="/studio/reports/${esc(x.id)}"><input type="hidden" name="do" value="reject"><button>رفض</button></form></td></tr>`;
      }).join('');
      res.send(page('بلاغات اللاعبين', `<h1>بلاغات اللاعبين</h1>${nav}<p>إجابات قال اللاعبون إنها صحيحة. ما توافق عليه يعمل فورًا في الجولات القادمة.</p>${rows ? `<table><tr><th>الإجابة</th><th>السؤال</th><th>القرار</th></tr>${rows}</table>` : '<p>لا توجد بلاغات مفتوحة.</p>'}`));
    } catch (e) { next(e); }
  });

  r.post('/reports/:id', async (req, res, next) => {
    try {
      const rep = await store.report(req.params.id); if (!rep) return void res.redirect('/studio/reports');
      const act = req.body?.do;
      if (act === 'reject') await store.setReport(rep.id, 'rejected');
      else {
        const answer = act === 'alias' ? bank.answersOf(rep.question).find((a) => a.text === String(req.body.answer).trim()) : null;
        const text = act === 'answer' ? String(req.body.text ?? '').trim().slice(0, 60) : rep.text;
        if ((act === 'alias' && !answer) || !text) return void res.status(400).send(page('بلاغات اللاعبين', `${nav}<p>لم أجد هذه الإجابة ضمن السؤال. اخترها من القائمة.</p>`));
        const o = { question: rep.question, kind: act === 'alias' ? 'alias' as const : 'answer' as const, answerId: answer?.id ?? null, text };
        await store.addOverride(o); bank.addOverride(o);
        await store.setReport(rep.id, 'approved');
      }
      res.redirect(303, '/studio/reports');
    } catch (e) { next(e); }
  });

  r.get('/rejected', async (_q, res, next) => {
    try {
      const list = await store.topRejected(200);
      res.send(page('الأكثر رفضًا', `<h1>أكثر الإجابات رفضًا</h1>${nav}<p>ما يكتبه اللاعبون ولا تقبله اللعبة. المتكرر منها غالبًا إجابة ناقصة.</p>${list.length ? `<table><tr><th>الإجابة</th><th>السؤال</th><th>المرات</th></tr>${list.map((x) => `<tr><td>${esc(x.text)}</td><td>${esc(qText(x.question))}</td><td>${num(x.count)}</td></tr>`).join('')}</table>` : '<p>لا شيء بعد.</p>'}`));
    } catch (e) { next(e); }
  });
  return r;
}
