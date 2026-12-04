// /api/stripe-webhook — Practice Launcher auto-onboarding handler
//
// Fires on every Stripe checkout.session.completed event. For Practice
// Launcher tier purchases (starter / launcher-founding / launcher-standard /
// revshare-setup) it:
//   1. Sends a tier-specific welcome email to the customer (Resend, FROM joel@bpquiz.com)
//   2. Sends Joel a [CLOSE] notification with the bootstrap one-liner
//   3. Sends a tagged "stripe-events" email so ops-heartbeat / dashboard can
//      surface the close (Vercel functions can't write to the repo, so we
//      use email-as-queue rather than file persistence).
//
// Non-launcher purchases (BP Reset Kit etc.) are handled by purchase-confirmation.js.
// Failure semantics (2026-07 rework): deliberate skips (foreign funnels,
// unmapped amounts, triangle-owned sessions, ignored event types) return 200;
// handled kit-email send failures alert Joel and return 200 (manual-resend
// runbook); genuine unexpected failures return 500 so Stripe RETRIES — the
// event-id idempotency key is written only after success, so a retry re-enters
// processing safely. Errors are logged via console.error (Vercel captures).
//
// Required env vars (set in Vercel):
//   STRIPE_SECRET_KEY        — for the Stripe SDK constructor
//   STRIPE_LAUNCHER_WEBHOOK_SECRET    — whsec_... from the Stripe dashboard webhook UI
//   RESEND_API_KEY           — Resend API key
//
// Webhook URL Joel registers in Stripe: https://bpquiz.com/api/stripe-webhook
// Events to subscribe:
//   - checkout.session.completed  (existing — purchase confirmation)
//   - checkout.session.expired    (added 2026-05-13 — cart abandonment recovery)
//
// Stripe fires `checkout.session.expired` exactly once per session, 24h after
// the session is created if no payment completes. If the buyer entered their
// email on the Stripe Checkout page before bailing, customer_details.email is
// present in the event payload — that's our recovery hook.

import { Resend } from './_resend.js';
import Stripe from 'stripe';
import { kv } from '@vercel/kv';

import {
  sendPurchaseConfirmation,
  AMOUNT_TO_TIER,
  TIER_CONFIG,
} from './purchase-confirmation.js';
import { capturePurchase } from './_posthog.js';
import { tagPurchasedByEmail } from './_manychat-tag.js';
// 2026-10-19: $7 7-7-7 Challenge (bpquiz.com/777), its own handler + send gate.
import { isSevenChallengeSession, processSevenChallenge } from './_seven-challenge.js';
// 2026-12-04: the Dec 13 to 17 challenge (funnel cmlc-vip-oct). Seat + Claudette's
// welcome through the /vip page's own per-payment sent flag. See processCmlcChallenge.
import { isCmlcChallengeSession, seatAndWelcome } from './cmlc-vip-welcome.js';
// Cross-webhook coordination with the braveworks-bp handler on this shared
// Stripe account: triangle owns any session whose price id is in its
// TIER_PRICE_IDS (this webhook defers entirely), claimSession is the shared
// atomic claim:sale:<id> guard for whatever still overlaps by amount, and
// TIER_AMOUNTS gates both checks so non-colliding amounts skip them.
import {
  isBraveworksTierSession as isTriangleTierSession,
  claimSession,
  TIER_AMOUNTS as TRIANGLE_TIER_AMOUNTS,
} from './triangle-webhook.js';

// State-machine mapping (Phase 1 spec, 2026-05-17). Purchase events
// transition the drip:* record's `state` field, which the new per-state
// crons (lead/tier-1/tier-2/tier-3/tier-4) filter on. Keeps old
// buyer-upsell-cron + diagnostic-drip-cron + drip-cron working during
// Phase 7 cutover — additive only.
//
// Mapping:
//   $27  + $47        → tier-1  (kit buyer → $297 Sprint upsell)
//   $97               → tier-2  (Challenge cohort — fulfills 30-day promise)
//   $297              → tier-3  (Sprint buyer → Cohort 2 upsell)
//   $1,997 + $6,997   → tier-4  (Sprint / 1:1 — onboarding, never sells)
function purchaseToState(kitTier) {
  const t = String(kitTier || '').toLowerCase();
  // 2026-06-09: prefix match — the webhook refines tier 1 to '1-cortisol' /
  // '1-blood-sugar' BEFORE this runs, so exact-match left 18 of 21 category
  // buyers stuck in 'lead' state being pitched the kit they already own.
  if (t === '1' || t === '2' || t.startsWith('1-') || t.startsWith('2-')) return 'tier-1';
  if (t === 'vip') return 'tier-2';
  if (t === 'diagnostic') return 'tier-3'; // diagnostic = the $297 Sprint
  if (t === 'coaching') return 'tier-4';
  return null; // unknown tier — preserve existing state
}

const FROM_CUSTOMER = 'Joel Polley, RN <joel@bpquiz.com>';
const FROM_INTERNAL = 'BraveWorks Ops <noreply@bpquiz.com>';
// 2026-05-15: notify addresses consolidated to braveworksrn@gmail.com
// (the inbox Joel actually checks). Was brave.works.marketing@gmail.com
// — which silently swallowed alertJoel for Wakita's $1,997 unmapped-amount
// event on 2026-05-13. Same wrong-inbox class as the coaching-apply fix
// in commit 8620206. Override with explicit env var if env-specific
// routing is needed.
const REPLY_TO_CUSTOMER = process.env.JOEL_NOTIFY_EMAIL || 'braveworksrn@gmail.com';
const JOEL_NOTIFY = process.env.JOEL_NOTIFY_EMAIL || 'braveworksrn@gmail.com';
// 2026-08-11: collapsed onto braveworksrn@gmail.com — Joel wants one inbox,
// not a separate audit alias. The dashboard's grep-by-prefix on
// brave.works.marketing+stripe-events is dead; repoint it if it's still used.
const STRIPE_EVENTS_INBOX = process.env.JOEL_NOTIFY_EMAIL || 'braveworksrn@gmail.com';

// Maps the Stripe product metadata.tier_slug → display name + price string
// Slugs are written into product metadata when the payment links are created.
// See services/config/launcher-payment-links.md for the source of truth.
export const LAUNCHER_TIERS = {
  starter: {
    name: 'Practice Launcher · Starter',
    short: 'Starter',
    price: '$2,997',
    subjectLine: "Welcome aboard the Practice Launcher · Starter, {{first_name}}",
    deliverable: 'a streamlined site + quiz + email engine you can run yourself',
    timeline: '3 weeks',
  },
  'launcher-founding': {
    name: 'Practice Launcher · Founding Cohort',
    short: 'Founding Cohort',
    price: '$9,997',
    subjectLine: 'Welcome to the Practice Launcher founding cohort, {{first_name}}',
    deliverable: 'your custom site, quiz, and email engine wired and running',
    timeline: '72 hours after voice intake',
  },
  'launcher-standard': {
    name: 'Practice Launcher · Standard',
    short: 'Standard',
    price: '$14,997',
    subjectLine: 'Welcome to the Practice Launcher, {{first_name}}',
    deliverable: 'the full custom build — site, quiz, email engine, plus 30 days of optimization',
    timeline: '7 days after voice intake',
  },
  'revshare-setup': {
    name: 'Practice Launcher · Revenue Share Setup',
    short: 'Rev Share',
    price: '$4,997',
    subjectLine: 'Welcome to the Practice Launcher rev-share program, {{first_name}}',
    deliverable: 'your custom build with rev-share contract — you only win when I do',
    timeline: '5 days after voice intake + signed contract',
  },
};

// Lazy-init clients so this module can be imported in test contexts
// without env vars present.
let _resend = null;
function getResend() {
  if (!_resend) {
    if (!process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
    _resend = new Resend(process.env.RESEND_API_KEY);
  }
  return _resend;
}

let _stripe = null;
function getStripe() {
  if (!_stripe) {
    if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set');
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return _stripe;
}

// ─── Helpers ──────────────────────────────────────────────────────────

export function kebabCase(name) {
  if (!name) return 'client';
  return String(name)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')        // strip accents
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'client';
}

export function shortHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36).slice(0, 4).padEnd(4, '0');
}

