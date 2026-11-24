// api/stripe-webhook.js — Stripe checkout.session.completed handler.
//
// Cloned (trimmed to v1) from bpquiz-site/api/stripe-webhook.js. On a
// completed purchase it:
//   1. Verifies the Stripe signature (STRIPE_WEBHOOK_SECRET).
//   2. Dedupes by event id in KV (Stripe retries — never double-process).
//   3. Maps amount_subtotal → tier via AMOUNT_TO_TIER (saved-card / one-click
//      upsell amounts included so the $47 bump also resolves).
//   4. Transitions the bwbp:drip:<email> state machine (lead → buyer) so the
//      BUYER email sequence takes over. State transitions happen HERE on
//      purchase only, never on a timer (mirrors the bpquiz state machine).
//   5. Hands off to the buyer delivery email (Phase 2 agent #4).
//
// Webhook URL registered in Stripe: <site>/api/triangle-webhook (we_1TojYK)
// Event to subscribe: checkout.session.completed
//
// Required env: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, KV_REST_API_URL.
// Failure semantics (2026-07 rework): deliberate skips (foreign funnel,
// unmapped amount, ignored event types) return 200; a genuine processing
// failure returns 500 so Stripe RETRIES (~3 days, backoff). The event-id
// idempotency key is written only after success, and every side-effect flow
// carries a per-session business dedupe key so retries never double-send.

import Stripe from 'stripe';
import { kv } from '@vercel/kv';
import { Resend } from './_resend.js';
import {
  FROM, REPLY_TO, SITE_URL, SKOOL_TRIAL_URL, PALETTE,
  p, h2, callout, ctaButton, downloadRow, complianceFooterHtml, complianceFooterText, emailShell, buildEmail,
} from './_triangle-email.js';
import { modulesForTier, bundleNameForTier, bundleLabelForTier } from './_kit-manifest.js';
import { signUnsubToken } from './triangle-unsubscribe.js';
import { capturePurchase } from './_triangle-posthog.js';
import { markPurchase } from './_dupe-guard.js';
import { pouchGramsOf, withPouchSize } from './_pouch-size.js';
import { AFFILIATES, commissionCents } from './_affiliates.js';
import { ZOOM_MAIN, assertLiveRoom } from '../scripts/_zoom-rooms.mjs';
// 2026-11-11: Claudette's buyer onboarding (deliverables, agreement + sign
// link, plus one, follow-ups). Called once per purchase after Joel's welcome.
import { enrollBuyer } from './_buyer-onboarding.js';

assertLiveRoom(ZOOM_MAIN);
// PARKED 2026-10-05 (Joel): the Q&A Clarity Call is REMOVED from the welcome
// email. It promised a Sunday that had already passed, so buyers were told to
// join a call that did not exist. The labels below are intentionally unused —
// kept so restoring the call means putting the email block back, not rebuilding
// this date logic. Set the real day and time here before you restore it.
// All-In kickoff: the weekly Q&A Clarity Call, every Sunday 7pm ET, same room
// as ZOOM_MAIN. The date label is the NEXT Sunday from send-time so a buyer
// who joins mid-week always sees the correct upcoming date instead of a
// hardcoded one going stale. Reads the ET weekday directly from Intl instead
// of round-tripping through `new Date(toLocaleString(...))`, which reparses
// the formatted string in the SERVER's local timezone and silently drifts a
// day whenever the server isn't already US-Eastern.
function nextSundayLabel() {
  const now = new Date();
  const etWeekday = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(now);
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const todayIdx = WEEKDAYS.indexOf(etWeekday);
  const daysUntilSunday = (7 - todayIdx) % 7 || 7;
  const target = new Date(now.getTime() + daysUntilSunday * 86400000);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric' }).format(target);
}
const ALLIN_KICKOFF_DATE_LABEL = nextSundayLabel();
const ALLIN_KICKOFF_TIME_LABEL = '7:00pm ET';

// ─── AMOUNT_TO_TIER (3-tier ladder) ───────────────────────────────────
// cents → tier key. The ladder is cumulative good-better-best. Amount-routing
// stays the single source of truth (matches bpquiz; promotion codes resolve via
// amount_subtotal, not amount_total).
//   $27 Your Corner Reset        2700 → 'corner'   (the #1 corner set)
//   $47 Your Top 2 Corners       4700 → 'top2'     (the two loudest corner sets + Skool trial)
//   $97 The Complete Triangle    9700 → 'complete' (all three sets + Freedom Finale + Skool trial)
// Note: each price link is a STANDALONE purchase (the comparison box sends the
// buyer straight to one Stripe link), so there are no combined-bump totals to
// map here. If a discounted price is ever introduced, add its amount here.
export const AMOUNT_TO_TIER = {
  1700: 'corner',   // $17 launch sale (price_1ToBlW…). The 1700↔RestoreHER $17-kit collision is handled by DISABLING RestoreHER's Stripe webhook (we_1TZDAW…), not by price-dodging.
  1699: 'corner',   // $16.99 launch sale (price_1To1kJ…) — legacy, kept for any in-flight session
  2700: 'corner',
  // 2026-07 ladder change (Joel): the COMPLETE kit now sells at $47 (was $97);
  // top2 is RETIRED from sale. 4700 therefore maps to 'complete'. A stray buy on
  // the old top2 $47 link also lands here and is delivered the complete kit
  // (strictly more than they ordered, never less). 9700 stays as the legacy $97
  // complete for any in-flight session. NOTE the $97 1:1 call is ALSO 9700 but is
  // recognized by its OWN price id BEFORE this map (see CALL_97 below).
  4700: 'complete',
  9700: 'complete',
};

// ─── $297 case-review disambiguation (NOT by amount) ──────────────────
// "Joel's Eyes On Your Case" is a braveworks-owned $297 product (29700 cents).
// We MUST recognize it by its SPECIFIC price id / product / funnel marker, never
// by the raw amount 29700, because bpquiz shares this one Stripe account and its
// webhook maps 29700 -> its 'diagnostic' tier. Routing the $297 by amount would
// risk the buyer being cross-enrolled in bpquiz's diagnostic flow. Matching on
// the price id keeps braveworks' $297 distinct from any amount bucket bpquiz owns.
//
// price + product ids are the live Stripe assets (see project_braveworks_bp_rebuild
// memory). The funnel/kind metadata marker is also stamped on the payment link's
// sessions as a secondary signal. Env can override the price id if it is ever
// rotated, without a code change.
export const CASE_REVIEW_PRICE_ID = process.env.CASE_REVIEW_PRICE_ID || 'price_1TmZsIHseZnO3rRZmIhg9S7i';
export const CASE_REVIEW_PRODUCT_ID = process.env.CASE_REVIEW_PRODUCT_ID || 'prod_Um8829DP1hSr5A';

// ─── $97 1:1 call with Joel (2026-07 ladder, the upsell from the $47 kit) ───
// Recognized by its SPECIFIC price/product id or metadata kind:'call-97', NEVER
// by amount: 9700 collides with the legacy $97 complete kit in AMOUNT_TO_TIER.
// Fulfillment = a confirmation email with the Calendly booking link (the payment
// link also redirects to /call-booked which embeds the same calendar). Per Joel,
// NO Joel-alert email for these (Calendly notifies him when the buyer books).
export const CALL_97_PRICE_ID = process.env.CALL_97_PRICE_ID || 'price_1TpqZIHseZnO3rRZzYrYOfLf';
export const CALL_97_PRODUCT_ID = process.env.CALL_97_PRODUCT_ID || 'prod_UpVar8dVNe2aV5';
const CALL_BOOKING_URL =
  process.env.CALL_BOOKING_URL || process.env.VITE_CALENDLY_DIAGNOSTIC_URL || '';

// ─── SVUTU Steady tea (bpquiz.com/tea) ────────────────────────────────
// Physical product on the same Stripe account. Every tea payment link stamps
// metadata funnel:'svutu-tea'; the price ids below are the authoritative match
// (the $17 sampler is 1700 cents, which COLLIDES with the kit's corner tier, so
// tea MUST be recognized before any amount routing). A tea purchase is:
//   1. recorded in KV (tea:sales:<Chicago-date>) for the nightly shipping
//      digest cron (api/tea-daily-cron.js), and
//   2. tagged in Resend (the "Tea Buyers (SVUTU Steady)" audience).
// No per-sale Joel notification (his rule: only $297 alerts); the daily digest
// to braveworksrn@gmail.com + annie@everydaynurse.com is the fulfillment feed.
const TEA_AUDIENCE_ID = process.env.TEA_AUDIENCE_ID || 'e70381dc-129d-45a4-9eff-e51e90e8da2b';
export const TEA_PRICE_IDS = new Set([
  'price_1TqGiWHseZnO3rRZ9XnHorV0', // Ritual 3-pouch $120 (legacy link)
  'price_1TqGiZHseZnO3rRZSDRdhYPl', // Monthly sub $42/mo
  'price_1TqGiaHseZnO3rRZhSCeTi1H', // 1-Month pouch $48
  'price_1TqJJwHseZnO3rRZy09UUxGY', // 1-Week sampler $17
]);

// ─── SVUTU Satin hormone tea (Annie's venture — storefront at hormoneteas.com) ──
// 2026-07-10: Satin sells on this SAME Stripe account (product prod_UpwJYlcBgy19Ct).
// Its payment links stamp metadata {venture:'svutu', blend:'satin'}; the price ids
// below are the authoritative backstop. Satin orders are recorded into the SAME
// nightly shipping digest as Steady (the tea:order:<id> ledger) but stamped
// blend:'satin' so the two are clearly separated in the email. Satin gets NO Steady
// confirmation email and is NOT added to the Steady "Tea Buyers" audience (wrong
// blend/branding) — its buyers get Stripe's own receipt for now.
export const SATIN_PRICE_IDS = new Set([
  'price_1TqGR9HseZnO3rRZJ9ynNFKx', // 90-Day Ritual 3-pouch $120
  'price_1TqGRCHseZnO3rRZBsF7Mvyu', // 1-Month pouch $48
  'price_1TqGREHseZnO3rRZUQf1WJ8W', // Sampler $24 (link exists, unused on page)
  'price_1TqGRBHseZnO3rRZwmS9ar6n', // Monthly sub $42/mo (link exists, unused on page)
]);

// ─── Samson Formula ($67, physical, resold on this account) ───────────
// A physical supplement Joel resells at $67 (creator ships it). No storefront,
// no drip, no buyer email from us: the only automation is a notification to
// Joel with the buyer + delivery address so he can forward the order to the
// creator for fulfillment. Recognized by metadata funnel:'samson' (stamped on
// the payment link) or the price id below. 2026-07-09.
export const SAMSON_PRICE_IDS = new Set([
  'price_1TrS5wHseZnO3rRZAyU6MVtL', // Samson Formula 30-Day Supply $67
]);

// Chicago calendar date (YYYY-MM-DD) — the digest cron and the webhook must
// bucket sales by the SAME day boundary Joel lives in, not UTC.
export function chicagoDateKey(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(d);
}
// 3-pay plan: a recurring monthly price (subscription mode) that the webhook caps
// at 3 cycles via cancel_at. The price id is an env seam (set after Joel creates
// the recurring price in Stripe); the metadata marker offer:'case-review' +
// plan:'3pay' is the primary recognition signal, so the env is a backstop only.
const CASE_REVIEW_3PAY_PRICE_ID = process.env.STRIPE_CASE_REVIEW_3PAY_PRICE_ID || '';
// Cap = 3 monthly charges (day 0, ~day 30, ~day 60). cancel_at at now + 65 days
// ends the subscription after the 3rd charge and before a 4th can bill.
const CASE_REVIEW_3PAY_CANCEL_SECONDS = 65 * 24 * 60 * 60;
// Monthly capacity counter (read by api/case-review-slots.js). One key per
// calendar month (UTC), incremented on every fulfilled case-review purchase.
function caseReviewCountKey() {
  return `bwbp:casereview:count:${new Date().toISOString().slice(0, 7)}`;
}

// ─── Difference-priced /welcome UPGRADE disambiguation (NOT by amount) ──
// The /welcome page upsell unlocks a higher tier for the GAP in price:
//   corner -> top2     = 2000 ($20)  price_1TmhuvHseZnO3rRZ6jXBe6II  -> 'top2'
//   corner -> complete = 7000 ($70)  price_1TmhuwHseZnO3rRZbrSRoKfh  -> 'complete'
//   top2   -> complete = 5000 ($50)  price_1TmhuxHseZnO3rRZ3T43Sz77  -> 'complete'
// These MUST be recognized by their SPECIFIC price id / metadata, NEVER by the
// raw amount: corner->top2 is 2000, which collides with the legacy $20 one-click
// OTO amount (charge-upsell.js). The legacy OTO is a bare off_session
// PaymentIntent (no checkout.session.completed event, and 2000 is not even in
// AMOUNT_TO_TIER), so it never reaches this handler. But the upgrade IS a
// checkout.session.completed from a payment link, so we resolve its TARGET tier
// from the price id (authoritative) or the session/price metadata target_tier
// (cheap signal stamped on the payment link), and early-return BEFORE the
// AMOUNT_TO_TIER lookup (same pattern the $297 case-review uses). Env can
// override each price id if Stripe ever rotates them, without a code change.
export const UPGRADE_PRICE_TO_TIER = {
  [process.env.UPGRADE_CORNER_TO_TOP2_PRICE_ID || 'price_1TmhuvHseZnO3rRZ6jXBe6II']: 'top2',
  [process.env.UPGRADE_CORNER_TO_COMPLETE_PRICE_ID || 'price_1TmhuwHseZnO3rRZbrSRoKfh']: 'complete',
  [process.env.UPGRADE_TOP2_TO_COMPLETE_PRICE_ID || 'price_1TmhuxHseZnO3rRZ3T43Sz77']: 'complete',
  // 2026-07 ladder: the LIVE upgrade is the corner -> complete OTO for $27
  // (Joel: better psychological number than $30). The $30 price below it and the
  // three legacy prices above stay ONLY for in-flight session recognition.
  [process.env.UPGRADE_CORNER_TO_COMPLETE_30_PRICE_ID || 'price_1TpqZHHseZnO3rRZYIRok6fG']: 'complete',
  [process.env.UPGRADE_CORNER_TO_COMPLETE_OTO_PRICE_ID || 'price_1TpqyjHseZnO3rRZk05rso0U']: 'complete',
};
const UPGRADE_TARGET_TIERS = new Set(['top2', 'complete']);

// State the buyer's drip record moves to on purchase. v1: any paid tier →
// 'buyer' (the buyer delivery/onboarding sequence). Kept as a function so
// Phase 2 can split entry-buyer vs triangle-buyer states if needed.
function purchaseToState(/* tier */) {
  return 'buyer';
}

