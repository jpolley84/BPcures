// scripts/test-onboarding.mjs — proves the buyer automation without sending
// anything or writing KV: sign tokens round-trip and reject tampering, the
// cron plans the right actions on the right days and stops at a signature,
// enrollBuyer dry-runs for every tier, Joel's welcomes still render, and the
// sign page renders to an HTML file you can open.
//
//   node scripts/test-onboarding.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' }); // real KV, read-only here
dotenv.config();

process.env.AGREEMENT_SIGN_SECRET ||= 'test-secret';
process.env.STRIPE_SECRET_KEY ||= 'sk_test_placeholder_never_called';
process.env.KV_REST_API_URL ||= 'http://localhost';
process.env.KV_REST_API_TOKEN ||= 'x';
process.env.RESEND_API_KEY ||= 're_test_never_used';

const O = await import('../api/_buyer-onboarding.js');
const { buildBuyerWelcome } = await import('../api/deposit-confirmed.js');
const sign = (await import('../api/agreement-sign.js')).default;

let passed = 0;
const ok = (name) => { passed += 1; console.log('ok  ', name); };

// 1. Tokens
const t = O.signToken('Marlene.Sample@Example.com', 'accelerator7500');
assert.deepEqual(O.verifyToken(t), { email: 'marlene.sample@example.com', tier: 'accelerator7500' });
assert.equal(O.verifyToken(t.slice(0, -2) + 'zz'), null);
assert.equal(O.verifyToken(Buffer.from('a@b.com|accelerator7500|deadbeef').toString('base64url')), null);
assert.equal(O.verifyToken(Buffer.from('a@b.com|nosuchtier|' + 'a'.repeat(24)).toString('base64url')), null);
ok('sign token round-trips, rejects tampering, unknown tier, bad sig');

// 2. Cron planning
const DAY = 86400000;
const t0 = Date.parse('2026-11-11T14:00:00Z');
const rec = { email: 'a@b.com', tier: 'accelerator7500', enrolledAt: new Date(t0).toISOString(), agreementSentAt: new Date(t0).toISOString(), steps: { day0: 'x' }, nudges: 0 };
assert.deepEqual(O.planActions(rec, t0), []);
assert.deepEqual(O.planActions(rec, t0 + 1 * DAY), []);
assert.deepEqual(O.planActions(rec, t0 + 2 * DAY), [{ type: 'nudge', n: 1 }]);
assert.deepEqual(O.planActions({ ...rec, nudges: 1 }, t0 + 4 * DAY), []);
assert.deepEqual(O.planActions({ ...rec, nudges: 1 }, t0 + 5 * DAY), [{ type: 'nudge', n: 2 }]);
assert.deepEqual(O.planActions({ ...rec, nudges: 2 }, t0 + 10 * DAY), [{ type: 'nudge', n: 3 }]);
assert.deepEqual(O.planActions({ ...rec, nudges: 3 }, t0 + 13 * DAY), []);
assert.deepEqual(O.planActions({ ...rec, nudges: 3 }, t0 + 14 * DAY), [{ type: 'escalate' }]);
assert.deepEqual(O.planActions({ ...rec, nudges: 3, escalatedAt: 'x' }, t0 + 30 * DAY), []);
assert.deepEqual(O.planActions({ ...rec, agreementSignedAt: 'x' }, t0 + 30 * DAY), [], 'a signature stops every nudge');
assert.deepEqual(O.planActions({ ...rec, agreementSentAt: null }, t0 + 30 * DAY), [], 'no agreement sent = nothing to chase');
ok('cron plans nudges on days 2, 5, 10, escalates day 14, stops at signature');

const kit = { email: 'k@b.com', tier: 'kit17', enrolledAt: new Date(t0).toISOString(), steps: {} };
assert.deepEqual(O.planActions(kit, t0), []);
assert.deepEqual(O.planActions(kit, t0 + 1 * DAY), [{ type: 'step', key: 'day1-check' }]);
assert.deepEqual(O.planActions({ ...kit, steps: { 'day1-check': 'x' } }, t0 + 9 * DAY), []);
const cuff = { email: 'c@b.com', tier: 'cuff297', enrolledAt: new Date(t0).toISOString(), steps: {} };
assert.deepEqual(O.planActions(cuff, t0 + 3 * DAY), [{ type: 'step', key: 'day3-check' }]);
ok('kit day-1 check and Cuff day-3 check fire once');