export function formatAmount(cents) {
  if (typeof cents !== 'number') return '$0.00';
  return `$${(cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function firstNameOf(fullName) {
  return (fullName || '').trim().split(/\s+/)[0] || '';
}

// ─── Tier resolution ──────────────────────────────────────────────────
// Stripe Checkout's checkout.session.completed event does NOT include line
// items expanded by default. Fetch them, then read the product metadata.
export async function resolveTierSlug(stripe, sessionId) {
  try {
    const items = await stripe.checkout.sessions.listLineItems(sessionId, {
      limit: 5,
      expand: ['data.price.product'],
    });
    for (const item of items.data || []) {
      const product = item.price?.product;
      if (product && typeof product === 'object') {
        const slug = product.metadata?.tier_slug;
        if (slug && LAUNCHER_TIERS[slug]) return slug;
      }
    }
    return null;
  } catch (err) {
    console.error('stripe-webhook: failed to resolve tier from line items', err.message);
    return null;
  }
}

// ─── Welcome email templates ──────────────────────────────────────────
// Each is short (~150 words), Joel's voice, sets next-72h expectations.

export function renderWelcomeEmail({ tierSlug, firstName }) {
  const tier = LAUNCHER_TIERS[tierSlug];
  const greet = firstName ? `Hi ${firstName},` : 'Hi there,';

  let body;
  if (tierSlug === 'launcher-founding') {
    body = `${greet}

Thank you. You're a founding cohort member.

Here's what happens next:

1. Within the next 24 hours, I'll send you a Calendly link to book your voice intake call. That's a 60–90 minute session where I learn your story, your voice, your niche, and your offer in detail.

2. Within 72 hours of that intake call, your custom site goes live with your branding, your quiz, and your email engine wired and running.

3. Within 60 days, your first paying client arrives — guaranteed. If they don't, full refund and you keep everything installed.

Watch for the Calendly link in your inbox shortly. Reply here if anything urgent comes up.

Joel Polley, RN | bpquiz.com`;
  } else if (tierSlug === 'starter') {
    body = `${greet}

Thank you. Your Practice Launcher Starter is in motion.

Here's what happens next:

1. Within the next 24 hours, I'll send you a Calendly link to book your voice intake call. 60 minutes — I learn your story, your voice, your niche, and your offer.

2. Within 3 weeks of that call, your starter build is live: a streamlined site, your quiz, and the email engine — all wired and ready for you to run.

3. You'll get a 30-day Loom walkthrough so you can operate it yourself. Anything you need beyond that, I'm one reply away.

Watch for the Calendly link in your inbox shortly. Reply here with anything urgent.

Joel Polley, RN | bpquiz.com`;
  } else if (tierSlug === 'launcher-standard') {
    body = `${greet}

Thank you. Your Practice Launcher build is in motion.

Here's what happens next:

1. Within the next 24 hours, I'll send you a Calendly link to book your voice intake call. 60–90 minutes — I learn your story, your voice, your niche, and your offer in detail.

2. Within 7 days of that call, your full custom build is live: site, quiz, email engine — every piece wired and tested in your voice.

3. The first 30 days after launch, I optimize alongside you: copy refinements, deliverability tuning, and conversion adjustments based on your real traffic.

Watch for the Calendly link in your inbox shortly. Reply here with anything urgent.

Joel Polley, RN | bpquiz.com`;
  } else if (tierSlug === 'revshare-setup') {
    body = `${greet}

Thank you. Your Practice Launcher rev-share setup is in motion.

Here's what happens next:

1. Within 24 hours, you'll get two emails from me: a Calendly link for your voice intake call, AND the rev-share agreement to review and sign.

2. After your intake call AND signed agreement, your custom build goes live within 5 days: site, quiz, email engine — all wired in your voice.

3. We're partners on the upside from day one. The structure is simple: I only earn when you earn. The signed agreement spells it out plainly.

Watch for both emails in your inbox shortly. Reply here with anything urgent.

Joel Polley, RN | bpquiz.com`;
  } else {
    // Fallback — should not be hit since we filter to known tiers, but safe.
    body = `${greet}

Thank you for joining the Practice Launcher.

Within the next 24 hours, I'll send you a Calendly link to book your voice intake call. From there we build your ${tier?.deliverable || 'custom practice'}.

Watch for the link shortly. Reply here with anything urgent.

Joel Polley, RN | bpquiz.com`;
  }

  // Plain-text body wrapped in minimal HTML for Resend (preserves line breaks
  // visually in HTML clients while keeping the text portion identical).
  const html = `<!doctype html><html><body style="font-family:Georgia,serif;font-size:15px;line-height:1.6;color:#2C3E50;max-width:560px;margin:0;padding:24px;">${body
    .split('\n\n')
    .map((para) => `<p style="margin:0 0 14px;">${para.replace(/\n/g, '<br/>')}</p>`)
    .join('')}</body></html>`;

  return { text: body, html };
}

export function renderJoelNotification({ tierSlug, customerName, customerEmail, amountCents, sessionId, clientSlug }) {
  const tier = LAUNCHER_TIERS[tierSlug];
  const amount = formatAmount(amountCents);
  const subject = `[CLOSE] ${customerName || customerEmail} bought ${tier.short} (${amount})`;
  const text = `New Practice Launcher close.

Customer: ${customerName || '(no name on Stripe checkout)'}
Email: ${customerEmail}
Tier: ${tier.name} (${amount})
Stripe session: ${sessionId}
Client slug: ${clientSlug}

Welcome email already sent automatically.

What you do next (within 24h):
1. Send the voice-intake Calendly invite. Open Calendly → "Voice Intake (60–90 min)" → copy the personal link → email it to ${customerEmail} from your Gmail.
2. Run the bootstrap script to create the client folder:
   node tools/create-client-folder.js --slug=${clientSlug} --tier=${tierSlug} --email=${customerEmail} --name="${(customerName || '').replace(/"/g, '\\"')}"
3. Drop the rev-share contract in pipeline/clients/${clientSlug}/intake-bundle/ if applicable.

— BraveWorks Ops`;

  const html = `<!doctype html><html><body style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;font-size:14px;line-height:1.55;color:#2C3E50;max-width:560px;margin:0;padding:20px;">
<h2 style="margin:0 0 12px;font-size:18px;">New Practice Launcher close</h2>
<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;margin-bottom:16px;">
  <tr><td style="padding:4px 12px 4px 0;color:#666;">Customer</td><td style="padding:4px 0;">${customerName || '<em>(no name on Stripe checkout)</em>'}</td></tr>
  <tr><td style="padding:4px 12px 4px 0;color:#666;">Email</td><td style="padding:4px 0;"><a href="mailto:${customerEmail}">${customerEmail}</a></td></tr>
  <tr><td style="padding:4px 12px 4px 0;color:#666;">Tier</td><td style="padding:4px 0;"><strong>${tier.name}</strong> (${amount})</td></tr>
  <tr><td style="padding:4px 12px 4px 0;color:#666;">Stripe session</td><td style="padding:4px 0;font-family:monospace;font-size:12px;">${sessionId}</td></tr>
  <tr><td style="padding:4px 12px 4px 0;color:#666;">Client slug</td><td style="padding:4px 0;font-family:monospace;">${clientSlug}</td></tr>
</table>

<p style="margin:0 0 8px;"><strong>Welcome email already sent automatically.</strong></p>

<p style="margin:16px 0 8px;font-weight:600;">What you do next (within 24h):</p>
<ol style="margin:0 0 12px 20px;padding:0;">
  <li style="margin-bottom:8px;">Send the voice-intake Calendly invite. Open Calendly → "Voice Intake (60–90 min)" → copy the personal link → email it to <a href="mailto:${customerEmail}">${customerEmail}</a> from your Gmail.</li>
  <li style="margin-bottom:8px;">Run the bootstrap script to create the client folder:<br/>
    <code style="display:block;background:#F5F1E8;padding:10px 12px;border-radius:6px;margin-top:6px;font-size:12px;word-break:break-all;">node tools/create-client-folder.js --slug=${clientSlug} --tier=${tierSlug} --email=${customerEmail} --name="${(customerName || '').replace(/"/g, '\\"')}"</code>
  </li>
  <li>Drop the rev-share contract in <code>pipeline/clients/${clientSlug}/intake-bundle/</code> if applicable.</li>
</ol>

<p style="margin:16px 0 0;font-size:12px;color:#999;">— BraveWorks Ops · auto-generated</p>
</body></html>`;

  return { subject, text, html };
}

// Tagged JSON-in-email so ops-heartbeat can parse the queue later.
// We embed a JSON blob in plain-text body that's grep-able by the dashboard
// reader — no parsing of HTML required.
export function renderActivityEvent({ tierSlug, customerName, customerEmail, amountCents, sessionId, clientSlug }) {
  const tier = LAUNCHER_TIERS[tierSlug];
  const event = {
    ts: new Date().toISOString(),
    type: 'stripe_close',
    description: `${customerName || customerEmail} bought ${tier.name} (${formatAmount(amountCents)})`,
    amount_cents: amountCents,
    customer_email: customerEmail,
    customer_name: customerName || null,
    customer_slug: clientSlug,
    tier_slug: tierSlug,
    tier_name: tier.name,
    stripe_session_id: sessionId,
  };
  const body = `BEGIN_STRIPE_EVENT