let _stripe = null;
function getStripe() {
  if (!_stripe) {
    if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set');
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return _stripe;
}

function firstNameOf(fullName) {
  return (fullName || '').trim().split(/\s+/)[0] || '';
}

let _resend = null;
function getResend() {
  if (!_resend) {
    if (!process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
    _resend = new Resend(process.env.RESEND_API_KEY);
  }
  return _resend;
}

// ─── Seam 1: at-purchase delivery email (Day 0 of the buyer journey) ──
// Mirrors bpquiz sendPurchaseConfirmation(). Delivers the kit by direct
// /downloads/*.pdf links (no attachments), branched by tier on the 3-tier
// ladder (resolved from the buyer's quiz corner + scores on the drip record):
//   corner   -> the reader's #1 (loudest) corner set.
//   top2     -> the reader's TWO loudest corner sets + a Skool trial link.
//   complete -> all three corner sets + the Freedom Finale + a Skool trial link.
// If the corner/scores are unknown (no matching lead record), modulesForTier
// falls back gracefully (corner -> sodium set; top2 -> sodium+stress;
// complete -> everything) so a paid buyer is never handed a blank delivery.
// The follow-on onboarding days are handled by _buyer-emails.js. Education
// alongside the doctor, ZERO em-dashes.
//
// buildBuyerDeliveryEmail is the PURE renderer: given the buyer's fields it
// returns { subject, html, text } and sends nothing. It is exported so the
// preview script (scripts/preview-sequence.mjs) can render this Day 0 email
// exactly as the webhook ships it, byte for byte, without a live Stripe event.
// sendBuyerDelivery (below) calls it and is the only thing that sends, so the
// runtime behavior is unchanged.
export function buildBuyerDeliveryEmail({ firstName, tier, corner, scores, unsubUrl }) {
  const allModules = modulesForTier(tier, corner, scores);
  // modulesForTier returns the core kit first, then the tier's cumulative
  // bonuses (flagged `bonus: true`). Split them so the email lists the bonuses
  // under their own "Your bonuses" heading, separate from the core kit.
  const modules = allModules.filter((m) => !m.bonus);
  const bonuses = allModules.filter((m) => m.bonus);
  // The SINGLE tier bundle is the PRIMARY download: one ZIP holding every PDF
  // below (core kit + bonuses), resolved from tier + corner(s) the same way the
  // file list is. bundleNameForTier falls back exactly like modulesForTier
  // (unknown corner -> sodium, unknown pair -> the resolved top two), so the ZIP
  // contents always match the listed files. The individual rows stay below it as
  // a contents view, so a buyer who wants one file still has it.
  const bundleFile = bundleNameForTier(tier, corner, scores);
  const bundleUrl = `${SITE_URL}/downloads/bundles/${bundleFile}`;
  const bundleLabel = bundleLabelForTier(tier);
  const libraryUrl = `${SITE_URL}/library`;
  const isComplete = tier === 'complete' || tier === 'triangle';
  const isTop2 = tier === 'top2';
  // Skool trial rides along with EVERY tier now, including corner (the $27/mo
  // Weekly Reset community is the continuity path for every buyer). Env
  // SKOOL_TRIAL_URL stays the seam; when unset we fall back to the public trial
  // page instead of hiding the block.
  const skoolUrl = SKOOL_TRIAL_URL || 'https://www.skool.com/braveworksrn/about';
  const includeSkool = Boolean(skoolUrl);

  const subject = isComplete
    ? 'Your full BP Triangle is ready, open it now'
    : isTop2
      ? 'Your top two corners are ready, open them now'
      : 'Your BP reset is ready, open it now';

  const intro = isComplete
    ? `Your full 30 day Triangle is ready. Every piece is below: all three corner protocols, each corner's Herb Formulary and its Bring This To Your Doctor sheet, plus the Freedom Finale. You do not start them all at once. Begin at your loudest corner, give it the first ten days, then walk the next, and the next.`
    : isTop2
      ? `Your two loudest corners are ready, each as a full set: the day by day protocol, the Herb Formulary (every herb with its dose, why it helps, and the cautions), and a one page Bring This To Your Doctor sheet. Start with the louder of the two corners, give it the first ten days, then walk the second.`
      : `Your 10 day corner reset is ready, and it comes as a set of three: the day by day protocol, the Herb Formulary for your corner (every herb with its dose, why it helps, and the cautions), and a one page Bring This To Your Doctor sheet so you and your doctor read your numbers together.`;

  const firstStep = (isComplete || isTop2)
    ? `Open your loudest corner's module, read Day 1, and take your baseline blood pressure (sit quietly five minutes, same arm, average two or three readings). That number is your starting line.`
    : `Read Day 1 of your module and take your baseline blood pressure (sit quietly five minutes, same arm, average two or three readings). Write it down. That is your starting line.`;

  const skoolHtml = includeSkool
    ? callout({
        kicker: 'Your community trial',
        body: `Your purchase includes a free 7 day trial of the Skool community, where I teach the Triangle live and you can ask me your questions. <a href="${skoolUrl}" style="color:${PALETTE.accentClay};font-weight:700;">Start your free trial here.</a>`,
      })
    : '';

  // Bonus block (cumulative existing-asset stack), only when the tier carries
  // bonuses. Rendered under its own heading, after the core kit + first step.
  const bonusHtml = bonuses.length
    ? h2('Your bonuses') +
      p(`These come on top of your kit, yours to keep. Print the ones you want on the fridge and reach for them whenever you need a hand.`) +
      bonuses.map((m) => downloadRow({ title: m.title, blurb: m.blurb, file: m.file })).join('')
    : '';

  const bodyHtml = [
    `<div style="display:inline-block;font-size:12px;font-weight:700;color:${PALETTE.accentSage};border:1px solid ${PALETTE.accentSage};border-radius:999px;padding:5px 12px;margin-bottom:18px;font-family:-apple-system,Segoe UI,sans-serif;">Purchase confirmed</div>`,
    p(`Hi ${firstName || 'there'},`),
    p(`First, thank you. You did the thing most people never do, you went after the cause instead of just the number.`),
    p(intro),
    h2('Your kit is ready'),
    p(`Everything in one file: your whole kit and every bonus, zipped together. Open this and you have it all. The individual pieces are listed under it if you would rather grab one at a time.`),
    ctaButton(`Open my ${bundleLabel} now`, bundleUrl),
    p(`<strong>What's inside, piece by piece:</strong>`, { margin: '6px 0 12px' }),
    modules.map((m) => downloadRow({ title: m.title, blurb: m.blurb, file: m.file })).join(''),
    callout({ kicker: 'What to do first', body: firstStep }),
    bonusHtml,
    skoolHtml,
    p(`Everything lives in your library, and your access never expires: <a href="${libraryUrl}" style="color:${PALETTE.accentClay};font-weight:700;">open your library</a>.`),
    p(`I will check in over the next few days with what to watch for. If your numbers come down, that is wonderful news you bring to your doctor, who makes any calls about your medication. We never change a prescription on our own.`),
    p(`Joel Polley, RN`),
  ].join('');

  const skoolText = includeSkool
    ? `\nYOUR COMMUNITY TRIAL\nYour purchase includes a free 7 day trial of the Skool community, where I teach the Triangle live. Start it here: ${skoolUrl}\n`
    : '';

  const bonusText = bonuses.length
    ? `\nYOUR BONUSES (on top of your kit, yours to keep)\n${bonuses.map((m) => `- ${m.title}: ${SITE_URL}/downloads/${m.file}`).join('\n')}\n`
    : '';

  const bodyText = `Hi ${firstName || 'there'},

Thank you. You went after the cause instead of just the number.

${intro}

YOUR DOWNLOADS
Everything in one file (your whole kit and every bonus, zipped together):
Download your complete ${bundleLabel} bundle: ${bundleUrl}

What's inside, piece by piece:
${modules.map((m) => `- ${m.title}: ${SITE_URL}/downloads/${m.file}`).join('\n')}

WHAT TO DO FIRST
${firstStep}
${bonusText}${skoolText}
Everything lives in your library (access never expires): ${libraryUrl}

If your numbers come down, bring that news to your doctor, who makes any medication calls. We never change a prescription on our own.

Joel Polley, RN`;

  const html = emailShell(bodyHtml + complianceFooterHtml(unsubUrl), { preheader: subject });
  const text = `${bodyText}\n\n${complianceFooterText(unsubUrl)}`;
  return { subject, html, text };
}

// Best-effort: a send failure never fails the webhook (the buyer cron is the
// backstop). Renders via buildBuyerDeliveryEmail so the preview and the live
// send stay identical.
export async function sendBuyerDelivery({ email, firstName, tier, corner, scores }) {
  // One-click unsubscribe for this transactional-but-ongoing relationship.
  const unsubToken = signUnsubToken({ email });
  const unsubUrl = `${SITE_URL}/api/triangle-unsubscribe?token=${unsubToken}`;

  const { subject, html, text } = buildBuyerDeliveryEmail({ firstName, tier, corner, scores, unsubUrl });

  await getResend().emails.send({
    campaign: `bp-buyer-delivery-${tier}`,
    from: FROM,
    to: String(email).trim(),
    replyTo: REPLY_TO,
    subject,
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${unsubUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  });
}

// ─── Seam 2: unmapped-amount alert ────────────────────────────────────
// A buyer paid but the amount has no tier in AMOUNT_TO_TIER, so we cannot
// deliver. Email Joel so a paid buyer is never silently dropped (mirrors
// bpquiz). Best-effort: never throws into the webhook path.
async function alertUnmappedAmount({ sessionId, amountCents, email }) {
  if (!process.env.RESEND_API_KEY) return;
  const to = process.env.JOEL_NOTIFY_EMAIL || REPLY_TO;
  const dollars = typeof amountCents === 'number' ? `$${(amountCents / 100).toFixed(2)}` : 'unknown';
  try {
    await getResend().emails.send({
      from: 'BraveWorks Ops <joel@bpquiz.com>',
      to,
      replyTo: REPLY_TO,
      subject: `[ACTION] BP buyer paid an unmapped amount (${dollars})`,
      text: `A BraveWorks BP checkout completed with an amount that is not in AMOUNT_TO_TIER, so no kit was delivered automatically.

Amount: ${dollars} (${amountCents} cents)
Buyer email: ${email || 'unknown'}
Stripe session: ${sessionId}

Fix: add ${amountCents} to AMOUNT_TO_TIER in api/stripe-webhook.js (and re-deliver this buyer manually). This usually means a discounted price, a combined one-click bump total, or a new product.`,
    });
  } catch (err) {
    console.error('stripe-webhook: failed to send unmapped-amount alert', err.message);
  }
}

// ─── $297 case-review handling ────────────────────────────────────────
// Decide whether a completed session is the "Joel's Eyes On Your Case" $297
// purchase, by the SPECIFIC price id / product / funnel marker (NEVER by amount,
// see CASE_REVIEW_PRICE_ID above). Checks the session metadata marker first
// (cheap), then expands line items and matches the price/product id (the
// authoritative signal). Returns the plan ('full' for the one-time price,
// '3pay' for the 3-payment subscription) or null when the session is not a
// case review. Best-effort, never throws.
async function resolveCaseReviewPlan(session) {
  // 1) Cheap path: the payment link stamps kind:'case-review' and the embedded
  // checkout stamps offer:'case-review' + plan onto the Checkout Session metadata
  // (always alongside the funnel/brand marker).
  const md = session.metadata || {};
  const isBraveworks = md.funnel === 'braveworks-bp' || md.brand === 'braveworks-bp';
  if ((md.kind === 'case-review' || md.offer === 'case-review') && isBraveworks) {
    // Preserve 'flash97' rather than folding it into 'full': downstream the
    // plan is what tells Joel's alert this was the $97 flash and not the $297
    // list price. Everything else still behaves as a full one-time purchase.
    if (md.plan === '3pay') return '3pay';
    if (md.plan === 'flash97') return 'flash97';
    return 'full';
  }
  // 2) Authoritative path: inspect the line items' price + product ids. The
  // 3-pay price id is checked FIRST because both plans can live on the same
  // Stripe product; a product-id match alone resolves the plan from whether the
  // price is recurring.
  try {
    const stripe = getStripe();
    const items = await stripe.checkout.sessions.listLineItems(session.id, {
      limit: 10,
      expand: ['data.price.product'],
    });
    for (const item of items.data || []) {
      const price = item.price || {};
      if (CASE_REVIEW_3PAY_PRICE_ID && price.id === CASE_REVIEW_3PAY_PRICE_ID) return '3pay';
      if (price.id && price.id === CASE_REVIEW_PRICE_ID) return 'full';
      const product = price.product;
      const productId = product && typeof product === 'object' ? product.id : product;
      if (productId && productId === CASE_REVIEW_PRODUCT_ID) {
        return price.recurring ? '3pay' : 'full';
      }
    }
  } catch (err) {
    console.warn('stripe-webhook: case-review line-item check failed (non-fatal)', err.message);
  }
  return null;
}

// The branded buyer confirmation for a $297 case-review purchase. Built with the
// shared buildEmail renderer so it looks like every other BraveWorks BP email.
// Outcome-framed, gratitude-first, NO doses, NO diagnosis, NO clinical promise,
// ZERO em-dashes.
// 2026-07-17 (Joel): the Sprint now INCLUDES the 1:1 call (the $97
// standalone call is retired from sale), and fulfillment starts with the
// deep assessment at /sprint-assessment. Step 1 in this email IS the
// assessment link; Joel is alerted when the filled assessment lands
// (api/sprint-assessment.js), not just at purchase.
function buildCaseReviewEmail({ firstName, unsubUrl, email }) {
  const assessmentUrl = `${SITE_URL}/sprint-assessment${email ? `?email=${encodeURIComponent(email)}` : ''}`;
  const preheader = 'One 10-minute step starts everything. Your plan and your call come from it.';
  const bodyHtml = [
    `<div style="display:inline-block;font-size:12px;font-weight:700;color:${PALETTE.accentSage};border:1px solid ${PALETTE.accentSage};border-radius:999px;padding:5px 12px;margin-bottom:18px;font-family:-apple-system,Segoe UI,sans-serif;">Case received</div>`,
    p(`Hi ${firstName || 'there'},`),
    p(`Thank you, truly. This one comes straight to me. You did not just buy a kit, you asked a nurse to read your case, and I do not take that lightly.`),
    h2('Step 1: tell me about your case (10 minutes)'),
    p(`Before I can build your 30 days, I need your story in your own words. Your numbers, your medications, what you have tried, and what winning looks like for you. That is your deep assessment, and it is the most important 10 minutes of your Sprint:`),
    ctaButton('Fill Out My Assessment Now', assessmentUrl),
    h2('Then here is what I do'),
    p(`I sit down with your assessment the way I used to sit down with a chart, and I build your exact next 30 days in plain language, in the right order, for your situation. Not a generic plan.`),
    p(`<strong>And your 1:1 call with me is included.</strong> When your plan lands, so does the link to pick your call time, and we walk through it together so you leave with zero guesses.`),
    callout({
      kicker: 'Your timing',
      body: `Your plan lands within 2 business days of your assessment. The sooner you fill it out, the sooner I start. If you do not hear from me, reply to this email and I will make it right.`,
    }),
    p(`Everything I send is education and lifestyle support to stand alongside your own doctor, never instead of them. Your doctor makes any calls about your medication, and you never start, stop, or change a prescription on your own.`),
    p(`Talk soon,`),
    p(`Joel Polley, RN`),
  ].join('');

  const bodyText = `Hi ${firstName || 'there'},

Thank you, truly. This one comes straight to me. You asked a nurse to read your case, and I do not take that lightly.

STEP 1: TELL ME ABOUT YOUR CASE (10 MINUTES)
Before I can build your 30 days, I need your story in your own words. Your numbers, your medications, what you have tried, and what winning looks like for you. That is your deep assessment, and it is the most important 10 minutes of your Sprint:

Fill out my assessment now: ${assessmentUrl}

THEN HERE IS WHAT I DO
I sit down with your assessment the way I used to sit down with a chart, and I build your exact next 30 days in plain language, in the right order, for your situation. Not a generic plan.

And your 1:1 call with me is included. When your plan lands, so does the link to pick your call time, and we walk through it together so you leave with zero guesses.

YOUR TIMING
Your plan lands within 2 business days of your assessment. The sooner you fill it out, the sooner I start. If you do not hear from me, reply to this email and I will make it right.

Everything I send is education and lifestyle support to stand alongside your own doctor, never instead of them. Your doctor makes any calls about your medication, and you never start, stop, or change a prescription on your own.

Talk soon,
Joel Polley, RN`;

  return buildEmail({ preheader, bodyHtml, bodyText, unsubUrl });
}

// ─── $97 1:1 call: recognition + confirmation ─────────────────────────
// True when this session is the $97 1:1 call (metadata marker first, then the
// authoritative price/product ids). Mirrors the case-review pattern exactly.
async function isCall97Session(session) {
  const md = session.metadata || {};
  if (md.kind === 'call-97' && (md.funnel === 'braveworks-bp' || md.brand === 'braveworks-bp')) {
    return true;
  }
  try {
    const stripe = getStripe();
    const items = await stripe.checkout.sessions.listLineItems(session.id, {
      limit: 10,
      expand: ['data.price.product'],
    });
    for (const item of items.data || []) {
      const price = item.price || {};
      if (price.id && price.id === CALL_97_PRICE_ID) return true;
      const product = price.product;
      const productId = product && typeof product === 'object' ? product.id : product;
      if (productId && productId === CALL_97_PRODUCT_ID) return true;
    }
  } catch (err) {
    console.warn('stripe-webhook: call-97 line-item check failed (non-fatal)', err.message);
  }
  return false;
}

// The buyer confirmation for the $97 1:1 call: gratitude + the Calendly booking
// link + what to have ready. Education framing, no doses, no clinical promise,
// ZERO em-dashes.
function buildCall97Email({ firstName, unsubUrl }) {
  const preheader = 'Your 1:1 call with Joel is paid. Pick your time here.';
  const bookHtml = CALL_BOOKING_URL
    ? ctaButton('Pick my call time', CALL_BOOKING_URL)
    : p(`Your booking link is on the page you just landed on. If you closed it, reply to this email and I will send your times directly.`);
  const bodyHtml = [
    `<div style="display:inline-block;font-size:12px;font-weight:700;color:${PALETTE.accentSage};border:1px solid ${PALETTE.accentSage};border-radius:999px;padding:5px 12px;margin-bottom:18px;font-family:-apple-system,Segoe UI,sans-serif;">Call confirmed</div>`,
    p(`Hi ${firstName || 'there'},`),
    p(`Thank you. You booked time with me, not a course, not a PDF, me. We will sit down together, walk your numbers and your Triangle, and leave you knowing exactly what to work first.`),
    h2('Book your time now'),
    bookHtml,
    h2('Have these ready'),
    p(`Your last few blood pressure readings, your current medication list, and your quiz result if you took it. The more real numbers we have, the more we can do with your 30 minutes.`),
    p(`This call is education and lifestyle support to stand alongside your own doctor, never instead of them. Your doctor makes any calls about your medication.`),
    p(`Talk soon,`),
    p(`Joel Polley, RN`),
  ].join('');
  const bodyText = `Hi ${firstName || 'there'},

Thank you. You booked time with me, not a course, not a PDF, me. We will sit down together, walk your numbers and your Triangle, and leave you knowing exactly what to work first.

BOOK YOUR TIME NOW
${CALL_BOOKING_URL || 'Your booking link is on the page you just landed on. If you closed it, reply to this email and I will send your times directly.'}

HAVE THESE READY
Your last few blood pressure readings, your current medication list, and your quiz result if you took it.

This call is education and lifestyle support to stand alongside your own doctor, never instead of them. Your doctor makes any calls about your medication.

Talk soon,
Joel Polley, RN`;
  return buildEmail({ preheader, bodyHtml, bodyText, unsubUrl });
}

async function sendCall97Confirmation({ email, firstName }) {
  const unsubToken = signUnsubToken({ email });
  const unsubUrl = `${SITE_URL}/api/triangle-unsubscribe?token=${unsubToken}`;
  const { html, text } = buildCall97Email({ firstName, unsubUrl });
  await getResend().emails.send({
    from: FROM,
    to: String(email).trim(),
    replyTo: REPLY_TO,
    campaign: 'call-confirmed',
    subject: 'Your 1:1 call with Joel is confirmed, pick your time',
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${unsubUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  });
}

// Handle the $97 call purchase end to end: dedupe, mark the drip record, email
// the booking link. NO Joel alert by design (Calendly notifies him on booking).
async function processCall97(session) {
  const customerEmail = session.customer_details?.email;
  const firstName = firstNameOf(session.customer_details?.name);
  const emailKey = String(customerEmail).trim().toLowerCase();
  const dedupeKey = `bwbp:call97:${emailKey}:${session.id}`;
  try {
    const already = await kv.get(dedupeKey);
    if (already) return { action: 'call97', deduplicated: true, customer_email: customerEmail };
  } catch (err) {
    console.warn('stripe-webhook: call97 dedupe read failed (non-fatal)', err.message);
  }
  let firstNameFinal = firstName;
  try {
    const dripKey = `bwbp:drip:${emailKey}`;
    const existing = await kv.get(dripKey);
    if (existing?.firstName) firstNameFinal = existing.firstName;
    if (existing) {
      await kv.set(dripKey, { ...existing, boughtCall97At: new Date().toISOString() });
    }
  } catch (err) {
    console.warn('stripe-webhook: call97 drip update failed (non-fatal)', err.message);
  }
  // Booking-link email is THE fulfillment for this product — a failure throws
  // so the handler 500s and Stripe retries. The dedupe key is written only
  // AFTER a successful send, so the retry re-attempts the email but a
  // succeeded send is never repeated.
  try {
    await sendCall97Confirmation({ email: customerEmail, firstName: firstNameFinal });
  } catch (err) {
    console.error('stripe-webhook: call97 confirmation email failed, 500 for Stripe retry', err.message);
    throw new Error(`call97 confirmation email failed: ${err.message}`);
  }
  try {
    await kv.set(dedupeKey, { deliveredAt: new Date().toISOString() });
  } catch (err) {
    console.warn('stripe-webhook: call97 dedupe write failed (non-fatal)', err.message);
  }
  await capturePurchase({
    email: customerEmail,
    amountCents: session.amount_subtotal ?? session.amount_total ?? 9700,
    tier: 'call-97',
    sessionId: session.id,
    markSession: true,
    deviceDistinctId: session.metadata?.ph_distinct_id || null,
    abHomeVariant: session.metadata?.ab_home_variant || null,
  });
  return { action: 'call97', delivered: true, customer_email: customerEmail };
}

// ─── SVUTU Steady tea: recognition + recording ────────────────────────
// True when this session is a tea purchase (metadata marker first, then the
// authoritative price ids). Runs BEFORE the foreign-funnel guard and before any
// amount routing (the $17 sampler amount collides with the kit's corner tier).
async function isTeaSession(session) {
  const md = session.metadata || {};
  if (md.funnel === 'svutu-tea') return true;
  try {
    const stripe = getStripe();
    const items = await stripe.checkout.sessions.listLineItems(session.id, { limit: 10, expand: ['data.price'] });
    for (const item of items.data || []) {
      if (item.price?.id && TEA_PRICE_IDS.has(item.price.id)) return true;
    }
  } catch (err) {
    console.warn('stripe-webhook: tea line-item check failed (non-fatal)', err.message);
  }
  return false;
}

// Shared tea-sale fulfillment: KV shipping-digest record + Resend "Tea Buyers"
// tag + buyer confirmation email + PostHog capture. Used by BOTH the Payment
// Link webhook path (processTeaPurchase, below) and the one-click upsell
// charge (api/tea-one-click.js), so a tea sale is recorded identically no
// matter which path it came through, and the nightly shipping digest cron
// never has to know the difference. dedupeId is whatever Stripe object id is
// globally unique for the sale (a Checkout Session id from the webhook, or a
// PaymentIntent id from the one-click charge, which never gets a
// checkout.session.completed event of its own).
export async function recordTeaSale({ dedupeId, email, name, items, amountCents, isSubscription, address, source, blend = 'steady', deviceDistinctId = null, teaArm = null, affiliate = null, affiliateBaseCents = null }) {
  const customerEmail = email || '';
  const emailKey = String(customerEmail).trim().toLowerCase();
  const isSatin = blend === 'satin';

  const dedupeKey = `tea:sale:${dedupeId}`;
  try {
    const already = await kv.get(dedupeKey);
    if (already) return { action: 'tea_sale', deduplicated: true, customer_email: customerEmail };
  } catch (err) {
    console.warn('recordTeaSale: dedupe read failed (non-fatal)', err.message);
  }

  const addr = address || {};
  const grams = pouchGramsOf({ itemName: (items || [])[0]?.name || '', source });
  const sizedItems = (items || []).map((i) => ({ ...i, name: withPouchSize(i.name, grams) }));
  const record = {
    at: new Date().toISOString(),
    sessionId: dedupeId,
    blend, // 'steady' | 'satin' — the nightly digest marks each order by blend
    teaArm, // '/tea' split arm behind the sale, or null if it never went through /tea
    affiliate: affiliate || null, // 2026-11-10: affiliate slug (api/_affiliates.js) or null
    // 2026-08-31: pouch size, resolved once and written down. 3-pouch product
    // names never stated it, so a packer had to infer size from the price. That
    // inference failed once and cost three 150 g bags on a 100 g order.
    pouchGrams: grams,
    email: customerEmail,
    name: name || '',
    items: sizedItems,
    amountCents: amountCents || 0,
    subscription: Boolean(isSubscription),
    source: source || 'checkout_session',
    address: {
      line1: addr.line1 || '', line2: addr.line2 || '', city: addr.city || '',
      state: addr.state || '', postal_code: addr.postal_code || '', country: addr.country || '',
    },
  };

  // Append to the Chicago-day bucket the digest cron reads. 21-day TTL.
  try {
    const dayKey = `tea:sales:${chicagoDateKey()}`;
    await kv.rpush(dayKey, JSON.stringify(record));
    await kv.expire(dayKey, 60 * 60 * 24 * 21);
  } catch (err) {
    console.error('recordTeaSale: tea sale KV record failed', err.message);
  }

  // 2026-07-09: permanent per-order ledger (no TTL) so the nightly digest can
  // show a running "to date" open-orders worklist plus a separate fulfilled
  // list, not just the rolling 21-day day-bucket above. Same key:id + SCAN
  // convention as drip:<email> / waitlist:app:<email> elsewhere in this repo.
  // Marked fulfilled by scripts/tea-mark-fulfilled.mjs when Joel/Annie say an
  // order shipped; nothing else ever flips this flag.
  try {
    await kv.set(`tea:order:${dedupeId}`, { ...record, fulfilled: false, fulfilledAt: null });
  } catch (err) {
    console.error('recordTeaSale: tea order ledger write failed', err.message);
  }

  // 2026-11-10: affiliate sale (David Chitate's /tea/david page). One row per
  // sale in affiliate:<slug>:orders, no TTL; api/affiliate-stats.js reads it
  // and checks Stripe for refunds. No buyer email or address in this row:
  // the affiliate's page shows it.
  if (affiliate && AFFILIATES[affiliate]) {
    try {
      await kv.rpush(`affiliate:${affiliate}:orders`, JSON.stringify({
        at: record.at,
        sessionId: dedupeId,
        items: sizedItems.map((i) => ({ name: i.name, qty: i.qty || 1 })),
        amountCents: affiliateBaseCents ?? record.amountCents, // tea only, no shipping
        paidCents: record.amountCents, // what the buyer paid, shipping included
        pct: AFFILIATES[affiliate].pct,
        commissionCents: commissionCents(affiliateBaseCents ?? record.amountCents, affiliate),
        firstName: firstNameOf(record.name),
        state: record.address.state,
      }));
    } catch (err) {
      console.error('recordTeaSale: affiliate ledger write failed', affiliate, err.message);
    }
  }

  // 2026-10-20: 100 g sell-through counter (middleware.js routes /tea on it).
  // Runs once per sale: the dedupe guard above returns early on a repeat.
  if (blend === 'steady' && grams === 100 && !String(source || '').startsWith('shopify')) {
    try {
      // 2026-10-21: count the pouches that actually ship (line-item qty),
      // floored at the amount rule so a $120 90-day order still takes 3. The
      // $72 one-click upgrade (qty 2) used to take 1 while 2 pouches shipped,
      // which left the counter high and let the guards oversell.
      const byQty = (items || []).reduce((n, i) => n + (Number(i && i.qty) || 1), 0);
      const pouches = Math.max(byQty, (amountCents || 0) >= 10000 ? 3 : 1);
      const left = await kv.decrby('tea:legacy100:left', pouches);
      if (left <= 0) console.log('tea 100g stock exhausted; /tea now sends everyone to Shopify');
    } catch (err) {
      console.error('recordTeaSale: 100g stock decrement failed', err.message);
    }
  }

  // Send the buyer their confirmation + ingredient flyer. Best-effort: a send
  // failure never fails the caller (the KV record + nightly shipping digest is
  // the fulfillment backstop, and Joel can resend). Fires once per new sale
  // because the dedupe guard above returns early on a repeat.
  // Blend-matched confirmation: Steady gets the flyer email (hibiscus/hawthorn
  // research), Satin gets its own sage/fennel/spearmint confirmation (added
  // 2026-07-14 — before this, Satin buyers got Stripe's receipt only).
  if (customerEmail) {
    try {
      const sendConfirmation = blend === 'satin' ? sendSatinConfirmation : sendTeaConfirmation;
      await sendConfirmation({
        email: customerEmail,
        firstName: firstNameOf(record.name),
        items: record.items,
        amountCents: record.amountCents,
        address: record.address,
        name: record.name,
      });
    } catch (err) {
      console.error('recordTeaSale: tea confirmation email failed', err.message);
    }
  }

  // Tag the buyer in Resend (Tea Buyers audience). Existing contact -> Resend
  // returns an error we can ignore; the tag is the point, not uniqueness.
  // STEADY ONLY: TEA_AUDIENCE_ID is the "Tea Buyers (SVUTU Steady)" audience.
  // Satin buyers are not tagged into a Steady audience (no Satin audience yet).
  if (blend === 'steady' && emailKey) {
    try {
      const [first, ...restName] = String(record.name).trim().split(/\s+/);
      await fetch(`https://api.resend.com/audiences/${TEA_AUDIENCE_ID}/contacts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailKey, first_name: first || '', last_name: restName.join(' '), unsubscribed: false }),
      });
    } catch (err) {
      console.warn('recordTeaSale: tea Resend tag failed (non-fatal)', err.message);
    }
  }

  try {
    await kv.set(dedupeKey, { recordedAt: new Date().toISOString() }, { ex: 60 * 60 * 24 * 30 });
  } catch (err) {
    console.warn('recordTeaSale: tea dedupe write failed (non-fatal)', err.message);
  }

  await capturePurchase({
    email: customerEmail,
    amountCents: record.amountCents,
    tier: isSatin ? 'svutu-satin' : 'svutu-tea',
    sessionId: dedupeId,
    markSession: true,
    deviceDistinctId,
  });
  return { action: 'tea_sale', blend, recorded: true, customer_email: customerEmail };
}

// Record the tea sale for the nightly shipping digest + tag the buyer in the
// Resend "Tea Buyers" audience. Never throws into the webhook. Thin wrapper
// around recordTeaSale() that pulls the shared fields out of a Stripe
// Checkout Session (the shape a tea Payment Link purchase arrives in).
async function processTeaPurchase(session, blend = 'steady') {
  const customerEmail = session.customer_details?.email || '';
  const customerName = session.customer_details?.name || '';

  // What they bought (product name + qty per line item).
  let items = [];
  try {
    const stripe = getStripe();
    const li = await stripe.checkout.sessions.listLineItems(session.id, { limit: 10 });
    items = (li.data || []).map((i) => ({ name: i.description || 'Tea', qty: i.quantity || 1 }));
  } catch (err) {
    console.warn('stripe-webhook: tea line-items fetch failed (non-fatal)', err.message);
  }

  // Shipping address: classic API puts it at session.shipping_details; newer
  // API versions moved it under collected_information. Take whichever exists,
  // fall back to the billing address so the digest is never blank.
  const ship =
    session.shipping_details ||
    session.collected_information?.shipping_details ||
    null;
  const addr = ship?.address || session.customer_details?.address || {};

  return recordTeaSale({
    dedupeId: session.id,
    email: customerEmail,
    name: ship?.name || customerName,
    items,
    amountCents: session.amount_total ?? session.amount_subtotal ?? 0,
    isSubscription: session.mode === 'subscription',
    address: addr,
    source: 'checkout_session',
    blend,
    deviceDistinctId: session.metadata?.ph_distinct_id || null,
    teaArm: session.metadata?.tea_arm || null,
    affiliate: session.metadata?.affiliate || null,
    // Commission is on the tea, never on postage: subtotal excludes shipping.
    affiliateBaseCents: session.amount_subtotal ?? null,
  });
}

// True when this session is a SVUTU Satin purchase (hormoneteas.com). Metadata
// marker first (venture:'svutu' / blend:'satin'), then the authoritative price
// ids. Runs AFTER isTeaSession (so a Steady sale is caught there) and BEFORE the
// foreign-funnel guard (Satin is not a braveworks-bp funnel, so it would
// otherwise be skipped and never reach the shipping digest).
async function isSatinSession(session) {
  const md = session.metadata || {};
  if (md.blend === 'satin' || md.venture === 'svutu') return true;
  try {
    const stripe = getStripe();
    const items = await stripe.checkout.sessions.listLineItems(session.id, { limit: 10, expand: ['data.price'] });
    for (const item of items.data || []) {
      if (item.price?.id && SATIN_PRICE_IDS.has(item.price.id)) return true;
    }
  } catch (err) {
    console.warn('triangle-webhook: satin line-item check failed (non-fatal)', err.message);
  }
  return false;
}

// ─── Samson Formula: recognition + notify-Joel-with-address ───────────
// True when this session is a Samson purchase (metadata marker first, then the
// price id). Runs BEFORE the foreign-funnel guard (Samson is not a braveworks-bp
// funnel, so it would otherwise be skipped with no notification).
async function isSamsonSession(session) {
  const md = session.metadata || {};
  if (md.funnel === 'samson') return true;
  try {
    const stripe = getStripe();
    const items = await stripe.checkout.sessions.listLineItems(session.id, { limit: 10, expand: ['data.price'] });
    for (const item of items.data || []) {
      if (item.price?.id && SAMSON_PRICE_IDS.has(item.price.id)) return true;
    }
  } catch (err) {
    console.warn('stripe-webhook: samson line-item check failed (non-fatal)', err.message);
  }
  return false;
}

// Notify Joel of a Samson sale with the buyer + delivery address so he can hand
// the order to the creator for fulfillment. No buyer email, no drip: Stripe
// sends the buyer their own receipt. Dedupes on session id; never throws.
async function processSamsonPurchase(session) {
  const customerEmail = session.customer_details?.email || '';
  const customerName = session.customer_details?.name || '';
  const phone = session.customer_details?.phone || '';

  const dedupeKey = `samson:sale:${session.id}`;
  try {
    const already = await kv.get(dedupeKey);
    if (already) return { action: 'samson_sale', deduplicated: true, customer_email: customerEmail };
  } catch (err) {
    console.warn('stripe-webhook: samson dedupe read failed (non-fatal)', err.message);
  }

  let items = [];
  try {
    const stripe = getStripe();
    const li = await stripe.checkout.sessions.listLineItems(session.id, { limit: 10 });
    items = (li.data || []).map((i) => ({ name: i.description || 'Samson Formula', qty: i.quantity || 1 }));
  } catch (err) {
    console.warn('stripe-webhook: samson line-items fetch failed (non-fatal)', err.message);
  }

  const ship =
    session.shipping_details ||
    session.collected_information?.shipping_details ||
    null;
  const a = ship?.address || session.customer_details?.address || {};
  const addressLines = [
    ship?.name || customerName,
    a.line1,
    a.line2,
    [a.city, a.state, a.postal_code].filter(Boolean).join(', '),
    a.country,
  ].filter(Boolean);
  const amountCents = session.amount_total ?? session.amount_subtotal ?? 0;
  const dollars = `$${(amountCents / 100).toFixed(2)}`;
  const itemLines = items.map((i) => `${i.qty} x ${i.name}`).join('\n') || 'Samson Formula';
  const hasAddress = Boolean(a.line1);

  // The Joel notify email IS the fulfillment feed for Samson (no buyer email,
  // no digest) — a failure throws so Stripe retries. Dedupe key is written
  // only after a successful send, so the retry re-attempts the notify.
  try {
    const to = process.env.JOEL_NOTIFY_EMAIL || REPLY_TO;
    await getResend().emails.send({
      from: 'BraveWorks Ops <joel@bpquiz.com>',
      to,
      replyTo: customerEmail || REPLY_TO,
      subject: `[SAMSON ORDER] ${customerName || customerEmail || 'New buyer'} - ${dollars}`,
      text: `New Samson Formula order (${dollars}).

Buyer: ${customerName || '(no name)'}
Email: ${customerEmail || '(none)'}
Phone: ${phone || '(none)'}

Ordered:
${itemLines}

Ship to:
${hasAddress ? addressLines.join('\n') : '(!) NO SHIPPING ADDRESS ON THIS ORDER - reply to the buyer to collect it before fulfilling.'}

Forward this delivery address to the creator to fulfill. Stripe session: ${session.id}`,
    });
  } catch (err) {
    console.error('stripe-webhook: samson notify email failed, 500 for Stripe retry', err.message);
    throw new Error(`samson notify email failed: ${err.message}`);
  }

  try {
    await kv.set(dedupeKey, { recordedAt: new Date().toISOString() }, { ex: 60 * 60 * 24 * 30 });
  } catch (err) {
    console.warn('stripe-webhook: samson dedupe write failed (non-fatal)', err.message);
  }

  await capturePurchase({ email: customerEmail, amountCents, tier: 'samson', sessionId: session.id, markSession: true, deviceDistinctId: session.metadata?.ph_distinct_id || null, abHomeVariant: session.metadata?.ab_home_variant || null });
  return { action: 'samson_sale', recorded: true, customer_email: customerEmail };
}

// ─── SVUTU Steady: buyer confirmation email + ingredient flyer ────────
// The at-purchase email for a tea order. Three jobs: (1) verify what they bought,
// (2) set the hand crafted "ships within 5 to 7 business days" expectation, and
// (3) carry the same ingredient research flyer as bpquiz.com/tea, every herb
// linked to a real study. Reuses the shared BraveWorks email shell + compliance
// footer (Steady is Anchor 1 of the BP Triangle Method, so the family shell
// fits). Sender is Joel; the family framing is Joel + Annie. ZERO em-dashes in
// visible copy, per the email system's rule.
const TEA_EMAIL_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

// One study per botanical, mirroring public/tea/index.html. Keep the two in
// sync: this flyer goes to every tea buyer and the site is what they read
// before ordering, so a drift between them is a buyer being told two things.
//
// 2026-07-29 REFORMULATION: Steady went from 8 botanicals to 12. Spearmint,
// fennel seed and sage were added for hormone support; red raspberry leaf was
// added for traditional use and carries NO citation on purpose (url: null),
// which the flyer renders as an explicit "no citation" line rather than
// dropping the row. Also fixed a drift found the same day: the calendula entry
// here still pointed at the animal lipid study (PMC10578091) that the SITE
// replaced on 2026-07-10 with the human oral-calendula trial (PMC9827526).
//
// Caveats are part of the citation, not decoration. Do not trim them: the
// spearmint trial's objective hair measure did NOT reach significance, the
// fennel and sage trials used capsules/extracts rather than tea, and the sage
// trial was funded by the maker of the tested product.
const TEA_RESEARCH = [
  { name: 'Hibiscus', corner: 'Sodium', what: 'A Tufts RCT and a 2022 meta-analysis studied it for lowering systolic blood pressure in adults; the meta-analysis found a pooled drop of about 7 mmHg against placebo.', url: 'https://pubmed.ncbi.nlm.nih.gov/20018807/' },
  { name: 'Hawthorn', corner: 'Arterial pressure', what: 'A 2025 meta-analysis of placebo-controlled clinical trials found a clinically significant systolic drop in hypertension. It can interact with cardiac medications, so tell your prescriber.', url: 'https://pubmed.ncbi.nlm.nih.gov/40732315/' },
  { name: 'Lemongrass', corner: 'Vascular', what: 'A 2022 review ties it to vessel relaxing (nitric oxide) and mild diuretic activity.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9598547/' },
  { name: 'Ginger', corner: 'Sodium and Sugar', what: 'A meta-analysis studied it for healthy blood pressure, and other trials for blood sugar.', url: 'https://pubmed.ncbi.nlm.nih.gov/30972845/' },
  { name: 'Nettle', corner: 'Sodium', what: 'Animal research studied it for lower blood pressure and for clearing sodium and water. Animal evidence only.', url: 'https://pubmed.ncbi.nlm.nih.gov/30097121/' },
  { name: 'Chamomile', corner: 'Stress and Sugar', what: 'A placebo controlled trial studied it for anxiety, and diabetic trials for blood sugar.', url: 'https://pubmed.ncbi.nlm.nih.gov/19593179/' },
  { name: 'Lavender', corner: 'Stress', what: 'A trial in high blood pressure patients studied it for lower blood pressure, heart rate and cortisol. That trial used aromatherapy, not a drink.', url: 'https://pubmed.ncbi.nlm.nih.gov/35708557/' },
  { name: 'Calendula', corner: 'Whole body', what: 'The only human trial of swallowed calendula found it aided the body’s own tissue repair. That study measured wound healing, not blood pressure.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9827526/' },
  { name: 'Spearmint', corner: 'New in 2026', what: 'Two trials in women with PCOS or hirsutism studied spearmint tea for lowering androgens and both found significant drops in testosterone. In the larger trial, the objective hair growth measure did not improve significantly, so no claim is made about unwanted hair.', url: 'https://pubmed.ncbi.nlm.nih.gov/19585478/' },
  { name: 'Fennel seed', corner: 'New in 2026', what: 'A meta-analysis of 12 randomized trials studied fennel for period pain, and separate trials in postmenopausal women studied fennel capsules or powder for menopause symptom score and estradiol levels. All used concentrated forms rather than tea. Ask your doctor first if you have a hormone sensitive condition, and skip it in pregnancy or nursing.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7697926/' },
  { name: 'Sage', corner: 'New in 2026', what: 'A placebo controlled trial in 80 women studied sage extract for menopause symptom score and hot flash severity. It was funded by the maker of the tested product, ran four weeks, and used an extract rather than tea. Sage contains thujone: avoid in pregnancy or nursing, and ask your doctor if you have a seizure disorder.', url: 'https://pubmed.ncbi.nlm.nih.gov/33615001/' },
  { name: 'Red raspberry leaf', corner: 'New, traditional use', what: 'Long traditional use in women’s herbalism, and it rounds out the cup. We did not find a clinical trial we were willing to cite, so we are not citing one.', url: null },
];

function teaFlyerHtml() {
  const rows = TEA_RESEARCH.map((r) => `
    <tr><td style="padding:13px 0;border-bottom:1px solid ${PALETTE.lineSoft};font-family:${TEA_EMAIL_FONT};">
      <div style="font-size:15px;font-weight:700;color:${PALETTE.ink};">${r.name} <span style="font-weight:600;font-size:10.5px;letter-spacing:0.08em;text-transform:uppercase;color:${PALETTE.sage};">${r.corner}</span></div>
      <div style="font-size:13.5px;line-height:1.55;color:${PALETTE.inkSoft};margin:4px 0 6px;">${r.what}</div>
      ${r.url
        ? `<a href="${r.url}" style="font-size:12.5px;font-weight:700;color:${PALETTE.clay};text-decoration:none;">See the research &rarr;</a>`
        : `<span style="font-size:12.5px;font-weight:600;font-style:italic;color:${PALETTE.muted || PALETTE.inkSoft};">No citation, and we would rather say so.</span>`}
    </td></tr>`).join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:6px 0 10px;border-collapse:collapse;">${rows}</table>`;
}

function teaFlyerText() {
  return TEA_RESEARCH.map((r) => (
    r.url
      ? `- ${r.name} (${r.corner}): ${r.what}\n  ${r.url}`
      : `- ${r.name} (${r.corner}): ${r.what}\n  No citation, and we would rather say so.`
  )).join('\n');
}

function teaOrderLines(items) {
  return items && items.length ? items : [{ name: 'SVUTU Steady', qty: 1 }];
}

function teaOrderSummaryHtml(items, amountCents) {
  const lines = teaOrderLines(items)
    .map((i) => `<div style="font-size:15px;color:${PALETTE.inkSoft};font-family:${TEA_EMAIL_FONT};margin:0 0 4px;">${i.qty} &times; ${i.name}</div>`)
    .join('');
  const total = typeof amountCents === 'number' && amountCents > 0 ? `$${(amountCents / 100).toFixed(2)}` : '';
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:6px 0 14px;border:1px solid ${PALETTE.line};border-radius:12px;background:${PALETTE.cream};border-collapse:separate;">
    <tr><td style="padding:16px 20px;">
      ${lines}
      ${total ? `<div style="font-size:15px;font-weight:700;color:${PALETTE.ink};font-family:${TEA_EMAIL_FONT};margin-top:8px;border-top:1px solid ${PALETTE.lineSoft};padding-top:8px;">Total paid: ${total}</div>` : ''}
    </td></tr>
  </table>`;
}

function teaShipToHtml(address, name) {
  if (!address) return '';
  const parts = [address.line1, address.line2, [address.city, address.state].filter(Boolean).join(', '), address.postal_code].filter(Boolean);
  if (!parts.length) return '';
  return `<div style="font-size:13.5px;line-height:1.6;color:${PALETTE.muted};font-family:${TEA_EMAIL_FONT};margin:0 0 8px;">Shipping to: ${name ? name + ', ' : ''}${parts.join(', ')}. If anything looks off, reply to this email and we will fix it before it ships.</div>`;
}

export function buildTeaConfirmationEmail({ firstName, items, amountCents, address, name, unsubUrl }) {
  const preheader = 'Your order is confirmed. Hand crafted by our family and shipping within 5 to 7 business days. Here is what is in your cup.';
  const bodyHtml = [
    `<div style="display:inline-block;font-size:12px;font-weight:700;color:${PALETTE.accentSage};border:1px solid ${PALETTE.accentSage};border-radius:999px;padding:5px 12px;margin-bottom:18px;font-family:${TEA_EMAIL_FONT};">Order confirmed</div>`,
    p(`Hi ${firstName || 'there'},`),
    p(`My name is Claudette Michaels. I am Joel Polley's personal assistant, and Joel asked me to confirm your order.`),
    p(`Thank you for your order of <b>SVUTU Steady</b>, the daily ruby tea from The BP Triangle Method. Your payment went through and your order is confirmed.`),
    h2('Your order'),
    teaOrderSummaryHtml(items, amountCents),
    teaShipToHtml(address, name),
    callout({
      kicker: 'When it ships',
      body: `Every pouch is hand crafted and packaged with love by Joel's family, so please give us a few days. Your order will ship within <b>5 to 7 business days</b>, and you will get a note the moment it is on its way.`,
    }),
    h2('While your tea travels, here is what is in your cup'),
    p(`Steady is now <strong>twelve</strong> whole botanicals. Joel's family reformulated it in 2026: spearmint, fennel seed and sage were added, and red raspberry leaf for traditional use. Here is what researchers have studied each for, with the study one tap away, the same research we show on the site, and the same caveats.`),
    teaFlyerHtml(),
    p(`<a href="${SITE_URL}/tea/#science" style="color:${PALETTE.clay};font-weight:700;text-decoration:none;">See the full science on the site &rarr;</a>`),
    h2('How to brew it'),
    p(`One heaping teaspoon per cup, water just off the boil. Cover and steep 7 to 9 minutes, because hibiscus and hawthorn want the time. Two to three cups a day is the rhythm the studies used. Lovely hot, and excellent iced with a slice of lemon.`),
    callout({
      kicker: 'Your 60 day guarantee',
      body: `Give Steady an honest 60 days, drinking it every day the way the research was run. If you have done that and you are still not glad you did, reply to this email and we will refund your order in full.`,
    }),
    p(`One honest note from Joel: if you take heart or blood pressure medication, you do not need to skip Steady. Just let your doctor know you are starting it, keep taking your prescriptions exactly as directed, and keep monitoring your numbers. As they come down, tell your doctor, because your dose may need adjusting. Steady joins your doctor's care, it never replaces it. Only your doctor changes your medicine.`),
    p(`Thank you for trusting us with your cup.`),
    p(`Claudette Michaels<br>Personal Assistant to Joel Polley, RN<br>BraveWorks RN<br>braveworksrn@gmail.com`),
  ].join('');

  const bodyText = `Hi ${firstName || 'there'},

My name is Claudette Michaels. I am Joel Polley's personal assistant, and Joel asked me to confirm your order.

Thank you for your order of SVUTU Steady, the daily ruby tea from The BP Triangle Method. Your payment went through and your order is confirmed.

YOUR ORDER
${teaOrderLines(items).map((i) => `${i.qty} x ${i.name}`).join('\n')}${typeof amountCents === 'number' && amountCents > 0 ? `\nTotal paid: $${(amountCents / 100).toFixed(2)}` : ''}

WHEN IT SHIPS
Every pouch is hand crafted and packaged with love by Joel's family, so please give us a few days. Your order will ship within 5 to 7 business days, and you will get a note the moment it is on its way.

WHILE YOUR TEA TRAVELS, HERE IS WHAT IS IN YOUR CUP
Steady is now TWELVE whole botanicals. Joel's family reformulated it in 2026: spearmint, fennel seed and sage were added, and red raspberry leaf for traditional use. Here is what researchers have studied each for:

${teaFlyerText()}

See the full science: ${SITE_URL}/tea/#science

HOW TO BREW IT
One heaping teaspoon per cup, water just off the boil. Cover and steep 7 to 9 minutes. Two to three cups a day is the rhythm the studies used. Lovely hot, and excellent iced with a slice of lemon.

YOUR 60 DAY GUARANTEE
Give Steady an honest 60 days, drinking it every day the way the research was run. If you have done that and you are still not glad you did, reply to this email and we will refund your order in full.

One honest note from Joel: if you take heart or blood pressure medication, you do not need to skip Steady. Just let your doctor know you are starting it, keep taking your prescriptions exactly as directed, and keep monitoring your numbers. As they come down, tell your doctor, because your dose may need adjusting. Steady joins your doctor's care, it never replaces it. Only your doctor changes your medicine.

Thank you for trusting us with your cup.

Claudette Michaels
Personal Assistant to Joel Polley, RN
BraveWorks RN
braveworksrn@gmail.com`;

  // The shared shell says "my"; in this email the voice is Claudette's, so it is Joel's.
  const built = buildEmail({ preheader, bodyHtml, bodyText, unsubUrl });
  const joels = (t) => t
    .split('my latest videos').join("Joel's latest videos")
    .split('asked for my BP teaching').join("asked for Joel's BP teaching");
  return { html: joels(built.html), text: joels(built.text) };
}

// Send the tea buyer their confirmation + flyer. Best-effort, never throws.
async function sendTeaConfirmation({ email, firstName, items, amountCents, address, name }) {
  if (!process.env.RESEND_API_KEY) return;
  const unsubToken = signUnsubToken({ email });
  const unsubUrl = `${SITE_URL}/api/triangle-unsubscribe?token=${unsubToken}`;
  const { html, text } = buildTeaConfirmationEmail({ firstName, items, amountCents, address, name, unsubUrl });
  await getResend().emails.send({
    from: 'Claudette Michaels <care@bpquiz.com>',
    to: String(email).trim(),
    replyTo: 'braveworksrn@gmail.com',
    campaign: 'tea-steady-order-confirmed',
    subject: 'Your SVUTU Steady order is confirmed',
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${unsubUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  });
}

// ─── SVUTU Satin: buyer confirmation email (Annie's hormoneteas.com blend) ───
// Same three jobs as the Steady confirmation (verify order, set the 5-7 day
// hand-crafted shipping expectation, teach the cup) but Satin-branded: sage,
// fennel and spearmint, hormone-support framing, NO Steady flyer and NO BP
// research table (Satin has no per-herb study list on a site yet, and we never
// invent research links). ZERO em-dashes in visible copy.
export function buildSatinConfirmationEmail({ firstName, items, amountCents, address, name, unsubUrl }) {
  const preheader = 'Your order is confirmed. Hand crafted by our family and shipping within 5 to 7 business days. Here is what is in your cup.';
  const satinItems = items && items.length ? items : [{ name: 'SVUTU Satin', qty: 1 }];
  const bodyHtml = [
    `<div style="display:inline-block;font-size:12px;font-weight:700;color:${PALETTE.accentSage};border:1px solid ${PALETTE.accentSage};border-radius:999px;padding:5px 12px;margin-bottom:18px;font-family:${TEA_EMAIL_FONT};">Order confirmed</div>`,
    p(`Hi ${firstName || 'there'},`),
    p(`Thank you for your order of <b>SVUTU Satin</b>, our caffeine free herbal blend for women. Your payment went through and your order is confirmed.`),
    h2('Your order'),
    teaOrderSummaryHtml(satinItems, amountCents),
    teaShipToHtml(address, name),
    callout({
      kicker: 'When it ships',
      body: `Every pouch is hand crafted and packaged with love by our family, so give us a few days. Your order will ship within <b>5 to 7 business days</b>, and you will get a note the moment it is on its way.`,
    }),
    h2('What is in your cup'),
    p(`Satin is three whole botanicals, chosen for the season of life so many of the women in our community are walking through: <b>sage</b>, the herb traditionally leaned on through the change; <b>fennel</b>, the gentle seed women have brewed for balance for centuries; and <b>spearmint</b>, the soft mint that makes the whole cup a pleasure to drink. No caffeine, no flavorings, nothing else.`),
    h2('How to brew it'),
    p(`One heaping teaspoon per cup, water just off the boil. Cover and steep 5 to 7 minutes so the seeds and leaves give you everything they have. One to two cups a day as a daily ritual. Lovely hot, and just as nice iced.`),
    p(`One honest note: Satin is a food, not a medicine. If you take prescriptions or are working with your doctor on your hormones, let them know you are adding it, and keep following their care exactly. Satin joins your provider's care, it never replaces it.`),
    p(`Thank you for trusting us with your cup.`),
    p(`Joel Polley, RN, and the family behind SVUTU`),
  ].join('');

  const bodyText = `Hi ${firstName || 'there'},

Thank you for your order of SVUTU Satin, our caffeine free herbal blend for women. Your payment went through and your order is confirmed.

YOUR ORDER
${satinItems.map((i) => `${i.qty} x ${i.name}`).join('\n')}${typeof amountCents === 'number' && amountCents > 0 ? `\nTotal paid: $${(amountCents / 100).toFixed(2)}` : ''}

WHEN IT SHIPS
Every pouch is hand crafted and packaged with love by our family, so give us a few days. Your order will ship within 5 to 7 business days, and you will get a note the moment it is on its way.

WHAT IS IN YOUR CUP
Satin is three whole botanicals, chosen for the season of life so many of the women in our community are walking through: sage, the herb traditionally leaned on through the change; fennel, the gentle seed women have brewed for balance for centuries; and spearmint, the soft mint that makes the whole cup a pleasure to drink. No caffeine, no flavorings, nothing else.

HOW TO BREW IT
One heaping teaspoon per cup, water just off the boil. Cover and steep 5 to 7 minutes. One to two cups a day as a daily ritual. Lovely hot, and just as nice iced.

One honest note: Satin is a food, not a medicine. If you take prescriptions or are working with your doctor on your hormones, let them know you are adding it, and keep following their care exactly. Satin joins your provider's care, it never replaces it.

Thank you for trusting us with your cup.
Joel Polley, RN, and the family behind SVUTU`;

  return buildEmail({ preheader, bodyHtml, bodyText, unsubUrl });
}

// Send the Satin buyer their confirmation. Best-effort, never throws (caller
// guards). Mirrors sendTeaConfirmation.
async function sendSatinConfirmation({ email, firstName, items, amountCents, address, name }) {
  if (!process.env.RESEND_API_KEY) return;
  const unsubToken = signUnsubToken({ email });
  const unsubUrl = `${SITE_URL}/api/triangle-unsubscribe?token=${unsubToken}`;
  const { html, text } = buildSatinConfirmationEmail({ firstName, items, amountCents, address, name, unsubUrl });
  await getResend().emails.send({
    from: FROM,
    to: String(email).trim(),
    replyTo: REPLY_TO,
    campaign: 'tea-satin-order-confirmed',
    subject: 'Your SVUTU Satin order is confirmed',
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${unsubUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  });
}

// Send the buyer's case-review confirmation. Best-effort: a send failure never
// fails the webhook (the Joel alert is the backstop for fulfillment).
async function sendCaseReviewConfirmation({ email, firstName }) {
  const unsubToken = signUnsubToken({ email });
  const unsubUrl = `${SITE_URL}/api/triangle-unsubscribe?token=${unsubToken}`;
  const { html, text } = buildCaseReviewEmail({ firstName, unsubUrl, email });
  await getResend().emails.send({
    from: FROM,
    to: String(email).trim(),
    replyTo: REPLY_TO,
    campaign: 'case-review-welcome',
    subject: 'Joel has your case (your first step is inside)',
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${unsubUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  });
}

// Alert Joel that a $297 case review came in so he fulfills it manually. Reuses
// the same Joel-notify mechanism as alertUnmappedAmount (Resend email to
// JOEL_NOTIFY_EMAIL, [ACTION] subject). Best-effort, never throws.
// 2026-08-22 FIX: this alert used to hardcode "$297" in the subject, the first
// line, and the paid-in-full line. The case review also sells at $97 through
// the flash offer (metadata plan:'flash97', see api/_sprint-flash-emails.js),
// and resolveCaseReviewPlan collapses every non-3pay plan to 'full' — so a $97
// flash buyer generated an alert claiming $297 paid in full. Zebedee Qawi
// Abdullah's 2026-08-21 purchase was reported that way: a $200 overstatement on
// a manually fulfilled product, which is exactly the kind of error that leads
// to delivering the wrong scope or misreporting revenue. The amount now comes
// from the Stripe session and is never assumed.
async function alertJoelCaseReview({ sessionId, email, name, plan = 'full', amountCents = null }) {
  if (!process.env.RESEND_API_KEY) return;
  const to = process.env.JOEL_NOTIFY_EMAIL || REPLY_TO;
  const paid = Number.isFinite(amountCents) && amountCents > 0
    ? `$${(amountCents / 100).toLocaleString('en-US')}`
    : null;
  const priceLabel = paid || 'amount unconfirmed, check Stripe';
  const planLine = plan === '3pay'
    ? '3-pay plan (3 monthly payments; the subscription is capped to end after the 3rd charge)'
    : paid
      ? `paid in full (${paid})${plan === 'flash97' ? ' via the $97 flash offer' : ''}`
      : 'paid in full (amount unconfirmed, check the Stripe session)';
  try {
    await getResend().emails.send({
      from: 'BraveWorks Ops <joel@bpquiz.com>',
      to,
      replyTo: REPLY_TO,
      subject: `[ACTION] New case review to fulfill, ${priceLabel} (${email || 'unknown'})`,
      text: `A buyer purchased "Joel's Eyes On Your Case" (${priceLabel}). This is fulfilled MANUALLY by Joel.

Buyer:      ${name || '(no name)'} <${email || 'unknown'}>
Payment:    ${planLine}
Stripe session: ${sessionId}

Next step: pull their quiz + corners, review the case, and email them their exact next moves within 2 business days. Their automated confirmation (the "Joel has your case" email) has already gone out, so they are expecting you.`,
    });
  } catch (err) {
    console.error('stripe-webhook: failed to send case-review Joel alert', err.message);
  }
}

// ─── $1,997 "All In" 90-Day Program ───────────────────────────────────
// Recognized by metadata offer:'all-in' + plan ('full'|'deposit'|'plan'), with
// the specific price ids as a backstop. Env can override each price id.
const ALLIN_FULL_PRICE_ID = process.env.ALLIN_FULL_PRICE_ID || 'price_1TWftLHseZnO3rRZHCZwE2z7';
const ALLIN_DEPOSIT_PRICE_ID = process.env.ALLIN_DEPOSIT_PRICE_ID || 'price_1TvOULHseZnO3rRZZG8iyG9S';
const ALLIN_PLAN_PRICE_ID = process.env.ALLIN_PLAN_PRICE_ID || 'price_1TvOULHseZnO3rRZiQYF8LFS';
// 2026-08-10: two more installment prices, same bi-weekly cadence.
const ALLIN_3PAY_PRICE_ID = process.env.ALLIN_3PAY_PRICE_ID || 'price_1U2zjXHseZnO3rRZBD5jS4HK';
const ALLIN_9PAY_PRICE_ID = process.env.ALLIN_9PAY_PRICE_ID || 'price_1U2zjXHseZnO3rRZplplxLU5';
// 2026-08-13: balance tiers for deposit-payers (changemylifechallenge.com/payment).
// $1,800 one-time · 3 x $633 · 6 x $333, same bi-weekly cadence.
const ALLIN_BALANCE_FULL_PRICE_ID = process.env.ALLIN_BALANCE_FULL_PRICE_ID || 'price_1U44qEHseZnO3rRZAihXieRN';
const ALLIN_BALANCE_3PAY_PRICE_ID = process.env.ALLIN_BALANCE_3PAY_PRICE_ID || 'price_1U44qFHseZnO3rRZnM63I1b7';
const ALLIN_BALANCE_6PAY_PRICE_ID = process.env.ALLIN_BALANCE_6PAY_PRICE_ID || 'price_1U44qFHseZnO3rRZ3doJ66wm';

// Which All-In plans ride a Stripe subscription and therefore MUST be capped.
const ALLIN_SUB_PLANS = new Set(['plan', '3pay', '9pay', 'balance-3pay', 'balance-6pay', 'balance-9pay', 'balance-12pay', 'balance-14pay', 'balance-5pay-360', 'balance-4pay-450', 'sprint-balance-3pay']);

// Cap windows, in seconds. Each sits between the last wanted charge and the
// first unwanted one. Cap = 6 bi-weekly charges for 'plan' (day 0, ~14, ~28,
// ~42, ~56, ~70); cancel_at at now + 78 days ends it after the 6th and before
// a 7th (~day 84) can post. Same reasoning for the other two.
const ALLIN_CANCEL_SECONDS = {
  '3pay': 36 * 24 * 60 * 60,  // 3 charges: day 0, 14, 28. 4th would be day 42.
  'plan': 78 * 24 * 60 * 60,  // 6 charges: day 0 ... 70. 7th would be day 84.
  '9pay': 119 * 24 * 60 * 60, // 9 charges: day 0 ... 112. 10th would be day 126.
  // ⚠️ 2026-08-30 (Joel): the balance plans are MONTHLY now, not bi-weekly, so
  // these windows were RECOMPUTED. Leaving the bi-weekly numbers would have
  // been silently destructive in the opposite direction to the usual bug: a
  // 78-day cap on a monthly 6-pay cancels after the 3rd charge, so the customer
  // is cut off and roughly half the balance is never collected. A cap that is
  // too SHORT loses money as surely as one that is missing bills forever.
  //
  // Monthly charges land at roughly day 0, 30, 61, 91, 122, 152, 183, 213, 244,
  // 274, 305, 335. Each window sits between the last wanted charge and the
  // first unwanted one.
  'balance-3pay': 36 * 24 * 60 * 60,   // LEGACY bi-weekly, kept for in-flight subs.
  'sprint-balance-3pay': 36 * 24 * 60 * 60, // 3 charges EVERY 2 WEEKS: day 0, 14, 28; 4th would be day 42. (Sprint, 2026-09-30, was monthly 09-27)
  'balance-6pay': 167 * 24 * 60 * 60,  // 6 monthly: last ~day 152, 7th ~day 183.
  'balance-9pay': 259 * 24 * 60 * 60,  // 9 monthly: last ~day 244, 10th ~day 274.
  'balance-12pay': 350 * 24 * 60 * 60, // 12 monthly: last ~day 335, 13th ~day 365.
  // MONTHLY: negotiated for Karen Purvis 2026-10-04, who took the $7,500 tier
  // and asked for $500/mo on her $7,000 balance; 14 x $500 lands exactly on
  // $7,000. Charges at ~day 0, 30, 61, 91, 122, 152, 183, 213, 244, 274, 305,
  // 335, 366, 396; a 15th would post ~day 427, so 410 days sits between them.
  'balance-14pay': 410 * 24 * 60 * 60,
  // MONTHLY (not bi-weekly): negotiated for Brenda L Powell 2026-08-18, who
  // asked for $400/mo on her $1,800 balance; 5 x $360 monthly lands exactly on
  // $1,800 under her ceiling. Charges at ~day 0, 30, 61, 91, 122; a 6th would
  // post ~day 152, so 135 days sits safely between the 5th and 6th.
  'balance-5pay-360': 135 * 24 * 60 * 60,
  // MONTHLY: negotiated for Brenda Dancil-Jones 2026-08-26, who asked for her
  // $1,800 balance in 4 payments; 4 x $450 monthly lands exactly on $1,800.
  // Charges at ~day 0, 30, 61, 91; a 5th would post ~day 122, so 105 days
  // sits safely between the 4th and 5th.
  'balance-4pay-450': 105 * 24 * 60 * 60,
};
// Kept for anything still importing the old name.
const ALLIN_PLAN_CANCEL_SECONDS = ALLIN_CANCEL_SECONDS.plan;

// Resolve which All-In plan a session is (or null). Cheap metadata path first,
// then a Stripe line-item price-id backstop.
async function resolveAllInPlan(session) {
  const md = session.metadata || {};
  if (md.offer === 'all-in') {
    // 2026-08-10 BUG FIX. This used to be:
    //     if (md.plan === 'deposit') return 'deposit';
    //     if (md.plan === 'plan')    return 'plan';
    //     return 'full';
    // The trailing `return 'full'` swallowed every plan it did not know about.
    // When 3pay and 9pay were added that would have resolved a real
    // subscription as a one-time 'full' payment, so ALLIN_SUB_PLANS would not
    // match, cancel_at would never be written, and the customer would be
    // charged $699 or $267 every two weeks FOREVER. Recognize each plan
    // explicitly and only fall back to 'full' when there is no plan at all.
    if (md.plan === 'deposit') return 'deposit';
    if (md.plan === 'plan') return 'plan';
    if (md.plan === '3pay') return '3pay';
    if (md.plan === '9pay') return '9pay';
    if (md.plan === 'balance-full') return 'balance-full';
    if (md.plan === 'balance-3pay') return 'balance-3pay';
    if (md.plan === 'balance-6pay') return 'balance-6pay';
    if (md.plan === 'balance-9pay') return 'balance-9pay';
    if (md.plan === 'balance-12pay') return 'balance-12pay';
    if (md.plan === 'balance-14pay') return 'balance-14pay';
    if (md.plan === 'balance-5pay-360') return 'balance-5pay-360';
    if (md.plan === 'balance-4pay-450') return 'balance-4pay-450';
    // 2026-09-27: Life Change Sprint, 6 weeks, $1,997 one-time, credited on upgrade.
    if (md.plan === 'sprint') return 'sprint';
    if (md.plan === 'sprint-deposit') return 'sprint-deposit';
    if (md.plan === 'sprint-balance-full') return 'sprint-balance-full';
    if (md.plan === 'sprint-balance-3pay') return 'sprint-balance-3pay';
    if (md.plan === 'full' || !md.plan) return 'full';
    // A plan we do not recognize: never guess it is a one-time payment. If it
    // is a subscription, guessing 'full' is the forever-billing bug above.
    console.error(
      `stripe-webhook: all-in session ${session.id} has unknown plan '${md.plan}'. ` +
      'Refusing to resolve it. Add the plan to resolveAllInPlan and ALLIN_CANCEL_SECONDS.'
    );
    return null;
  }
  // Backstop: inspect line items for an All-In price id.
  try {
    const stripe = getStripe();
    const items = await stripe.checkout.sessions.listLineItems(session.id, { limit: 5 });
    for (const li of items.data) {
      const pid = li.price?.id;
      if (pid === ALLIN_DEPOSIT_PRICE_ID) return 'deposit';
      if (pid === ALLIN_PLAN_PRICE_ID) return 'plan';
      if (pid === ALLIN_3PAY_PRICE_ID) return '3pay';
      if (pid === ALLIN_9PAY_PRICE_ID) return '9pay';
      if (pid === ALLIN_BALANCE_FULL_PRICE_ID) return 'balance-full';
      if (pid === ALLIN_BALANCE_3PAY_PRICE_ID) return 'balance-3pay';
      if (pid === ALLIN_BALANCE_6PAY_PRICE_ID) return 'balance-6pay';
      if (pid === ALLIN_FULL_PRICE_ID) return 'full';
    }
  } catch (err) {
    console.warn('stripe-webhook: all-in line-item check failed (non-fatal)', err.message);
  }
  return null;
}

function escAllIn(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Buyer confirmation for an All-In purchase. Best-effort; a send failure never
// fails the webhook (the Joel alert is the fulfillment backstop).
// 2026-09-18 BIRTHDAY 42: 42% off, $4,350 program. The deposit is $200 on the
// birthday (Joel, 12:27 CT; it was $500 for the first hour and none sold), so
// every line here is BUILT from what Stripe actually charged instead of typed:
// a deposit line states the balance as $4,350 minus the deposit, a plan line
// states its own charge as the per-payment amount. Mirrors bdayBalanceCents()
// in create-embedded-checkout.js.
const BDAY42_TOTAL_CENTS = 435000;
const BDAY42_PLAN_COUNT = { 'balance-6pay': 6, 'balance-9pay': 9, 'balance-12pay': 12 };
const BDAY42_WORDS = { 6: ['Five', 'sixth'], 9: ['Eight', 'ninth'], 12: ['Eleven', 'twelfth'] };
const usd = (c) => `$${(c / 100).toLocaleString('en-US')}`;
function bday42BuyerLine(plan, amountCents) {
  if (!Number.isFinite(amountCents) || amountCents <= 0) return null;
  if (plan === 'deposit') {
    return `Your ${usd(amountCents)} deposit is in and your spot is locked at the birthday price: 42% off, $4,350 for the whole program instead of $7,500. That deposit comes off the price, so your remaining balance is ${usd(BDAY42_TOTAL_CENTS - amountCents)}, and it stays that way. Settle it at changemylifechallenge.com/payment, where you can pay it in full or spread it over 6, 9 or 12 monthly payments.`;
  }
  if (plan === 'balance-full') return 'Your balance is settled in full at the birthday price. With your deposit, you are all paid up at $4,350 and your spot is locked.';
  if (plan === 'full') return 'You are all in, paid in full at the birthday price: $4,350, 42% off. Your spot is locked.';
  const n = BDAY42_PLAN_COUNT[plan];
  if (!n) return null;
  const [more, nth] = BDAY42_WORDS[n];
  return `Your first balance payment is in at the birthday price. ${more} more payments of ${usd(amountCents)} run automatically each month, ${n} in total, on top of the deposit you already paid. After the ${nth} payment you are done.`;
}
function bday42JoelLine(plan, amountCents) {
  if (!Number.isFinite(amountCents) || amountCents <= 0) return null;
  if (plan === 'deposit') return `BIRTHDAY 42% DEPOSIT (${usd(amountCents)}). Program $4,350, balance ${usd(BDAY42_TOTAL_CENTS - amountCents)} still to collect. Her /payment link prices itself from this deposit session automatically, all plans MONTHLY.`;
  if (plan === 'balance-full') return `BIRTHDAY 42% BALANCE paid in full (${usd(amountCents)}). Fully settled at $4,350.`;
  if (plan === 'full') return 'BIRTHDAY 42% paid in full ($4,350).';
  const n = BDAY42_PLAN_COUNT[plan];
  if (!n) return null;
  return `BIRTHDAY 42% BALANCE ${n} x ${usd(amountCents)} MONTHLY (${usd(n * amountCents)} on top of the deposit; auto-capped after the ${n}th charge).`;
}

async function sendAllInConfirmation({ email, firstName, plan, amountCents = null, promo = null, fasttrack = false }) {
  const name = firstName ? escAllIn(firstName) : 'there';
  const unsubToken = signUnsubToken({ email });
  const unsubUrl = `${SITE_URL}/api/triangle-unsubscribe?token=${unsubToken}`;
  // 2026-08-10: three installment plans now. The old ternary fell through to
  // "paid in full" for anything it did not recognize, so a 3pay or 9pay buyer
  // would have been told she was paid in full while her card kept getting
  // charged every two weeks. Each plan states its own real cadence.
  // WARNING 2026-08-31. Every line below described the RETIRED $1,997 offer.
  // Sandra V Williams paid $500 on 2026-08-31 and was emailed "Your $197
  // deposit is in": told in writing that she paid a different amount than she
  // paid, on a program that no longer sells at that price. Rewritten for the
  // live $7,500 / $500 deposit / $7,000 balance offer.
  //
  // Two further live bugs fixed at the same time: 'balance-9pay' and
  // 'balance-12pay' are sellable (PLAN_BY_TIER in create-embedded-checkout.js)
  // but had NO entry here, so they fell through the `|| ...full` default and
  // told a woman on a 9- or 12-month plan she was "paid in full" while her
  // card kept getting charged.
  //
  // The default is no longer `full`. Defaulting an unknown plan to the most
  // reassuring sentence in the map is how both of those bugs stayed quiet.
  const ALLIN_BUYER_PLAN_LINES = {
    deposit: 'Your $500 deposit is in and your spot is locked. That $500 comes off the price, not on top of it. When you are ready, settle the remaining $7,000 at changemylifechallenge.com/payment, where you can pay it in full or spread it over 6, 9 or 12 monthly payments.',
    'balance-full': 'Your balance is settled in full. With your deposit, you are all paid up and your spot is locked.',
    'balance-6pay': 'Your first balance payment is in. Five more payments of $1,295 run automatically each month, six in total, on top of the deposit you already paid. After the sixth payment you are done.',
    'balance-9pay': 'Your first balance payment is in. Eight more payments of $935 run automatically each month, nine in total, on top of the deposit you already paid. After the ninth payment you are done.',
    'balance-12pay': 'Your first balance payment is in. Eleven more payments of $750 run automatically each month, twelve in total, on top of the deposit you already paid. After the twelfth payment you are done.',
    'balance-14pay': 'Your first balance payment is in. Thirteen more payments of $500 run automatically each month, fourteen in total, on top of the deposit you already paid. After the fourteenth payment you are done.',
    full: 'You are all in, paid in full. Your spot is locked.',
    'sprint-deposit': 'Your $200 Sprint deposit is in and your spot is locked. That deposit is non-refundable and it comes off the price. Settle the remaining $1,797 at bpquiz.com/sprint-balance: pay it in full and a one-on-one coaching session is added, or spread it across 3 payments of $649, one every two weeks.',
    'sprint-balance-full': 'Your Sprint balance is settled in full. With your deposit you are all paid up, your spot is locked, and your bonus one-on-one coaching session is yours. We will reach out to schedule it.',
    'sprint-balance-3pay': 'Your first Sprint balance payment is in. Two more payments of $649 run automatically every two weeks, three in total, all inside your 6-week Sprint, on top of the deposit you already paid. After the third payment you are done.',
    sprint: 'Your $1,997 Sprint payment is in and your spot is locked. This is the 6-week Sprint: weekly coaching and live Q&A, your health review and your plan. If you decide to move up to the full Life Change Accelerator at any point, every dollar of this payment is credited toward it.',
    // Legacy $1,997-era plans, kept ONLY so in-flight subscribers still get
    // accurate mail. Do not sell these.
    '3pay': 'Your first payment is in and your spot is locked. Two more payments of $699 run automatically every two weeks, three in total.',
    plan: 'Your first payment is in and your spot is locked. Five more payments of $367 run automatically every two weeks, six in total.',
    '9pay': 'Your first payment is in and your spot is locked. Eight more payments of $267 run automatically every two weeks, nine in total.',
    'balance-3pay': 'Your first balance payment is in. Two more payments of $633 run automatically every two weeks, three in total, on top of the deposit you already paid.',
    'balance-5pay-360': 'Your first balance payment is in. Four more payments of $360 run automatically each month, five in total, on top of the deposit you already paid. After the fifth payment you are done.',
    'balance-4pay-450': 'Your first balance payment is in. Three more payments of $450 run automatically each month, four in total, on top of the deposit you already paid. After the fourth payment you are done.',
  };
  // An unrecognised plan now says only what Stripe actually charged and claims
  // nothing about what happens next.
  const buyerPaid = Number.isFinite(amountCents) && amountCents > 0
    ? `$${(amountCents / 100).toLocaleString('en-US')}`
    : null;
  // 2026-10-05: Sprint deposits that landed before the Q&A cutoff earned a
  // 1:1 Fast-Track Call. The server stamped it; this just says so.
  const fastLine = fasttrack && plan === 'sprint-deposit'
    ? ' You also earned the 1:1 Fast-Track Call by getting your deposit in before the Q&A ended. We will reach out to schedule it.'
    : '';
  const planLine = ((promo === 'bday42' && bday42BuyerLine(plan, amountCents))
    || ALLIN_BUYER_PLAN_LINES[plan]
    || (buyerPaid
      ? `Your payment of ${buyerPaid} is in and your spot is locked. I will confirm your payment schedule with you directly.`
      : 'Your payment is in and your spot is locked. I will confirm your payment schedule with you directly.')) + fastLine;
  // 2026-08-06 (Joel): "congratulations for prioritizing your health" welcome.
  // 2026-10-05 (Joel): the Sunday Q&A Clarity Call block was REMOVED from this
  // email. It is not in the HTML or the text any more and the subject no longer
  // promises it. The three first steps carry the email now, and the 1:1 is the
  // only meeting it commits to. To restore the call, put the block back and set
  // a real day and time in the parked labels near the top of this file.
  const html = `<!doctype html><html><body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:560px;margin:0 auto;padding:1.5rem;color:#1E2B2A;line-height:1.65;background:#FAF6EF;">
<p style="font-size:0.8rem;letter-spacing:0.14em;text-transform:uppercase;color:#B93C20;font-weight:700;margin:0 0 1rem;">You are in &middot; The Life Change Accelerator</p>
<h2 style="margin:0 0 1rem;font-weight:600;">Congratulations, ${name}.</h2>
<p>Prioritizing your health, on purpose, ahead of everything competing for that spot: that is not a small decision, and I do not treat it like one.</p>
<p>${planLine}</p>
<p style="margin:1.2rem 0 0.4rem;font-weight:700;">Your three first steps</p>
<ol style="margin:0 0 1.2rem;padding-left:1.2rem;">
<li style="margin:0 0 0.6rem;"><strong>Sign your coaching agreement.</strong> Claudette, my assistant, is sending it to you in a separate email with a one-minute link to sign it online.</li>
<li style="margin:0 0 0.6rem;"><strong>Take your assessment:</strong> <a href="https://bpquiz.com/accelerator-assessment" style="color:#B93C20;font-weight:700;">bpquiz.com/accelerator-assessment</a> &mdash; this is the one thing we need back before your 1:1.</li>
<li style="margin:0;"><strong>Book your 1:1 with both of us:</strong> reply to this email with two times that work and we will lock one in.</li>
</ol>
<p>Watch your inbox over the next day or two for your intake. I personally build your plan around your numbers, your medications, and your history, so I need to see your case first. Fill it out as completely as you can. The more I see, the sharper your plan, and the more we can use your 1:1 for your real questions instead of paperwork.</p>
<p>This is education and lifestyle support alongside your doctor, never a replacement for them. They make every call about your medication. My job is to help you understand what your body has been trying to tell you, and to walk this with you.</p>
<p style="margin-top:1.6rem;">I am glad you decided. Send me those two times and we will get your 1:1 on the calendar.</p>
<p style="margin-top:1.2rem;">&mdash; Joel Polley, RN<br/><span style="color:#9A9A9A;font-size:0.88rem;">BraveWorks RN &middot; BPQuiz.com</span></p>
<hr style="margin:1.6rem 0 0.8rem;border:none;border-top:1px solid #E4DACE;">
<p style="color:#9A9A9A;font-size:0.78rem;margin:0;">Reply to this email any time. Educational content only, not medical advice.${process.env.BUSINESS_POSTAL_ADDRESS ? ` BraveWorks RN &middot; ${escAllIn(process.env.BUSINESS_POSTAL_ADDRESS)}` : ''}</p>
</body></html>`;
  const text = `Congratulations, ${firstName || 'there'}.

Prioritizing your health, on purpose, ahead of everything competing for that spot: that is not a small decision, and I do not treat it like one.

${planLine}

YOUR THREE FIRST STEPS
1. Sign your coaching agreement. Claudette, my assistant, is sending it to you in a separate email with a one-minute link to sign it online.
2. Take your assessment: https://bpquiz.com/accelerator-assessment — this is the one thing we need back before your 1:1.
3. Book your 1:1 with both of us: reply to this email with two times that work and we will lock one in.

Watch your inbox over the next day or two for your intake. I personally build your plan around your numbers, your medications, and your history, so I need to see your case first. Fill it out as completely as you can. The more I see, the sharper your plan, and the more we can use your 1:1 for your real questions instead of paperwork.

This is education and lifestyle support alongside your doctor, never a replacement for them. They make every call about your medication.

I am glad you decided. Send me those two times and we will get your 1:1 on the calendar.

-- Joel Polley, RN
BraveWorks RN / BPQuiz.com`;
  await getResend().emails.send({
    from: FROM,
    to: String(email).trim(),
    replyTo: REPLY_TO,
    campaign: 'allin-welcome',
    subject: 'Congratulations! Your spot is locked (your first steps inside)',
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${unsubUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  });
}

// Alert Joel that an All-In buyer came in so he builds their assessment/onboarding.
async function alertJoelAllIn({ sessionId, email, name, plan, amountCents = null, promo = null, fasttrack = false }) {
  if (!process.env.RESEND_API_KEY) return;
  const to = process.env.JOEL_NOTIFY_EMAIL || REPLY_TO;
  const ALLIN_JOEL_PLAN_LINES = {
    deposit: 'DEPOSIT only ($500). Balance of $7,000 still to collect before/at start. Send her changemylifechallenge.com/payment (deposit-credited: $7,000 full / 6 x $1,295 / 9 x $935 / 12 x $750, all MONTHLY).',
    'balance-full': 'BALANCE paid in full ($7,000 after the $500 deposit). Fully settled at $7,500.',
    'balance-6pay': 'BALANCE 6 x $1,295 MONTHLY ($7,770 after the $500 deposit; auto-capped after the 6th charge).',
    'balance-9pay': 'BALANCE 9 x $935 MONTHLY ($8,415 after the $500 deposit; auto-capped after the 9th charge).',
    'balance-12pay': 'BALANCE 12 x $750 MONTHLY ($9,000 after the $500 deposit; auto-capped after the 12th charge).',
    'balance-14pay': 'BALANCE 14 x $500 MONTHLY ($7,000 after the $500 deposit; auto-capped after the 14th charge).',
    full: 'Paid in full ($7,500).',
    'sprint-deposit': 'SPRINT DEPOSIT ($200, NON-REFUNDABLE). 6-week Sprint. Balance $1,797 to collect at bpquiz.com/sprint-balance ($1,797 full + bonus 1:1, or 3 x $649 EVERY 2 WEEKS). NO bonuses, NO guarantee, NO year of access. Credit everything paid if she upgrades to $7,500.',
    'sprint-balance-full': 'SPRINT BALANCE paid in full ($1,797 after the $200 deposit). Fully settled at $1,997. SHE EARNED THE BONUS 1:1 SESSION: schedule it.',
    'sprint-balance-3pay': 'SPRINT BALANCE 3 x $649 EVERY 2 WEEKS ($1,947 after the $200 deposit; day 0/14/28, auto-capped after the 3rd charge).',
    sprint: 'SPRINT ($1,997, 6 weeks, paid in full). NO bonuses, NO guarantee, NO 1:1, NO year of access. Credit the full $1,997 if she upgrades to the $7,500 Accelerator.',
    // Legacy $1,997-era plans. In-flight subscribers only; not sellable.
    '3pay': 'LEGACY 3 x $699 bi-weekly ($2,097 over 6 weeks; auto-capped after the 3rd charge).',
    plan: 'LEGACY 6 x $367 bi-weekly ($2,202 over 12 weeks; auto-capped after the 6th charge).',
    '9pay': 'LEGACY 9 x $267 bi-weekly ($2,403 over 18 weeks; auto-capped after the 9th charge).',
    'balance-3pay': 'LEGACY BALANCE 3 x $633 bi-weekly ($1,899 after the $197 deposit; auto-capped after the 3rd charge).',
    'balance-5pay-360': 'LEGACY BALANCE 5 x $360 MONTHLY ($1,800 after the $197 deposit; auto-capped after the 5th charge). Negotiated (Brenda L Powell, 2026-08-18).',
    'balance-4pay-450': 'LEGACY BALANCE 4 x $450 MONTHLY ($1,800 after the $197 deposit; auto-capped after the 4th charge). Negotiated (Brenda Dancil-Jones, 2026-08-26).',
  };
  const planLine = (promo === 'bday42' && bday42JoelLine(plan, amountCents))
    || ALLIN_JOEL_PLAN_LINES[plan] || `UNKNOWN PLAN '${plan}' — check Stripe before assuming anything.`;
  // Stated separately from the plan line and read straight off the Stripe
  // session, so a stale map entry can misdescribe the schedule but can never
  // misreport the money. alertJoelCaseReview already works this way, after the
  // same class of bug overstated a $97 sale as $297 on 2026-08-21.
  const paidToday = Number.isFinite(amountCents) && amountCents > 0
    ? `$${(amountCents / 100).toLocaleString('en-US')}`
    : 'amount unconfirmed, check Stripe';
  try {
    await getResend().emails.send({
      from: 'BraveWorks Ops <joel@bpquiz.com>',
      to,
      replyTo: REPLY_TO,
      subject: `[ACTION] New ALL IN buyer — ${paidToday} — build their assessment (${email || 'unknown'})`,
      text: `A buyer just enrolled in the Life Change Accelerator.

Buyer:         ${name || '(no name)'} <${email || 'unknown'}>
Charged today: ${paidToday}   (read from the Stripe session, never assumed)
Plan:          ${planLine}${fasttrack ? '\n🔔 FAST-TRACK CALL EARNED: deposit landed before the Q&A cutoff. Schedule her 1:1 Fast-Track Call.' : ''}
Stripe session: ${sessionId}

Next step: build their personalized assessment/intake and start their onboarding. Their automated confirmation ("You are in") has already gone out, so they are expecting their intake next.`,
    });
  } catch (err) {
    console.error('stripe-webhook: failed to send all-in Joel alert', err.message);
  }
}

// Stripe all-in plan -> Claudette onboarding tier. paidInFull unlocks the plus
// one, the 1:1 and the bonuses on the health programs (Joel, 2026-11-03).
const ALLIN_ONBOARD = {
  full: { tier: 'accelerator7500', paidInFull: true },
  deposit: { tier: 'accelerator7500', paidInFull: false },
  'balance-full': { tier: 'accelerator7500', paidInFull: true },
  'balance-6pay': { tier: 'accelerator7500', paidInFull: false },
  'balance-9pay': { tier: 'accelerator7500', paidInFull: false },
  'balance-12pay': { tier: 'accelerator7500', paidInFull: false },
  'balance-14pay': { tier: 'accelerator7500', paidInFull: false },
  sprint: { tier: 'sprint1997', paidInFull: true },
  'sprint-deposit': { tier: 'sprint1997', paidInFull: false },
  'sprint-balance-full': { tier: 'sprint1997', paidInFull: true },
  'sprint-balance-3pay': { tier: 'sprint1997', paidInFull: false },
};

// The full All-In workflow: idempotent per session, records a bwbp: marker,
// caps the bi-weekly plan subscription at 6 charges, sends the buyer
// confirmation, and alerts Joel. plan: 'full' | 'deposit' | 'plan'.
async function processAllIn(session, plan = 'full') {
  // The single source of truth for "what did she actually pay". Never inferred
  // from the plan name: that inference is what emailed Sandra V Williams
  // "$197" for a $500 charge on 2026-08-31.
  const allInAmountCents = session.amount_total ?? session.amount_subtotal ?? null;
  const customerEmail = session.customer_details?.email;
  const customerName = session.customer_details?.name;
  const firstName = firstNameOf(customerName);

  if (!customerEmail) {
    console.error('stripe-webhook: all-in session has no customer email', session.id);
    await alertJoelAllIn({ sessionId: session.id, email: null, name: customerName, plan, amountCents: allInAmountCents, promo: session.metadata?.promo || null, fasttrack: session.metadata?.fasttrack === '1' });
    return { action: 'all_in', delivered: false, reason: 'no_email', plan };
  }

  const emailKey = String(customerEmail).trim().toLowerCase();
  const doneKey = `bwbp:allindone:${session.id}`;
  let progress = null;
  try {
    progress = await kv.get(doneKey);
    if (progress && progress.completedAt) {
      return { action: 'all_in', deduplicated: true, customer_email: customerEmail, plan };
    }
  } catch (err) {
    console.warn('stripe-webhook: allindone read failed (continuing)', err.message);
  }
  progress = progress || {};
  const DONE_TTL = { ex: 60 * 60 * 24 * 45 };

  // Buyer cohort record (separate key space from the drip state machine).
  try {
    await kv.set(`bwbp:allin:${emailKey}`, {
      email: emailKey,
      firstName,
      sessionId: session.id,
      plan,
      confirmedAt: new Date().toISOString(),
      status: 'awaiting_assessment',
    });
  } catch (err) {
    console.warn('stripe-webhook: all-in KV record failed (non-fatal)', err.message);
  }

  // ── Promote the drip state machine to 'buyer' ───────────────────────────
  // 2026-08-11 BUG FIX. processAllIn wrote bwbp:allin:<email> and stopped. It
  // never touched bwbp:drip:<email>, which is what the email sequences read.
  // So somebody could pay $1,997 and stay `state: 'lead'` forever, still
  // receiving the lead nurture arc that exists to sell them the thing they
  // already bought.
  //
  // This was live and it hit real people. Priscilla Harlins paid in full on
  // Jul 20 and was still state:'lead' three weeks later. Luvenia Truss put
  // down a deposit Aug 9 and was still 'lead'. The only All-In members
  // correctly marked 'buyer' got there by ALSO buying a $17 kit, because the
  // kit path does transition state. Nothing about All-In did.
  //
  // Enrich, never clobber: keep an existing buyer's tier/timers, and never
  // demote. A deposit-only member is a buyer too, so every plan promotes.
  try {
    const dripKey = `bwbp:drip:${emailKey}`;
    const existing = await kv.get(dripKey);
    const nowIso = new Date().toISOString();
    const allinFields = {
      isPaidCustomer: true,
      isAllIn: true,
      allInPlan: plan,
      allInPurchasedAt: nowIso,
    };
    if (existing) {
      const alreadyBuyer = existing.state === 'buyer';
      await kv.set(dripKey, {
        ...existing,
        ...allinFields,
        firstName: existing.firstName || firstName || '',
        purchasedAt: existing.purchasedAt || nowIso,
        tags: Array.from(new Set([...(existing.tags || []), 'all-in', `all-in-${plan}`])),
        // Only move the state clock if they were not already a buyer, so an
        // existing buyer's sequence position is not reset by this purchase.
        ...(alreadyBuyer ? {} : { state: 'buyer', stateEnteredAt: nowIso }),
      });
    } else {
      await kv.set(dripKey, {
        email: emailKey,
        firstName: firstName || '',
        ...allinFields,
        purchasedAt: nowIso,
        enrolledAt: nowIso,
        state: 'buyer',
        stateEnteredAt: nowIso,
        lastSentDay: 0,
        optedIn: true,
        source: 'all-in',
        tags: ['all-in', `all-in-${plan}`],
      });
    }
  } catch (err) {
    console.error('stripe-webhook: all-in drip promotion FAILED — this buyer may still be in the lead arc', emailKey, err.message);
  }

  // ── Installment plans: cap the subscription at N bi-weekly charges ──
  // GUARDED so only an All-In subscription is ever touched: re-read the
  // subscription and require the all-in marker (on it or the session) before
  // writing cancel_at.
  //
  // 2026-08-10: three installment plans now, not one. THIS BLOCK IS THE ONLY
  // THING STOPPING THEM BILLING FOREVER. Stripe has no "charge N times then
  // stop" for a plain recurring price, so the cap is cancel_at written here on
  // the first webhook. A plan added to create-embedded-checkout.js WITHOUT an
  // entry in ALLIN_CANCEL_SECONDS below would bill the customer every two
  // weeks until she notices, which is why the fallthrough logs loudly instead
  // of silently doing nothing.
  //
  // Each window sits between the last wanted charge and the first unwanted one:
  //   3pay  charges day 0, 14, 28 (last)  next would be 42  -> cancel day 36
  //   plan  charges day 0 ... 70 (last)   next would be 84  -> cancel day 78
  //   9pay  charges day 0 ... 112 (last)  next would be 126 -> cancel day 119
  if (ALLIN_SUB_PLANS.has(plan) && session.subscription) {
    try {
      const stripe = getStripe();
      const subId =
        typeof session.subscription === 'string' ? session.subscription : session.subscription.id;
      const sub = await stripe.subscriptions.retrieve(subId);
      const smd = sub.metadata || {};
      const sessionMd = session.metadata || {};
      const isAllInSub = smd.offer === 'all-in' || sessionMd.offer === 'all-in';
      const windowSeconds = ALLIN_CANCEL_SECONDS[plan];
      if (!isAllInSub) {
        console.warn('stripe-webhook: all-in plan session resolved but subscription lacks the marker, NOT capping', subId);
      } else if (!windowSeconds) {
        console.error(
          `stripe-webhook: all-in plan '${plan}' has NO cancel window configured. ` +
          `Subscription ${subId} will bill forever until it is capped by hand. ` +
          'Add it to ALLIN_CANCEL_SECONDS.'
        );
      } else if (!sub.cancel_at) {
        const cancelAt = Math.floor(Date.now() / 1000) + windowSeconds;
        await stripe.subscriptions.update(subId, { cancel_at: cancelAt });
      }
    } catch (err) {
      console.error('stripe-webhook: all-in plan cancel_at failed (cap the subscription manually)', err.message);
    }
  }

  // ── Buyer confirmation (skip if a prior attempt of this session sent it) ──
  let delivered = Boolean(progress.confirmationSentAt);
  if (!delivered) {
    // 2026-11-11: the coaching agreement no longer rides on this email. Claudette
    // sends it (enrollBuyer below) with a sign link, and her cron chases the
    // signature. Joel's welcome stays his voice only.
    try {
      await sendAllInConfirmation({ email: customerEmail, firstName, plan, amountCents: allInAmountCents, promo: session.metadata?.promo || null, fasttrack: session.metadata?.fasttrack === '1' });
      delivered = true;
      progress.confirmationSentAt = new Date().toISOString();
      try { await kv.set(doneKey, progress, DONE_TTL); } catch { /* non-fatal */ }
    } catch (err) {
      console.error('stripe-webhook: all-in confirmation send failed', err.message);
    }
  }

  // ── Alert Joel (always) ──
  await alertJoelAllIn({ sessionId: session.id, email: customerEmail, name: customerName, plan, amountCents: allInAmountCents, promo: session.metadata?.promo || null, fasttrack: session.metadata?.fasttrack === '1' });

  // ── Claudette's onboarding (2026-11-11) ──
  // Everything the buyer owns, the agreement with a sign link, the plus one on
  // paid in full, and the unsigned follow-ups. Idempotent on session.id. The
  // legacy $1,997-era plans are not sold and would get the $7,500 agreement
  // text, so they are skipped on purpose and logged.
  if (!progress.onboardedAt) {
    const onboard = ALLIN_ONBOARD[plan];
    if (!onboard) {
      console.warn(`stripe-webhook: all-in plan '${plan}' has no Claudette onboarding mapping; onboard by hand (api/onboard-enroll.js)`, session.id);
    } else {
      try {
        await enrollBuyer({
          email: customerEmail,
          first: firstName,
          last: String(customerName || '').trim().split(/\s+/).slice(1).join(' '),
          phone: session.customer_details?.phone || '',
          tier: onboard.tier,
          paidInFull: onboard.paidInFull,
          amountCents: allInAmountCents,
          source: 'triangle-webhook:all-in',
          sourceId: session.id,
        });
        progress.onboardedAt = new Date().toISOString();
      } catch (err) {
        console.error('stripe-webhook: Claudette onboarding failed; run api/onboard-enroll.js by hand', customerEmail, err.message);
      }
    }
  }

  progress.completedAt = new Date().toISOString();
  try { await kv.set(doneKey, progress, DONE_TTL); } catch { /* non-fatal */ }

  return { action: 'all_in', delivered, customer_email: customerEmail, plan };
}

// The full case-review workflow: record a bwbp:-namespaced marker (so a retry is
// idempotent at the business level and the buyer record reflects it), bump the
// monthly capacity counter, flag the buyer's drip record, cap a 3-pay
// subscription at 3 cycles, send the buyer confirmation, and alert Joel.
// Returns a result object for the handler. plan: 'full' | '3pay'.
async function processCaseReview(session, plan = 'full') {
  const customerEmail = session.customer_details?.email;
  const customerName = session.customer_details?.name;
  const firstName = firstNameOf(customerName);

  if (!customerEmail) {
    console.error('stripe-webhook: case-review session has no customer email', session.id);
    // Still alert Joel so the paid review is never silently dropped.
    await alertJoelCaseReview({ sessionId: session.id, email: null, name: customerName, plan, amountCents: session.amount_total });
    return { action: 'case_review', delivered: false, reason: 'no_email', plan };
  }

  const emailKey = String(customerEmail).trim().toLowerCase();

  // ── Per-session business dedupe + partial-progress record ──
  // completedAt set → this SESSION already fully processed, skip everything.
  // A partially-complete record (e.g. buyer confirmation sent, then a later
  // step threw and Stripe is retrying) re-attempts only what didn't finish.
  const crDoneKey = `bwbp:crdone:${session.id}`;
  let crProgress = null;
  try {
    crProgress = await kv.get(crDoneKey);
    if (crProgress && crProgress.completedAt) {
      return { action: 'case_review', deduplicated: true, customer_email: customerEmail, plan };
    }
  } catch (err) {
    console.warn('stripe-webhook: crdone read failed (continuing)', err.message);
  }
  crProgress = crProgress || {};
  const CR_DONE_TTL = { ex: 60 * 60 * 24 * 30 };

  // bwbp:-namespaced cohort record for the case-review buyer. Separate key space
  // from the drip state machine (bwbp:drip:) so it never collides with tier
  // delivery. Per-session dedupe now lives on bwbp:crdone: above, so a retry of
  // THIS session keeps the original record, while a genuine SECOND purchase by
  // the same buyer (new session id) refreshes it and counts a new slot.
  const reviewKey = `bwbp:casereview:${emailKey}`;
  try {
    const existing = await kv.get(reviewKey);
    if (!existing || existing.sessionId !== session.id) {
      await kv.set(reviewKey, {
        email: emailKey,
        firstName,
        sessionId: session.id,
        confirmedAt: new Date().toISOString(),
        status: 'awaiting_review',
        plan,
      });
      // ── Monthly capacity counter (read by api/case-review-slots.js) ──
      // Incremented only on the FIRST record write for this session so a
      // Stripe retry never double-counts a slot. Best-effort: a counter
      // failure never blocks fulfillment.
      try {
        await kv.incr(caseReviewCountKey());
      } catch (err) {
        console.warn('stripe-webhook: case-review slot counter incr failed (non-fatal)', err.message);
      }
    }
  } catch (err) {
    console.warn('stripe-webhook: case-review KV record failed (non-fatal)', err.message);
  }

  // ── Flag the buyer's drip record (do NOT flip their state) ──
  // A lead who buys the case review stays in state 'lead' (they still have no
  // kit, so the lead education arc still fits), but caseReview:true lets the
  // lead cron drop its selling CTAs for them. Only an EXISTING record is
  // touched; we never create a drip record here (that would enroll someone in
  // an email arc they never opted into).
  try {
    const dripKey = `bwbp:drip:${emailKey}`;
    const drip = await kv.get(dripKey);
    if (drip) {
      await kv.set(dripKey, {
        ...drip,
        caseReview: true,
        caseReviewAt: drip.caseReviewAt || new Date().toISOString(),
      });
    }
  } catch (err) {
    console.warn('stripe-webhook: case-review drip flag failed (non-fatal)', err.message);
  }

  // ── 3-pay: cap the subscription at 3 cycles ──
  // The 3-pay plan rides a Stripe subscription. Set cancel_at 65 days out so it
  // bills day 0, ~30, ~60 and ends before a 4th charge. GUARDED so only a
  // case-review subscription is ever touched: we re-read the subscription and
  // require the case-review marker on it (or on the session) before writing.
  if (plan === '3pay' && session.subscription) {
    try {
      const stripe = getStripe();
      const subId =
        typeof session.subscription === 'string' ? session.subscription : session.subscription.id;
      const sub = await stripe.subscriptions.retrieve(subId);
      const smd = sub.metadata || {};
      const sessionMd = session.metadata || {};
      const isCaseReviewSub =
        smd.offer === 'case-review' ||
        smd.kind === 'case-review' ||
        sessionMd.offer === 'case-review' ||
        sessionMd.kind === 'case-review';
      if (!isCaseReviewSub) {
        console.warn('stripe-webhook: 3pay session resolved as case-review but subscription lacks the marker, NOT capping', subId);
      } else if (!sub.cancel_at) {
        const cancelAt = Math.floor(Date.now() / 1000) + CASE_REVIEW_3PAY_CANCEL_SECONDS;
        await stripe.subscriptions.update(subId, { cancel_at: cancelAt });
      }
    } catch (err) {
      // Loud log: if this fails the subscription bills PAST 3 payments until
      // capped by hand. The Joel alert below names the plan so he can verify.
      console.error('stripe-webhook: case-review 3pay cancel_at failed (cap the subscription manually)', err.message);
    }
  }

  // ── Buyer confirmation ── skipped if a prior attempt of this session
  // already sent it (progress marker); a fresh failure is recorded and thrown
  // AFTER the Joel alert below so fulfillment is never lost while Stripe
  // retries the confirmation.
  let delivered = Boolean(crProgress.confirmationSentAt);
  let confirmationError = null;
  if (!delivered) {
    try {
      await sendCaseReviewConfirmation({ email: customerEmail, firstName });
      delivered = true;
      crProgress.confirmationSentAt = new Date().toISOString();
      try {
        await kv.set(crDoneKey, crProgress, CR_DONE_TTL);
      } catch (err) {
        console.warn('stripe-webhook: crdone progress write failed (retry may re-send once)', err.message);
      }
    } catch (err) {
      confirmationError = err;
      console.error('stripe-webhook: case-review confirmation email failed, will 500 for Stripe retry', err.message);
    }
  }

  // Always alert Joel so he fulfills, even if the buyer email failed — but
  // only ONCE per session (Stripe retries would otherwise re-alert for days).
  if (!crProgress.joelAlertedAt) {
    await alertJoelCaseReview({ sessionId: session.id, email: customerEmail, name: customerName, plan, amountCents: session.amount_total });
    crProgress.joelAlertedAt = new Date().toISOString();
    try {
      await kv.set(crDoneKey, crProgress, CR_DONE_TTL);
    } catch (err) {
      console.warn('stripe-webhook: crdone progress write failed (retry may re-alert once)', err.message);
    }
  }

  // ── Revenue attribution (PostHog) ── the $297 personal case review. Amount
  // from the session subtotal (falls back to the known 29700 price). For a
  // 3-pay purchase the subtotal is the FIRST installment only; the later two
  // charges bill on the subscription (no checkout.session.completed).
  // Analytics-only: never fails the webhook; reconciliation cron backfills.
  await capturePurchase({
    email: customerEmail,
    amountCents: session.amount_subtotal ?? session.amount_total ?? 29700,
    tier: 'case_review',
    product: "Joel's Eyes On Your Case",
    source: 'case_review',
    sessionId: session.id,
    markSession: true,
    deviceDistinctId: session.metadata?.ph_distinct_id || null,
    abHomeVariant: session.metadata?.ab_home_variant || null,
  });

  if (confirmationError) {
    // Surface the buyer-email failure so Stripe retries this event; the
    // progress marker keeps the retry from re-alerting Joel or re-counting.
    throw new Error(`case-review confirmation email failed: ${confirmationError.message}`);
  }

  // Fully processed — seal the per-session marker.
  crProgress.completedAt = new Date().toISOString();
  try {
    await kv.set(crDoneKey, crProgress, CR_DONE_TTL);
  } catch (err) {
    console.warn('stripe-webhook: crdone final write failed (retry-safe via progress fields)', err.message);
  }

  return { action: 'case_review', delivered, customer_email: customerEmail, plan };
}

// ─── Difference-priced /welcome UPGRADE handling ──────────────────────
// Resolve the TARGET tier a completed session upgrades the buyer to, by the
// SPECIFIC upgrade price id / metadata (NEVER by amount, see UPGRADE_PRICE_TO_TIER
// above). Returns 'top2' | 'complete' for an upgrade purchase, or null when the
// session is not one of our upgrade SKUs. Checks the cheap session-metadata
// marker first, then expands line items and matches the price id (authoritative).
// Best-effort: never throws.
async function resolveUpgradeTargetTier(session) {
  // 1) Cheap path: the upgrade payment links stamp kind:'upgrade', funnel:
  // 'braveworks-bp', target_tier:<tier> onto the Checkout Session metadata.
  const md = session.metadata || {};
  if (md.kind === 'upgrade' && (md.funnel === 'braveworks-bp' || md.brand === 'braveworks-bp')) {
    if (UPGRADE_TARGET_TIERS.has(md.target_tier)) return md.target_tier;
  }
  // 2) Authoritative path: inspect the line items' price id (and its metadata).
  try {
    const stripe = getStripe();
    const items = await stripe.checkout.sessions.listLineItems(session.id, {
      limit: 10,
      expand: ['data.price'],
    });
    for (const item of items.data || []) {
      const price = item.price || {};
      if (price.id && UPGRADE_PRICE_TO_TIER[price.id]) return UPGRADE_PRICE_TO_TIER[price.id];
      const pmd = price.metadata || {};
      if (pmd.kind === 'upgrade' && UPGRADE_TARGET_TIERS.has(pmd.target_tier)) {
        return pmd.target_tier;
      }
    }
  } catch (err) {
    console.warn('stripe-webhook: upgrade line-item check failed (non-fatal)', err.message);
  }
  return null;
}

// The full upgrade workflow: deliver the TARGET tier's complete content (reuse
// the same buyer delivery email so they get the upgraded bundle + bonuses),
// bump the buyer's drip record paidTier to the target tier (so their BUYER email
// sequence reflects the new tier), and dedupe via a namespaced KV marker so a
// Stripe retry never double-delivers. The buyer's corner + scores come off their
// existing drip record so the upgraded bundle is resolved to THEIR corners.
// Exported 2026-07-16: api/kit-oto-charge.js (the /oto one-click upgrade)
// reuses this exact fulfillment path with a synthetic session-shaped object,
// so an OTO upgrade delivers, bumps paidTier, and dedupes identically to a
// payment-link upgrade.
export async function processUpgrade(session, targetTier) {
  const customerEmail = session.customer_details?.email;
  const customerName = session.customer_details?.name;

  if (!customerEmail) {
    console.error('stripe-webhook: upgrade session has no customer email', session.id);
    return { action: 'upgrade', delivered: false, reason: 'no_email', target_tier: targetTier };
  }

  const emailKey = String(customerEmail).trim().toLowerCase();

  // Namespaced dedupe marker, separate from the drip state machine and the
  // event-id idempotency. Keyed by email + target tier so a corner buyer who
  // later takes a DIFFERENT upgrade (top2 then complete) is not blocked, but a
  // Stripe retry of the SAME upgrade is.
  const upgradeKey = `bwbp:upgrade:${emailKey}:${targetTier}`;
  try {
    const existing = await kv.get(upgradeKey);
    if (existing && existing.deliveredAt) {
      return { action: 'upgrade', deduplicated: true, target_tier: targetTier, customer_email: customerEmail };
    }
  } catch (err) {
    console.warn('stripe-webhook: upgrade dedupe read failed (non-fatal)', err.message);
  }

  // Pull the buyer's corner + scores + name off their drip record, and bump
  // paidTier to the target tier so the BUYER sequence (buyer-cron.js branches on
  // normalizeTier(paidTier)) reflects the upgrade. Mirrors the purchase-path
  // record update; never throws into the webhook.
  let buyerCorner = null;
  let buyerScores = null;
  let buyerFirstName = firstNameOf(customerName);
  try {
    const dripKey = `bwbp:drip:${emailKey}`;
    const existing = await kv.get(dripKey);
    buyerCorner = existing?.corner || null;
    buyerScores = existing?.scores || null;
    if (existing?.firstName) buyerFirstName = existing.firstName;
    if (existing) {
      await kv.set(dripKey, {
        ...existing,
        isPaidCustomer: true,
        paidTier: targetTier,
        purchasedAt: existing.purchasedAt || new Date().toISOString(),
        upgradedAt: new Date().toISOString(),
      });
    } else {
      // Upgraded without a prior drip record (rare). Create a buyer record at the
      // target tier so the sequence + future delivery resolve.
      await kv.set(dripKey, {
        email: emailKey,
        firstName: buyerFirstName,
        enrolledAt: new Date().toISOString(),
        isPaidCustomer: true,
        paidTier: targetTier,
        purchasedAt: new Date().toISOString(),
        upgradedAt: new Date().toISOString(),
        state: 'buyer',
        stateEnteredAt: new Date().toISOString(),
        source: 'stripe-upgrade',
      });
    }
  } catch (err) {
    console.warn('stripe-webhook: upgrade drip update failed (non-fatal)', err.message);
  }

  // Deliver the TARGET tier's full content (upgraded bundle + bonuses), resolved
  // to the buyer's corner(s). Reuses the same delivery email the purchase path
  // sends. A send failure THROWS so the handler 500s and Stripe retries — the
  // dedupe marker below is only written after a successful send.
  try {
    await sendBuyerDelivery({
      email: customerEmail,
      firstName: buyerFirstName,
      tier: targetTier,
      corner: buyerCorner,
      scores: buyerScores,
    });
  } catch (err) {
    console.error('stripe-webhook: upgrade delivery email failed, 500 for Stripe retry', err.message);
    throw new Error(`upgrade delivery email failed: ${err.message}`);
  }

  // ── Revenue attribution (PostHog) ── the difference-priced /welcome upgrade
  // (corner→top2 $20, corner→complete $70, top2→complete $50). Amount is the
  // session subtotal; tier = the TARGET tier the buyer upgraded into.
  // Analytics-only: never fails the webhook; reconciliation cron backfills.
  await capturePurchase({
    email: customerEmail,
    amountCents: session.amount_subtotal ?? session.amount_total,
    tier: targetTier,
    source: 'upgrade',
    sessionId: session.id,
    markSession: true,
    deviceDistinctId: session.metadata?.ph_distinct_id || null,
    abHomeVariant: session.metadata?.ab_home_variant || null,
  });

  // Record the dedupe marker now that delivery has succeeded, so a Stripe
  // retry of this event never re-sends, while a failed send above stays
  // unmarked and IS retried.
  try {
    await kv.set(upgradeKey, {
      email: emailKey,
      targetTier,
      sessionId: session.id,
      deliveredAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('stripe-webhook: upgrade dedupe write failed (non-fatal)', err.message);
  }

  return { action: 'upgrade', delivered: true, target_tier: targetTier, customer_email: customerEmail };
}

// Disable Vercel's body parser so we can read the raw body for signature
// verification.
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

// ─── Tier sale identification (foreign-funnel guard) ──────────────────
// This webhook is registered on a Stripe account SHARED with bpquiz, RestoreHER,
// chinhair, braveworksengine, etc. Every endpoint receives EVERY
// checkout.session.completed on the account, and our tier amounts (2700/4700/
// 9700) collide with those funnels (a RestoreHER or chinhair $97 = 9700). Routing
// a foreign sale by amount would mis-deliver a BP kit to their buyer. So before
// AMOUNT_TO_TIER we REQUIRE a positive braveworks tier match: the specific tier
// price id (authoritative) or the funnel marker (cheap). The $297 case-review and
// the upgrades are recognized separately above by their own price ids.
export const TIER_PRICE_IDS = new Set([
  process.env.STRIPE_CORNER_PRICE_ID || 'price_1TlYAFHseZnO3rRZoOCNHviq',
  process.env.STRIPE_CORNER_SALE_PRICE_ID || 'price_1To1kJHseZnO3rRZX7sFvz1M', // $16.99 launch sale (legacy)
  'price_1ToBlWHseZnO3rRZtv4lbw2m', // $17 launch sale
  process.env.STRIPE_TOP2_PRICE_ID || 'price_1TmONNHseZnO3rRZeozMZ3O2',
  process.env.STRIPE_COMPLETE_PRICE_ID || 'price_1TmONOHseZnO3rRZidQTqdAH',
  process.env.STRIPE_COMPLETE_47_PRICE_ID || 'price_1TpqZHHseZnO3rRZWtW0s1L8', // $47 complete (2026-07 ladder)
]);

// The cent amounts the TIER_PRICE_IDS prices can produce (1700, 1699, 2700,
// 4700, 9700) — derived from AMOUNT_TO_TIER so the two can never drift. The
// legacy /api/stripe-webhook uses this to skip the Stripe line-items lookup
// in isBraveworksTierSession for amounts that can never be a triangle tier
// sale (29700, 199700, ...). Any new tier price MUST land in AMOUNT_TO_TIER
// anyway (that map is the delivery router), so this set follows automatically.
export const TIER_AMOUNTS = new Set(Object.keys(AMOUNT_TO_TIER).map(Number));

export async function isBraveworksTierSession(session) {
  const md = session.metadata || {};
  if (md.funnel === 'braveworks-bp' || md.brand === 'braveworks-bp') return true;
  // A TRANSIENT line-items API failure THROWS instead of returning false.
  // Returning false misroutes on BOTH sides: this webhook would skip a real
  // braveworks sale as "foreign" (delivery permanently lost), and the legacy
  // webhook's defer check would claim a triangle-owned $17 session and send
  // the wrong product's email while claim:sale locked triangle out. The throw
  // rides each handler's processing-failure path (500, Stripe retries when
  // the API recovers; the poison guard bounds a persistent outage). A genuine
  // "no line items / no tier price match" still returns false below.
  let items;
  try {
    const stripe = getStripe();
    items = await stripe.checkout.sessions.listLineItems(session.id, { limit: 10, expand: ['data.price'] });
  } catch (err) {
    console.error('stripe-webhook: tier line-item check failed, throwing so the event is retried instead of misrouted', err.message);
    throw err;
  }
  for (const item of items.data || []) {
    const price = item.price || {};
    if (price.id && TIER_PRICE_IDS.has(price.id)) return true;
  }
  return false;
}

// ─── Cross-webhook sale claim ─────────────────────────────────────────
// An untagged $17 payment-link session whose price id is in TIER_PRICE_IDS
// passes BOTH webhooks on this shared Stripe account: the legacy
// /api/stripe-webhook amount-map (1700 -> tier 1) AND this handler's price-id
// match — two kit emails + two PostHog purchase events for one sale. The fix
// is an atomic SHARED claim on the session id (NX set, 30d TTL): first webhook
// wins the whole kit flow, the other logs and skips. The claim records WHO won
// so a Stripe RETRY of the winner's own event still passes (the per-session
// business keys then dedupe the actual side effects). KV failure fails OPEN —
// a rare duplicate beats a permanently lost delivery. Exported so the legacy
// webhook claims the same `claim:sale:<id>` namespace.
export async function claimSession(sessionId, owner) {
  const key = `claim:sale:${sessionId}`;
  try {
    const set = await kv.set(
      key,
      { by: owner, at: new Date().toISOString() },
      { nx: true, ex: 60 * 60 * 24 * 30 }
    );
    if (set) return true; // NX write won — this webhook owns the sale
    const existing = await kv.get(key);
    return Boolean(existing && existing.by === owner); // our own earlier claim (retry) still counts
  } catch (err) {
    console.warn('claimSession: KV claim failed (fail-open, proceeding)', err.message);
    return true;
  }
}

// ─── Per-event workflow ───────────────────────────────────────────────
async function processCheckoutCompleted(event) {
  const session = event.data.object;
  const customerEmail = session.customer_details?.email;
  const customerName = session.customer_details?.name;
  // Route by amount_subtotal (pre-discount) so promo-code buyers still resolve.
  const amountCents = session.amount_subtotal ?? session.amount_total;

  if (!customerEmail) {
    console.error('stripe-webhook: no customer_details.email on session', session.id);
    return { action: 'skipped', reason: 'no_email' };
  }

  // Duplicate-purchase guard (2026-07-27): record that this email just bought
  // this tier, so api/create-embedded-checkout.js refuses to mint a second
  // Checkout Session for the same thing inside the next 30 minutes. See
  // api/_dupe-guard.js. The kit branch stamps metadata.tier, the newer branches
  // stamp metadata.offer, so read both. Best-effort and awaited only briefly:
  // markPurchase swallows its own errors, so this can never fail the webhook or
  // delay fulfillment below.
  const dupeTier = session.metadata?.tier || session.metadata?.offer || '';
  if (dupeTier) {
    await markPurchase(customerEmail, dupeTier, session.id);
  }

  // ── $1,997 "All In" 90-Day Program check (BEFORE the amount lookup) ──
  // Recognized by metadata offer:'all-in' (stamped by create-embedded-checkout)
  // or the specific All-In price ids. MUST run before AMOUNT_TO_TIER: the deposit
  // is 19700 and the plan is a subscription, neither of which the amount map
  // handles, and the full 199700 is unmapped (would alert Joel). Covers all three
  // plans: 'full', 'deposit', 'plan' (subscription, capped at 6 bi-weekly charges).
  // ── Life Change Activated $1,800 balance (2026-10-22, Joel) ──
  // Three payment links: full $1,800, 2 x $950 every 4 weeks, 4 x $495 every
  // 2 weeks, all inside the 8 weeks. Recognized by the payment link id, never
  // by amount. THIS BLOCK IS WHAT STOPS THE PLANS: Stripe has no "charge N
  // times then stop" for a recurring price, so cancel_at is written here.
  //   2pay charges day 0, 28; a 3rd would be day 56 -> cancel day 42
  //   4pay charges day 0, 14, 28, 42; a 5th would be day 56 -> cancel day 49
  const LCA_LINKS = {
    plink_1UTVvFHseZnO3rRZrzLB4GOt: { plan: 'full', cancelDays: 0 },
    plink_1UTVvGHseZnO3rRZPOEBUzGI: { plan: '2pay', cancelDays: 42 },
    plink_1UTVvHHseZnO3rRZyKkl9LQz: { plan: '4pay', cancelDays: 49 },
    // 2026-10-23: Money in Your Message Accelerator balance (same shape, coaches' offer).
    plink_1UTqhdHseZnO3rRZoAZGiPiq: { plan: 'full', cancelDays: 0, program: 'Money in Your Message' },
    plink_1UTqheHseZnO3rRZvXiyZq97: { plan: '2pay', cancelDays: 42, program: 'Money in Your Message' },
    plink_1UTqhfHseZnO3rRZMEx81eAu: { plan: '4pay', cancelDays: 49, program: 'Money in Your Message' },
  };
  // ── Life Beyond the Cuff course (2026-10-25; founding $997 or 2 x $599 from 2026-10-28) ──
  // bloodpressurerepair.com embedded checkout (api/cuff-checkout.js). Recognized
  // by metadata funnel, never by amount (29700 is also the case review).
  // Delivery is manual for now: notify Joel and stop. No buyer email is sent
  // from here until Joel approves the welcome text.
  if (session.metadata?.funnel === 'life-beyond-the-cuff') {
    const cuffSplit = session.metadata?.plan === 'split';
    // Installment size from the price sold: founding 2 x $599, regular 2 x $1,099.
    const cuffEach = session.metadata?.product === 'course-2x1099' ? '$1,099' : '$599';
    const cuffFull = ({ 'course-297': '$297', 'course-1997': '$1,997' })[session.metadata?.product] || '$997';
    // 2026-10-28: founding 2-pay ($599 x 2) rides a monthly subscription. Cap it
    // after the second charge: bills day 0 and ~day 30, cancel_at day 40 ends it
    // before a third. Guarded: only a subscription carrying the cuff marker.
    if (cuffSplit && session.subscription) {
      try {
        const stripe = getStripe();
        const subId = typeof session.subscription === 'string' ? session.subscription : session.subscription.id;
        const sub = await stripe.subscriptions.retrieve(subId);
        if (sub.metadata?.funnel !== 'life-beyond-the-cuff') {
          console.warn('triangle-webhook: cuff split subscription lacks the marker, NOT capping', subId);
        } else if (!sub.cancel_at) {
          await stripe.subscriptions.update(subId, {
            cancel_at: Math.floor(Date.now() / 1000) + 40 * 24 * 60 * 60,
            proration_behavior: 'none',
          });
        }
      } catch (err) {
        // 2026-10-28 red team: rethrow so the webhook 500s and Stripe retries.
        // An uncapped 2-pay would bill $599 every month with no end.
        console.error('triangle-webhook: cuff 2-pay cancel_at failed, retrying via Stripe', err.message);
        throw err;
      }
    }
    // The buyer list is the only door into the classroom. A failed write must
    // fail the webhook so Stripe retries, not vanish inside the email try below.
    if (customerEmail) await kv.sadd('cuff:buyers', customerEmail.toLowerCase());
    try {
      const key = process.env.RESEND_API_KEY;
      if (key) {
        const disc = session.total_details?.amount_discount || 0;
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: 'BPQuiz Alerts <alerts@bpquiz.com>',
            to: ['braveworksrn@gmail.com'],
            reply_to: customerEmail,
            subject: `New Life Beyond the Cuff sale: ${session.customer_details?.name || customerEmail} ($${((session.amount_total || 0) / 100).toFixed(2)})`,
            text: [
              `Course:   Life Beyond the Cuff ${cuffSplit ? `2-pay (${cuffEach} now, ${cuffEach} in a month, then it ends)` : `pay-in-full (${cuffFull})`}`,
              `Paid:     $${((session.amount_total || 0) / 100).toFixed(2)}${disc ? ` (code ${session.metadata?.code || '?'}, -$${(disc / 100).toFixed(2)})` : ''}`,
              `Name:     ${session.customer_details?.name || ''}`,
              `Email:    ${customerEmail}`,
              `Phone:    ${session.customer_details?.phone || ''}`,
              `Access:   added to cuff:buyers; confirmation email goes out next; login instructions go out Monday, November 2`,
              ...(cuffSplit ? [`2-pay:    capped (cancel_at set or already set); ends after the second ${cuffEach}`] : []),
              `Session:  ${session.id}`,
            ].join('\n'),
          }),
        });
      }
    } catch (err) {
      console.error('triangle-webhook: cuff notice failed', err.message);
    }
    // Buyer confirmation. Once per session (Stripe retries), and the buyer is
    // recorded in cuff:buyers so the Nov 2 login email has its list.
    try {
      const key = process.env.RESEND_API_KEY;
      const first = String(session.customer_details?.name || '').trim().split(/\s+/)[0] || '';
      const fresh = await kv.set(`cuff:welcome:${session.id}`, 1, { nx: true, ex: 60 * 60 * 24 * 90 }).catch(() => true);
      if (key && customerEmail && fresh) {
        const text = [
          first ? `Hi ${first},` : 'Hi there,', '',
          'You are enrolled in Life Beyond the Cuff. Thank you for trusting us with this.', '',
          ...(cuffSplit ? [`Your plan is two payments of ${cuffEach}. The second one runs one month from today, and then the plan ends on its own.`, ''] : []),
          'Here is what happens next.', '',
          'Doors open Monday, November 2. That morning you get an email from us with your login instructions. Modules 1 and 2 open that day, and two more open each Monday after that. All eight are open by Monday, November 23.', '',
          'You do not need to do anything before then. If you want a head start, take your blood pressure a few mornings this week and write the numbers down. We will show you what to do with them.', '',
          'Watch for our email on Monday. If you do not see it, check your promotions and spam folders.', '',
          'Reply to this email with any question. It comes straight to us.', '',
          'Joel Polley, RN',
        ].join('\n');
        const html = '<!doctype html><html><body style="margin:0;background:#f4f8fa">'
          + '<div style="max-width:580px;margin:0 auto;padding:30px 22px;font-family:-apple-system,Segoe UI,Arial,sans-serif">'
          + text.split('\n\n').map((p) => '<p style="margin:0 0 15px;font-size:16px;line-height:1.65;color:#163447">'
            + p.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])).replace(/\n/g, '<br>')
            + '</p>').join('')
          + '</div></body></html>';
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: 'Joel Polley, RN <joel@bpquiz.com>',
            to: [customerEmail],
            reply_to: 'braveworksrn@gmail.com',
            subject: 'You are in. Doors open Monday, November 2.',
            text,
            html,
          }),
        });
      }
    } catch (err) {
      console.error('triangle-webhook: cuff buyer confirmation failed', err.message);
    }
    // 2026-11-11: Claudette's onboarding (classroom door, Wednesday calls, the
    // Family Pass ask, day-3 check). Idempotent on session.id.
    if (customerEmail) {
      try {
        const nm = String(session.customer_details?.name || '').trim().split(/\s+/);
        await enrollBuyer({
          email: customerEmail, first: nm[0] || '', last: nm.slice(1).join(' '),
          phone: session.customer_details?.phone || '',
          tier: 'cuff297', paidInFull: !cuffSplit, amountCents: session.amount_total ?? null,
          source: 'triangle-webhook:cuff', sourceId: session.id,
        });
      } catch (err) {
        console.error('triangle-webhook: Claudette cuff onboarding failed; run api/onboard-enroll.js by hand', customerEmail, err.message);
      }
    }
    return { action: 'cuff-course', amount: session.amount_total };
  }

  const lca = LCA_LINKS[session.payment_link];
  if (lca) {
    const stripe = getStripe();
    if (lca.cancelDays && session.subscription) {
      try {
        const subId = typeof session.subscription === 'string' ? session.subscription : session.subscription.id;
        const sub = await stripe.subscriptions.retrieve(subId);
        if (!sub.cancel_at) {
          await stripe.subscriptions.update(subId, { cancel_at: Math.floor(Date.now() / 1000) + lca.cancelDays * 86400 });
        }
      } catch (err) {
        console.error('triangle-webhook: LCA plan cancel_at FAILED, cap this subscription by hand', session.subscription, err.message);
      }
    }
    try {
      const key = process.env.RESEND_API_KEY;
      if (key) {
        const label = { full: 'paid in full ($1,800)', '2pay': '2 x $950 plan', '4pay': '4 x $495 plan' }[lca.plan];
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: 'BPQuiz Alerts <alerts@bpquiz.com>',
            to: ['braveworksrn@gmail.com'],
            subject: `${lca.program || 'Life Change Activated'} balance: ${customerEmail} chose ${label}`,
            text: `${session.customer_details?.name || ''} <${customerEmail}> ${session.customer_details?.phone || ''}\nPlan: ${label}\nFirst charge: $${((session.amount_total || 0) / 100).toFixed(2)}\nSession: ${session.id}`,
          }),
        });
      }
    } catch (err) {
      console.error('triangle-webhook: LCA notice failed', err.message);
    }

    // Buyer confirmation, added 2026-10-25. Until now this path emailed only
    // Joel, so two buyers paid off $1,800 each and heard nothing from us.
    try {
      const bKey = process.env.RESEND_API_KEY;
      if (bKey && customerEmail) {
        const first = String(customerName || '').trim().split(/\s+/)[0] || 'Friend';
        const paidFull = lca.plan === 'full';
        const SKOOL = 'https://www.skool.com/life-change-accelerator-6423/about';
        const ASSESS = 'https://bpquiz.com/accelerator-assessment';
        const ZOOM = 'https://us06web.zoom.us/j/89350950543?pwd=toPU7vNDWN5Hgib57aZ4EyxrIH1cB2.1';
        const L = [];
        L.push(first + ',', '', "My name is Claudette Michaels. I am Joel Polley's personal assistant.", '');
        if (paidFull) {
          L.push('That is it. Your Life Change Activated tuition is paid in full, $2,000, nothing left owing.', '',
                 'I wanted to say that plainly, because a card receipt is not the same as a person telling you it is done.', '',
                 'PAYING IN FULL UNLOCKS A BONUS', '',
                 "Joel's Lab Hacks, so you walk into an appointment knowing which questions to ask.", '',
                 'AND YOUR PLUS ONE', '',
                 'You get to bring somebody with you. A full seat in the eight weeks, free. The Wednesday calls, the community, the materials, all of it, exactly what you have.', '',
                 'So who are you bringing? Reply with her name and email and I will get her set up.', '',
                 'Think about who comes to mind first. Usually it is the person you have been quietly worried about.', '');
        } else {
          const sched = lca.plan === '2pay'
            ? 'Your plan is 2 payments of $950, today and four weeks from today.'
            : 'Your plan is 4 payments of $495, every two weeks.';
          L.push('Your place in Life Change Activated is secured and your balance is set up.', '',
                 sched, '',
                 'Stripe emails a receipt for each payment, so you will not hear from me about money again. From here it is all coaching.', '',
                 'One thing worth knowing. Paying the $2,000 in full unlocks the Lab Hacks bonus, plus a plus one, a second full seat in the eight weeks for somebody you choose. That stays available to you the moment your balance is settled, whenever that is.', '');
        }
        L.push('TWO PLACES WE TALK', '',
               'I am adding you to our Life Change Accelerator WhatsApp group, using the number you gave at checkout. That is where the day to day happens, the quick questions between calls. If that is not the best number for WhatsApp, reply and tell me which is.', '',
               'And here is the Skool community, where the materials and replays live:', '',
               SKOOL, '',
               'TWO THINGS TO DO', '',
               'Your assessment. This is how Joel learns your numbers, your history and what you are actually working with, so your plan is yours and not a template.', '',
               ASSESS, '',
               'And your coaching call is Wednesdays, 11:00 AM Central, 12:00 PM Eastern.', '',
               ZOOM, 'Meeting ID: 893 5095 0543', '',
               'You get a reminder with that link 30 minutes before every call, so you do not need to keep this email.', '');
        if (paidFull) {
          L.push('One more thing. You did not do this the easy way. You put the whole thing down at once, and Joel says that tells him how you intend to show up for the next eight weeks. He is going to hold you to it, kindly.', '');
        }
        L.push('Please keep taking what your doctor prescribed. Only your doctor changes your medicine.', '', 'Reply to this with anything at all. It comes straight to me, and I will pass it to Joel if he needs to see it.', '', 'Claudette Michaels', 'Personal Assistant to Joel Polley, RN', 'BraveWorks RN', 'braveworksrn@gmail.com');
        const bText = L.join('\n');
        const bEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const bHtml = '<!doctype html><html><body style="margin:0;background:#f6f7f4">'
          + '<div style="max-width:580px;margin:0 auto;padding:30px 22px;font-family:-apple-system,Segoe UI,Arial,sans-serif">'
          + bText.split('\n\n').filter((p) => p.trim()).map((p) => {
              let h = bEsc(p).replace(/\n/g, '<br>');
              for (const u of [SKOOL, ASSESS, ZOOM]) {
                h = h.split(bEsc(u)).join('<a href="' + u + '" style="color:#112d4d;font-weight:700">' + bEsc(u) + '</a>');
              }
              return '<p style="margin:0 0 15px;font-size:16px;line-height:1.65;color:#1b2430">' + h + '</p>';
            }).join('')
          + '</div></body></html>';
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + bKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: 'Claudette Michaels <care@bpquiz.com>',
            to: [customerEmail],
            reply_to: 'braveworksrn@gmail.com',
            subject: paidFull ? 'Paid in full. Here is everything that just unlocked.' : 'Your place is secured',
            text: bText,
            html: bHtml,
          }),
        });
      }
    } catch (err) {
      console.error('triangle-webhook: LCA buyer confirmation failed', err.message);
    }
    return { action: 'lca-balance', plan: lca.plan };
  }

  const allInPlan = await resolveAllInPlan(session);
  if (allInPlan) {
    return await processAllIn(session, allInPlan);
  }

  // ── $297 case-review check (BEFORE the amount lookup) ──
  // "Joel's Eyes On Your Case" is recognized by its SPECIFIC price/product id (or
  // funnel marker), never by amount 29700, so it cannot collide with any amount
  // bucket bpquiz owns on this shared Stripe account. Handle it and return early
  // so it never reaches AMOUNT_TO_TIER (where an unmapped 29700 would alert) and
  // never triggers tier (corner/top2/complete) delivery. Covers BOTH plans:
  // 'full' (one-time payment) and '3pay' (subscription-mode session, capped at
  // 3 cycles inside processCaseReview).
  const caseReviewPlan = await resolveCaseReviewPlan(session);
  if (caseReviewPlan) {
    return await processCaseReview(session, caseReviewPlan);
  }

  // ── $97 1:1 call check (BEFORE the amount lookup) ──
  // MUST run before AMOUNT_TO_TIER: the call is 9700 cents, which collides with
  // the legacy $97 complete kit. Recognized by its own price/product id or
  // metadata kind:'call-97'; fulfilled with the Calendly booking email.
  if (await isCall97Session(session)) {
    return await processCall97(session);
  }

  // ── SVUTU tea check (BEFORE the amount lookup AND the foreign guard) ──
  // The $17 sampler is 1700 cents (collides with the kit's corner tier), and
  // tea sessions are NOT braveworks-bp funnel sessions, so without this check
  // a tea sale would be skipped as foreign and never reach the shipping digest.
  if (await isTeaSession(session)) {
    return await processTeaPurchase(session, 'steady');
  }

  // ── SVUTU Satin check (Annie's hormoneteas.com storefront) ──
  // Recorded into the SAME nightly shipping digest as Steady, marked blend:'satin'.
  // Runs BEFORE the foreign-funnel guard (Satin is not a braveworks-bp funnel, so
  // it would otherwise be skipped as foreign and never reach the digest).
  if (await isSatinSession(session)) {
    return await processTeaPurchase(session, 'satin');
  }

  // ── Samson Formula check (BEFORE the foreign-funnel guard) ──
  // Samson is not a braveworks-bp funnel, so the guard below would skip it with
  // no notification. Recognize it here and notify Joel with the delivery address.
  if (await isSamsonSession(session)) {
    return await processSamsonPurchase(session);
  }

  // ── Difference-priced /welcome UPGRADE check (BEFORE the amount lookup) ──
  // An upgrade ("Unlock now to get the rest of the kit") is recognized by its
  // SPECIFIC upgrade price id / metadata, never by amount. This MUST run before
  // AMOUNT_TO_TIER because corner->top2 costs 2000, which collides with the
  // legacy $20 one-click OTO amount. Resolving the target tier here and returning
  // early delivers the upgraded bundle and updates paidTier without ever touching
  // the amount map (where 2000 is unmapped and would alert Joel).
  const upgradeTargetTier = await resolveUpgradeTargetTier(session);
  if (upgradeTargetTier) {
    return await processUpgrade(session, upgradeTargetTier);
  }

  // ── Foreign-funnel guard (shared Stripe account) ──
  // Past this point we route by amount, and our amounts collide with the other
  // funnels on this shared account. REQUIRE a positive braveworks tier match or
  // skip as foreign, so a RestoreHER / chinhair / bpquiz sale is never delivered
  // a BraveWorks BP kit.
  if (!(await isBraveworksTierSession(session))) {
    return { action: 'skipped', reason: 'foreign_funnel', amount: amountCents };
  }

  // ── The Three Pressures Challenge (2026-07-26) ──
  // MUST run BEFORE the AMOUNT_TO_TIER lookup. The challenge sells at $47 and
  // $97, and both of those amounts already map to existing kit tiers, so
  // without this branch a challenge buyer would be silently delivered the
  // Complete Triangle Reset or the 1:1 call instead of a seat. We route on the
  // explicit metadata marker, never on price, because price collides.
  if (session.metadata?.offer === 'challenge') {
    const seat = session.metadata?.tier === 'challenge-vip' ? 'vip' : 'ga';
    const cohort = session.metadata?.cohort || 'unknown';
    const doneKey = `bwbp:challengedone:${session.id}`;
    try {
      if (await kv.get(doneKey)) {
        return { action: 'challenge_recorded', seat, cohort, deduplicated: true, customer_email: customerEmail };
      }
    } catch { /* KV read failure falls through to a re-send, which the signup endpoint dedupes by email */ }

    // Registration + confirmation live in api/challenge-signup.js so the paid
    // and the (future) free path share one record shape and one email.
    const regRes = await fetch(`${SITE_URL}/api/challenge-signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // sessionId ONLY. challenge-signup.js deliberately derives the buyer's
      // address and seat from the Stripe session itself and ignores the body,
      // so that a stranger cannot POST someone else's email and be mailed the
      // Zoom link. Passing more here would be ignored at best, misleading at worst.
      body: JSON.stringify({ intent: 'register', sessionId: session.id }),
    }).catch((err) => ({ ok: false, statusText: err?.message || 'network error' }));

    if (!regRes || !regRes.ok) {
      // Throw, do NOT return. A returned failure would let the outer handler
      // write the done marker and ack 200, and Stripe would never retry, which
      // is exactly how a paid buyer gets permanently lost (see the 2026-07-25
      // audit finding on stripe-webhook.js:729).
      throw new Error(`challenge registration failed for ${session.id}: ${regRes?.statusText || 'unknown'}`);
    }

    // ── VIP kit delivery (2026-08-03) ──
    // The kit moved OUT of the (now free) GA seat and INTO the $47 VIP. Until
    // today NOTHING delivered the kit for challenge buyers at all: the
    // confirmation email promised it "in a separate email" and no code sent
    // that email. VIP buyers now receive exactly what a $17 kit buyer gets
    // (tier 'corner'; corner resolves through modulesForTier's own fallback).
    // A send failure THROWS so Stripe retries; registration above is already
    // idempotent by email, and the kitdone marker stops a double kit send.
    if (seat === 'vip') {
      const vipKitKey = `bwbp:kitdone:${session.id}`;
      let vipKitDone = false;
      try { vipKitDone = Boolean(await kv.get(vipKitKey)); } catch { /* treat as not done */ }
      if (!vipKitDone) {
        const vipFirstName = String(session.customer_details?.name || '').trim().split(/\s+/)[0] || '';
        await sendBuyerDelivery({
          email: customerEmail,
          firstName: vipFirstName,
          tier: 'corner',
          corner: null,
          scores: null,
        });
        try { await kv.set(vipKitKey, Date.now(), { ex: 60 * 60 * 24 * 30 }); } catch { /* non-fatal */ }
      }
    }

    try { await kv.set(doneKey, Date.now(), { ex: 60 * 60 * 24 * 30 }); } catch { /* non-fatal */ }
    return { action: 'challenge_recorded', seat, cohort, customer_email: customerEmail };
  }

  const tier = AMOUNT_TO_TIER[amountCents];
  if (!tier) {
    // Unmapped amount — buyer paid but we have no delivery mapping. Log loudly
    // AND email Joel so a paid buyer is never silently dropped (mirrors bpquiz).
    console.error('stripe-webhook: unmapped amount, no delivery', session.id, 'amount', amountCents);
    await alertUnmappedAmount({ sessionId: session.id, amountCents, email: customerEmail });
    return { action: 'skipped', reason: 'amount_not_mapped', amount: amountCents };
  }

  // ── Per-session business dedupe (kit tier) ──
  // A Stripe RETRY of this event (now that failures return 500) re-enters this
  // flow; this marker says the kit delivery already went out, so skip it all.
  const kitDoneKey = `bwbp:kitdone:${session.id}`;
  try {
    const kitDone = await kv.get(kitDoneKey);
    if (kitDone) {
      return { action: 'buyer_recorded', tier, deduplicated: true, customer_email: customerEmail };
    }
  } catch (err) {
    console.warn('stripe-webhook: kitdone read failed (continuing)', err.message);
  }

  // ── Cross-webhook claim ──
  // The legacy /api/stripe-webhook also maps this session's amount (e.g. an
  // untagged $17 payment link = 1700 in both maps). First webhook to claim the
  // session delivers; the other skips entirely (no second email, no second
  // purchase event). Legacy defers to us for TIER_PRICE_IDS sessions, so we
  // win every race it recognizes; this claim covers the rest.
  if (!(await claimSession(session.id, 'triangle-webhook'))) {
    console.warn('stripe-webhook: kit-tier session already claimed by the legacy webhook, skipping', session.id);
    return { action: 'skipped', reason: 'claimed_by_other_webhook', tier };
  }

  // ── State-machine transition (purchase event) ──
  // Move the lead → buyer so the BUYER sequence takes over and the lead
  // sequence stops. Reset stateEnteredAt only when the state actually changes.
  // Capture the buyer's quiz corner + first name so the delivery email can
  // resolve the right entry-corner module.
  let buyerCorner = null;
  let buyerScores = null;
  let buyerFirstName = firstNameOf(customerName);
  try {
    const dripKey = `bwbp:drip:${String(customerEmail).trim().toLowerCase()}`;
    const existing = await kv.get(dripKey);
    // Quiz-SKIPPERS have no drip record (capture-lead fires only from the quiz
    // result gate), so fall back to the corner the buy link stamped on the Stripe
    // session (create-embedded-checkout sets metadata.corner). Without this, a
    // Stress-by-default buyer who skipped the quiz gets the Sodium fallback kit in
    // their delivery email + ZIP even though the /welcome page shows Stress.
    // 2026-07-16: sleep + stillness are sellable triggers at the corner tier.
    const okCorner = (c) =>
      c === 'stress' || c === 'sugar' || c === 'sodium' || c === 'sleep' || c === 'stillness';
    const sessionCorner = okCorner(session.metadata?.corner) ? session.metadata.corner : null;
    // 2026-07-16: the corner stamped on the PAID Stripe session wins over the
    // drip record. The dual-write's enrich path can hold a stale corner from
    // an earlier quiz take, and the buyer must receive the kit they actually
    // clicked and paid for, not their first-ever result.
    buyerCorner = sessionCorner || existing?.corner || null;
    buyerScores = existing?.scores || null; // resolves the #2 corner for top2 delivery
    if (existing?.firstName) buyerFirstName = existing.firstName;
    const newState = purchaseToState(tier);
    const stateFields = {
      state: newState,
      stateEnteredAt:
        existing && existing.state === newState && existing.stateEnteredAt
          ? existing.stateEnteredAt
          : new Date().toISOString(),
    };
    if (existing) {
      await kv.set(dripKey, {
        ...existing,
        corner: buyerCorner,
        isPaidCustomer: true,
        paidTier: tier,
        purchasedAt: existing.purchasedAt || new Date().toISOString(),
        // 2026-07-17: anchor for the $97 Sprint flash arc (Days 10/14/17,
        // api/sprint-flash-cron.js). Set once at first purchase.
        sprintAnchorAt: existing.sprintAnchorAt || new Date().toISOString(),
        ...stateFields,
      });
    } else {
      // Bought without ever taking the quiz — fresh buyer record. Persist the
      // session corner so the delivery email AND any later upgrade resolve it.
      await kv.set(dripKey, {
        email: String(customerEmail).trim().toLowerCase(),
        firstName: firstNameOf(customerName),
        corner: buyerCorner,
        enrolledAt: new Date().toISOString(),
        isPaidCustomer: true,
        paidTier: tier,
        purchasedAt: new Date().toISOString(),
        sprintAnchorAt: new Date().toISOString(),
        source: 'stripe-direct',
        ...stateFields,
      });
    }
  } catch (err) {
    console.warn('stripe-webhook: buyer state transition failed (non-fatal)', err.message);
  }

  // ── At-purchase delivery email (Day 0 of the buyer journey) ──
  // $27 corner → the reader's #1 corner set; $47 top2 → their two loudest
  // corner sets + Skool trial; $97 complete → all three sets + Freedom Finale +
  // Skool trial. The buyer's scores resolve the #2 corner for top2. A send
  // failure THROWS so the handler returns 500 and Stripe retries — a paid
  // buyer's delivery email must never be silently lost to a Resend hiccup.
  // The bwbp:kitdone: marker (set just below) keeps the retry from re-sending
  // once a send has succeeded.
  try {
    await sendBuyerDelivery({
      email: customerEmail,
      firstName: buyerFirstName,
      tier,
      corner: buyerCorner,
      scores: buyerScores,
    });
  } catch (err) {
    console.error('stripe-webhook: buyer delivery email failed, 500 for Stripe retry', err.message);
    throw new Error(`buyer delivery email failed: ${err.message}`);
  }

  // Delivery succeeded — set the business marker so a retry (or a duplicate
  // event) never re-sends this buyer's kit email.
  try {
    await kv.set(kitDoneKey, { deliveredAt: new Date().toISOString(), tier }, { ex: 60 * 60 * 24 * 30 });
  } catch (err) {
    console.warn('stripe-webhook: kitdone write failed (retry may re-send once)', err.message);
  }

  // 2026-11-11: Claudette's day-1 "did your kit open?" check. No email at
  // purchase (the delivery above is the purchase email). Non-fatal.
  try {
    await enrollBuyer({
      email: customerEmail, first: buyerFirstName, tier: 'kit17', paidInFull: true,
      amountCents, source: 'triangle-webhook:kit', sourceId: session.id,
    });
  } catch (err) {
    console.warn('stripe-webhook: Claudette kit onboarding failed (non-fatal)', customerEmail, err.message);
  }

  // ── Revenue attribution (PostHog) ──
  // Authoritative `purchase` event, keyed by buyer email so it attaches to the
  // PostHog person the client identify(email) created at the result-page gate.
  // Analytics-only: a failure logs loudly but never fails the webhook — the
  // nightly reconciliation cron backfills from the ph:purchase:<id> marker.
  await capturePurchase({
    email: customerEmail,
    amountCents,
    tier,
    source: 'checkout',
    sessionId: session.id,
    markSession: true,
    deviceDistinctId: session.metadata?.ph_distinct_id || null,
    abHomeVariant: session.metadata?.ab_home_variant || null,
  });

  return { action: 'buyer_recorded', tier, delivered: true, customer_email: customerEmail };
}

// ─── Handler ──────────────────────────────────────────────────────────
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error('stripe-webhook: STRIPE_WEBHOOK_SECRET not configured');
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

  // Only act on completed purchases; ack everything else with 200.
  if (event.type !== 'checkout.session.completed') {
    return res.status(200).json({ ok: true, ignored: event.type });
  }

  // Idempotency — the event-id key is a two-phase marker. At entry we take an
  // atomic NX "processing" claim (10 min TTL), which closes the window where
  // two CONCURRENT deliveries of the same event both pass a plain read and
  // both send the buyer email. On success the claim is overwritten with the
  // durable done marker (24h TTL); on failure it is DELETED so Stripe's next
  // retry passes immediately. Per-flow business keys (bwbp:kitdone:/
  // bwbp:crdone:/bwbp:call97:/tea:sale:/samson:sale:/bwbp:upgrade:) make
  // those retries safe to re-run. bwbp-namespaced so the legacy
  // /api/stripe-webhook endpoint (own dedupe key `stripe-evt:*`) never claims
  // an event this handler still needs.
  const kvKey = `bwbp:stripe-evt:${event.id}`;
  try {
    const claimed = await kv.set(kvKey, { status: 'processing', at: Date.now() }, { nx: true, ex: 600 });
    if (!claimed) {
      const seen = await kv.get(kvKey);
      if (seen && seen.processedAt) {
        return res.status(200).json({ ok: true, deduplicated: true, eventId: event.id });
      }
      // A concurrent twin of this delivery is mid-flight (or just released its
      // claim). Ack this copy; if the in-flight one dies, its claim expires
      // and Stripe's retry passes.
      return res.status(200).json({ ok: true, inFlight: true, eventId: event.id });
    }
  } catch (err) {
    console.warn('stripe-webhook: KV idempotency claim failed (continuing):', err.message);
  }

  try {
    const result = await processCheckoutCompleted(event);
    // Overwrite the processing claim with the done marker only now that
    // processing finished (deliberate skips included — they are handled
    // outcomes, not failures).
    try {
      await kv.set(kvKey, { processedAt: new Date().toISOString() }, { ex: 86400 });
    } catch (err) {
      console.warn('stripe-webhook: KV idempotency write failed (business keys still dedupe retries):', err.message);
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

    // Genuine processing failure of an event we handle: 500 so Stripe retries.
    // The done marker was NOT written, so the retry re-enters processing; the
    // per-flow business keys keep the retry from double-sending anything that
    // already completed.
    console.error('stripe-webhook: processing FAILED, returning 500 so Stripe retries', err.stack || err.message);
    return res.status(500).json({ ok: false, error: err.message });
  }
}
