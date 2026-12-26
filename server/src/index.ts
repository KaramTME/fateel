import { createApp } from './app';
import { errInfo, log } from './log';

process.on('unhandledRejection', (e) => log('error', 'unhandled rejection', errInfo(e)));
process.on('uncaughtException', (e) => log('error', 'uncaught exception', errInfo(e)));

const port = Number(process.env.PORT) || 3000;
const app = await createApp();
app.http.once('error', (e) => { log('error', 'cannot listen', errInfo(e)); process.exit(1); });
app.http.listen(port, '0.0.0.0', () => log('info', 'فتيل is running', { port, questions: app.bank.pack.questions.length }));

let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => {
  if (stopping) return; stopping = true;
  log('info', 'shutting down', { sig, ...app.hub.stats });
  setTimeout(() => process.exit(0), 8000).unref();
  void app.close().finally(() => process.exit(0));
});
