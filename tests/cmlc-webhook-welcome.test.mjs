// Dec 13 to 17 challenge welcome: the Stripe webhook and the /vip page share ONE
// per-payment sent flag, so a buyer gets Claudette's welcome exactly once,
// whichever fires first. Real handlers (api/stripe-webhook.js and
// api/cmlc-vip-welcome.js), real Stripe signature checks, fake KV / Resend /
// PostHog and a fake Stripe API. No network, no real email.
// Run:  node --experimental-test-module-mocks --test tests/cmlc-webhook-welcome.test.mjs
//
// Locks in (Joel 2026-12-04):
//   1. The webhook sends the welcome; the page then sends nothing (and the reverse).
//   2. Page and webhook at the same moment, Stripe redeliveries, and a second
//      event for the same payment still add up to ONE welcome.
//   3. No "Unmapped Stripe amount" alert for the $197 VIP; 19700 stays out of
//      AMOUNT_TO_TIER.
//   4. $97 VIP and $97 GA seats get Claudette's welcome, never the old
//      BP Triangle Challenge kit email.
//   5. A failed send frees the flag, alerts Joel once, answers 500 so Stripe
//      retries, and the retry delivers exactly one welcome.
//   6. KV down: Resend's idempotency key still keeps it to one email.
//   6b. The send lease: a page send that fails or crashes mid-way never strands the buyer.
//   7. A test-mode session never touches the real roster or PostHog.
//   8. A normal $27 kit sale still gets its kit email.
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import RealStripe from 'stripe';

const SECRET = 'whsec_test_cmlc_secret';
process.env.STRIPE_LAUNCHER_WEBHOOK_SECRET = SECRET;
process.env.STRIPE_SECRET_KEY = 'sk_test_not_real';
process.env.RESEND_API_KEY = 're_test_not_real';
process.env.KV_REST_API_URL = 'http://kv.invalid';
process.env.KV_REST_API_TOKEN = 'not-real';
delete process.env.JOEL_NOTIFY_EMAIL;
delete process.env.MANYCHAT_API_KEY;
delete process.env.CHALLENGE_ZOOM_URL;
process.env.CMLC_WELCOME_INFLIGHT_WAIT_MS = '1500'; // the webhook waits 1.5 s for an in-flight page send (5 s in production)

// ── fake KV ──────────────────────────────────────────────────────────
const store = new Map();
const sets = new Map();
let kvDown = false;
const down = () => { if (kvDown) throw new Error('kv down (test)'); };
const kvImpl = {
  async get(k) { down(); return store.has(k) ? structuredClone(store.get(k)) : null; },
  async set(k, v, opts = {}) { down(); if (opts?.nx && store.has(k)) return null; store.set(k, structuredClone(v)); return 'OK'; },
  async del(k) { down(); return store.delete(k) ? 1 : 0; },
  async incr(k) { down(); const n = (Number(store.get(k)) || 0) + 1; store.set(k, n); return n; },
  async expire() { down(); return 1; },
  async sadd(k, ...members) { down(); if (!sets.has(k)) sets.set(k, new Set()); let n = 0; for (const m of members.flat()) { if (!sets.get(k).has(m)) n++; sets.get(k).add(m); } return n; },
  async sismember(k, m) { down(); return sets.get(k)?.has(m) ? 1 : 0; },
  async smembers(k) { down(); return [...(sets.get(k) || [])]; },
  async srem(k, m) { down(); return sets.get(k)?.delete(m) ? 1 : 0; },
};
const kv = new Proxy(kvImpl, {
  get(t, p) { if (p in t) return t[p]; if (p === 'then') return undefined; return async () => null; },
});

