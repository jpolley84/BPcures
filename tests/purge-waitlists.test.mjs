// tests/purge-waitlists.test.mjs — an opt-out leaves the challenge waitlist,
// the cmlc921 segments, and the dated masterclass lists (Joel, 2026-12-07:
// anyone who unsubscribes is deleted everywhere and never emailed again).
// Run: node --test tests/purge-waitlists.test.mjs   (no network, fake KV)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  purgeEmail, MARKETING_SETS, CHALLENGE_WAITLISTS, CMLC_SEGMENTS, masterclassEventIds,
} from '../api/_purge.js';

const here = path.dirname(fileURLToPath(import.meta.url));

function fakeKv(sets, values = {}, { pipeline = true } = {}) {
  const S = new Map(Object.entries(sets).map(([k, v]) => [k, new Set(v)]));
  const V = new Map(Object.entries(values));
  const kv = {
    S, V,
    async mget(...ks) { return ks.map((k) => (V.has(k) ? V.get(k) : null)); },
    async get(k) { return V.has(k) ? V.get(k) : null; },
    async set(k, v) { V.set(k, v); return 'OK'; },
    async del(...ks) { let n = 0; for (const k of ks) { if (V.delete(k)) n += 1; if (S.delete(k)) n += 1; } return n; },
    async exists(k) { return V.has(k) || S.has(k) ? 1 : 0; },
    async srem(k, m) { return S.get(k)?.delete(m) ? 1 : 0; },
    async sadd(k, m) { if (!S.has(k)) S.set(k, new Set()); S.get(k).add(m); return 1; },
    async sismember(k, m) { return S.get(k)?.has(m) ? 1 : 0; },
    async scan() { return ['0', []]; },
  };
  if (pipeline) {
    kv.pipeline = () => { const q = []; return { srem(k, m) { q.push([k, m]); }, async exec() { return Promise.all(q.map(([k, m]) => kv.srem(k, m))); } }; };
  }
  return kv;
}

const T = 'optout.test@bpquiz.com';
const KEEP = 'stays@bpquiz.com';
const today = new Date().toISOString().slice(0, 10);
const old = new Date(Date.now() - 28 * 864e5).toISOString().slice(0, 10);

function seed(opts) {
  return fakeKv({
    'challenge:waitlist:sept-2026': [T, KEEP],
    'cmlc921:seg:waitlist': [T, KEEP],
    'cmlc921:seg:masterclass': [T, KEEP],
    'cleanse:leads': [T, KEEP],
    [`masterclass:event:${today}:members`]: [T, KEEP],
    [`masterclass:event:${old}:members`]: [T, KEEP],
  }, {
    [`challenge:waitlist:sept-2026:${T}`]: { email: T },
    [`masterclass:event:${today}:reg:${T}`]: { email: T },
    [`drip:${T}`]: { email: T, optedIn: true },
    [`challenge:waitlist:sept-2026:${KEEP}`]: { email: KEEP },
  }, opts);
}

for (const pipeline of [true, false]) {
  test(`opt-out leaves the challenge waitlist, segments, and class lists (pipeline=${pipeline})`, async () => {
    const kv = seed({ pipeline });
    const r = await purgeEmail(kv, 'Optout.Test@bpquiz.com ', { reason: 'test' });
    assert.equal(r.ok, true);
    assert.equal(r.customer, false);
    for (const s of ['challenge:waitlist:sept-2026', 'cmlc921:seg:waitlist', 'cmlc921:seg:masterclass', 'cleanse:leads',
      `masterclass:event:${today}:members`, `masterclass:event:${old}:members`]) {
      assert.equal(kv.S.get(s).has(T), false, `${s} still holds the opt-out`);
      assert.equal(kv.S.get(s).has(KEEP), true, `${s} lost someone who did not opt out`);
    }
    assert.equal(kv.V.has(`challenge:waitlist:sept-2026:${T}`), false);
    assert.equal(kv.V.has(`masterclass:event:${today}:reg:${T}`), false);
    assert.equal(kv.V.has(`drip:${T}`), false);
    assert.equal(kv.V.has(`challenge:waitlist:sept-2026:${KEEP}`), true);
  });
}

test('the new lists are in MARKETING_SETS', () => {
  for (const s of ['challenge:waitlist:sept-2026', 'cmlc921:seg:waitlist', 'cmlc921:seg:friday', 'cmlc921:seg:masterclass', 'cmlc921:seg:paused']) {
    assert.ok(MARKETING_SETS.includes(s), s);
  }
  assert.deepEqual(CMLC_SEGMENTS, ['waitlist', 'friday', 'masterclass', 'paused']);
});

test('class-date window covers 60 days back to 120 ahead', () => {
  const ids = masterclassEventIds(new Date('2026-12-07T16:00:00Z'));
  assert.equal(ids.length, 181);
  assert.equal(ids[0], '2026-10-08');
  assert.ok(ids.includes('2026-12-07'));
  assert.equal(ids[ids.length - 1], '2027-04-06');
});

test('challenge-signup waitlistKey is covered by CHALLENGE_WAITLISTS', () => {
  const src = fs.readFileSync(path.join(here, '..', 'api', 'challenge-signup.js'), 'utf8');
  const keys = [...src.matchAll(/waitlistKey:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.ok(keys.length >= 1, 'no waitlistKey found in api/challenge-signup.js');
  for (const k of keys) assert.ok(CHALLENGE_WAITLISTS.includes(k), `waitlistKey '${k}' is not in CHALLENGE_WAITLISTS`);
});