${JSON.stringify(event, null, 2)}
END_STRIPE_EVENT`;
  return {
    subject: `[stripe-event] ${tierSlug} ${formatAmount(amountCents)} ${customerEmail}`,
    text: body,
  };
}

// ─── Webhook plumbing ─────────────────────────────────────────────────
// Disable Vercel's automatic body parsing so we can read the raw body
// for signature verification.
export const config = {
  api: { bodyParser: false },
};

async function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// ─── UTM attribution off the Checkout Session ──────────────────
// 2026-08-25: `purchase` is emitted from this file, which never sees the
// browser, so before now it carried no utm_* and every sale bucketed as
// "untagged" in PostHog. api/create-embedded-checkout.js stamps the buyer's
// first-touch UTMs into session metadata; this reads them back so the purchase
// event (and the KV buyer record) can finally say which DM flow produced the
// sale. Returns {} when the session predates the change or carried no UTMs.
const UTM_META_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_landing'];
function utmFromSession(session) {
  const md = session?.metadata;
  if (!md || typeof md !== 'object') return {};
  const out = {};
  for (const k of UTM_META_KEYS) {
    const v = md[k];
    if (typeof v === 'string' && v.trim()) out[k] = v.trim().slice(0, 120);
  }
  return out;
}

// ─── Buyer tagging in KV ──────────────────────────────────────────────
// 2026-05-14: Beehiiv retired. Buyer segmentation lives in the same KV
// drip:* record now. Adds Purchased + tier-{n}-buyer tags + purchase
// metadata so future broadcasts can suppress existing buyers.
async function tagBuyerOnList({ email, tier, amountCents, utm = null }) {
  if (!process.env.KV_REST_API_URL) {
    console.warn('tagBuyerOnList: KV not configured, skipping');
    return;
  }
  const tierName = String(tier).replace(/[^a-z0-9-]/gi, '').toLowerCase() || 'unknown';
  const dripKey = `drip:${String(email).trim().toLowerCase()}`;
  try {
    const existing = await kv.get(dripKey);
    const newTags = ['Purchased', `tier-${tierName}-buyer`];
    // 2026-08-25: stamp the buyer's first-touch traffic source onto the KV
    // record too, not just the PostHog event. This is what makes
    // "which cohort actually produces buyers" answerable straight from a list
    // scan — the audit that found the 1,320-record manychat-dm cohort had zero
    // buyers had to infer source from the signup path because purchases
    // carried none.
    const utmMeta = utm && typeof utm === 'object' && Object.keys(utm).length
      ? { purchaseUtm: utm }
      : {};
    const purchaseMeta = {
      lastPurchaseAmount: amountCents ? amountCents / 100 : null,
      lastPurchaseTier: tierName,
      lastPurchaseAt: new Date().toISOString(),
      ...utmMeta,
    };
    if (existing) {
      await kv.set(dripKey, {
        ...existing,
        ...purchaseMeta,
        tags: Array.from(new Set([...(existing.tags || []), ...newTags])),
      });
    } else {
      // Buyer paid without ever taking the quiz — create a fresh record.
      await kv.set(dripKey, {
        email: String(email).trim().toLowerCase(),
        firstName: '',
        cohort: 'paid-direct',
        enrolledAt: new Date().toISOString(),
        lastSentDay: 0,
        optedIn: true,
        isPaidCustomer: true,
        paidTier: tierName,
        source: 'stripe-paid-direct',
        tags: newTags,
        ...purchaseMeta,
      });
    }
    console.log(`tagBuyerOnList (KV): tagged ${email} as Purchased + tier-${tierName}-buyer`);
  } catch (err) {
    console.error('tagBuyerOnList: KV write failed', err.message);
    throw err; // surface to caller — they alert Joel
  }
}

// ─── Joel-alert helper ────────────────────────────────────────────────
// Email Joel when the webhook can't deliver. These send to the same Gmail
// inbox the dashboard reads, so heartbeats/ops UI surface them too.
// Failure to send the alert itself is swallowed (don't recurse).
async function alertJoel({ subject, text, html }) {
  try {
    const resend = getResend();
    await resend.emails.send({
      from: FROM_INTERNAL,
      to: JOEL_NOTIFY,
      subject: `[ALERT] ${subject}`,
      text,
      html: html || `<pre style="font-family:Menlo,monospace;font-size:13px;white-space:pre-wrap;">${text.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c])}</pre>`,
    });
  } catch (alertErr) {
    console.error('stripe-webhook: failed to send Joel alert', alertErr.message);
  }
}

// Audit-trail queue email — same pattern Launcher closes use, now extended
// to kit/VIP/Premium purchases so the ops dashboard can surface every
// successful delivery (and grep finds gaps fast).
async function emitStripeEvent({ kind, sessionId, amountCents, email, name, tier, status, errorMsg }) {
  try {
    const resend = getResend();
    const payload = {
      ts: new Date().toISOString(),
      type: 'kit_purchase',
      kind, // 'delivered' | 'failed' | 'unmapped'
      status,
      amount_cents: amountCents,
      customer_email: email,
      customer_name: name || null,
      tier: tier || null,
      stripe_session_id: sessionId,
      error: errorMsg || null,
    };
    const body = `BEGIN_STRIPE_EVENT\n${JSON.stringify(payload, null, 2)}\nEND_STRIPE_EVENT`;
    await resend.emails.send({
      from: FROM_INTERNAL,
      to: STRIPE_EVENTS_INBOX,
      subject: `[stripe-event] ${kind} ${formatAmount(amountCents)} ${email}`,
      text: body,
    });
  } catch (err) {
    console.error('stripe-webhook: emitStripeEvent failed', err.message);
  }
}

// ─── Dec 13 to 17 challenge (funnel cmlc-vip-oct) ─────────────────────
// Seats the buyer and sends Claudette's welcome through the SAME per-payment
// sent flag the /vip page uses: whichever runs first sends, the other skips.
// A failed send frees the flag, alerts Joel once, and throws, so the handler
// answers 500 and Stripe retries (the poison-event guard stops it after 5).
const CMLC_INFLIGHT_WAIT_MS = Number(process.env.CMLC_WELCOME_INFLIGHT_WAIT_MS || 5000);
async function processCmlcChallenge(session) {
  const amountCents = session.amount_subtotal ?? session.amount_total;
  const name = session.customer_details?.name || '';
  const r = await seatAndWelcome(session, { via: 'webhook', waitMs: CMLC_INFLIGHT_WAIT_MS });

  if (r.reason === 'not-a-paid-vip-session') {
    // A delayed payment method still pending: nothing to send yet.
    console.warn('stripe-webhook: cmlc session not paid, no welcome', session.id, session.payment_status);
    return { action: 'skipped', reason: 'cmlc:not_paid', payment_status: session.payment_status };
  }
  if (r.reason === 'no-email') {
    await alertJoel({
      subject: `Challenge checkout had no customer email (${formatAmount(amountCents)})`,
      text: `A Dec 13 to 17 challenge checkout completed with no customer email, so Claudette's welcome could not go out.

Session ID: ${session.id}
Amount:     ${formatAmount(amountCents)}

Find the buyer's email in the Stripe dashboard and send them the Zoom details.`,
    });
    return { action: 'skipped', reason: 'cmlc:no_email' };
  }
  if (r.reason === 'send-failed') {
    let firstFailure = true;
    try {
      firstFailure = Boolean(await kv.set(`cmlc-vip-welcome:alerted:${session.id}`, new Date().toISOString(), { nx: true, ex: 60 * 60 * 24 * 7 }));
    } catch { /* KV down: alert anyway */ }
    if (firstFailure) {
      await alertJoel({
        subject: `Challenge welcome send FAILED for ${r.email} (${formatAmount(amountCents)})`,
        text: `A challenge buyer paid ${formatAmount(amountCents)} (${r.seat === 'ga' ? 'General Admission' : 'VIP'} seat), but Claudette's welcome did not send.

Customer:   ${name || '(no name)'} <${r.email}>
Session ID: ${session.id}
Error:      ${r.error}

Stripe retries this automatically. If the buyer still has no welcome in a few hours, send it with:

curl -X POST https://bpquiz.com/api/cmlc-vip-welcome -H "Content-Type: application/json" -d '{"session_id":"${session.id}"}'`,
      });
    }
    throw new Error(`cmlc welcome send failed for ${session.id}: ${r.error}`);
  }
  if (r.reason === 'in-flight') {
    // The /vip page still holds the send lease after the wait. Answer 500 so
    // Stripe retries: by then the page has sent it (already-sent), or its
    // lease was freed or expired (this webhook sends it).
    throw new Error(`cmlc welcome still in flight on the page for ${session.id}; Stripe will retry`);
  }

  // Sale bookkeeping for live sales, whether this call or the page sent it.
  if (session.livemode !== false) {
    const welcomed = r.emailed || r.reason === 'already-sent';
    await emitStripeEvent({
      kind: welcomed ? 'delivered' : 'failed',
      sessionId: session.id,
      amountCents,
      email: r.email,
      name,
      tier: `challenge-${r.seat}`,
      status: r.emailed ? 'cmlc_welcome_sent' : `cmlc_welcome_${String(r.reason || 'unknown').replace(/-/g, '_')}`,
    });
    try {
      await capturePurchase({
        email: r.email,
        amountCents,
        tier: `challenge-${r.seat}`,
        product: r.seat === 'ga' ? 'Change My Life Challenge: General Admission' : 'Change My Life Challenge: VIP Experience',
        source: 'checkout',
        sessionId: session.id,
        markSession: true,
        deviceDistinctId: session.metadata?.ph_distinct_id || null,
        abHomeVariant: session.metadata?.ab_home_variant || null,
        utm: utmFromSession(session),
      });
    } catch (err) {
      console.warn('stripe-webhook: cmlc capturePurchase failed (non-fatal)', err.message);
    }
  }
  return { action: 'cmlc-challenge', seat: r.seat, emailed: r.emailed, reason: r.reason || null };
}

