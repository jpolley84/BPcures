// The Minority Possible "new episode" email, checked end to end with fakes. No network, no KV,
// no sends. Run:  node --test tests/mp-episode-notify.test.mjs
//
// Why (2026-11-19): Joel asked for a sign-up "so they are notified by email every time a new
// episode airs". These tests lock in: the feed is read right, only a just-aired episode is
// mailed, each person gets it once, opted-out and never-send people get nothing, every email
// carries the signed unsubscribe link and the one-click headers, nothing goes out unless armed,
// and the new list is in the one opt-out remover.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseFeed, freshItems, summaryParas, buildEpisodeEmail, runEpisodeNotify,
  SUBS_SET, subKey, sentSet, FROM_MP, LINKS, FRESH_HOURS,
} from '../api/_mp-episodes.js';
import { MARKETING_SETS, marketingKeys } from '../api/_purge.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(here, f), 'utf8');
const REAL_FEED = read('fixtures/mp-feed-2026-11-19.xml');
const EP10_FEED = read('fixtures/mp-feed-ep10-synthetic.xml');
const EP10_AIR = Date.parse('2026-11-23T00:00:00Z'); // Sun Nov 22, 6:00 PM CST
const unsub = (e) => `https://bpquiz.com/api/unsubscribe?token=TEST-${e}`;

function fakeKv(members, records) {
  const sets = new Map([[SUBS_SET, new Set(members)]]);
  const calls = { sadd: [], expire: [] };
  return {
    calls,
    async smembers(k) { return [...(sets.get(k) || [])]; },
    async mget(...keys) { return keys.map((k) => (k in records ? records[k] : null)); },
    async sadd(k, v) { calls.sadd.push([k, v]); if (!sets.has(k)) sets.set(k, new Set()); sets.get(k).add(v); return 1; },
    async expire(k, s) { calls.expire.push([k, s]); return 1; },
  };
}
const guardBlocking = (blocked) => ({ blocks: (e) => blocked.includes(e), report: () => ({ neverSendSize: blocked.length }) });
const noWait = async () => {};

test('reads the real RedCircle feed: episode 1, its id, its publish time', () => {
  const items = parseFeed(REAL_FEED);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'The 3 Things That Start Your Health Journey');
  assert.equal(items[0].guid, '783852eb-9df9-4c50-9a48-95ee37b50c86');
  assert.equal(items[0].pubMs, Date.parse('2026-11-16T22:42:12Z'));
});

test('the email summary is the "with" line, the hook, and the numbered list, nothing more', () => {
  const s1 = summaryParas(parseFeed(REAL_FEED)[0].paras);
  assert.match(s1[0], /^Episode 1 of Minority Possible, with Joel Polley, RN, and Annie Chitate, RN\.$/);
  assert.match(s1[1], /three things/);
  assert.equal(s1.length, 5); // with-line, hook, 3 list items
  assert.match(s1[2], /^1\. Stop silencing the alarm\./);
  const s10 = summaryParas(parseFeed(EP10_FEED)[0].paras);
  assert.match(s10[0], /^Episode 10 of Minority Possible/);
  assert.match(s10[1], /In this episode they share:$/);
  assert.deepEqual(s10.slice(2).map((p) => p.slice(0, 2)), ['1.', '2.', '3.']);
});

test('only an episode that has aired, and only for 48 hours', () => {
  const items = parseFeed(EP10_FEED);
  assert.equal(freshItems(items, EP10_AIR - 1000).length, 0, 'one second before 6 PM: nothing');
  assert.equal(freshItems(items, EP10_AIR + 10 * 60 * 1000).length, 1, '6:10 PM: episode 10');
  assert.equal(freshItems(items, EP10_AIR + (FRESH_HOURS * 3600 + 60) * 1000).length, 0, 'after 48 hours: nothing');
  assert.equal(freshItems(parseFeed(REAL_FEED), EP10_AIR + 600000).length, 0, 'episode 1 is too old to mail on Nov 22');
});

test('the email: subject, both links, unsubscribe in both versions, the quiz P.S., plain rules', () => {
  const item = parseFeed(EP10_FEED)[0];
  const b = buildEpisodeEmail(item, unsub('a@x.com'));
  assert.equal(b.subject, 'New episode: How to Get Your Holiday Glow Back');
  for (const part of [b.html, b.text]) {
    assert.ok(part.includes('TEST-a@x.com'), 'unsubscribe link present');
    assert.ok(part.includes(LINKS.listen.replace('#', '')) || part.includes(LINKS.listen), 'listen link present');
    assert.ok(part.includes(LINKS.quiz), 'quiz link present');
    assert.ok(part.includes('Never start, stop, or adjust medication without your doctor.'), 'medication line present');
  }
  assert.doesNotMatch(b.text, /—/, 'no em dashes');
  assert.doesNotMatch(b.text, /!/, 'no exclamation marks');
  assert.doesNotMatch(b.text.toLowerCase(), /\b(cure|reverse|heal(s|ed|ing)?|guarantee|yoga|meditat|mindful)\b/, 'no banned words');
  assert.doesNotMatch(b.html, /<script/i);
});

test('dry run: counts and samples, sends nothing', async () => {
  const kvc = fakeKv(['a@x.com', 'blocked@x.com', 'gone@x.com', 'A@X.com'], {
    [subKey('a@x.com')]: { email: 'a@x.com' },
    [subKey('blocked@x.com')]: { email: 'blocked@x.com' },
    // gone@x.com: purged record, stale set member
  });
  let sends = 0;
  const out = await runEpisodeNotify({ kvc, feedXml: EP10_FEED, guard: guardBlocking(['blocked@x.com']), unsubUrl: unsub, send: async () => { sends++; }, nowMs: EP10_AIR + 600000, sending: false, wait: noWait });
  assert.equal(out.mode, 'DRY-RUN');
  assert.equal(sends, 0);
  const ep = out.episodes[0];
  assert.deepEqual({ listed: ep.listed, eligible: ep.eligible, neverSend: ep.neverSend, noRecord: ep.noRecord }, { listed: 3, eligible: 1, neverSend: 1, noRecord: 1 });
  assert.equal(out.samples[0].to, 'a@x.com');
  assert.equal(kvc.calls.sadd.length, 0);
});