// ── fake Resend (emulates the 24-hour idempotency key) ──────────────
const WELCOME_RE = /^Congratulations, you took the first step/;
const sent = []; // { payload, options, delivered }
const idem = new Map();
let failWelcomes = 0;
class FakeResend {
  constructor() {
    this.emails = {
      send: async (payload, options = {}) => {
        if (failWelcomes > 0 && WELCOME_RE.test(payload.subject || '')) {
          failWelcomes--;
          return { data: null, error: { name: 'application_error', message: 'resend down (test)' } };
        }
        const key = options?.idempotencyKey;
        if (key && idem.has(key)) { sent.push({ payload, options, delivered: false }); return idem.get(key); }
        const out = { data: { id: `em_${sent.length + 1}` }, error: null };
        sent.push({ payload, options, delivered: true });
        if (key) idem.set(key, out);
        return out;
      },
    };
    this.batch = { send: async () => ({ data: [], error: null }) };
    this.contacts = { create: async () => ({ data: {}, error: null }) };
  }
}

// ── fake Stripe API (real webhook signatures) ───────────────────────
const sessions = new Map();
class FakeStripe extends RealStripe {
  constructor(key, opts) {
    super(key || 'sk_test_not_real', opts);
    this.checkout.sessions.retrieve = async (id) => {
      if (!sessions.has(id)) throw new Error(`No such checkout.session: ${id}`);
      return structuredClone(sessions.get(id));
    };
    this.checkout.sessions.listLineItems = async () => ({ data: [], has_more: false });
  }
}

// ── fake PostHog capture ────────────────────────────────────────────
const captures = [];

mock.module('@vercel/kv', { namedExports: { kv, createClient: () => kv } });
mock.module('stripe', { defaultExport: FakeStripe, namedExports: { Stripe: FakeStripe } });
const resendUrl = new URL('../api/_resend.js', import.meta.url).href;
const { default: _realResendDefault, ...realResend } = await import(resendUrl);
mock.module(resendUrl, { namedExports: { ...realResend, Resend: FakeResend }, defaultExport: FakeResend });
const phUrl = new URL('../api/_posthog.js', import.meta.url).href;
const { default: _realPhDefault, ...realPh } = await import(phUrl);
mock.module(phUrl, { namedExports: { ...realPh, capturePurchase: async (a) => { captures.push(a); return true; } } });

const { default: webhook } = await import('../api/stripe-webhook.js');
const { default: page, SUBJECT } = await import('../api/cmlc-vip-welcome.js');
const { AMOUNT_TO_TIER } = await import('../api/purchase-confirmation.js');

const signer = new RealStripe('sk_test_not_real');
let evtN = 0;

function cmlcSession({ id, plan = 'challenge-vip', amount = 19700, email = 'buyer@example.com', name = 'Pat Buyer', livemode = true, paid = true }) {
  const s = {
    id, object: 'checkout.session', livemode, mode: 'payment', status: 'complete',
    payment_status: paid ? 'paid' : 'unpaid',
    amount_subtotal: amount, amount_total: amount, currency: 'usd',
    created: Math.floor(Date.parse('2026-12-04T20:00:00Z') / 1000),
    customer_details: { email, name },
    metadata: { funnel: 'cmlc-vip-oct', plan, offer: plan === 'challenge-ga' ? 'challenge' : 'challenge-vip', source: 'test' },
    payment_link: null,
  };
  sessions.set(id, s);
  return s;
}
const completedEvent = (session, id = `evt_test_${++evtN}`) => ({
  id, object: 'event', type: 'checkout.session.completed', livemode: session.livemode, data: { object: session },
});
function mkRes() {
  return {
    statusCode: 200, body: undefined, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; },
    end(b) { this.body = b; return this; },
  };
}
async function deliver(event) {
  const payload = JSON.stringify(event);
  const req = Readable.from([Buffer.from(payload)]);
  req.method = 'POST';
  req.headers = { 'stripe-signature': signer.webhooks.generateTestHeaderString({ payload, secret: SECRET }) };
  const res = mkRes();
  await webhook(req, res);
  return res;
}
async function pageCall(sessionId) {
  const res = mkRes();
  await page({ method: 'POST', body: { session_id: sessionId } }, res);
  return res;
}
const delivered = (to) => sent.filter((m) => m.delivered && [].concat(m.payload.to).includes(to));
const welcomes = (to) => delivered(to).filter((m) => m.payload.subject === SUBJECT);
const otherToBuyer = (to) => delivered(to).filter((m) => m.payload.subject !== SUBJECT);
const unmappedAlerts = () => sent.filter((m) => m.delivered && /^(\[ALERT\] )?Unmapped Stripe amount/.test(m.payload.subject || ''));
const failAlerts = () => sent.filter((m) => m.delivered && /^(\[ALERT\] )?Challenge welcome send FAILED/.test(m.payload.subject || ''));