// ─── Per-event workflow ───────────────────────────────────────────────
async function processCheckoutCompleted(event) {
  const stripe = getStripe();
  const session = event.data.object;

  // 2026-05-28 CROSS-FUNNEL GUARD. bpquiz shares one Stripe account with
  // braveworksengine + everydaynurse/RestoreHER. Their checkout sessions
  // also fire this webhook, so without a gate bpquiz emailed its BP Reset
  // Kit welcome to their buyers (and vice-versa — that's how a $17 bpquiz
  // buyer got the Engine email). Skip any session explicitly stamped as a
  // FOREIGN funnel. bpquiz's own purchases (payment links, Amazon Pay,
  // Checkout Sessions) carry no foreign marker, so they pass through.
  // 2026-06-09: added 'event-sales-page' — the 5/15 RestoreHER $497 GA ticket
  // passed the guard and fired a false unmapped-amount alert.
  // 2026-06-24: added 'chinhair' + a RestoreHER signal guard. Alicia Terry's
  // $97 RestoreHER virtual-recordings purchase (metadata {funnel:'chinhair',
  // tier:'recordings'} — NO brand key) slipped the funnel-only guard, hit
  // AMOUNT_TO_TIER[9700] → tier-2, and wrongly fired the BraveWorks BP Triangle
  // Challenge confirmation while she never got her recordings. Amount-only
  // routing collides once two brands share one Stripe account, so skip on ANY
  // RestoreHER marker, not just an enumerated funnel.
  // 2026-06-26: added 'braveworks-bp' — the clean-room BPQuiz rebuild
  // (braveworks-bp.vercel.app, future bpquiz.com) shares this Stripe account and
  // runs its OWN webhook for delivery. Its tier + $297 case-review + upgrade
  // sales stamp {funnel:'braveworks-bp'} and its amounts (2700/4700/9700/29700
  // plus 2000/5000/7000 upgrades) collide with bpquiz's ladder and diagnostic
  // tier, so bpquiz must skip them or it double-emails the buyer.
  // 2026-07-06: added 'svutu-tea' — the SVUTU Steady tea storefront (bpquiz.com/tea)
  // sells on this same account via payment links stamped {funnel:'svutu-tea'}.
  // Its price points can collide with AMOUNT_TO_TIER (esp. if tiers move to
  // $27/$47 = 2700/4700 → tier-1/tier-2), which would email a tea buyer the
  // BP Reset Kit. Tea fulfillment is manual/its own flow, never this webhook.
  // 2026-07-09: added 'coaching-deposit' — the $100 Sprint deposit payment link
  // ($100 = 10000, not in AMOUNT_TO_TIER). Without this it would fire a confusing
  // "unmapped amount" alert on every deposit. It has no automated fulfillment;
  // Joel handles onboarding + balance manually off the Stripe dashboard.
  // 2026-07-09: added 'samson' — the $67 Samson Formula link (6700, not in
  // AMOUNT_TO_TIER); skip cleanly, no automated fulfillment on this account.
  // 2026-07-10: added the SVUTU Satin hormone tea (restoreherhormones.com, Annie's
  // venture). Its payment links ($48 / $120) stamp {venture:'svutu', blend:'satin'}
  // with NO `funnel` key, so the funnel-set guard misses them; 4800/12000 are not in
  // AMOUNT_TO_TIER, so without this every Satin sale fires a noise "unmapped amount"
  // alert (and a future 4800/12000 mapping would mis-deliver a BP kit). Satin ships
  // manually off the Stripe dashboard — never this webhook. Guard on venture:'svutu'
  // so all current + future SVUTU blends skip cleanly.
  // 2026-08-13: 'challenge-oto' is the $67 Change My Life Challenge one-time
  // offer sold off a paid Shopify tea order (api/tea-oto-checkout.js). 6700 is
  // NOT in AMOUNT_TO_TIER, so without this entry it would fall through the tier
  // lookup and either drop silently or, worse, get fuzzy-matched to a kit the
  // buyer never ordered. Delivery for it is owned end to end by
  // api/tea-oto-confirm.js, so the correct behavior here is an explicit,
  // logged skip.
  const FOREIGN_FUNNELS = new Set(['braveworksengine', 'restoreherhormones-quiz', 'event-sales-page', 'chinhair', 'braveworks-bp', 'svutu-tea', 'coaching-deposit', 'samson', 'challenge-oto', 'life-beyond-the-cuff']); // life-beyond-the-cuff: bloodpressurerepair.com $297 course, 2026-10-25 (29700 would hit 'diagnostic')
  const md = session.metadata || {};
  const isRestoreHer =
    md.brand === 'restoreher' ||
    md.tier === 'recordings' ||
    /^restoreher/i.test(md.event || '') ||
    /restoreher|everydaynurse/i.test(md.source || '');
  // 2026-10-22: Life Change Activated $1,800 balance links. Owned by
  // triangle-webhook.js (plan cap + Joel notice); skip here so 180000 / 95000 /
  // 49500 never fire an unmapped-amount alert.
  const LCA_PAYMENT_LINKS = new Set(['plink_1UTVvFHseZnO3rRZrzLB4GOt', 'plink_1UTVvGHseZnO3rRZPOEBUzGI', 'plink_1UTVvHHseZnO3rRZyKkl9LQz',
    // 2026-10-23 Money in Your Message balance links, owned by triangle-webhook.js too
    'plink_1UTqhdHseZnO3rRZoAZGiPiq', 'plink_1UTqheHseZnO3rRZvXiyZq97', 'plink_1UTqhfHseZnO3rRZMEx81eAu']);
  if (LCA_PAYMENT_LINKS.has(session.payment_link)) {
    return { action: 'skipped', reason: 'foreign:life-change-activated' };
  }
  if (FOREIGN_FUNNELS.has(md.funnel) || md.venture === 'svutu' || isRestoreHer) {
    return { action: 'skipped', reason: `foreign:${md.funnel || md.venture || md.brand || md.tier || 'restoreher'}` };
  }

  // 2026-10-19: the $7 7-7-7 Challenge (funnel 'seven-challenge', 700). Owned
  // end to end by api/_seven-challenge.js and returns here, so it never reaches
  // ManyChat tagging, resolveTierSlug, AMOUNT_TO_TIER, the unmapped-amount
  // alert, or any kit / drip email. Its confirmation is gated by SEVEN_CONFIRM_LIVE.
  if (isSevenChallengeSession(session)) {
    return await processSevenChallenge(session, { getResend, from: FROM_CUSTOMER, replyTo: REPLY_TO_CUSTOMER, firstNameOf });
  }

  // 2026-12-04 (Joel): the Dec 13 to 17 challenge, every seat (funnel
  // 'cmlc-vip-oct': GA $97, VIP $97 family price, VIP $197). Before this, only
  // the /vip page sent Claudette's welcome, so a buyer who closed the page too
  // soon got nothing; the $197 VIP fell to the unmapped-amount alert ("They got
  // NO welcome email", which was false); and the $97 seats matched
  // AMOUNT_TO_TIER[9700] and ALSO got the old BP Triangle Challenge kit email
  // (4 buyers on Nov 30). processCmlcChallenge owns the funnel end to end and
  // returns before ManyChat, AMOUNT_TO_TIER, the unmapped-amount alert, and
  // every kit or drip email. Never add 19700 to AMOUNT_TO_TIER for this sale.
  if (isCmlcChallengeSession(session)) {
    return await processCmlcChallenge(session);
  }

  const customerEmail = session.customer_details?.email;
  const customerName = session.customer_details?.name;
  // 2026-05-10: route by amount_subtotal (pre-discount) so promotion-code
  // buyers still resolve to the right tier. amount_total is post-discount —
  // a SORRY30 buyer on $27 sends a discounted amount_total which maps to no
  // tier and the buyer pays but gets nothing. Subtotal stays at the canonical
  // pre-discount amount (2700 / 4700 / 9700 etc.) which IS in AMOUNT_TO_TIER.
  // Fall back to amount_total only if subtotal is missing.
  const amountCents = session.amount_subtotal ?? session.amount_total;

  if (!customerEmail) {
    console.error('stripe-webhook: no customer_details.email on session', session.id);
    await alertJoel({
      subject: `Stripe checkout had no customer email (${formatAmount(amountCents)})`,
      text: `A Stripe checkout.session.completed event arrived with no customer_details.email.

Session ID: ${session.id}
Amount:     ${formatAmount(amountCents)}

The customer paid but we can't email them. Look up the session in the Stripe dashboard, find their email, and resend the welcome via:

curl -X POST https://bpquiz.com/api/test-purchase-email \\
  -H "Content-Type: application/json" \\
  -d '{"tier":"<tier>","email":"<email>","name":"<name>"}'`,
    });
    return { action: 'skipped', reason: 'no_email' };
  }

  // DM Engine Revamp 2026-08-10: tag the buyer "Purchased" in ManyChat so the
  // 3-day auto-prune skips them and +20h nudges stand down. Best-effort,
  // dormant until MANYCHAT_API_KEY is set; must never affect delivery.
  try { await tagPurchasedByEmail(customerEmail); } catch { /* best effort */ }

  // Resolve tier_slug from the line items → product metadata.
  const tierSlug = await resolveTierSlug(stripe, session.id);
  if (!tierSlug) {
    // Not a Practice Launcher purchase. Fall through to the kit / VIP /
    // Premium tier handler in purchase-confirmation.js, keyed off
    // session.amount_total. This is the single delivery rail for all
    // non-launcher purchases — keeps us on one webhook + one secret.
    let kitTier = AMOUNT_TO_TIER[amountCents];
    // 2026-06-09 evening (v2 canon reconcile): removed the 'group-30' metadata
    // route. The $297 rung is now ONE product — the 'diagnostic' tier renamed
    // "30-Day Personalized Sprint" — so 29700/28000 → 'diagnostic' is the only
    // path. The afternoon group-30 fork (link dRm5kD, deactivated) is retired.
    if (!kitTier) {
      console.log('stripe-webhook: unrecognized amount, ignoring', session.id, 'amount', amountCents);
      // Loud alert — silent skip is what missed Dora's $97 VIP on 4/30 before
      // the VIP tier was wired into AMOUNT_TO_TIER. Joel must see this so
      // he can manually deliver + add the mapping.
      await alertJoel({
        subject: `Unmapped Stripe amount: ${formatAmount(amountCents)} from ${customerEmail}`,
        text: `A customer paid ${formatAmount(amountCents)} but the webhook does NOT have a tier mapping for that amount. They got NO welcome email.

Customer:   ${customerName || '(no name)'} <${customerEmail}>
Amount:     ${formatAmount(amountCents)} (${amountCents} cents)
Session ID: ${session.id}

To deliver manually, pick the right tier from api/purchase-confirmation.js and run:

curl -X POST https://bpquiz.com/api/test-purchase-email \\
  -H "Content-Type: application/json" \\
  -d '{"tier":"<tier>","email":"${customerEmail}","name":"${(customerName || '').replace(/"/g, '\\"')}"}'

To prevent recurrence: add ${amountCents} to AMOUNT_TO_TIER in api/purchase-confirmation.js, then push.`,
      });
      await emitStripeEvent({
        kind: 'unmapped',
        sessionId: session.id,
        amountCents,
        email: customerEmail,
        name: customerName,
        tier: null,
        status: 'no_delivery',
        errorMsg: 'amount_not_mapped',
      });
      return { action: 'skipped', reason: 'amount_not_mapped', amount: amountCents };
    }

    // 2026-07 DOUBLE-DELIVERY GUARD. An untagged $17 payment-link session whose
    // price id is in triangle's TIER_PRICE_IDS passes BOTH webhooks (this
    // amount-map's 1700 AND triangle's price-id match) — two kit emails + two
    // purchase events for one sale. Triangle wins: if the session's line items
    // carry a triangle tier price id, defer entirely and let triangle deliver.
    // GATED by the exported triangle tier-amount set so amounts that can never
    // be a triangle tier sale (29700, 199700, ...) skip the Stripe line-items
    // lookup (and the claim) entirely — no wasted network call per sale.
    if (TRIANGLE_TIER_AMOUNTS.has(amountCents)) {
      if (await isTriangleTierSession(session)) {
        console.log('stripe-webhook: session matches triangle TIER_PRICE_IDS, deferring to /api/triangle-webhook', session.id);
        return { action: 'skipped', reason: 'triangle_tier_deferred' };
      }

      // Shared cross-webhook claim (claim:sale:<id>, first one wins) for any
      // remaining amount-collision the price-id check above cannot see (e.g. a
      // transient line-items fetch failure inside the check). A retry of OUR OWN
      // event still passes (the claim records its owner).
      if (!(await claimSession(session.id, 'stripe-webhook'))) {
        console.warn('stripe-webhook: session already claimed by the triangle webhook, skipping kit flow', session.id);
        return { action: 'skipped', reason: 'claimed_by_other_webhook' };
      }
    }

    // Refine tier=1 (the catch-all starter tier) to a category-specific
    // variant based on the actual product name. This routes Cortisol
    // Healing Blueprint buyers to the cortisol email, Blood Sugar Cures
    // buyers to the blood-sugar email, etc. BP is the default fallback.
    if (kitTier === 1) {
      try {
        const items = await stripe.checkout.sessions.listLineItems(session.id, {
          limit: 5,
          expand: ['data.price.product'],
        });
        const names = (items.data || [])
          .map((i) => {
            const p = i.price?.product;
            return typeof p === 'object' ? (p.name || '') : '';
          })
          .join(' ')
          .toLowerCase();
        if (names.includes('cortisol')) kitTier = '1-cortisol';
        else if (names.includes('blood sugar') || names.includes('glucose') || names.includes('diabetes')) kitTier = '1-blood-sugar';
        // else: leave as tier=1 (BP default)
      } catch (err) {
        console.error('stripe-webhook: category-resolve failed (defaulting to BP)', err.message);
      }
    }

    // Per-session business key (mirrors triangle's bwbp:kitdone:). Several
    // seconds of post-email work (beehiiv tag, drip writes, audit emails,
    // posthog flush) run before the event-id key is written; a crash in that
    // window triggers a Stripe retry, and without this marker the retry would
    // re-send the customer's kit email. Skip the send when present; the
    // trailing work below still runs (it is idempotent: tags de-dupe via Set,
    // drip writes converge, posthog dedupes on the ph:purchase marker).
    const kitDoneKey = `legacy:kitdone:${session.id}`;
    let kitAlreadySent = false;
    try {
      kitAlreadySent = Boolean(await kv.get(kitDoneKey));
    } catch (err) {
      console.warn('stripe-webhook: kitdone read failed (continuing)', err.message);
    }

    if (kitAlreadySent) {
      console.log(`stripe-webhook: kit confirmation already sent for ${session.id}, skipping send (running trailing work only)`);
    } else {
      try {
        await sendPurchaseConfirmation({
          email: customerEmail,
          name: customerName,
          tier: kitTier,
        });
        console.log(`stripe-webhook: kit confirmation sent → ${customerEmail} [tier=${kitTier}, amount=${amountCents}]`);
      } catch (err) {
        console.error('stripe-webhook: kit confirmation failed', err.message);
        // Loud alert — customer paid but didn't get their kit. Joel must act.
        await alertJoel({
          subject: `Kit-email send FAILED for ${customerEmail} (${formatAmount(amountCents)})`,
          text: `The customer paid ${formatAmount(amountCents)} but the welcome email send to Resend failed.

Customer:   ${customerName || '(no name)'} <${customerEmail}>
Tier:       ${kitTier}
Product:    ${TIER_CONFIG[kitTier]?.product || '(no config)'}
Session:    ${session.id}
Error:      ${err.message}

Resend the welcome via:

curl -X POST https://bpquiz.com/api/test-purchase-email \\
  -H "Content-Type: application/json" \\
  -d '{"tier":"${kitTier}","email":"${customerEmail}","name":"${(customerName || '').replace(/"/g, '\\"')}"}'`,
        });
        await emitStripeEvent({
          kind: 'failed',
          sessionId: session.id,
          amountCents,
          email: customerEmail,
          name: customerName,
          tier: kitTier,
          status: 'send_error',
          errorMsg: err.message,
        });
        return { action: 'kit_confirmation_failed', tier: kitTier, error: err.message };
      }

      // Write the marker immediately AFTER the send succeeds and BEFORE the
      // trailing work, so a crash anywhere below never re-sends this email.
      try {
        await kv.set(kitDoneKey, { sentAt: new Date().toISOString(), tier: String(kitTier) }, { ex: 60 * 60 * 24 * 30 });
      } catch (err) {
        console.warn('stripe-webhook: kitdone write failed (retry may re-send once)', err.message);
      }
    }

    // Tag the buyer in beehiiv so post-purchase automations can fire
    // and existing entry-offer broadcasts can suppress them. Tags applied:
    //   - Purchased       (universal buyer marker)
    //   - tier-{n}-buyer  (segmentation for upsells)
    // Failure here is logged AND alerted (we now know from the 4/30-5/4
    // backfill that ~93% of buyers were missing this tag because failures
    // were silent — never again).
    // Switched from Mailchimp to beehiiv 2026-05-06.
    let mcTagged = false;
    try {
      await tagBuyerOnList({
        email: customerEmail,
        tier: kitTier,
        amountCents,
        utm: utmFromSession(session),
      });
      mcTagged = true;
    } catch (err) {
      console.error('stripe-webhook: beehiiv tag failed', err.message);
      await alertJoel({
        subject: `beehiiv tag-on-buy FAILED for ${customerEmail} (tier=${kitTier})`,
        text: `Welcome email DID send. But the beehiiv Purchased + tier-${kitTier}-buyer tag failed.

Customer:   ${customerName || '(no name)'} <${customerEmail}>
Tier:       ${kitTier}
Session:    ${session.id}
Error:      ${err.message}

Without the tag, this buyer will keep receiving entry-offer broadcasts and won't be enrolled in upsell automations. Tag manually in beehiiv > Subscribers.`,
      });
    }

    // 2026-05-14: enroll PAID buyers in the drip:* nurture system with
    // optedIn:true pre-set so they auto-flow past the Day-7 opt-in gate
    // into the extended sequence (Days 8+). If they're already enrolled
    // (e.g. via the quiz before they bought), upgrade the record with
    // isPaidCustomer flag + tier so future payer-specific content can
    // target them. Non-blocking on failure (kit email already sent).
    try {
      const dripEmail = String(customerEmail).trim().toLowerCase();
      const dripKey = `drip:${dripEmail}`;
      const existing = await kv.get(dripKey);
      const purchaseTags = ['bpquiz-purchaser', `tier-${kitTier}-buyer`];

      // 2026-05-18 (amended 2026-06-09): Diagnostic-tier buyers were stamped
      // `paused: true` to shield them from the LEGACY drip-cron — but that
      // cron is no longer scheduled, and the live _state-cron engine skips
      // paused records, so tier-3/tier-4 sequences NEVER sent a single email
      // (verified: the only $297 and $1,997 buyers both sat paused with zero
      // sends). State isolation is now handled by the state machine itself;
      // do not pause.
      const isDiagnostic = kitTier === 'diagnostic';
      const diagnosticFields = isDiagnostic ? {
        inDiagnosticSequence: true,      // legacy marker, kept for reporting
        diagnosticSequenceDay: 0,
        diagnosticEnrolledAt: new Date().toISOString(),
      } : {};

      // State-machine transition — 2026-05-17.
      // Purchase events are state-transition events. Map kitTier to the
      // new state, and reset stateEnteredAt to NOW only if the state
      // actually changed (so re-purchases at same tier don't restart
      // the sequence from Day 0).
      const newState = purchaseToState(kitTier);
      const stateChanging = newState && existing && existing.state !== newState;
      const stateFields = newState ? {
        state: newState,
        stateEnteredAt: (existing && existing.state === newState && existing.stateEnteredAt)
          ? existing.stateEnteredAt
          : new Date().toISOString(),
      } : {};

      if (existing) {
        // Upgrade the existing record: mark as paid + auto-opt-in past Day 7.
        await kv.set(dripKey, {
          ...existing,
          optedIn: true,                  // auto-opt past Day 7 gate (for non-diagnostic)
          isPaidCustomer: true,
          paidTier: String(kitTier),
          purchasedAt: existing.purchasedAt || new Date().toISOString(),
          tags: Array.from(new Set([...(existing.tags || []), ...purchaseTags])),
          ...stateFields,
          ...diagnosticFields,
        });
        console.log(`stripe-webhook: drip record upgraded to paid for ${dripEmail} (tier=${kitTier}, state=${newState || 'unchanged'}${stateChanging ? ' [transitioned]' : ''})${isDiagnostic ? ' [diagnostic-prospect]' : ''}`);
      } else {
        // Fresh enrollment — they bought without ever taking the quiz.
        await kv.set(dripKey, {
          email: dripEmail,
          firstName: firstNameOf(customerName) || '',
          cohort: isDiagnostic ? 'diagnostic-prospect' : 'paid-direct',
          enrolledAt: new Date().toISOString(),
          lastSentDay: 0,
          optedIn: true,
          isPaidCustomer: true,
          paidTier: String(kitTier),
          purchasedAt: new Date().toISOString(),
          source: isDiagnostic ? 'stripe-diagnostic-direct' : 'stripe-paid-direct',
          tags: purchaseTags,
          ...stateFields,
          ...diagnosticFields,
        });
        console.log(`stripe-webhook: NEW drip enrollment (${isDiagnostic ? 'diagnostic-prospect' : 'paid-direct'}) for ${dripEmail} (tier=${kitTier}, state=${newState || 'unset'})`);
      }
    } catch (err) {
      console.warn('stripe-webhook: paid-buyer drip enrollment failed (non-fatal)', err.message);
    }

    // Audit trail — every successful kit/VIP/Premium delivery hits the
    // stripe-events inbox. Ops dashboard greps this for completion stats
    // and Joel can spot gaps by date range without API calls.
    await emitStripeEvent({
      kind: 'delivered',
      sessionId: session.id,
      amountCents,
      email: customerEmail,
      name: customerName,
      tier: kitTier,
      status: mcTagged ? 'email_sent_tag_ok' : 'email_sent_tag_missing',
    });

    // PostHog revenue attribution — the canonical `purchase` event. Keyed
    // to the buyer's email so it joins the quiz funnel person. Covers every
    // Checkout-session path (homepage, quiz results, /shop, email links).
    await capturePurchase({
      email: customerEmail,
      amountCents,
      tier: kitTier,
      product: TIER_CONFIG[kitTier]?.product,
      source: 'checkout',
      sessionId: session.id,
      markSession: true,
      deviceDistinctId: session.metadata?.ph_distinct_id || null,
      abHomeVariant: session.metadata?.ab_home_variant || null,
      utm: utmFromSession(session),
    });

    return {
      action: 'kit_confirmation_sent',
      tier: kitTier,
      product: TIER_CONFIG[kitTier]?.product,
      customer_email: customerEmail,
      mc_tagged: mcTagged,
    };
  }

  // Derive a kebab-case client slug. Append a 4-char hash if the name was
  // empty or generic, to keep slugs unique across closes.
  const baseSlug = kebabCase(customerName);
  const needsHash = !customerName || baseSlug === 'client';
  const clientSlug = needsHash
    ? `${baseSlug}-${shortHash(session.id + customerEmail)}`
    : `${baseSlug}-${shortHash(session.id)}`;

  const firstName = firstNameOf(customerName);
  const tier = LAUNCHER_TIERS[tierSlug];
  const subject = tier.subjectLine.replace('{{first_name}}', firstName || 'friend');

  const resend = getResend();
  const { text: welcomeText, html: welcomeHtml } = renderWelcomeEmail({
    tierSlug,
    firstName,
  });

  // 1. Welcome email to the buyer
  try {
    await resend.emails.send({
      campaign: `launcher-welcome-${tierSlug}`,
      from: FROM_CUSTOMER,
      to: customerEmail.trim(),
      replyTo: REPLY_TO_CUSTOMER,
      subject,
      text: welcomeText,
      html: welcomeHtml,
    });
    console.log(`stripe-webhook: welcome email sent → ${customerEmail} [${tierSlug}]`);
  } catch (err) {
    console.error('stripe-webhook: welcome send failed', err.message);
  }

  // 2. Joel notification email
  try {
    const notify = renderJoelNotification({
      tierSlug,
      customerName,
      customerEmail,
      amountCents,
      sessionId: session.id,
      clientSlug,
    });
    await resend.emails.send({
      from: FROM_INTERNAL,
      to: JOEL_NOTIFY,
      subject: notify.subject,
      text: notify.text,
      html: notify.html,
    });
    console.log(`stripe-webhook: Joel notified [${tierSlug}] ${customerEmail}`);
  } catch (err) {
    console.error('stripe-webhook: Joel-notify send failed', err.message);
  }

  // 3. Activity-stream queue email (parsed by ops-heartbeat poller)
  try {
    const activityMsg = renderActivityEvent({
      tierSlug,
      customerName,
      customerEmail,
      amountCents,
      sessionId: session.id,
      clientSlug,
    });
    await resend.emails.send({
      from: FROM_INTERNAL,
      to: STRIPE_EVENTS_INBOX,
      subject: activityMsg.subject,
      text: activityMsg.text,
    });
  } catch (err) {
    console.error('stripe-webhook: activity-event send failed', err.message);
  }

  // PostHog revenue attribution for Practice Launcher closes ($2,997–$14,997).
  await capturePurchase({
    email: customerEmail,
    amountCents,
    tier: tierSlug,
    product: tier.name,
    source: 'launcher',
    sessionId: session.id,
    markSession: true,
    deviceDistinctId: session.metadata?.ph_distinct_id || null,
    utm: utmFromSession(session),
  });

  return {
    action: 'welcome_sent',
    tier: tierSlug,
    client_slug: clientSlug,
    customer_email: customerEmail,
  };
}

