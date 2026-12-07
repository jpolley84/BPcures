// api/cmlc-vip-welcome.js: welcome email for the Dec 13 to 17, 2026 five-day challenge (Joel 11-24; was Oct 19). VIP
// seats sold on changemylifechallenge.com/vip (tier cmlc-vip-97-tonight).
//
// Joel, 2026-10-12: "create a new welcome email please. it starts oct 19".
// Two callers, one sender (seatAndWelcome below):
//   1. The /vip page, when Stripe returns the buyer (?paid=1&session_id=). The
//      server re-reads the session from Stripe, so only a PAID session with the
//      cmlc-vip-oct funnel marker ever gets mail.
//   2. api/stripe-webhook.js on checkout.session.completed (Joel 2026-12-04), so
//      a buyer who closes the page too soon is still seated and welcomed.
// Whichever runs first claims the per-payment sent flag
// (cmlc-vip-welcome:sent:<session id>, KV NX) and sends; the other skips.
// Resend's idempotency key (same session id) also stops a second copy for 24 hours.
//
// SEND_ENABLED / GA_SEND_ENABLED record Joel's go on the exact text (hard line:
// any email to a human). Do not change the text without his go.
import Stripe from 'stripe';
import { kv } from '@vercel/kv';
import { Resend } from './_resend.js';

const GA_SEND_ENABLED = true; // Joel approved the GA text 2026-10-13 ("send GA")
const SEND_ENABLED = true; // Joel approved the text 2026-10-13 ("send those commands yes").
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
// 2026-11-24 (Joel: "go as claudette tho"): the welcome comes from Claudette Michaels.
const FROM = 'Claudette Michaels <care@bpquiz.com>';
const REPLY_TO = 'braveworksrn@gmail.com';
const ZOOM = process.env.CHALLENGE_ZOOM_URL || 'https://us06web.zoom.us/j/82851715003?pwd=lIUouxtODo0AbyAf9MV7fFYtr1XKwL.1';
const rosterFor = (seat) => `challenge:2026-12-13:${seat}`;

export const SUBJECT = "Congratulations, you took the first step (starts Sunday, Dec 13)";

export function welcomeText(firstName, seat = 'vip') {
  const hi = firstName ? `Hi ${firstName},` : 'Hi,';
  const vip = seat === 'vip';
  return `${hi}

My name is Claudette Michaels. I am Joel Polley's personal assistant.

Congratulations. You just did the thing most people only think about: you took the first step.

You have spent years showing up for everyone else. Tonight you showed up for yourself. Joel asked me to tell you that he is proud of you for making that choice.

Your ${vip ? 'VIP seat' : 'seat'} for the 5-Day Blood Pressure Challenge is paid and saved.

WHEN
Sunday, December 13 through Thursday, December 17
7:00 PM Eastern (6:00 PM Central) each night, live on Zoom

WHERE
One Zoom link for all five nights. Save it now:
${ZOOM}
Meeting ID: 828 5171 5003 · Passcode: 027302

${vip ? `WHAT YOU GET AS VIP
- All five live nights with Joel
- Daily action guides and your 90-Day Personal Life Change Map
- Live group Q&A, the challenge community, and the recording of each night
- An additional hour of VIP coaching every day of the challenge
- Two VIP bonuses: the Fast Clarity Workshop and the Finally Stick With It Kit

I will send your VIP coaching hour times and your two bonuses before Day 1.` : `WHAT YOU GET
- All five live nights with Joel
- Daily action guides and your 90-Day Personal Life Change Map
- Live group Q&A each night and the challenge community
- Five nights of live coaching, so plan to join each night live`}

ONE THING TO DO BEFORE SUNDAY
Hit reply and tell me the one thing you most want to change about your health. I pass every answer to Joel, and he says it shapes what he teaches.

Please keep taking what your doctor prescribed. Only your doctor changes your medicine. This challenge is education and coaching.

The hardest step was the first one, and you already took it. See you Sunday night.

Claudette Michaels
Personal Assistant to Joel Polley, RN
braveworksrn@gmail.com`;
}

function welcomeHtml(firstName, seat = 'vip') {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const paras = welcomeText(firstName, seat).split('\n\n').map((block) => {
    const lines = block.split('\n').map(esc).map((l) => l.replace(esc(ZOOM), `<a href="${ZOOM}" style="color:#112d4d;font-weight:700">${esc(ZOOM)}</a>`));
    if (/^(WHEN|WHERE|WHAT YOU GET AS VIP|WHAT YOU GET|ONE THING TO DO BEFORE SUNDAY)$/.test(lines[0])) {
      return `<p style="margin:22px 0 6px;font-size:12px;letter-spacing:.14em;font-weight:800;color:#a95364">${lines[0]}</p><p style="margin:0 0 14px;line-height:1.6">${lines.slice(1).join('<br>')}</p>`;
    }
    return `<p style="margin:0 0 14px;line-height:1.6">${lines.join('<br>')}</p>`;
  }).join('');
  return `<!doctype html><html><body style="margin:0;background:#f4f8fb"><div style="max-width:600px;margin:0 auto;padding:28px 22px;font-family:Arial,Helvetica,sans-serif;font-size:16px;color:#202b36;background:#fff">${paras}</div></body></html>`;
}

// One funnel marker covers every Dec 13 to 17 challenge checkout: GA $97
// (plan challenge-ga), VIP $97 family price (challenge-vip-97), and VIP $197
// (challenge-vip). See api/create-hosted-checkout.js.
export const CMLC_FUNNEL = 'cmlc-vip-oct';
export const isCmlcChallengeSession = (session) => session?.metadata?.funnel === CMLC_FUNNEL;
export const welcomeSentKey = (sessionId) => `cmlc-vip-welcome:sent:${sessionId}`;

