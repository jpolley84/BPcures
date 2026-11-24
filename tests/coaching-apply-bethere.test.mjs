// The /apply (source: 'bethere-apply') path of api/coaching-apply.js, end to end,
// with a fake store and a fake mailer. No network, no KV, no real email.
// Run:  node --experimental-test-module-mocks --test tests/coaching-apply-bethere.test.mjs
//
// Locks in the 2026-11-23 Calendly-style form:
//   1. "Ready now" and not an off-meds seeker scores HOT.
//   2. "Ready, but I need to work out the funding" scores WARM and flags it.
//   3. The off-meds answer flags the application and keeps it out of HOT.
//   4. Missing name, bad email, short goal, missing doctor answer, or missing
//      cash answer each return a 400 and send nothing.
//   5. `tried` and `hardest` are stored on the record (hardest capped at 2)
//      and shown in Joel's notify email, which uses neutral wording.
//   6. Cached clients that still send startTimeline keep the old rule.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
const sent = [];

const kv = {
  async get(key) { return store.has(key) ? structuredClone(store.get(key)) : null; },
  async set(key, value) { store.set(key, structuredClone(value)); return 'OK'; },
  async incr(key) { const n = (store.get(key) || 0) + 1; store.set(key, n); return n; },
  async sadd() { return 1; },
  async srem() { return 1; },
};
class FakeResend {
  constructor() {
    this.emails = { send: async (payload) => { sent.push(payload); return { data: { id: 'test' } }; } };
  }
}
mock.module('@vercel/kv', { namedExports: { kv } });
mock.module(new URL('../api/_resend.js', import.meta.url).href, { namedExports: { Resend: FakeResend } });

process.env.KV_REST_API_URL = 'http://kv.invalid';
process.env.RESEND_API_KEY = 're_test_not_real';

const { default: handler } = await import('../api/coaching-apply.js');

const READY_NOW = 'Yes, I have the cash flow to invest in my health right now';
const NEED_FUNDING = 'I may or may not, but I am resourceful and have access to what I need';
const OFF_MEDS = 'I was hoping to come off my medications without my doctor';
const ALIGNED = 'Yes, that is exactly what I want';

function body(over = {}) {
  return {
    source: 'bethere-apply',
    tier: 'be-there',
    src: '',
    name: 'Test Person',
    firstName: 'Test',
    lastName: 'Person',
    email: 'test.person@example.com',
    phone: '555 555 5555',
    bpNow: 'High blood pressure',
    tried: ['Prescription medicine', 'Exercise'],
    hardest: ['I start strong, then fall off'],
    winning: 'Get my blood pressure down so I can keep up with my grandkids.',
    medsAlignment: ALIGNED,
    cashFlow: READY_NOW,
    ...over,
  };
}

function post(b) {
  return new Promise((resolve) => {
    const res = {
      headers: {}, statusCode: 200,
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.statusCode = code; return this; },
      json(obj) { resolve({ status: this.statusCode, body: obj }); return this; },
      end() { resolve({ status: this.statusCode }); return this; },
    };
    handler({ method: 'POST', headers: { 'x-forwarded-for': '203.0.113.9' }, body: b }, res);
  });
}

const reset = () => { store.clear(); sent.length = 0; };
const savedApp = () => {
  const key = [...store.keys()].find((k) => k.startsWith('coaching-app:'));
  return key ? store.get(key) : null;
};
const notify = () => sent.find((m) => String(m.subject).startsWith('[ACCELERATOR]'));

test.beforeEach(reset);

test('Ready now and aligned with the doctor scores HOT', async () => {
  const r = await post(body());
  assert.equal(r.status, 200);
  assert.equal(r.body.fitTier, 'HOT');
  assert.equal(savedApp().fitTier, 'HOT');
  assert.deepEqual(savedApp().flags, []);
  assert.match(notify().subject, /\[HOT\]/);
});

test('"I am not sure" about the doctor question still scores HOT', async () => {
  const r = await post(body({ medsAlignment: 'I am not sure' }));
  assert.equal(r.body.fitTier, 'HOT');
});

test('Funding path scores WARM and raises a flag', async () => {
  const r = await post(body({ cashFlow: NEED_FUNDING }));
  assert.equal(r.status, 200);
  assert.equal(r.body.fitTier, 'WARM');
  assert.ok(savedApp().flags.includes('needs to work out funding'));
  assert.match(notify().subject, /\[WARM\]/);
});

test('Off-meds seeker is flagged and is not HOT even when ready now', async () => {
  const r = await post(body({ medsAlignment: OFF_MEDS }));
  assert.equal(r.status, 200);
  assert.equal(r.body.fitTier, 'WARM');
  assert.ok(savedApp().flags.includes('off-meds seeker'));
  assert.match(notify().subject, /off-meds seeker/);
});

