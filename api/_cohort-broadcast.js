// api/_cohort-broadcast.js
//
// Shared helpers for the Vercel-cron-fired cohort reminder broadcasts:
//   /api/cohort-saturday-cron  (fires 12:00 UTC Sat May 16 = 7 AM CT)
//   /api/cohort-sunday-cron    (fires 13:00 UTC Sun May 17 = 8 AM CT)
//
// Same recipient pull + send pattern as scripts/_broadcast-helpers.mjs,
// but rate-limited tighter (70ms = ~14 req/s) so the entire 3,472-person
// broadcast completes inside Vercel's 300s function timeout.

import { Resend } from './_resend.js';
import { kv } from '@vercel/kv';
import crypto from 'node:crypto';
import { neverSendGuard } from './_never_send.js';
import { unsubMintSecret } from './_signing-secrets.js';

export const FROM = 'Joel Polley, RN <joel@bpquiz.com>';
export const REPLY = 'braveworksrn@gmail.com';
export const APPLY_URL = 'https://bpquiz.com';
export const SITE_URL = 'https://bpquiz.com';

// Tighter than scripts (110ms) because we have a hard 300s function limit:
// 3,472 × 70ms = 243s, leaving ~57s for KV pull + cold start.
const RATE_LIMIT_MS = 70;

let _resend = null;
function getResend() {
  if (!_resend) {
    if (!process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY missing');
    _resend = new Resend(process.env.RESEND_API_KEY);
  }
  return _resend;
}

// 2026-10-16: emit the SAME 4-field shape unsubscribe.js mints,
// `email.ts.tag.sig` with an empty tag. The old 3-field shape misparsed in the
// verifier and cost every recipient of these broadcasts a working unsubscribe.
// The verifier still accepts the old shape for tokens already in inboxes.
export function signUnsubToken(email) {
  // 2026-11-15: no fallback. unsubMintSecret() throws when UNSUB_SECRET is
  // missing, so a send with no real secret stops before the first email.
  const secret = unsubMintSecret();
  const ts = Date.now();
  const payload = `${String(email).toLowerCase()}.${ts}.`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 16);
  // Emit the empty tag field. `${payload}${sig}` produced `email.ts.sig`, which
  // the verifier reads as the 3-field shape and signs as `email.ts`, so every
  // token this minted failed (2026-10-19). The canonical form is `email.ts..sig`.
  return Buffer.from(`${payload}.${sig}`).toString('base64url');
}