beforeEach(() => {
  store.clear(); sets.clear(); sent.length = 0; idem.clear(); captures.length = 0;
  kvDown = false; failWelcomes = 0;
});

test('$197 VIP, webhook first: one welcome, buyer seated, no alert, no kit email; the page then sends nothing', async () => {
  cmlcSession({ id: 'cs_test_w1', email: 'w1@example.com' });
  const r1 = await deliver(completedEvent(sessions.get('cs_test_w1')));
  assert.equal(r1.statusCode, 200);
  assert.equal(r1.body.action, 'cmlc-challenge');
  assert.equal(r1.body.emailed, true);
  const p = await pageCall('cs_test_w1');
  assert.deepEqual(p.body, { ok: true, seated: true, emailed: false, reason: 'already-sent' });
  assert.equal(welcomes('w1@example.com').length, 1);
  assert.match(welcomes('w1@example.com')[0].payload.text, /Your VIP seat for the 5-Day Blood Pressure Challenge/);
  assert.equal(otherToBuyer('w1@example.com').length, 0, 'no kit or other email to the buyer');
  assert.equal(unmappedAlerts().length, 0, 'no unmapped-amount alert');
  assert.ok(sets.get('challenge:2026-12-13:vip')?.has('w1@example.com'), 'seated on the VIP roster');
  assert.equal(captures.length, 1, 'one PostHog purchase');
  assert.equal(captures[0].amountCents, 19700);
});

test('$197 VIP, page first: the webhook sends nothing more and raises no alert', async () => {
  cmlcSession({ id: 'cs_test_p1', email: 'p1@example.com' });
  const p = await pageCall('cs_test_p1');
  assert.deepEqual(p.body, { ok: true, seated: true, emailed: true });
  const r = await deliver(completedEvent(sessions.get('cs_test_p1')));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.emailed, false);
  assert.equal(r.body.reason, 'already-sent');
  assert.equal(welcomes('p1@example.com').length, 1);
  assert.equal(otherToBuyer('p1@example.com').length, 0);
  assert.equal(unmappedAlerts().length, 0);
});

test('page and webhook at the same moment: one welcome', async () => {
  cmlcSession({ id: 'cs_test_race', email: 'race@example.com' });
  await Promise.all([pageCall('cs_test_race'), deliver(completedEvent(sessions.get('cs_test_race'))), pageCall('cs_test_race')]);
  assert.equal(welcomes('race@example.com').length, 1);
});

test('Stripe redelivers the same event, then sends a second event for the same payment: one welcome', async () => {
  const s = cmlcSession({ id: 'cs_test_retry', email: 'retry@example.com' });
  const ev = completedEvent(s);
  await deliver(ev);
  const again = await deliver(ev);
  assert.equal(again.body.deduplicated, true);
  const twin = await deliver(completedEvent(s));
  assert.equal(twin.body.reason, 'already-sent');
  assert.equal(welcomes('retry@example.com').length, 1);
});

test('$97 family-price VIP gets the Claudette VIP welcome, never the old kit email', async () => {
  const s = cmlcSession({ id: 'cs_test_vip97', plan: 'challenge-vip-97', amount: 9700, email: 'vip97@example.com' });
  const r = await deliver(completedEvent(s));
  assert.equal(r.body.action, 'cmlc-challenge');
  assert.equal(welcomes('vip97@example.com').length, 1);
  assert.match(welcomes('vip97@example.com')[0].payload.text, /WHAT YOU GET AS VIP/);
  assert.equal(otherToBuyer('vip97@example.com').length, 0, 'no BP Triangle Challenge kit email');
  assert.equal(store.has('legacy:kitdone:cs_test_vip97'), false);
  assert.equal(store.has('claim:sale:cs_test_vip97'), false);
});

