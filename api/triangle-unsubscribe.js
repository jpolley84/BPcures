// api/_unsubscribe.js — CAN-SPAM unsubscribe token + endpoint.
//
// Skeleton cloned from bpquiz-site's unsubscribe mechanic. The state-machine
// engine (_state-cron.js) imports signUnsubToken to stamp a one-click
// List-Unsubscribe header on every email. The default export is the GET
// endpoint the link points at.
//
// Phase 2 (agent #4 — Email + delivery): finalized. The HMAC token secret is
// UNSUB_SECRET (falls back to CRON_SECRET; never a hard-coded string, see
// _signing-secrets.js). The GET endpoint writes the KV
// opt-out (unsubscribed:true) so the engine + crons skip the address, and
// returns a small branded confirmation page.

import { kv } from '@vercel/kv';
import { purgeEmail } from './_purge.js';
import {
  LEGACY_DEV_FALLBACK,
  legacyOpen,
  triangleMintSecret,
  triangleVerifySecrets,
  safeEqual,
  hmacHex,
} from './_signing-secrets.js';

// 2026-08-02 — SECRET is read lazily, not at module scope. Local broadcast
// scripts import this module BEFORE their dotenv.config() runs (ESM imports
// are hoisted), so a module-scope read locked in a public dev fallback and
// every locally-sent email carried a token the production endpoint rejected
// ("That link did not work" → spam complaints, CAN-SPAM exposure).
//
// 2026-11-15 — the dev fallback is no longer a signing secret, and it is no
// longer accepted by default. This token is reused as a login for the score
// link (score-get.js) and the tea review (tea-review.js), and the old
// accept-forever rule let a token forged from source code read a subscriber's
// quiz result. Now:
//   * signUnsubToken throws when no real secret is set.
//   * verifyUnsubToken accepts real secrets only.
//   * verifyUnsubToken(token, { allowLegacy: true }) is for the unsubscribe
//     click alone. It also honors a dev-fallback token until the fixed end
//     date in _signing-secrets.js, because an unsubscribe that fails is worse
//     than a forged one. This token carries no timestamp, so the wall clock
//     is the only possible cutoff.

export function signUnsubToken({ email }) {
  const e = String(email || '').trim().toLowerCase();
  const sig = hmacHex(triangleMintSecret(), e, 24);
  return Buffer.from(`${e}:${sig}`).toString('base64url');
}

export function verifyUnsubToken(token, { allowLegacy = false, now = Date.now() } = {}) {
  try {
    const decoded = Buffer.from(String(token), 'base64url').toString('utf8');
    const idx = decoded.lastIndexOf(':');
    if (idx < 0) return null;
    const email = decoded.slice(0, idx);
    const sig = decoded.slice(idx + 1);
    const secrets = triangleVerifySecrets();
    if (allowLegacy && legacyOpen(now)) secrets.push(LEGACY_DEV_FALLBACK);
    for (const secret of secrets) {
      if (safeEqual(sig, hmacHex(secret, email, 24))) return email;
    }
    return null;
  } catch {
    return null;
  }
}

function confirmationPage({ ok }) {
  const heading = ok ? 'You are unsubscribed' : 'That link did not work';
  const body = ok
    ? 'You will not get any more emails from this list. No hard feelings, and thank you for the time you spent here. Your kit links, if you bought one, never expire.'
    : 'This unsubscribe link is invalid or expired. If you keep getting emails you did not ask for, just reply to one and I will take you off by hand.';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${heading} . BraveWorks RN</title></head>
<body style="margin:0;background:#FBF8F1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="max-width:520px;margin:0 auto;padding:64px 24px;text-align:center;">
    <div style="font-size:13px;letter-spacing:0.18em;text-transform:uppercase;color:#4A6741;font-weight:700;margin-bottom:24px;">BraveWorks RN</div>
    <h1 style="font-family:Georgia,serif;font-size:26px;color:#2C3E50;margin:0 0 16px;">${heading}</h1>
    <p style="font-size:16px;line-height:1.6;color:#3A3A3A;margin:0;">${body}</p>
    <p style="font-size:12px;color:#9A9A9A;margin:40px 0 0;">BraveWorks RN &middot; Joel Polley, RN</p>
  </div>
</body></html>`;
}

export default async function handler(req, res) {
  const token = req.query?.token || '';
  // allowLegacy: this is the one place a dev-fallback token is still honored.
  const email = verifyUnsubToken(token, { allowLegacy: true });
  if (!email) {
    return res.status(400).send(confirmationPage({ ok: false }));
  }
  // 2026-11-16, Joel: an opt-out is deleted everywhere, at once. No flag, no
  // tombstone, no list. api/_purge.js deletes every record with this address
  // and cancels anything queued to it; a customer keeps a marked customer
  // record. purgeEmail never throws, so the page always confirms.
  const purged = await purgeEmail(kv, email, { reason: 'unsubscribe-link' });
  if (!purged.ok) console.error('unsubscribe: purge failed', purged.reason);
  return res.status(200).send(confirmationPage({ ok: true }));
}
