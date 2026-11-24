// The /api/masterclass-register sign-up path, end to end, with a fake store
// and a fake mailer. No network, no KV, no real email.
// Run:  node --experimental-test-module-mocks --test tests/masterclass-register.test.mjs
//
// Why this file exists (2026-11-16): a Vercel preview deploy has no KV and no
// Resend key, so the sign-up path cannot be tried there. These tests run the
// real handler against an in-memory store and record what it would email.
// They lock in:
//   1. Before the class ends, the /masterclass seat form saves a seat in the
//      dated class and sends ONE seat email that names that class's day.
//   2. A second sign-up with the same email sends nothing more.
//   3. Someone who sat in an earlier class still gets a seat and an email.
//   4. After the class ends, the same form saves to the waitlist and sends
//      nothing. So does the page of a class that is already over.
//   5. Older undated sign-ups behave as they did before.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
const sets = new Map();
const sent = [];

const kv = {
  async get(key) { return store.has(key) ? structuredClone(store.get(key)) : null; },
  async set(key, value) { store.set(key, structuredClone(value)); return 'OK'; },
  async sadd(key, member) {
    if (!sets.has(key)) sets.set(key, new Set());
    const had = sets.get(key).has(member);
    sets.get(key).add(member);
    return had ? 0 : 1;
  },
  async incr(key) { const n = (store.get(key) || 0) + 1; store.set(key, n); return n; },
};
class FakeResend {
  constructor() {
    this.emails = { send: async (payload) => { sent.push(payload); return { data: { id: 'test' } }; } };
    this.contacts = { create: async () => ({}) };
  }
}
mock.module('@vercel/kv', { namedExports: { kv } });
mock.module(new URL('../api/_resend.js', import.meta.url).href, { namedExports: { Resend: FakeResend } });

process.env.KV_REST_API_URL = 'http://kv.invalid';
process.env.RESEND_API_KEY = 're_test_not_real';
delete process.env.RESEND_MASTERCLASS_AUDIENCE_ID;

const { MASTERCLASS } = await import('../api/_masterclass-schedule.js');
const { default: handler } = await import('../api/masterclass-register.js');

const SEAT = 'masterclass-4-hidden-mistakes';
const EVENT = MASTERCLASS.eventKey;
const BEFORE = MASTERCLASS.startsAt - 6 * 86400000; // six days before the class
const AFTER = MASTERCLASS.endsAt + 60 * 1000; // one minute after it ends

function post(body, { origin } = {}) {
  return new Promise((resolve) => {
    const res = {
      headers: {}, statusCode: 200, headersSent: false,
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.statusCode = code; return this; },
      json(obj) { this.headersSent = true; resolve({ status: this.statusCode, body: obj, headers: this.headers }); return this; },
      end() { this.headersSent = true; resolve({ status: this.statusCode, headers: this.headers }); return this; },
    };
    handler({ method: 'POST', headers: origin ? { origin } : {}, body }, res);
  });
}
const at = (ms) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: ms }); };
const reset = () => { store.clear(); sets.clear(); sent.length = 0; };

test.afterEach(() => mock.timers.reset());

test('before the class ends: a seat in the dated class and one seat email', async () => {
  reset(); at(BEFORE);
  const r = await post({ name: 'Ruth Example', email: 'Ruth@Example.com', phone: '555-0100', marketing_consent: true, source: SEAT, site: 'bpquiz.com', utm: { utm_source: 'facebook', utm_medium: 'comment-dm', utm_campaign: 'masterclass' } });
  assert.deepEqual(r.body, { ok: true, already: false });
  assert.equal(r.status, 200);

  const rec = store.get(`masterclass:event:${EVENT}:reg:ruth@example.com`);
  assert.ok(rec, 'the seat is saved under this class');
  assert.equal(rec.event, EVENT);
  assert.equal(rec.name, 'Ruth Example');
  assert.equal(rec.phone, '555-0100');
  assert.equal(rec.marketingConsent, true);
  assert.equal(rec.source, SEAT);
  assert.deepEqual(rec.utm, { utm_source: 'facebook', utm_medium: 'comment-dm', utm_campaign: 'masterclass' });
  assert.ok(sets.get(`masterclass:event:${EVENT}:members`).has('ruth@example.com'));
  assert.ok(sets.get('masterclass:members').has('ruth@example.com'));
  assert.equal(sets.get('waitlist:masterclass'), undefined, 'not on the waitlist');

  assert.equal(sent.length, 1, 'one email');
  assert.equal(sent[0].to, 'ruth@example.com');
  assert.equal(sent[0].subject, `Your seat is saved: The 4 Biggest Mistakes Behind Rising Blood Pressure (${MASTERCLASS.dayShort}, 7 PM ET)`);
  assert.ok(sent[0].html.includes(`${MASTERCLASS.dayLong}, at 7:00 PM Eastern`));
  assert.ok(sent[0].html.includes('Your seat is saved, Ruth.'));
  assert.ok(sent[0].html.includes('you saved a free seat for the 4 Biggest Mistakes Behind Rising Blood Pressure masterclass'));
});

