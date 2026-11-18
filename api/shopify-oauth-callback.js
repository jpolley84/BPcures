// api/shopify-oauth-callback.js — one-time Shopify OAuth install, so we hold a
// real Admin API token again.
//
// WHY THIS EXISTS (2026-11-18): SHOPIFY_ADMIN_TOKEN has been dead (401) since
// 2026-10-27. The custom app that issued it is gone — Shopify retired
// admin-created custom apps on store h1vygf-kk, and the replacement Dev
// Dashboard app only gives a client id and secret. A shpat_ token now only
// comes out of a completed OAuth install, which needs a callback URL. This is
// that callback. Without it, api/_shopify-fulfill.js is inert and Shopify shows
// 40+ paid orders as "Unfulfilled" that we shipped weeks ago.
//
// TWO MODES, one endpoint:
//   GET /api/shopify-oauth-callback?start=1
//        Begins the install. Mints a state nonce, stores it in KV, and 302s to
//        Shopify's authorize screen. This is the URL Joel opens, once.
//   GET /api/shopify-oauth-callback?code=…&hmac=…&shop=…&state=…
//        Shopify's redirect back. Verifies, swaps the code for an OFFLINE token
//        and writes it to KV `shopify:admin_token`.
//
// Env:
//   SHOPIFY_APP_CLIENT_ID      from Dev Dashboard → app → Settings → Credentials
//   SHOPIFY_APP_CLIENT_SECRET  the shpss_… value on that same page
//   SHOPIFY_SHOP               defaults to h1vygf-kk.myshopify.com
//
// SECURITY, because this endpoint can write a credential:
//   - `shop` must be exactly our store. Shopify's own docs show this endpoint
//     shape being abused to install against an attacker's store; pinning the
//     domain removes the whole class.
//   - `hmac` is verified with a timing-safe compare, same as the tea webhook.
//   - `state` is a single-use nonce held in KV for 10 minutes, so a replayed or
//     forged callback cannot drive a token swap.
//   - The token itself is NEVER rendered, logged, or returned in the response
//     body. The success page says "connected" and nothing more.
//
// The scopes requested match exactly what _shopify-fulfill.js uses, no more:
// reading orders and acting on merchant-managed fulfillment orders.

import crypto from 'node:crypto';
import { kv } from '@vercel/kv';
import { primeShopifyAdminToken, TOKEN_KEY } from './_shopify-token.js';

const SCOPES = [
  'read_orders',
  'write_orders',
  'read_fulfillments',
  'write_fulfillments',
  'read_merchant_managed_fulfillment_orders',
  'write_merchant_managed_fulfillment_orders',
  'read_assigned_fulfillment_orders',
].join(',');

const STATE_PREFIX = 'shopify:oauth:state:';
const STATE_TTL_S = 600;

function shopDomain() {
  return (process.env.SHOPIFY_SHOP || 'h1vygf-kk.myshopify.com').toLowerCase();
}

function appUrl(req) {
  // Vercel gives us the host; fall back to the production domain so a local
  // run still builds a redirect_uri Shopify will accept.
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'bpquiz.com';
  return `https://${host}/api/shopify-oauth-callback`;
}

function page(title, body) {
  return `<!doctype html><html><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<title>${title}</title></head>`
    + `<body style="margin:0;background:#f6f7f4;font-family:-apple-system,Segoe UI,Arial,sans-serif">`
    + `<div style="max-width:520px;margin:0 auto;padding:60px 22px">`
    + `<h1 style="font-size:22px;color:#1b2430;margin:0 0 14px">${title}</h1>`
    + `<p style="font-size:16px;line-height:1.6;color:#44505f;margin:0">${body}</p>`
    + `</div></body></html>`;
}

// Shopify signs the query string with the app secret: every param except hmac,
// sorted, joined as k=v with &.
function hmacOk(query, secret) {
  const { hmac, signature, ...rest } = query;
  if (!hmac) return false;
  const message = Object.keys(rest)
    .sort()
    .map((k) => `${k}=${Array.isArray(rest[k]) ? rest[k].join(',') : rest[k]}`)
    .join('&');
  const digest = crypto.createHmac('sha256', secret).update(message).digest();
  const given = Buffer.from(String(hmac), 'hex');
  // timingSafeEqual throws on a length mismatch, so guard it first.
  if (given.length !== digest.length) return false;
  return crypto.timingSafeEqual(digest, given);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).send('Method not allowed');
  }

  const clientId = (process.env.SHOPIFY_APP_CLIENT_ID || '').trim();
  const clientSecret = (process.env.SHOPIFY_APP_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    return res
      .status(500)
      .send(page('Not configured', 'SHOPIFY_APP_CLIENT_ID and SHOPIFY_APP_CLIENT_SECRET are not set in this environment.'));
  }

  const q = req.query || {};
  const shop = shopDomain();

  // ---- mode 1: start the install -----------------------------------------
  if (q.start) {
    const state = crypto.randomBytes(24).toString('hex');
    try {
      await kv.set(STATE_PREFIX + state, { at: Date.now() }, { ex: STATE_TTL_S });
    } catch {
      return res.status(503).send(page('Storage unavailable', 'Could not start the install because KV is unreachable. Try again in a minute.'));
    }
    const url =
      `https://${shop}/admin/oauth/authorize`
      + `?client_id=${encodeURIComponent(clientId)}`
      + `&scope=${encodeURIComponent(SCOPES)}`
      + `&redirect_uri=${encodeURIComponent(appUrl(req))}`
      + `&state=${state}`
      + `&grant_options[]=`;          // empty = OFFLINE token, the kind that persists
    res.setHeader('Cache-Control', 'no-store');
    return res.redirect(302, url);
  }

  // ---- mode 2: Shopify redirects back ------------------------------------
  const { code, state } = q;
  if (!code) {
    return res
      .status(400)
      .send(page('Nothing to do', 'Open this URL with ?start=1 to begin the Shopify install.'));
  }

  if (String(q.shop || '').toLowerCase() !== shop) {
    // Someone is trying to install us against a store that is not ours.
    return res.status(403).send(page('Wrong store', 'That install request is not for this store.'));
  }

  if (!hmacOk(q, clientSecret)) {
    return res.status(401).send(page('Signature failed', 'That request did not come from Shopify.'));
  }

  // Single-use state. getdel so a replay of the same callback cannot run twice.
  let seen = null;
  try {
    seen = await kv.getdel(STATE_PREFIX + String(state || ''));
  } catch {
    return res.status(503).send(page('Storage unavailable', 'Could not verify the install request. Try again.'));
  }
  if (!seen) {
    return res.status(401).send(page('Expired', 'That install link was already used or has expired. Start again with ?start=1.'));
  }

  // Swap the one-time code for the offline access token.
  let token = null;
  let scope = '';
  try {
    const r = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.access_token) {
      return res.status(502).send(page('Shopify refused', `The token exchange failed (HTTP ${r.status}).`));
    }
    token = j.access_token;
    scope = j.scope || '';
  } catch {
    return res.status(502).send(page('Shopify unreachable', 'Could not reach Shopify to finish the install.'));
  }

  try {
    await kv.set(TOKEN_KEY, { token, scope, shop, installedAt: new Date().toISOString() });
  } catch {
    return res.status(503).send(page('Not saved', 'Shopify issued a token but it could not be stored. Run the install again.'));
  }
  primeShopifyAdminToken(token);

  res.setHeader('Cache-Control', 'no-store');
  return res
    .status(200)
    .send(page('Connected', 'Shopify is reconnected. Marking a tea order shipped will now mark it fulfilled in Shopify too. You can close this tab.'));
}
