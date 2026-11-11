// cro-rounds/tools/arcrender.mjs — render the 30-day buyer arc to local files.
//
// Read-only. It imports BUYER_DAYS from api/triangle-buyer-cron.js and calls the
// pure htmlBody / textBody / subject / shouldSend functions for one made-up
// buyer. It never calls the cron handler, KV, or the mail API.
//
// Usage (from the worktree root):
//   node cro-rounds/tools/arcrender.mjs <corner> <outDir> [tier] [scoresJSON]
//   node cro-rounds/tools/arcrender.mjs sleep C:/tmp/arc-sleep
//   node cro-rounds/tools/arcrender.mjs stress C:/tmp/arc-stress corner
// It prints one line per arc day (day, would-go yes/no, subject) and writes
// day-NN.html and day-NN.txt for every day that would go to this buyer.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [corner = 'sleep', outDir = './arc-out', tier = 'corner', scoresArg] = process.argv.slice(2);
const scores = scoresArg ? JSON.parse(scoresArg) : null;

const mod = await import(pathToFileURL(join(process.cwd(), 'api/triangle-buyer-cron.js')).href);
const { BUYER_DAYS } = mod;

const ctx = {
  firstName: 'Test',
  corner,
  trigger: corner,
  triggerName: null,
  readiness: null,
  scores,
  paidTier: tier,
  caseReview: false,
  email: 'delivered@resend.dev',
  unsubUrl: 'https://bpquiz.com/api/triangle-unsubscribe?token=preview',
};

mkdirSync(outDir, { recursive: true });
for (const dStr of Object.keys(BUYER_DAYS).sort((a, b) => Number(a) - Number(b))) {
  const day = BUYER_DAYS[dStr];
  const goes = typeof day.shouldSend === 'function' ? day.shouldSend(ctx) : true;
  const subject = typeof day.subject === 'function' ? day.subject(ctx) : day.subject;
  console.log(`Day ${String(dStr).padStart(2)}  ${goes ? 'yes' : 'no '}  ${goes ? subject : ''}`);
  if (!goes) continue;
  const nn = String(dStr).padStart(2, '0');
  writeFileSync(join(outDir, `day-${nn}.html`), day.htmlBody(ctx));
  writeFileSync(join(outDir, `day-${nn}.txt`), day.textBody(ctx));
}
