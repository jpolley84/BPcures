// Legacy e-sign (2026-12-06): clients who enrolled before the Nov 11 onboarding
// sign online with records seeded by scripts/seed-legacy-sign-records.mjs.
// No network, no KV, no Resend.  Run: node --test tests/agreement-sign-legacy.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.AGREEMENT_SIGN_SECRET = 'unit-test-sign-secret-dddddddddddddddddddddddd';
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
delete process.env.RESEND_API_KEY;

const onb = await import('../api/_buyer-onboarding.js');
const { TIER_PRICES } = await import('../api/_coaching-agreement.js');
const { fillLine } = await import('../api/agreement-sign.js');

test('the $1,997 Accelerator tier exists and maps to its agreement', () => {
  const T = onb.TIERS.accelerator1997;
  assert.ok(T);
  assert.equal(T.price, '$1,997');
  assert.equal(T.name, 'The Life Change Accelerator');
  assert.equal(T.agreementTier, 'accelerator-1997');
  assert.ok(TIER_PRICES[T.agreementTier]);
  assert.deepEqual(T.schedule, []);
});

test('a sign token for the legacy tier round-trips', () => {
  const t = onb.signToken('Deb@Example.com', 'accelerator1997');
  assert.deepEqual(onb.verifyToken(t), { email: 'deb@example.com', tier: 'accelerator1997' });
  assert.match(onb.signUrl('deb@example.com', 'accelerator1997'), /\/api\/agreement-sign\?t=/);
});

test('a seeded record never reaches the onboarding cron', () => {
  const seeded = { email: 'x@example.com', tier: 'accelerator1997', paidText: '$1,997 (paid in full)', legacySeed: '2026-12-06' };
  assert.deepEqual(onb.planActions(seeded, Date.parse('2027-03-01')), []);
  const plusOne = { email: 'y@example.com', tier: 'activated2000', plusOneOf: 'Amanda Phillips', legacySeed: '2026-12-06' };
  assert.deepEqual(onb.planActions(plusOne, Date.parse('2027-03-01')), []);
});

test('a plus one sees an included seat, never payment-plan wording', () => {
  const line = fillLine({ plusOneOf: 'Chandra Sawyer', paidText: 'None — plus one of Chandra Sawyer' }, onb.TIERS.activated2000);
  assert.equal(line, "Your seat is included as Chandra Sawyer's plus one. You pay nothing.");
  assert.doesNotMatch(line, /plan|\$/);
});

test('a paid-in-full buyer sees the exact amount on her PDF', () => {
  assert.equal(fillLine({ paidText: '$1,852 (paid in full)', paidInFull: true }, onb.TIERS.accelerator1997), '$1,852, paid in full. No balance.');
  assert.equal(fillLine({ paidText: '$2,000 (paid in full)', paidInFull: true }, onb.TIERS.activated2000), '$2,000, paid in full. No balance.');
});

test('the signed-copy email names the plus-one seat, not a price', () => {
  const m = onb.buildSignedConfirmation({ first: 'Jason', email: 'j@example.com', tier: 'activated2000', plusOneOf: 'Amanda Phillips' }, { signedName: 'Jason Phillips', signedAt: '2026-12-07T15:00:00Z' });
  assert.match(m.text, /Program: Life Change Activated, included as Amanda Phillips's plus one/);
  assert.doesNotMatch(m.text, /\$2,000/);
  const b = onb.buildSignedConfirmation({ first: 'Brenda', email: 'b@example.com', tier: 'accelerator1997', paidText: '$1,852 (paid in full)' }, { signedName: 'Brenda Dancil-Jones', signedAt: '2026-12-07T15:00:00Z' });
  assert.match(b.text, /Program: The Life Change Accelerator, \$1,852 \(paid in full\)/);
});

test('the PDF builder takes the seeded paid and balance lines', async () => {
  const buf = await onb.buildAgreementPdf({ name: 'Chuck Harlins', email: 'c@example.com', tier: 'accelerator1997', paidText: 'None — plus one of Priscilla Harlins', balanceText: 'None' });
  assert.ok(Buffer.isBuffer(buf) && buf.length > 5000);
  assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
});