test('the same email again: already saved, nothing more sent', async () => {
  at(BEFORE);
  const r = await post({ name: 'Ruth Example', email: 'ruth@example.com', source: SEAT });
  assert.deepEqual(r.body, { ok: true, already: true });
  assert.equal(sent.length, 1);
});

test('someone who sat in an earlier class still gets a seat and an email', async () => {
  reset(); at(BEFORE);
  store.set('masterclass:reg:past@example.com', { email: 'past@example.com', name: 'Past Guest', joinedAt: '2026-11-08T00:00:00.000Z', source: SEAT });
  store.set('masterclass:event:2026-11-09:reg:past@example.com', { email: 'past@example.com', event: '2026-11-09' });
  const r = await post({ name: 'Past Guest', email: 'past@example.com', source: SEAT });
  assert.deepEqual(r.body, { ok: true, already: false });
  assert.ok(store.get(`masterclass:event:${EVENT}:reg:past@example.com`));
  assert.equal(sent.length, 1);
  assert.ok(sent[0].subject.includes(MASTERCLASS.dayShort));
});

test('the copy on restoreherhormones.com gets the same seat, and its CORS header', async () => {
  reset(); at(BEFORE);
  const r = await post({ name: 'Other Host', email: 'host@example.com', source: SEAT, site: 'restoreherhormones.com' }, { origin: 'https://restoreherhormones.com' });
  assert.deepEqual(r.body, { ok: true, already: false });
  assert.equal(r.headers['Access-Control-Allow-Origin'], 'https://restoreherhormones.com');
  assert.ok(store.get(`masterclass:event:${EVENT}:reg:host@example.com`));
});

test('after the class ends: the seat form saves to the waitlist and sends nothing', async () => {
  reset(); at(AFTER);
  const r = await post({ name: 'Late Guest', email: 'late@example.com', phone: '555-0101', source: SEAT, site: 'bpquiz.com' });
  assert.deepEqual(r.body, { ok: true, waitlisted: true, already: false });
  assert.equal(store.get(`masterclass:event:${EVENT}:reg:late@example.com`), undefined, 'no seat in a class that is over');
  assert.ok(sets.get('waitlist:masterclass').has('late@example.com'));
  assert.equal(store.get('waitlist:masterclass:rec:late@example.com').source, `${SEAT}:bpquiz.com`);
  assert.equal(sent.length, 0, 'no email');

  const again = await post({ email: 'late@example.com', source: SEAT });
  assert.deepEqual(again.body, { ok: true, waitlisted: true, already: true });
});

test('the page of a class that is over never saves a seat (birthday, 2026-11-16)', async () => {
  reset(); at(BEFORE);
  const r = await post({ name: 'Tab Left Open', email: 'tab@example.com', source: 'masterclass-birthday-glow', site: 'bpquiz.com' });
  assert.deepEqual(r.body, { ok: true, waitlisted: true, already: false });
  assert.equal(sent.length, 0);
  assert.ok(sets.get('waitlist:masterclass').has('tab@example.com'));
  assert.equal([...store.keys()].filter((k) => k.startsWith('masterclass:')).length, 0, 'no seat record of any kind');
});

test('thank-you boxes with no date still go to the waitlist', async () => {
  reset(); at(BEFORE);
  const r = await post({ email: 'box@example.com', source: 'next-masterclass-waitlist', site: 'prep' });
  assert.deepEqual(r.body, { ok: true, waitlisted: true, already: false });
  assert.equal(sent.length, 0);
});

test('older undated sign-ups are unchanged: standing seat, standing email', async () => {
  reset(); at(BEFORE);
  const r = await post({ name: 'Old Page', email: 'old@example.com', source: 'glow-masterclass' });
  assert.deepEqual(r.body, { ok: true, already: false });
  assert.ok(store.get('masterclass:reg:old@example.com'));
  assert.equal(store.get(`masterclass:event:${EVENT}:reg:old@example.com`), undefined);
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /^Your seat is saved for The 4 Biggest Mistakes Behind Rising Blood Pressure/);
});

test('a bad email is refused before anything is saved', async () => {
  reset(); at(BEFORE);
  const r = await post({ email: 'not-an-email', source: SEAT });
  assert.equal(r.status, 400);
  assert.equal(r.body.ok, false);
  assert.equal(store.size, 0);
  assert.equal(sent.length, 0);
});