test('armed send: one email each, with one-click unsubscribe headers, marked sent, then never again', async () => {
  const kvc = fakeKv(['a@x.com', 'b@x.com'], { [subKey('a@x.com')]: { email: 'a@x.com' }, [subKey('b@x.com')]: { email: 'b@x.com' } });
  const sent = [];
  const run = () => runEpisodeNotify({ kvc, feedXml: EP10_FEED, guard: guardBlocking([]), unsubUrl: unsub, send: async (p) => { sent.push(p); }, nowMs: EP10_AIR + 600000, sending: true, wait: noWait });
  const first = await run();
  assert.equal(first.episodes[0].sent, 2);
  assert.deepEqual(sent.map((p) => p.to).sort(), ['a@x.com', 'b@x.com']);
  for (const p of sent) {
    assert.equal(p.from, FROM_MP);
    assert.equal(p.headers['List-Unsubscribe'], `<${unsub(p.to)}>`);
    assert.equal(p.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  }
  assert.deepEqual(kvc.calls.sadd.map(([k]) => k), [sentSet('test-ep10-guid'), sentSet('test-ep10-guid')]);
  assert.ok(kvc.calls.expire.every(([, s]) => s === 21 * 24 * 3600), 'sent marks expire after 21 days');
  const second = await run();
  assert.equal(second.episodes[0].sent, 0);
  assert.equal(second.episodes[0].alreadySent, 2);
  assert.equal(sent.length, 2, 'the 9:10 PM run sends nothing new');
});

test('a failed send is reported, not marked, and retried next run', async () => {
  const kvc = fakeKv(['a@x.com'], { [subKey('a@x.com')]: { email: 'a@x.com' } });
  let tries = 0;
  const failOnce = async () => { tries++; if (tries === 1) throw new Error('rate limited'); };
  const r1 = await runEpisodeNotify({ kvc, feedXml: EP10_FEED, guard: guardBlocking([]), unsubUrl: unsub, send: failOnce, nowMs: EP10_AIR + 600000, sending: true, wait: noWait });
  assert.equal(r1.episodes[0].failed, 1);
  assert.equal(kvc.calls.sadd.length, 0);
  const r2 = await runEpisodeNotify({ kvc, feedXml: EP10_FEED, guard: guardBlocking([]), unsubUrl: unsub, send: failOnce, nowMs: EP10_AIR + 3 * 3600000, sending: true, wait: noWait });
  assert.equal(r2.episodes[0].sent, 1);
});

test('no fresh episode: nothing read from the list, nothing sent', async () => {
  const kvc = fakeKv(['a@x.com'], { [subKey('a@x.com')]: { email: 'a@x.com' } });
  let sends = 0;
  const out = await runEpisodeNotify({ kvc, feedXml: REAL_FEED, guard: guardBlocking([]), unsubUrl: unsub, send: async () => { sends++; }, nowMs: EP10_AIR + 600000, sending: true, wait: noWait });
  assert.equal(out.feedItemsFresh, 0);
  assert.equal(sends, 0);
});

test('the list is in the one opt-out remover', () => {
  assert.ok(MARKETING_SETS.includes('mp:episodes:subs'));
  assert.ok(marketingKeys('a@x.com').includes('mp:episodes:sub:a@x.com'));
  assert.equal(subKey('a@x.com'), 'mp:episodes:sub:a@x.com');
  assert.equal(SUBS_SET, 'mp:episodes:subs');
});

test('the five older podcast-site waitlists are in the opt-out remover too (Joel 2026-11-19)', () => {
  // Must match the LISTS object in minoritypossible-site/api/waitlist.js.
  for (const l of ['coach', 'money-in-message', 'cmlc', 'cuff', 'cuff-lead']) {
    assert.ok(MARKETING_SETS.includes(`waitlist:${l}`), `set waitlist:${l}`);
    assert.ok(marketingKeys('a@x.com').includes(`waitlist:${l}:a@x.com`), `record waitlist:${l}`);
    assert.ok(marketingKeys('a@x.com').includes(`waitlist:${l}:first:a@x.com`), `first-seen waitlist:${l}`);
  }
  // The masterclass waitlist keeps its own key shape; nothing above collides with it.
  assert.ok(MARKETING_SETS.includes('waitlist:masterclass'));
  assert.ok(!MARKETING_SETS.includes('cuff:buyers'), 'the buyers set is a customer record, never purged');
});

test('the handler sends only when armed, and the cron is scheduled after the 6 PM release', () => {
  const src = read('../api/mp-episode-notify.js');
  assert.match(src, /const armed = process\.env\.MP_EPISODE_NOTIFY_ARMED === '1';/);
  assert.match(src, /const sending = armed && \(cronMode \|\| manualSend\);/);
  assert.match(src, /neverSendGuard\(\)/);
  assert.match(src, /isAuthorizedCron\(req\)/);
  const cfg = JSON.parse(read('../vercel.json'));
  const cron = cfg.crons.find((c) => c.path === '/api/mp-episode-notify?cron=1');
  assert.ok(cron, 'cron entry present');
  assert.equal(cron.schedule, '10 0,3 * * 1'); // Mondays 00:10 and 03:10 UTC
});