// 3. Dry-run enrollment for every tier, both variants
for (const [tier, T] of Object.entries(O.TIERS)) {
  for (const paidInFull of (T.agreementTier ? [false, true] : [false])) {
    const r = await O.enrollBuyer({ email: 'dry@example.com', first: 'Dry', last: 'Run', tier, paidInFull, amountCents: 50000, dryRun: true });
    assert.equal(r.dryRun, true);
    if (T.skipDay0) { assert.equal(r.day0, null); continue; }
    assert.ok(r.day0.subject && r.day0.text.includes('Claudette Michaels'));
    if (T.agreementTier) {
      assert.equal(r.agreementAttached, true, `${tier} agreement PDF builds`);
      assert.ok(r.day0.text.includes('/api/agreement-sign?t='), `${tier} carries the sign link`);
      assert.ok(r.day0.html.includes('href="https://bpquiz.com/api/agreement-sign?t='), `${tier} sign link is an anchor`);
    }
    const wantsPlusOne = T.plusOneAlways || (T.plusOneOnFull && paidInFull);
    assert.equal(r.day0.text.includes('YOUR PLUS ONE'), wantsPlusOne, `${tier} paidInFull=${paidInFull} plus-one block`);
    if (tier === 'sprint1997') assert.equal(r.day0.text.includes('YOUR PLUS ONE'), false, 'Sprint never gets a plus one');
    assert.ok(!/\$\d[\d,]*\.$/m.test(r.day0.text), 'no URL ends with a period');
  }
}
ok('every tier dry-runs; plus one only where owed; agreement + sign link on coaching tiers');

// 4. Joel's welcome still renders and now points at Claudette
const C = { name: 'The Life Change Accelerator', tuition: '$7,500', deposit: '$500', remaining: '$7,000', planLines: ['x'], balance: 'https://bpquiz.com/payment', nextSteps: ['a', '', 'closer'], links: [], plusOne: true };
const w = buildBuyerWelcome({ C, md: { first_name: 'Ruth', kind: 'full' } });
assert.ok(w.text.includes('Claudette'), 'paid-in-full welcome names Claudette');
assert.ok(!w.text.includes('ATTACHED'), 'no longer claims an attachment');
const d = buildBuyerWelcome({ C, md: { first_name: 'Ruth', kind: 'deposit' } });
assert.ok(d.text.includes('PICK YOUR PLAN HERE'));
ok("Joel's deposit-confirmed welcome renders for deposit and paid in full");

// 5. Sign page GET renders (reads KV read-only for a record that does not exist)
let status = 0, body = '', headers = {};
const res = { setHeader: (k, v) => { headers[k] = v; }, status: (c) => { status = c; return res; }, send: (b) => { body = b; return res; }, json: (j) => { body = JSON.stringify(j); return res; } };
await sign({ method: 'GET', query: { t: O.signToken('marlene.sample@example.com', 'accelerator7500') } }, res);
assert.equal(status, 200);
assert.ok(body.includes('Sign your The Life Change Accelerator agreement') || body.includes('Sign your'), 'sign page title');
assert.ok(body.includes('name="signedName"') && body.includes('name="agree"'), 'signature fields');
const out = path.join(os.homedir(), 'Downloads', `Claudette-Onboarding-Emails-${new Date().toISOString().slice(0, 10)}`);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'sign-page__accelerator7500.html'), body);
await sign({ method: 'GET', query: { t: 'garbage' } }, res);
assert.equal(status, 400);
await sign({ method: 'POST', body: { token: O.signToken('x@y.com', 'accelerator7500'), signedName: 'X', agree: '1' }, headers: {} }, res);
assert.equal(status, 400, 'short name rejected before any write');
ok('sign page renders, rejects a bad token, rejects a 1-letter name');

console.log(`\n${passed} checks passed. Sign page written to ${path.join(out, 'sign-page__accelerator7500.html')}`);