// ─── Handler ──────────────────────────────────────────────────────────
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const webhookSecret = process.env.STRIPE_LAUNCHER_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error('stripe-webhook: STRIPE_LAUNCHER_WEBHOOK_SECRET not configured');
    return res.status(500).json({ error: 'Webhook not configured' });
  }

  const sig = req.headers['stripe-signature'];
  if (!sig) return res.status(400).json({ error: 'Missing stripe-signature header' });

  const rawBody = await readRawBody(req);

  let event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch (err) {
    console.error('stripe-webhook: signature verification failed:', err.message);
    return res.status(401).json({ error: `Webhook Error: ${err.message}` });
  }

  // Filter — only act on completed (purchase) or expired (abandonment).
  // Acknowledge all other types with 200 so Stripe doesn't retry.
  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.expired') {
    return res.status(200).json({ ok: true, ignored: event.type });
  }

  // Idempotency check — Stripe may retry a webhook (network blips, our 5xx
  // response, dashboard "Resend" clicks). Stripe event IDs are unique per
  // delivery, so we record each handled ID with a 24-hour TTL in KV. Same ID
  // arriving twice → we return 200 immediately without resending the kit email.
  // This is what was burning sender reputation: jessalady@gmail.com and
  // dqualls1117@yahoo.com each got Day 1 emails twice within 3 minutes.
  //
  // 2026-07 rework: two-phase event key. At entry we take an atomic NX
  // "processing" claim (10 min TTL), which closes the window where two
  // CONCURRENT deliveries of the same event both pass a plain read and both
  // send the kit email. On success the claim is overwritten with the durable
  // done marker (24h TTL); on failure it is DELETED so Stripe's next retry
  // passes immediately. The internal flow markers (legacy:kitdone:,
  // cart-recovery-sent:, claim:sale:) keep those retries from double-sending.
  const kvKey = `stripe-evt:${event.id}`;
  try {
    const claimed = await kv.set(kvKey, { status: 'processing', at: Date.now() }, { nx: true, ex: 600 });
    if (!claimed) {
      const seen = await kv.get(kvKey);
      if (seen && seen.processedAt) {
        console.log(`stripe-webhook: duplicate event ${event.id} — already processed at ${seen.processedAt}, skipping`);
        return res.status(200).json({ ok: true, deduplicated: true, eventId: event.id, originalProcessedAt: seen.processedAt });
      }
      // A concurrent twin of this delivery is mid-flight (or just released
      // its claim). Ack this copy; if the in-flight one dies, its claim
      // expires and Stripe's retry passes.
      console.log(`stripe-webhook: event ${event.id} already in flight on a concurrent delivery, skipping`);
      return res.status(200).json({ ok: true, inFlight: true, eventId: event.id });
    }
  } catch (err) {
    // KV failure shouldn't block — log and continue. We'd rather risk a rare
    // duplicate send than fail the webhook entirely (which Stripe would retry).
    console.warn('stripe-webhook: KV idempotency claim failed (continuing):', err.message);
  }

  try {
    const result = event.type === 'checkout.session.expired'
      ? await processCheckoutExpired(event)
      : await processCheckoutCompleted(event);
    // Overwrite the processing claim with the done marker only now that
    // processing finished (deliberate skips included — they are handled
    // outcomes, not failures).
    try {
      await kv.set(kvKey, { processedAt: new Date().toISOString() }, { ex: 86400 });
    } catch (err) {
      console.warn('stripe-webhook: KV idempotency write failed (flow markers still dedupe retries):', err.message);
    }
    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    // Bounded-retry guard: a DETERMINISTIC failure (revoked API key, bad
    // config) would otherwise 500 every retry for ~3 days and can get this
    // endpoint auto-disabled by Stripe. After 5 failures the event is
    // quarantined (CRITICAL log + KV record, 7d TTL) and acked with 200 so
    // Stripe stops retrying it.
    let fails = 0;
    try {
      const failKey = `evt-fails:${event.id}`;
      fails = await kv.incr(failKey);
      if (fails === 1) await kv.expire(failKey, 60 * 60 * 24 * 3);
    } catch (kvErr) {
      console.warn('stripe-webhook: fail-counter KV error (treating as first failure):', kvErr.message);
    }

    // Release the processing claim either way, so the next attempt (Stripe
    // retry, or a manual dashboard Resend after a quarantine fix) passes
    // immediately instead of waiting out the claim TTL.
    try {
      await kv.del(kvKey);
    } catch (kvErr) {
      console.warn('stripe-webhook: claim release failed (claim expires in 10 min):', kvErr.message);
    }

    if (fails >= 5) {
      console.error(`stripe-webhook: CRITICAL poison event ${event.id} failed ${fails} times, quarantining and returning 200 to stop Stripe retries.`, err.stack || err.message);
      try {
        await kv.set(
          `quarantine:evt:${event.id}`,
          { eventId: event.id, type: event.type, error: err.message, failures: fails, quarantinedAt: new Date().toISOString() },
          { ex: 60 * 60 * 24 * 7 }
        );
      } catch (kvErr) {
        console.warn('stripe-webhook: quarantine write failed:', kvErr.message);
      }
      return res.status(200).json({ ok: false, quarantined: true, eventId: event.id, error: err.message });
    }

    // Deliberate skips and handled send-failures return 200 above; this
    // catches genuine unexpected failures. Return 500 so Stripe retries —
    // the done marker was NOT written, so the retry re-enters processing.
    console.error('stripe-webhook: processing FAILED, returning 500 so Stripe retries', err.stack || err.message);
    return res.status(500).json({ ok: false, error: err.message });
  }
}

