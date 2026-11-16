// LIVE end-to-end check of the unsubscribe secrets, run AFTER a deploy.
// Based on scripts/_selftest-unsub-live-2026-11-15.mjs.
//
//   node tests/live-unsub-secret.mjs
//
// It uses ONE throwaway address, reads what each click wrote, and deletes the
// throwaway records at the end, pass or fail. It never touches a subscriber
// and never uses the monitor address.
//
// The laptop key is read from .env as UNSUB_SECRET, or as UNSUB_SECRET_PENDING
// (the parked name it carries between "added to Vercel" and "deploy verified").
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ENV_ROOT = process.env.BPQ_ENV_ROOT || 'C:/Users/jpoll/Desktop/braveworks-health/bpquiz-site';
const BASE = process.env.BPQ_BASE || 'https://bpquiz.com';
for (const f of ['.env.local', '.env']) {
  const p = path.join(ENV_ROOT, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_0-9]+)="?([^"\r]+)"?$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const laptopKey = process.env.UNSUB_SECRET || process.env.UNSUB_SECRET_PENDING;
if (!laptopKey) {
  console.error('No laptop key found. Expected UNSUB_SECRET or UNSUB_SECRET_PENDING in', ENV_ROOT + '/.env');
  process.exit(2);
}
process.env.UNSUB_SECRET = laptopKey;

const { kv } = await import('@vercel/kv');
const { unsubUrl } = await import('../api/_cohort-broadcast.js');
const { signUnsubToken: signTriangle } = await import('../api/triangle-unsubscribe.js');
const { LEGACY_UNSUB_FALLBACK, LEGACY_DEV_FALLBACK } = await import('../api/_signing-secrets.js');

const T = 'unsub.selftest.20261115@bpquiz.com'; // dots on purpose: an old bug cut addresses at a dot
const TRUNCATED = 'unsub.selftest.20261115@bpquiz';
const KEYS = [`drip:${T}`, `bwbp:drip:${T}`, `drip:${TRUNCATED}`, `bwbp:drip:${TRUNCATED}`];
const hex = (secret, payload, n) => crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, n);
const b64 = (s) => Buffer.from(s).toString('base64url');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  | ' + detail : ''}`);
}
async function cleanup() {
  for (const k of KEYS) await kv.del(k);
  await kv.srem('bwbp:neversend', T);
}
async function state() {
  const [drip, tri, dripCut, triCut] = await kv.mget(...KEYS);
  const never = !!(await kv.sismember('bwbp:neversend', T));
  return { drip, tri, dripCut, triCut, never };
}
const fullyUnsubscribed = (s) =>
  s.drip?.unsubscribed === true && s.drip?.optedIn === false && s.tri?.unsubscribed === true && s.never && !s.dripCut && !s.triCut;
const untouched = (s) => !s.drip && !s.tri && !s.dripCut && !s.triCut && !s.never;

console.log('target:', BASE, '| throwaway:', T);
try {
  await cleanup();

  // 1. A link signed with the NEW (laptop) key unsubscribes the throwaway.
  {
    const r = await fetch(unsubUrl(T).replace('https://bpquiz.com', BASE));
    const body = await r.text();
    await wait(1500);
    const s = await state();
    check('1. new-key link unsubscribes', r.status === 200 && body.includes(T) && fullyUnsubscribed(s),
      `HTTP ${r.status}, page shows address: ${body.includes(T)}, drip.unsubscribed=${s.drip?.unsubscribed}, optedIn=${s.drip?.optedIn}, triangle=${s.tri?.unsubscribed}, neversend=${s.never}`);
    await cleanup();
  }

  // 2. A link signed with the OLD public fallback still unsubscribes.
  {
    const payload = `${T}.${Date.parse('2026-11-14T15:00:00Z')}.`;
    const r = await fetch(`${BASE}/api/unsubscribe?token=${b64(`${payload}.${hex(LEGACY_UNSUB_FALLBACK, payload, 16)}`)}`);
    await wait(1500);
    const s = await state();
    check('2. old-fallback link still unsubscribes', r.status === 200 && fullyUnsubscribed(s),
      `HTTP ${r.status}, drip.unsubscribed=${s.drip?.unsubscribed}, neversend=${s.never}`);
    await cleanup();
  }

  // 3. A garbage signature is rejected with 400 and writes nothing.
  {
    const payload = `${T}.${Date.now()}.`;
    const r = await fetch(`${BASE}/api/unsubscribe?token=${b64(`${payload}.0123456789abcdef`)}`);
    await wait(1000);
    const s = await state();
    check('3. garbage signature rejected', r.status === 400 && untouched(s), `HTTP ${r.status}, wrote nothing: ${untouched(s)}`);
  }

  // 4. Gmail's one-click POST with a new-key link.
  {
    const r = await fetch(unsubUrl(T).replace('https://bpquiz.com', BASE), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    });
    await wait(1500);
    const s = await state();
    check('4. one-click POST with new-key link', r.status === 200 && fullyUnsubscribed(s), `HTTP ${r.status}, neversend=${s.never}`);
    await cleanup();
  }

  // 5. The score endpoint refuses a token forged from the public dev string,
  //    and accepts one signed with the laptop key (404 = accepted, no record).
  {
    const forged = b64(`${T}:${hex(LEGACY_DEV_FALLBACK, T, 24)}`);
    const a = await fetch(`${BASE}/api/score-get?e=${encodeURIComponent(T)}&t=${forged}`);
    check('5a. score link refuses a dev-forged token', a.status === 401, `HTTP ${a.status}`);
    const b = await fetch(`${BASE}/api/score-get?e=${encodeURIComponent(T)}&t=${signTriangle({ email: T })}`);
    check('5b. score link accepts a laptop-key token', b.status === 404, `HTTP ${b.status} (404 means accepted, no record for the throwaway)`);
  }

  // 6. The triangle unsubscribe still honors a dev-fallback link (legacy
  //    links must keep working), and rejects garbage.
  {
    const legacy = b64(`${T}:${hex(LEGACY_DEV_FALLBACK, T, 24)}`);
    const a = await fetch(`${BASE}/api/triangle-unsubscribe?token=${legacy}`);
    await wait(1500);
    const s = await state();
    check('6a. triangle unsubscribe honors an old dev-fallback link', a.status === 200 && s.tri?.unsubscribed === true && s.never,
      `HTTP ${a.status}, triangle=${s.tri?.unsubscribed}, neversend=${s.never}`);
    await cleanup();
    const g = await fetch(`${BASE}/api/triangle-unsubscribe?token=${b64(`${T}:${'0'.repeat(24)}`)}`);
    await wait(1000);
    check('6b. triangle unsubscribe rejects garbage', g.status === 400 && untouched(await state()), `HTTP ${g.status}`);
  }
} finally {
  await cleanup();
  const s = await state();
  console.log(untouched(s) ? 'throwaway records deleted' : 'WARNING: throwaway records remain, delete by hand: ' + KEYS.join(', '));
}
console.log(failed === 0 ? '\nALL CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
