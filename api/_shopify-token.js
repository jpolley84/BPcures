// api/_shopify-token.js — where the Shopify Admin API token comes from.
//
// WHY THIS EXISTS (2026-11-18): the original custom app that issued
// SHOPIFY_ADMIN_TOKEN was retired by Shopify. Legacy admin-created custom apps
// no longer exist on store h1vygf-kk — "Develop apps" now just opens the Dev
// Dashboard — and a Dev Dashboard app never shows a shpat_ token. The only way
// to hold one is to complete an OAuth install, which is what
// shopify-oauth-callback.js does. That hands the token to KV rather than to a
// human, so nothing has to be pasted anywhere.
//
// Lookup order, first hit wins:
//   1. process.env.SHOPIFY_ADMIN_TOKEN — still honoured, so a hand-set token or
//      a future rotation back to a static value keeps working with no code change.
//   2. KV `shopify:admin_token` — written by the OAuth callback.
//
// Cached in module scope for the life of the warm lambda, because the fulfill
// path can call this several times in one run and KV has a monthly request cap
// we have hit before (see project_upstash_kv_cap_outage_2026-07-28).
//
// NEVER throws. A missing token is a null, and every caller already treats that
// as "skip, no_admin_token" rather than an error — marking an order shipped on
// our side must not depend on Shopify being reachable.

import { kv } from '@vercel/kv';

export const TOKEN_KEY = 'shopify:admin_token';

let cached = null;        // { token, at }
const TTL_MS = 5 * 60 * 1000;

export async function getShopifyAdminToken() {
  const fromEnv = (process.env.SHOPIFY_ADMIN_TOKEN || '').trim();
  if (fromEnv) return fromEnv;

  if (cached && Date.now() - cached.at < TTL_MS) return cached.token;

  try {
    const stored = await kv.get(TOKEN_KEY);
    // Stored as an object so we keep the scopes and install date for auditing,
    // but tolerate a bare string in case it is ever set by hand.
    const token = typeof stored === 'string' ? stored : stored?.token;
    cached = { token: token || null, at: Date.now() };
    return cached.token;
  } catch {
    // KV down. Say "no token" rather than throwing into a fulfillment run.
    return null;
  }
}

// Called by the OAuth callback the moment a fresh token lands, so the very next
// request in this same warm lambda does not serve the stale miss.
export function primeShopifyAdminToken(token) {
  cached = { token: token || null, at: Date.now() };
}