// ─── Cart abandonment recovery ────────────────────────────────────────
// Fired on `checkout.session.expired`. Stripe expires unpaid sessions 24h
// after creation. If the user entered their email on Stripe Checkout but
// bailed before paying, we have customer_details.email — recover them.
//
// Safety:
//   - Skip if no email captured (they bailed before the email step)
//   - Skip if they later became a `drip:<email>` subscriber (means they
//     came back via the quiz or challenge path — already in nurture)
//   - Skip if recovery already sent in last 30 days (KV dedupe key
//     `cart-recovery-sent:<email>` with 30-day TTL — prevents re-sends
//     if someone bails repeatedly)
//   - Also enrolls them in `drip:*` KV so they get the educational drip
//     starting tomorrow morning even if they don't click back to buy
// 2026-07-26 — OWNERSHIP GUARD for cart recovery.
//
// This is a SHARED Stripe account: BraveWorks BP, RestoreHER, both SVUTU teas,
// chinhair, the Engine and ERQuiz all mint sessions on it. Without this, every
// abandoner across every brand would be emailed a BraveWorks "$17 BP kit"
// recovery from joel@bpquiz.com. In the 60 days before this shipped, 32 of 236
// email-bearing expired sessions were foreign (svutu-tea 12, satin 1,
// restoreher-replay 1, untagged 13).
//
// This is a POSITIVE ALLOWLIST, deliberately not the FOREIGN_FUNNELS denylist
// used on the completion path above. That set contains 'braveworks-bp' (foreign
// to THIS file's completion handler, because triangle-webhook.js owns it), and
// 196 of those same 236 sessions carry exactly that funnel. Reusing it here
// would skip 83% of the people we are trying to recover.
//
// Order of evidence: explicit brand/funnel metadata first, then the return
// domain, which resolved 99.8% of charges in the 2026-07-26 revenue analysis.
// 2026-08-02 — STEADY TEA IS OURS. The guard below rejects anything matching
// /svutu/, which was written to keep Annie's Satin tea out. It also caught
// Joel's Steady tea, whose sessions carry `funnel: svutu-tea`. Result: for as
// long as the tea has been on sale, EVERY tea abandoner was silently skipped
// while the $17 kit got automatic recovery. Found 2026-08-02 via Paula Nabors,
// whose declined $48 sat untouched for 17 days.
//
// The split is by storefront, not by the SVUTU name:
//   Steady  -> bpquiz.com/tea            -> ours, recover it
//   Satin   -> hormoneteas.com           -> Annie's, never email from joel@
function isSteadyTeaSession(session) {
  const md = session.metadata || {};
  const blob = `${md.brand || ''} ${md.funnel || ''} ${md.venture || ''} ${md.offer || ''} ${md.slug || ''}`.toLowerCase();
  if (/satin|hormoneteas|annie|restoreher|everydaynurse/.test(blob)) return false;
  const urls = `${session.success_url || ''} ${session.cancel_url || ''}`.toLowerCase();
  if (/hormoneteas|restoreherhormones|everydaynurse|chinhair/.test(urls)) return false;
  // Explicit tea tagging, or the tea SKU prices returning to our own domain.
  if (/svutu-tea|steady|tea-\d+/.test(blob)) return true;
  const dollars = Number(session.amount_total || 0) / 100;
  return [48, 96, 120, 240].includes(dollars) && /bpquiz\.com/.test(urls);
}