test('$97 GA gets the GA welcome and the GA roster', async () => {
  const s = cmlcSession({ id: 'cs_test_ga', plan: 'challenge-ga', amount: 9700, email: 'ga@example.com' });
  await deliver(completedEvent(s));
  assert.equal(welcomes('ga@example.com').length, 1);
  const text = welcomes('ga@example.com')[0].payload.text;
  assert.match(text, /Your seat for the 5-Day Blood Pressure Challenge/);
  assert.doesNotMatch(text, /VIP/);
  assert.ok(sets.get('challenge:2026-12-13:ga')?.has('ga@example.com'));
  assert.equal(otherToBuyer('ga@example.com').length, 0);
});

test('a failed send frees the flag, alerts Joel once, answers 500; the Stripe retry delivers exactly one', async () => {
  const s = cmlcSession({ id: 'cs_test_fail', email: 'fail@example.com' });
  failWelcomes = 2;
  const ev = completedEvent(s);
  const a1 = await deliver(ev);
  assert.equal(a1.statusCode, 500);
  assert.equal(store.has('cmlc-vip-welcome:sent:cs_test_fail'), false, 'flag freed');
  const a2 = await deliver(ev);
  assert.equal(a2.statusCode, 500);
  assert.equal(failAlerts().length, 1, 'Joel alerted once, not per retry');
  const a3 = await deliver(ev);
  assert.equal(a3.statusCode, 200);
  assert.equal(a3.body.emailed, true);
  const p = await pageCall('cs_test_fail');
  assert.equal(p.body.reason, 'already-sent');
  assert.equal(welcomes('fail@example.com').length, 1);
});

test('KV down: webhook and page both try, Resend idempotency keeps it to one email', async () => {
  const s = cmlcSession({ id: 'cs_test_kvdown', email: 'kvdown@example.com' });
  kvDown = true;
  const r = await deliver(completedEvent(s));
  assert.equal(r.statusCode, 200);
  await pageCall('cs_test_kvdown');
  assert.equal(welcomes('kvdown@example.com').length, 1);
});

test('a Stripe test-mode session gets the welcome but never touches the real roster or PostHog', async () => {
  const s = cmlcSession({ id: 'cs_test_mode', email: 'mode@example.com', livemode: false });
  const r = await deliver(completedEvent(s));
  assert.equal(r.body.emailed, true);
  assert.equal(welcomes('mode@example.com').length, 1);
  assert.equal(sets.get('challenge:2026-12-13:vip')?.has('mode@example.com') ?? false, false);
  assert.equal(captures.length, 0);
  assert.equal(sent.filter((m) => /^\[stripe-event\]/.test(m.payload.subject || '')).length, 0);
});

test('an unpaid (delayed-payment) session: no welcome, no alert', async () => {
  const s = cmlcSession({ id: 'cs_test_unpaid', email: 'unpaid@example.com', paid: false });
  const r = await deliver(completedEvent(s));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.reason, 'cmlc:not_paid');
  assert.equal(delivered('unpaid@example.com').length, 0);
  assert.equal(unmappedAlerts().length, 0);
});

test('control: an unmapped amount with no funnel marker DOES raise the alert (the checker works)', async () => {
  const s = {
    id: 'cs_test_unmapped', object: 'checkout.session', livemode: true, mode: 'payment', status: 'complete', payment_status: 'paid',
    amount_subtotal: 5500, amount_total: 5500, currency: 'usd', created: Math.floor(Date.now() / 1000),
    customer_details: { email: 'odd@example.com', name: 'Odd Amount' }, metadata: {}, payment_link: null,
  };
  sessions.set(s.id, s);
  const r = await deliver(completedEvent(s));
  assert.equal(r.body.reason, 'amount_not_mapped');
  assert.equal(unmappedAlerts().length, 1);
});

