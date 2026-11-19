// READ-ONLY dry run of the episode email against the REAL KV and the REAL never-send guard.
// Sends nothing (sending:false, and no Resend client is created). Reads the env from .env.
// Usage: node tests/dry-run-mp-episodes-live-kv.mjs <feed.xml> <simulated ISO time>
import fs from 'node:fs';

for (const file of ['.env', '.env.production']) {
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const { kv } = await import('@vercel/kv');
const { neverSendGuard } = await import('../api/_never_send.js');
const { runEpisodeNotify, SUBS_SET } = await import('../api/_mp-episodes.js');

const [feedPath, when] = process.argv.slice(2);
const guard = await neverSendGuard();
const out = await runEpisodeNotify({
  kvc: kv,
  feedXml: fs.readFileSync(feedPath, 'utf8'),
  guard,
  unsubUrl: (e) => `https://bpquiz.com/api/unsubscribe?token=(not minted in a dry run for ${e.replace(/@.*/, '@...')})`,
  send: async () => { throw new Error('dry run must not send'); },
  nowMs: Date.parse(when),
  sending: false,
});
console.log(JSON.stringify({ subsSetSize: await kv.scard(SUBS_SET), mode: out.mode, fresh: out.feedItemsFresh, episodes: out.episodes, samples: out.samples.length, neverSendKeys: Object.keys(guard.report()) }, null, 1));