function isBraveWorksBpSession(session) {
  const md = session.metadata || {};
  const blob = `${md.brand || ''} ${md.funnel || ''} ${md.venture || ''} ${md.offer || ''} ${md.slug || ''}`.toLowerCase();

  // Our own tea is checked BEFORE the foreign-venture sweep, because its
  // metadata says "svutu" and would otherwise be thrown out with Satin.
  if (isSteadyTeaSession(session)) return true;

  // Anything positively identifying another venture is out, no matter what else
  // the session says.
  if (/restoreher|everydaynurse|annie|satin|chinhair|svutu|engine|erquiz|samson/.test(blob)) {
    return false;
  }
  if (/braveworks-bp|bpquiz|blood-pressure|blood-sugar|cortisol|triangle|bp-reset|challenge/.test(blob)) {
    return true;
  }
  // Untagged legacy sessions: fall back to where Stripe was told to return the
  // buyer. bpquiz.com / bpcures.com are ours; anything else is not.
  const urls = `${session.success_url || ''} ${session.cancel_url || ''}`.toLowerCase();
  if (/restoreherhormones|everydaynurse|chinhair|hormoneteas|erquiz/.test(urls)) return false;
  return /bpquiz\.com|bpcures\.com/.test(urls);
}

// Recovery copy has to match what they actually walked away from. A $1,997
// /allin abandoner being told "your $17 kit is still here" reads as a mistake
// and burns the lead. Amounts are the session's own total, in cents.
// 2026-08-02 — a declined card and an abandoned cart are NOT the same event and
// must not get the same email. Telling someone "your card was declined" when
// they simply closed the tab is a false statement about their bank; telling a
// declined buyer "your order is still sitting there" hides the actual reason
// nothing arrived. `cardWasAttempted` decides which, and it is derived from
// whether the session's PaymentIntent produced a real failed charge.
function recoveryOfferFor(session, cardWasAttempted = false) {
  const cents = Number(session.amount_total || 0);

  if (isSteadyTeaSession(session)) {
    if (cardWasAttempted) {
      return {
        band: 'tea-declined',
        subject: 'Your tea order did not go through',
        lead: 'I was going back through our orders and saw yours never completed. Your card was declined by your bank, so the order stopped there. Nothing was charged, and nothing shipped.',
        cta: 'https://bpquiz.com/tea',
        ctaLabel: 'Order the Steady Tea',
        body: 'That happens more than people realize, and it is almost never anything to do with you. Banks flag a first-time charge from a small company they do not recognize, especially online. A quick call to them, or just running it again, usually clears it. It comes with a 60 day guarantee either way. And if you have changed your mind, that is completely fine too, I just did not want you thinking it was on its way when it was not.',
      };
    }
    return {
      band: 'tea-abandoned',
      subject: 'Your tea is still in the cart',
      lead: 'You started an order for the Steady tea on bpquiz.com and did not finish. Nothing was charged.',
      cta: 'https://bpquiz.com/tea',
      ctaLabel: 'Finish your order',
      body: 'No worries, life gets in the way. It is the blend I put together for the sodium corner, and it comes with a 60 day guarantee: drink it, give it an honest run, and if it does nothing for you, tell me and I will refund you. If a question stopped you, hit reply and ask me. I read every one of these myself.',
    };
  }

  if (cents >= 29700) {
    return {
      band: 'high',
      subject: 'You were looking at working with me directly',
      lead: 'You started checking out for one of the programs where I build the plan with you, and did not finish.',
      cta: 'https://bpquiz.com/coaching',
      ctaLabel: 'Pick that back up',
      body: 'No pressure at all. These are the ones people think hardest about, and they should. If something specific stopped you, a question about whether it fits your situation or what it actually involves, hit reply and ask me. I answer these myself.',
    };
  }
  if (cents >= 4000) {
    return {
      band: 'mid',
      subject: 'Your order is still sitting there',
      lead: 'You started a checkout on bpquiz.com and did not finish.',
      cta: 'https://bpquiz.com/',
      ctaLabel: 'Finish where you left off',
      body: 'No worries, life gets in the way. It is all still there whenever you are ready. If a question stopped you, hit reply and ask me. I read every one of these.',
    };
  }
  return {
    band: 'kit',
    subject: 'Your BP Reset Kit is still here',
    lead: 'You started a checkout for the BP Reset Kit but did not finish.',
    cta: 'https://bpquiz.com/',
    ctaLabel: 'Get the kit',
    body: 'No worries, life gets in the way. It is a $17 protocol I built for adults whose blood pressure has been creeping up despite doing everything they were told. Twenty years of ICU nursing condensed into a step by step reset across all three pressures: stress, sugar and sodium. If a question stopped you, hit reply. I read every email myself.',
  };
}

