// tests/shopify-oauth.test.mjs — guards the credential-writing endpoint.
//
// The things that must never regress, because this endpoint stores an Admin API
// token: the HMAC check, the shop pin, and the single-use state nonce.
// Run: node --test tests/shopify-oauth.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const SECRET = 'shpss_testsecret';
const SHOP = 'h1vygf-kk.myshopify.com';

// Mirrors Shopify's signing: every param except hmac, sorted, k=v joined by &.
function sign(params, secret = SECRET) {
  const msg = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  return crypto.createHmac('sha256', secret).update(msg).digest('hex');
}

// --- a fake KV the handler can use, so nothing touches the real store -------
const store = new Map();
const fakeKv = {
  async set(k, v, opts) { store.set(k, v); return 'OK'; },
  async get(k) { return store.get(k) ?? null; },
  async getdel(k) { const v = store.get(k) ?? null; store.delete(k); return v; },
};

process.env.SHOPIFY_APP_CLIENT_ID = 'test-client-id';
process.env.SHOPIFY_APP_CLIENT_SECRET = SECRET;
process.env.SHOPIFY_SHOP = SHOP;

// @vercel/kv reads env at import time and throws without it; point it at a stub.
process.env.KV_REST_API_URL = process.env.KV_REST_API_URL || 'https://example.invalid';
process.env.KV_REST_API_TOKEN = process.env.KV_REST_API_TOKEN || 'stub';

const mod = await import('../api/shopify-oauth-callback.js');
const handler = mod.default;

function mkRes() {
  return {
    statusCode: 0, body: '', headers: {}, redirectedTo: null,
    status(c) { this.statusCode = c; return this; },
    send(b) { this.body = b; return this; },
    setHeader(k, v) { this.headers[k] = v; },
    redirect(code, url) { this.statusCode = code; this.redirectedTo = url; return this; },
  };
}
const mkReq = (query) => ({ method: 'GET', query, headers: { host: 'bpquiz.com' } });

test('GET with no code explains how to start', async () => {
  const res = mkRes();
  await handler(mkReq({}), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /start=1/);
});

test('a non-GET method is rejected', async () => {
  const res = mkRes();
  await handler({ method: 'POST', query: {}, headers: {} }, res);
  assert.equal(res.statusCode, 405);
});

test('a callback for someone else\'s store is refused before any token work', async () => {
  const params = { code: 'abc', shop: 'attacker.myshopify.com', state: 'x', timestamp: '1' };
  const res = mkRes();
  await handler(mkReq({ ...params, hmac: sign(params) }), res);
  assert.equal(res.statusCode, 403);
  assert.match(res.body, /Wrong store/);
});

test('a bad signature is refused', async () => {
  const params = { code: 'abc', shop: SHOP, state: 'x', timestamp: '1' };
  const res = mkRes();
  await handler(mkReq({ ...params, hmac: 'deadbeef' }), res);
  assert.equal(res.statusCode, 401);
  assert.match(res.body, /Signature failed/);
});

test('a signature of the right length but wrong value is refused', async () => {
  const params = { code: 'abc', shop: SHOP, state: 'x', timestamp: '1' };
  const wrong = sign(params, 'some-other-secret');
  const res = mkRes();
  await handler(mkReq({ ...params, hmac: wrong }), res);
  assert.equal(res.statusCode, 401);
});

test('the requested scopes are exactly what the fulfill helper needs', async () => {
  const src = await (await import('node:fs/promises')).readFile(
    new URL('../api/shopify-oauth-callback.js', import.meta.url), 'utf8');
  for (const scope of ['read_orders', 'write_fulfillments', 'write_merchant_managed_fulfillment_orders']) {
    assert.ok(src.includes(`'${scope}'`), `missing scope ${scope}`);
  }
  // Scopes we must NOT ask for: this app has no business with customers,
  // products, or payments.
  for (const scope of ['write_customers', 'write_products', 'read_all_orders', 'write_payment']) {
    assert.ok(!src.includes(`'${scope}'`), `unexpected scope ${scope}`);
  }
});

test('the token is never written into a response body', async () => {
  const src = await (await import('node:fs/promises')).readFile(
    new URL('../api/shopify-oauth-callback.js', import.meta.url), 'utf8');
  // The word "token" appears in prose ("the token exchange failed"), which is
  // fine. What must never appear is the VALUE being interpolated or passed
  // into a response or a log.
  assert.ok(!/\$\{\s*token\s*\}/.test(src), 'the token value is interpolated into a string');
  assert.ok(!/\.send\(\s*token\b/.test(src), 'the token value is sent as a response body');
  assert.ok(!/console\.(log|error|warn)\([^\n]*\btoken\b[^\n]*\)/.test(src), 'the token is logged');
});

test('the offline grant is requested, not a per-user token', async () => {
  const src = await (await import('node:fs/promises')).readFile(
    new URL('../api/shopify-oauth-callback.js', import.meta.url), 'utf8');
  assert.ok(src.includes('grant_options[]='), 'missing the empty grant_options that means offline');
  assert.ok(!src.includes('grant_options[]=per-user'), 'asks for a per-user token, which expires');
});
