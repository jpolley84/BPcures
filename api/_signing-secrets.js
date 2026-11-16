// api/_signing-secrets.js — the ONE place that decides which secret signs and
// which secrets verify the email-link tokens (unsubscribe, score, one-time
// offer, Day 7 opt-in). Tests: tests/unsub-secret.test.mjs.
//
// 2026-11-15 HARDENING. What was wrong:
//   * Minters fell back to a string that is in this source code whenever
//     UNSUB_SECRET was missing. Production has had a real UNSUB_SECRET since
//     2026-07-16, but it is a "sensitive" Vercel variable, which can never be
//     read back. So the laptop never had it, and every campaign sent from a
//     local script (Nov 13 to 15 included) carried a link signed with the
//     public fallback.
//   * The triangle verifier accepted a second public string, with no end
//     date, and the score and tea-review endpoints reused that verifier. A
//     token forged from source code could read a subscriber's quiz result.
//
// The rules now:
//   1. MINTING never uses a public string. No real secret means the sender
//      throws before a single email goes out. A send that refuses to start is
//      better than one that mails forgeable links.
//   2. VERIFYING an unsubscribe click accepts every real secret, plus the old
//      public fallbacks until LEGACY_ACCEPT_UNTIL_MS, because those links are
//      already in inboxes and an unsubscribe that fails is a CAN-SPAM problem.
//   3. Nothing else accepts a public fallback. Not the score link, not the tea
//      review, not the one-time offer.
//
// Two real unsubscribe secrets, on purpose:
//   UNSUB_SECRET      Production's own key. Sensitive in Vercel, unreadable.
//                     Signs everything the deployed site sends.
//   UNSUB_SECRET_ALT  The laptop's key. Set in Vercel so production ACCEPTS
//                     it. The laptop's .env carries the same value under the
//                     name UNSUB_SECRET, so local senders sign with it.
// Production signs with one and accepts both. The laptop signs with the other.
//
// Every read is lazy (at call time). Local scripts import these modules
// before their dotenv.config() runs, so a module-scope read locks in "unset".

import crypto from 'node:crypto';

// Public strings that old code signed with. Verify-only, never for minting,
// and only for an unsubscribe click, and only until the date below.
export const LEGACY_UNSUB_FALLBACK = 'CHANGE-ME-IN-VERCEL-ENV';
export const LEGACY_DEV_FALLBACK = 'dev-unsub-secret';
const PUBLIC_STRINGS = new Set([LEGACY_UNSUB_FALLBACK, LEGACY_DEV_FALLBACK]);

// The legacy end date. The last fallback-signed campaign went out in
// November 2026; this is twelve months later. After it, a link signed with a
// public string stops working and the forgery hole is closed for good.
//
// Why a fixed date and not "12 months after the token's own timestamp": the
// timestamp is inside the signed text, and anyone who knows the public string
// can sign any timestamp they like. Token age cannot stop a forger. Only the
// wall clock can.
export const LEGACY_ACCEPT_UNTIL_MS = Date.parse('2027-11-30T00:00:00Z');

export function legacyOpen(now = Date.now()) {
  return now < LEGACY_ACCEPT_UNTIL_MS;
}

// A value counts as a real secret only if it is set and is not one of the
// public strings (so UNSUB_SECRET=CHANGE-ME-IN-VERCEL-ENV is treated as unset).
function real(value) {
  const s = String(value || '').trim();
  return s && !PUBLIC_STRINGS.has(s) ? s : null;
}
function reals(...values) {
  return [...new Set(values.map(real).filter(Boolean))];
}

const HOW_TO_FIX =
  'Refusing to sign an email link with a public fallback string. ' +
  'Add UNSUB_SECRET to bpquiz-site/.env (the laptop key, the same value as UNSUB_SECRET_ALT in Vercel).';

// ── /api/unsubscribe tokens ────────────────────────────────────────────────
export function unsubMintSecret() {
  const s = real(process.env.UNSUB_SECRET);
  if (!s) throw new Error(`UNSUB_SECRET is not set. ${HOW_TO_FIX}`);
  return s;
}
export function unsubVerifySecrets() {
  return reals(process.env.UNSUB_SECRET, process.env.UNSUB_SECRET_ALT);
}

// ── triangle tokens (triangle unsubscribe, score link, tea review, OTO) ────
// Signing keeps the historical order: UNSUB_SECRET, else CRON_SECRET.
export function triangleMintSecret() {
  const s = real(process.env.UNSUB_SECRET) || real(process.env.CRON_SECRET);
  if (!s) throw new Error(`Neither UNSUB_SECRET nor CRON_SECRET is set. ${HOW_TO_FIX}`);
  return s;
}
export function triangleVerifySecrets() {
  return reals(process.env.UNSUB_SECRET, process.env.UNSUB_SECRET_ALT, process.env.CRON_SECRET);
}

// ── Day 7 opt-in link (drip-cron mints, /api/continue verifies) ────────────
export function optInMintSecret() {
  const s = real(process.env.DRIP_OPT_IN_SECRET) || real(process.env.UNSUB_SECRET);
  if (!s) throw new Error('Neither DRIP_OPT_IN_SECRET nor UNSUB_SECRET is set. Refusing to sign an opt-in link with a public fallback string.');
  return s;
}
export function optInVerifySecrets() {
  const first = real(process.env.DRIP_OPT_IN_SECRET) || real(process.env.UNSUB_SECRET);
  return first ? [first] : [];
}

// Constant-time string compare. Different lengths are simply "not equal".
export function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function hmacHex(secret, payload, length) {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, length);
}