async function processCheckoutExpired(event) {
  // 2026-09-21 (Joel): every sequence paused for the rebuild. Unset to resume.
  if ((process.env.CART_RECOVERY_PAUSED || '').trim() === '1') return { recovered: false, reason: 'paused_for_rebuild' };
  const session = event.data?.object || {};
  const email = (session.customer_details?.email || '').trim().toLowerCase();

  if (!email || !email.includes('@')) {
    return { recovered: false, reason: 'no_email_captured' };
  }

  // 2026-10-19: no cart-recovery email for the $7 7-7-7 Challenge. Its
  // metadata says "challenge", which isBraveWorksBpSession would read as BP.
  if (isSevenChallengeSession(session)) return { recovered: false, reason: 'seven_challenge_no_recovery' };

  // Never email another venture's abandoner from joel@bpquiz.com.
  if (!isBraveWorksBpSession(session)) {
    console.log(`stripe-webhook: cart-recovery SKIPPED, not a BraveWorks BP session (${session.id})`);
    return { recovered: false, reason: 'foreign_funnel' };
  }

  // Did they actually put a card in, or just walk away? Stripe expires BOTH
  // cases into the same webhook, so we ask the PaymentIntent. A failed charge
  // means the issuer refused them; no charge means they never got that far.
  // Best-effort: if the lookup fails we fall back to the gentler abandoned copy,
  // which is never wrong in a way that accuses someone's bank.
  let cardWasAttempted = false;
  try {
    if (session.payment_intent) {
      const pi = await getStripe().paymentIntents.retrieve(
        typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent.id
      );
      if (pi?.latest_charge) {
        const ch = await getStripe().charges.retrieve(
          typeof pi.latest_charge === 'string' ? pi.latest_charge : pi.latest_charge.id
        );
        // Stripe's own risk block is NOT a bank decline. Never coach someone
        // past a fraud control we applied; drop the recovery entirely.
        if (ch?.outcome?.type === 'blocked') {
          console.log(`stripe-webhook: cart-recovery SKIPPED — Stripe blocked ${session.id} as too risky`);
          return { recovered: false, reason: 'stripe_risk_blocked' };
        }
        cardWasAttempted = ch?.status === 'failed';
      }
    }
  } catch (err) {
    console.warn('stripe-webhook: card-attempt lookup failed (defaulting to abandoned copy)', err.message);
  }

  const offer = recoveryOfferFor(session, cardWasAttempted);

  // 2026-05-25 — guard against the "paid customer gets abandoned-cart email"
  // bug. Stripe fires checkout.session.expired on any unpaid session, even
  // when the buyer SUCCEEDED on a DIFFERENT session (e.g. they tried twice:
  // first attempt's card was declined → that session expires 24h later →
  // recovery email fires AT a paying customer). Real case: Vernetha,
  // 2026-05-22, paid Kit on the 21st but got "you got distracted" anyway.
  //
  // Two-layer check:
  //   1. KV `drip:<email>` with isPaidCustomer:true (fast, covers ~99%)
  //   2. Stripe search for any succeeded charge on the email (source of
  //      truth, catches edge cases where KV hasn't synced yet)
  // If either says paid → skip entirely. Do NOT enroll in cart-abandoned
  // cohort, do NOT send recovery email.
  // 2026-08-02 — this guard is now PRODUCT-AWARE. "Already a paid customer"
  // is the right skip for the kit funnel (don't tell a buyer their kit is
  // waiting), but it is the WRONG skip for the tea: an existing $17 buyer who
  // abandons a $48 tea order is our single warmest possible lead, and the old
  // any-charge test silently dropped them. Real cases found 2026-08-02:
  // stellapreowei38@ and maxinej489@, both kit buyers, both abandoned tea,
  // neither ever contacted. For tea we only skip if they bought THE TEA.
  const isTea = isSteadyTeaSession(session);
  const TEA_DOLLARS = [48, 96, 120, 240];

  if (!isTea) {
    try {
      const drip = await kv.get(`drip:${email}`);
      if (drip?.isPaidCustomer) {
        console.log(`stripe-webhook: cart-recovery SKIPPED — ${email} is already a paid customer (KV)`);
        return { recovered: false, reason: 'already_paid_kv' };
      }
    } catch (err) {
      console.warn('stripe-webhook: cart-recovery KV paid-check failed (continuing to Stripe fallback)', err.message);
    }
  }

  // Stripe fallback — search customers by email and check for a relevant
  // successful charge. Catches cases where the buyer paid through a
  // different funnel before KV had a chance to sync.
  try {
    const stripeClient = getStripe();
    const customers = await stripeClient.customers.search({
      query: `email:"${email}"`,
      limit: 5,
    });
    for (const c of customers.data) {
      const charges = await stripeClient.charges.list({ customer: c.id, limit: 20 });
      const succeeded = charges.data.find((ch) => {
        if (ch.status !== 'succeeded') return false;
        // Tea abandoners are only "already paid" if they paid a TEA amount.
        return isTea ? TEA_DOLLARS.includes(ch.amount / 100) : true;
      });
      if (succeeded) {
        console.log(`stripe-webhook: cart-recovery SKIPPED — ${email} has succeeded charge ${succeeded.id} on customer ${c.id}`);
        return { recovered: false, reason: 'already_paid_stripe' };
      }
    }
  } catch (err) {
    console.warn('stripe-webhook: cart-recovery Stripe paid-check failed (continuing — recovery may send)', err.message);
  }

  // Dedupe per-email so a chronic bailer doesn't get spammed.
  // 2026-08-02 — scoped per product line. The key used to be global, so a
  // kit recovery inside the last 30 days would silently swallow a tea
  // recovery for the same person, which is a different product and a
  // legitimately different message.
  try {
    const recoveryKey = isTea ? `cart-recovery-sent:tea:${email}` : `cart-recovery-sent:${email}`;
    const alreadySent = await kv.get(recoveryKey);
    if (alreadySent) {
      console.log(`stripe-webhook: cart-recovery already sent to ${email} at ${alreadySent.sentAt}, skipping`);
      return { recovered: false, reason: 'already_recovered' };
    }
    // Mark immediately to prevent races
    await kv.set(recoveryKey, { sentAt: new Date().toISOString() }, { ex: 30 * 86400 });
  } catch (err) {
    console.warn('stripe-webhook: cart-recovery dedupe check failed (continuing)', err.message);
  }

  // Enroll into the CURRENT nurture machine.
  //
  // 2026-07-26 fix: this used to write `drip:<email>`, the LEGACY store. That
  // store still drives drip-cron's retired 30-day Pressure Triangle arc, so
  // every recovered abandoner was being queued into a dead sequence with
  // lastSentDay:0. The live machine is `bwbp:drip:*` (triangle-lead-cron).
  //
  // Enrich only, exactly like _masterclass-enroll.js: never reset an existing
  // record's state, never demote a buyer, never restart their timer. Someone
  // who abandoned a cart may well already be mid-sequence.
  try {
    const dripKey = `bwbp:drip:${email}`;
    const existing = await kv.get(dripKey);
    if (!existing) {
      await kv.set(dripKey, {
        email,
        firstName: '',
        state: 'lead',
        stateEnteredAt: new Date().toISOString(),
        enrolledAt: new Date().toISOString(),
        optedIn: true,
        source: 'cart-abandoned',
        tags: ['cart-abandoned', 'bpquiz-checkout', `band-${offer.band}`],
      });
    } else {
      // Already known. Add the tag for segmentation, touch nothing else.
      const tags = Array.isArray(existing.tags) ? existing.tags : [];
      if (!tags.includes('cart-abandoned')) {
        await kv.set(dripKey, { ...existing, tags: [...tags, 'cart-abandoned'] });
      }
    }
  } catch (err) {
    console.warn('stripe-webhook: cart-abandoned drip enrollment failed', err.message);
  }

  // Send recovery email — warm, no shame, single CTA
  try {
    const html = renderCartRecoveryEmail(offer);
    const text = `Hey,

${offer.lead}

${offer.ctaLabel}:
${offer.cta}

${offer.body}

Joel Polley, RN
BraveWorks
`;
    await getResend().emails.send({
      campaign: `cart-recovery-${offer.subject}`,
      from: FROM_CUSTOMER,
      to: email,
      replyTo: REPLY_TO_CUSTOMER,
      subject: offer.subject,
      html,
      text,
    });
  } catch (err) {
    console.error('stripe-webhook: cart-recovery send failed', err.message);
    return { recovered: false, reason: 'send_failed', error: err.message };
  }

  // Tag Joel so it shows up in his stripe-events inbox for visibility
  try {
    await getResend().emails.send({
      from: FROM_INTERNAL,
      to: STRIPE_EVENTS_INBOX,
      subject: `[stripe-event] cart-expired (recovery sent) — ${email}`,
      text: `Checkout session expired without payment.
Email: ${email}
Recovery email + drip enrollment fired. Band: ${offer.band}. Amount: ${((session.amount_total||0)/100).toFixed(2)}
Session: ${session.id}
Created: ${new Date(session.created * 1000).toISOString()}
`,
    });
  } catch (err) {
    console.warn('stripe-webhook: cart-recovery audit log failed', err.message);
  }

  return { recovered: true, email };
}

// Takes the banded offer from recoveryOfferFor() so the HTML says the same
// thing as the plain-text part. It used to hardcode the $17 kit, which meant a
// $1,997 abandoner was told their kit was waiting.
function renderCartRecoveryEmail(offer) {
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#FBF8F1;font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif;color:#2C2A26;line-height:1.6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF8F1;">
    <tr><td align="center" style="padding:24px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFDF7;border-radius:12px;border:1px solid #E6DECE;">
        <tr><td style="padding:32px 28px 8px;">
          <div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#B85A36;font-weight:600;margin-bottom:6px;">
            Joel Polley, RN
          </div>
          <p style="font-size:17px;margin:18px 0 14px;">Hey,</p>
          <p style="font-size:15px;margin:0 0 14px;">
            ${offer.lead}
          </p>
          <p style="margin:0 0 24px;text-align:center;">
            <a href="${offer.cta}" style="display:inline-block;padding:14px 28px;background:#3F5A3C;color:#FBF8F1;text-decoration:none;border-radius:8px;font-size:16px;font-weight:600;">
              ${offer.ctaLabel} →
            </a>
          </p>
          <p style="font-size:15px;margin:0 0 14px;">
            ${offer.body}
          </p>
          <p style="font-size:15px;margin:0 0 4px;font-weight:600;">Joel Polley, RN</p>
          <p style="font-size:13px;margin:0 0 24px;color:#5B564C;font-style:italic;">BraveWorks</p>
        </td></tr>
      </table>
      <p style="font-size:11px;color:#9C9485;margin:14px 0 0;">
        Joel Polley, RN · braveworksrn@gmail.com · bpquiz.com
      </p>
    </td></tr>
  </table>
</body></html>`;
}