test('page holds the send lease, then its send fails: the waiting webhook sends it (one welcome)', async () => {
  const s = cmlcSession({ id: 'cs_test_lease_fail', email: 'leasefail@example.com' });
  store.set('cmlc-vip-welcome:sent:cs_test_lease_fail', `sending:${new Date().toISOString()}`);
  setTimeout(() => store.delete('cmlc-vip-welcome:sent:cs_test_lease_fail'), 500); // the page's send failed and freed the lease
  const r = await deliver(completedEvent(s));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.emailed, true);
  assert.equal(welcomes('leasefail@example.com').length, 1);
});

test('page holds the send lease, then its send succeeds: the waiting webhook reports already-sent', async () => {
  const s = cmlcSession({ id: 'cs_test_lease_ok', email: 'leaseok@example.com' });
  store.set('cmlc-vip-welcome:sent:cs_test_lease_ok', `sending:${new Date().toISOString()}`);
  setTimeout(() => store.set('cmlc-vip-welcome:sent:cs_test_lease_ok', new Date().toISOString()), 500); // the page sent it
  const r = await deliver(completedEvent(s));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.reason, 'already-sent');
  assert.equal(welcomes('leaseok@example.com').length, 0, 'the webhook sent nothing (the page did)');
});

test('page crashed holding the lease: the webhook answers 500, and once the lease expires the Stripe retry sends exactly one', async () => {
  const s = cmlcSession({ id: 'cs_test_lease_crash', email: 'leasecrash@example.com' });
  store.set('cmlc-vip-welcome:sent:cs_test_lease_crash', `sending:${new Date().toISOString()}`);
  const ev = completedEvent(s);
  const a1 = await deliver(ev);
  assert.equal(a1.statusCode, 500);
  assert.equal(failAlerts().length, 0, 'in flight is not a send failure: no alert');
  store.delete('cmlc-vip-welcome:sent:cs_test_lease_crash'); // the 5-minute lease expired
  const a2 = await deliver(ev);
  assert.equal(a2.statusCode, 200);
  assert.equal(a2.body.emailed, true);
  assert.equal(welcomes('leasecrash@example.com').length, 1);
});

test('a bare ISO sent mark from before this change counts as sent', async () => {
  const s = cmlcSession({ id: 'cs_test_legacy', email: 'legacy@example.com' });
  store.set('cmlc-vip-welcome:sent:cs_test_legacy', '2026-12-01T00:48:56.823Z');
  const r = await deliver(completedEvent(s));
  assert.equal(r.body.reason, 'already-sent');
  assert.equal(welcomes('legacy@example.com').length, 0);
});

test('after a send, the flag is the permanent sent mark, not the lease', async () => {
  const s = cmlcSession({ id: 'cs_test_mark', email: 'mark@example.com' });
  await deliver(completedEvent(s));
  assert.match(String(store.get('cmlc-vip-welcome:sent:cs_test_mark')), /^\d{4}-\d\d-\d\dT/);
});

test('19700 stays out of AMOUNT_TO_TIER (the kit email is the wrong one for VIP)', () => {
  assert.equal(AMOUNT_TO_TIER[19700], undefined);
});

test('a normal $27 kit sale (no funnel marker) still gets its kit email', async () => {
  const s = {
    id: 'cs_test_kit27', object: 'checkout.session', livemode: true, mode: 'payment', status: 'complete', payment_status: 'paid',
    amount_subtotal: 2700, amount_total: 2700, currency: 'usd', created: Math.floor(Date.now() / 1000),
    customer_details: { email: 'kit@example.com', name: 'Kit Buyer' }, metadata: {}, payment_link: null,
  };
  sessions.set(s.id, s);
  const r = await deliver(completedEvent(s));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.action, 'kit_confirmation_sent');
  assert.equal(delivered('kit@example.com').length, 1);
  assert.notEqual(delivered('kit@example.com')[0].payload.subject, SUBJECT);
  assert.equal(welcomes('kit@example.com').length, 0);
});