const SENDING = 'sending:';
// Claim the per-payment send. Returns 'won' (this caller holds the lease),
// 'sending' (another caller is mid-send), 'sent', or 'kv-down' (send anyway;
// Resend's idempotency key still dedupes).
async function claimSend(key) {
  try {
    for (let i = 0; i < 3; i++) {
      if (await kv.set(key, `${SENDING}${new Date().toISOString()}`, { nx: true, ex: 300 })) return 'won';
      const v = await kv.get(key);
      if (v != null) return String(v).startsWith(SENDING) ? 'sending' : 'sent';
      // The lease vanished between the two calls (a failed send freed it): try again.
    }
    return 'sending';
  } catch (err) {
    console.warn('cmlc-vip-welcome: sent-flag claim failed, relying on the Resend idempotency key', err.message);
    return 'kv-down';
  }
}

// Seat the buyer and send Claudette's welcome, once per payment. `session` is a
// Checkout Session the caller already trusts (re-read from Stripe by the page
// handler, signature-checked by the webhook). Never throws.
// Returns { ok, seated, emailed, seat, email, reason?, error? }.
export async function seatAndWelcome(session, { via = 'page', waitMs = 0 } = {}) {
  const sessionId = String(session?.id || '');
  if (!isCmlcChallengeSession(session) || session.payment_status !== 'paid') {
    return { ok: false, seated: false, emailed: false, reason: 'not-a-paid-vip-session' };
  }
  const seat = session.metadata?.plan === 'challenge-ga' ? 'ga' : 'vip';
  const email = String(session.customer_details?.email || '').trim().toLowerCase();
  const firstName = String(session.customer_details?.name || '').trim().split(/\s+/)[0] || '';
  if (!email) return { ok: false, seated: false, emailed: false, seat, email, reason: 'no-email' };

  // A Stripe test-mode session never seats anyone on the real roster.
  let seated = false;
  if (session.livemode !== false) {
    try {
      await kv.sadd(rosterFor(seat), email);
      await kv.set(`${rosterFor(seat)}:${email}`, { email, firstName, seat, sessionId, amount: session.amount_total, paidAt: new Date(session.created * 1000).toISOString() });
      seated = true;
    } catch (err) { console.error('cmlc-vip-welcome: roster write failed', err.message); }
  }

  if (!SEND_ENABLED || (seat === 'ga' && !GA_SEND_ENABLED)) return { ok: true, seated, emailed: false, seat, email, reason: 'sending-off' };

  // The sent flag, in two steps, so a failed or crashed send never strands a
  // buyer: the claimer holds a 5-minute "sending" lease and turns it into the
  // permanent sent mark only after Resend accepts the email. A failed send
  // deletes the lease; a crashed one expires. Either way the other caller, or
  // a Stripe retry, can still send. Marks written before 2026-12-04 are a bare
  // ISO time with no TTL, and count as sent.
  const key = welcomeSentKey(sessionId);
  let claim = await claimSend(key);
  // The page and the webhook often land seconds apart. The webhook passes
  // waitMs so it waits for the other caller to finish instead of guessing.
  const until = Date.now() + Math.max(0, Number(waitMs) || 0);
  while (claim === 'sending' && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    claim = await claimSend(key);
  }
  if (claim === 'sent') return { ok: true, seated, emailed: false, seat, email, reason: 'already-sent' };
  if (claim === 'sending') return { ok: true, seated, emailed: false, seat, email, reason: 'in-flight' };

  let error = null;
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    // The Resend SDK returns { error } on an API failure instead of throwing.
    const out = await resend.emails.send({
      from: FROM, to: email, reply_to: REPLY_TO, subject: SUBJECT,
      text: welcomeText(firstName, seat), html: welcomeHtml(firstName, seat),
      tags: [{ name: 'campaign', value: 'cmlc-vip-welcome-oct19' }],
    }, { idempotencyKey: `cmlc-vip-welcome/${sessionId}` });
    if (out?.error) error = out.error.message || out.error.name || 'resend error';
  } catch (err) { error = err?.message || String(err); }

  if (!error) {
    if (claim === 'won') {
      // The permanent sent mark (a plain SET clears the lease's 5-minute TTL).
      try { await kv.set(key, new Date().toISOString()); }
      catch (err) { console.warn('cmlc-vip-welcome: sent mark write failed; the Resend idempotency key still blocks a resend for 24 hours', err.message); }
    }
    console.log(`cmlc-vip-welcome: welcome sent via ${via}`, sessionId, seat);
    return { ok: true, seated, emailed: true, seat, email };
  }
  console.error(`cmlc-vip-welcome: send failed via ${via}`, sessionId, error);
  // Free the flag so the other caller, or a Stripe retry, can send it.
  if (claim === 'won') { try { await kv.del(key); } catch { /* noop */ } }
  return { ok: true, seated, emailed: false, seat, email, reason: 'send-failed', error };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const sessionId = String(req.body?.session_id || '');
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(sessionId)) return res.status(400).json({ error: 'badSession' });

  let session;
  try { session = await stripe.checkout.sessions.retrieve(sessionId); }
  catch { return res.status(404).json({ error: 'notFound' }); }
  const r = await seatAndWelcome(session, { via: 'page' });
  // Public endpoint: never echo the buyer's email or the provider's error.
  return res.status(200).json({ ok: r.ok, seated: r.seated, emailed: r.emailed, ...(r.reason ? { reason: r.reason } : {}) });
}
