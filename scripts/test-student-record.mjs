// scripts/test-student-record.mjs — proves api/student-record.js without
// deploying: (a) no auth is a 401, (b) a Bearer CRON_SECRET request for a
// dry-run address returns 200 and the documented shape. Reads real KV and
// Stripe if .env.local has them; writes nothing; prints no secret values.
//
//   node scripts/test-student-record.mjs

import assert from 'node:assert/strict';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

process.env.CRON_SECRET ||= 'test-cron-secret';
process.env.KV_REST_API_URL ||= 'http://localhost';
process.env.KV_REST_API_TOKEN ||= 'x';

const handler = (await import('../api/student-record.js')).default;

function fakeReq({ query = {}, headers = {} } = {}) {
  return { method: 'GET', query, headers };
}
function fakeRes() {
  const res = { statusCode: 200, headers: {}, body: undefined };
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}

let passed = 0;
const ok = (name) => { passed += 1; console.log('ok  ', name); };

// (a) no auth
{
  const res = fakeRes();
  await handler(fakeReq({ query: { email: 'dry.run@example.com' } }), res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.headers['cache-control'], 'private, no-store');
  ok('no auth -> 401, Cache-Control private, no-store');
}

// (b) authorized single record
{
  const res = fakeRes();
  await handler(fakeReq({
    query: { email: 'Dry.Run@Example.com' },
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  }), res);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  const b = res.body;
  assert.equal(b.ok, true);
  assert.equal(b.email, 'dry.run@example.com');
  const keys = Object.keys(b).sort();
  assert.deepEqual(keys, ['agreement', 'allin', 'cuff', 'email', 'links', 'ok', 'onboard', 'plusOne', 'stripe', 'tier'].sort());
  for (const k of ['zoom', 'zoomId', 'oneOnOne', 'skool', 'whatsapp', 'assessment', 'labHacks', 'travel']) {
    assert.ok(k in b.links, `links.${k} present`);
  }
  for (const k of ['sentAt', 'signedAt', 'signedName', 'nudges', 'signUrl']) {
    assert.ok(k in b.agreement, `agreement.${k} present`);
  }
  assert.ok('netPaidCents' in b.stripe && Array.isArray(b.stripe.charges), 'stripe shape');
  ok(`email record -> 200, keys match; stripe ${b.stripe.error ? 'error: ' + b.stripe.error.slice(0, 60) : 'netPaidCents=' + b.stripe.netPaidCents}; onboard ${b.onboard ? 'found' : 'null'}; cuff ${b.cuff ? 'found' : 'null'}`);
}

// (c) summary list shape
{
  const res = fakeRes();
  await handler(fakeReq({
    query: { all: '1' },
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  }), res);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.ok, true);
  assert.ok(Array.isArray(res.body.students));
  for (const s of res.body.students) {
    assert.deepEqual(Object.keys(s).sort(), ['agreementSentAt', 'agreementSignedAt', 'email', 'enrolledAt', 'nudges', 'paidInFull', 'plusOneName', 'tier'].sort());
  }
  ok(`all=1 -> 200, ${res.body.students.length} students, row keys match`);
}

console.log(`\n${passed} checks passed`);