export function unsubUrl(email) {
  return `${SITE_URL}/api/unsubscribe?token=${signUnsubToken(email)}`;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export async function pullRecipients() {
  const keys = await kv.keys('drip:*');
  const recipients = [];
  // 2026-05-14 hardening: track emails-seen so a subscriber with duplicate
  // drip:* records (e.g. re-enrollment) only receives the broadcast once.
  // Without this dedupe, the Saturday + Sunday cohort blasts could send the
  // same email twice to anyone with a stale + fresh KV record.
  const seen = new Set();
  const stats = { total: 0, unsub: 0, paused: 0, complete: 0, noEmail: 0, duplicate: 0 };
  for (const k of keys) {
    stats.total++;
    const r = await kv.get(k);
    if (!r || !r.email) { stats.noEmail++; continue; }
    if (r.unsubscribed) { stats.unsub++; continue; }
    if (r.paused) { stats.paused++; continue; }
    if (r.complete) { stats.complete++; continue; }
    const emailKey = String(r.email).toLowerCase().trim();
    if (seen.has(emailKey)) { stats.duplicate++; continue; }
    seen.add(emailKey);
    recipients.push({ email: r.email, firstName: r.firstName || '' });
  }
  return { recipients, stats };
}

export function valueStackHtml() {
  const items = [
    // 2026-08-26 (Joel): was "Mondays 8 PM ET". The Accelerator intake has always
    // asked about a 7pm Eastern weekly call, so the value stack and the intake
    // contradicted each other in front of prospects. Canonical time is 7 PM ET.
    ['Weekly group Zoom with Joel — every week of the 30 days (Mondays 7 PM ET, small cohort)', '$5,964'],
    ['Hormone coaching sessions with Annie', '$1,782'],
    ['Full lab review at start + finish (live, 60 min each)', '$697'],
    ['Daily schedule audit', '$497'],
    ['WhatsApp office hours (Sun–Thu 9–5 ET) × 30 days', '$1,997'],
    ['Skool VIP membership (30-day access)', '$297'],
    ['All BraveWorks courses — lifetime', '$1,997'],
    ['eBook library — lifetime', '$497'],
    ['Daily tailored email coaching', '$497'],
    ['Tracker suite (BP / symptom / food / sleep)', '$97'],
    ['Spouse included free — partner inclusion guide', '$97'],
    ["Barbara O'Neill LIVE Event — 20% off", '$197'],
  ];
  const rows = items.map(([n, v]) =>
    `<tr><td style="padding:6px 0;font-size:13px;color:#2C2A26;line-height:1.5;border-bottom:1px solid #F0EDE5;">${escapeHtml(n)}</td><td style="padding:6px 0;text-align:right;font-size:13px;color:#A88A4A;font-weight:600;border-bottom:1px solid #F0EDE5;white-space:nowrap;padding-left:14px;">${v}</td></tr>`
  ).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:8px 0 4px;">${rows}
    <tr><td style="padding:10px 0 0;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#2C2A26;font-weight:700;">Total stack value</td><td style="padding:10px 0 0;text-align:right;font-size:17px;color:#2C2A26;font-weight:800;">$14,616</td></tr>
  </table>`;
}

export function priceBlockHtml() {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#2F3E4E;border-radius:10px;margin:18px 0;">
    <tr><td style="padding:18px;text-align:center;">
      <div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#C7A95E;font-weight:700;margin-bottom:6px;">Founding cohort — closes Sunday 11:59 PM ET</div>
      <div style="font-family:Georgia,serif;font-size:14px;color:rgba(255,255,255,0.45);text-decoration:line-through;">$6,997 after Sunday</div>
      <div style="font-family:Georgia,serif;font-size:32px;font-weight:800;color:#FBF8F1;line-height:1.1;margin-top:2px;">$1,997</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.7);margin-top:4px;">or three monthly payments of $697</div>
    </td></tr>
  </table>`;
}

export function ctaButtonHtml(label = 'Take the free BP quiz →') {
  return `<p style="margin:0 0 24px;text-align:center;">
    <a href="${APPLY_URL}" style="display:inline-block;padding:16px 32px;background:#3F5A3C;color:#FBF8F1;text-decoration:none;border-radius:10px;font-size:16px;font-weight:700;letter-spacing:0.02em;font-family:-apple-system,BlinkMacSystemFont,sans-serif;">${escapeHtml(label)}</a>
  </p>`;
}

export function wrap({ kicker, body, firstName, unsubUrl: u }) {
  const hi = firstName ? `${escapeHtml(firstName)},` : 'Friend,';
  return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#FBF8F1;font-family:Georgia,serif;color:#2C2A26;line-height:1.7;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF8F1;">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFDF7;border-radius:14px;border:1px solid #E6DECE;">
      <tr><td style="padding:36px 30px 8px;">
        <div style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#B85A36;font-weight:600;margin-bottom:18px;">${kicker}</div>
        <p style="font-family:Georgia,serif;font-size:18px;font-style:italic;color:#5B564C;margin:0 0 24px;">${hi}</p>
        ${body}
      </td></tr>
    </table>
    <p style="font-size:11px;color:#9C9485;margin:18px 0 0;font-family:-apple-system,sans-serif;">
      Joel Polley, RN  ·  braveworksrn@gmail.com  ·  <a href="${SITE_URL}" style="color:#9C9485;">bpquiz.com</a>
    </p>
    <p style="font-size:10px;color:#B5AC9C;margin:8px 0 0;font-family:-apple-system,sans-serif;">
      <a href="${u}" style="color:#B5AC9C;">Unsubscribe</a>
    </p>
  </td></tr>
</table>
</body></html>`;
}

// Sends a single broadcast to all engaged drip:* subscribers. Returns
// { sent, failed, firstFailure }. Fire-and-forget for Vercel cron use.
export async function runBroadcast({ subject, renderText, renderHtml }) {
  const startedAt = Date.now();
  const { recipients: pulled, stats } = await pullRecipients();
  // NEVER-SEND EXCEPTION (2026-10-07): this helper mails the cohort on purpose,
  // so it does NOT subtract the Accelerator roster, bwbp:allin:*, or Stripe
  // coaching payers (includeClients: false). It still honors bwbp:neversend and
  // Resend unsubscribes. A KV failure throws here, so the broadcast fails
  // closed instead of sending without the list. Its only callers,
  // cohort-saturday-cron and cohort-sunday-cron, are env-disabled one-shots.
  const guard = await neverSendGuard({ includeClients: false });
  const recipients = pulled.filter((r) => !guard.blocks(r.email));
  stats.neverSend = guard.report().excludedCount;
  console.log(`broadcast: targeting ${recipients.length} (skipped ${stats.unsub + stats.paused + stats.complete + stats.noEmail + stats.neverSend})`);
  const resend = getResend();
  let sent = 0, failed = 0, firstFailure = null;
  for (let i = 0; i < recipients.length; i++) {
    const r = recipients[i];
    try {
      const u = unsubUrl(r.email);
      const result = await resend.emails.send({
        campaign: `cohort-broadcast-${subject}`,
        from: FROM, to: r.email, replyTo: REPLY, subject,
        text: renderText(r.firstName),
        html: renderHtml(r.firstName, u),
        headers: {
          'List-Unsubscribe': `<${u}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      });
      if (result.error) {
        failed++;
        if (!firstFailure) firstFailure = { email: r.email, error: result.error.message || JSON.stringify(result.error) };
      } else {
        sent++;
      }
    } catch (err) {
      failed++;
      if (!firstFailure) firstFailure = { email: r.email, error: err.message };
    }
    await new Promise((res) => setTimeout(res, RATE_LIMIT_MS));
    // Safety: bail if we're approaching Vercel's 300s timeout
    if (Date.now() - startedAt > 270_000) {
      console.warn(`broadcast: aborting at ${sent + failed}/${recipients.length} to stay under function timeout`);
      break;
    }
  }
  console.log(`broadcast: done — sent=${sent} failed=${failed}`);
  return { sent, failed, firstFailure, totalTargeted: recipients.length, ...guard.report(), elapsedMs: Date.now() - startedAt };
}