test('Cached August client with a near-term start keeps the old HOT rule', async () => {
  const r = await post(body({ startTimeline: 'This week', decisionAuthority: 'No, this one is mine to make', tried: undefined, hardest: undefined }));
  assert.equal(r.body.fitTier, 'HOT');
  assert.deepEqual(savedApp().tried, []);
});

test('Cached August client who is just exploring stays WARM', async () => {
  const r = await post(body({ startTimeline: 'Just exploring for now' }));
  assert.equal(r.body.fitTier, 'WARM');
});

test('Missing or bad fields return 400 and send nothing', async () => {
  const cases = [
    body({ name: '' }),
    body({ email: 'not-an-email' }),
    body({ winning: 'too short' }),
    body({ medsAlignment: '' }),
    body({ cashFlow: '' }),
  ];
  for (const c of cases) {
    reset();
    const r = await post(c);
    assert.equal(r.status, 400, JSON.stringify(r.body));
    assert.equal(sent.length, 0);
    assert.equal(savedApp(), null);
  }
});

test('tried and hardest are stored, hardest is capped at 2, junk is dropped', async () => {
  const r = await post(body({
    tried: ['Supplements or herbs', 'Nothing yet', 42, '  ', null],
    hardest: ['No time', 'No support at home', 'Too much conflicting advice'],
  }));
  assert.equal(r.status, 200);
  const app = savedApp();
  assert.deepEqual(app.tried, ['Supplements or herbs', 'Nothing yet']);
  assert.deepEqual(app.hardest, ['No time', 'No support at home']);
  assert.equal(app.bpNow, 'High blood pressure');
  assert.equal(app.winning, 'Get my blood pressure down so I can keep up with my grandkids.');
  assert.equal(app.cashFlow, READY_NOW);
});

test('tried and hardest that are not arrays are stored as empty lists', async () => {
  const r = await post(body({ tried: 'Exercise', hardest: { a: 1 } }));
  assert.equal(r.status, 200);
  assert.deepEqual(savedApp().tried, []);
  assert.deepEqual(savedApp().hardest, []);
});

test("Joel's notify email shows both lists and uses neutral wording", async () => {
  await post(body({ tried: ['Prescription medicine', 'Exercise'], hardest: ['No time'] }));
  const html = notify().html;
  assert.match(html, /Already tried/);
  assert.match(html, /Prescription medicine; Exercise/);
  assert.match(html, /Hardest part on their own/);
  assert.match(html, /No time/);
  assert.match(html, /Their words/);
  assert.doesNotMatch(html, /Her words|she thinks|her words/);
});

test('The partial capture stores contact and the main problem, and sends no email', async () => {
  const r = await post({ source: 'bethere-partial', firstName: 'Test', lastName: 'Person', email: 'test.person@example.com', phone: '555 555 5555', bpNow: 'High blood pressure' });
  assert.equal(r.status, 200);
  assert.equal(sent.length, 0);
  const key = [...store.keys()].find((k) => k.startsWith('coaching-partial:'));
  assert.equal(store.get(key).bpNow, 'High blood pressure');
});

test('the applicant acknowledgment comes from Claudette, BP only, with the BP homework', async () => {
  await post(body());
  const ack = sent.find((m) => m.to === 'test.person@example.com');
  assert.ok(ack, 'an ack went to the applicant');
  assert.equal(ack.subject, 'Got your application, Test. Here is your next step');
  assert.equal(ack.from, 'Claudette Michaels <care@bpquiz.com>');
  assert.equal(ack.replyTo, 'braveworksrn@gmail.com');
  assert.match(ack.html, /Personal Assistant to Joel Polley, RN/);
  assert.match(ack.html, /Life Change Accelerator/);
  assert.match(ack.html, /Write down your last three blood pressure readings and the medicines you take/);
  assert.match(ack.html, /Joel helps your doctor get you off blood pressure medications safely and permanently\./);
  assert.match(ack.html, /Only your doctor changes your medicine\./);
  assert.match(ack.html, /Results vary\. Education only, not medical advice\./);
  assert.doesNotMatch(ack.html, /Be There|Annie|hormone|symptom/i);
  assert.doesNotMatch(ack.subject + ack.html.replace('<!DOCTYPE html>', ''), /[—–!]/);
});

test('a COLD applicant gets the honest no, in BP-only words', async () => {
  await post(body({ serious: 'No. I will pass for now.', cashFlow: '' }));
  const ack = sent.find((m) => m.to === 'test.person@example.com');
  assert.equal(ack.subject, 'Your Life Change Accelerator application is in, Test');
  assert.doesNotMatch(ack.html, /Be There|Annie|hormone|30 day/i);
});
