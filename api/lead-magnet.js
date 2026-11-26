import { Resend } from './_resend.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { kv } from '@vercel/kv';
import { signUnsubToken } from './unsubscribe.js';
import { looksLikeValidEmail } from './_email-validation.js';
import { p, ctaButton, buildEmail, PALETTE } from './_triangle-email.js';
// foods101-v1 (2026-07-26). The 101 Foods squeeze posts here with
// magnet:'foods101' per the funnel spec §4.1; api/foods101-optin.js is the
// dedicated front door for the same core. See the delegation block at the top
// of handler() — it is the ONLY foods101 code in this file, on purpose.
import { captureFoods101 } from './_foods101-capture.js';

// Local alias for the imported helper (keeps the call-site readable + matches
// the convention used in this file).
function signUnsubTokenInline(email) {
  return signUnsubToken({ email });
}

let _resend = null;
function getResend() {
  if (!_resend) {
    if (!process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
    _resend = new Resend(process.env.RESEND_API_KEY);
  }
  return _resend;
}

const SITE_URL = process.env.VITE_SITE_URL || 'https://bpquiz.com';
const COOKBOOK_URL = `${SITE_URL}/downloads/cook-for-life-cookbook.pdf`;

// ─── 2026-07-16 Annie-v2: the 5 Hidden Triggers ───────────────────────
// Email 1 of the trigger sequence sends from HERE (immediately at capture,
// Blueprint attached); days 2-15 live in triangle-lead-cron.js. Both quiz
// funnels land in this endpoint: the triggers quiz posts { trigger,
// triggerName, quiz: 'triggers' }, the Triangle quiz posts { pressure } and
// the trigger is derived from it below.
const TRIGGER_NAMES = {
  stress: 'The Stress Spike',
  sugar: 'The Sugar Surge',
  sodium: 'The Sodium Trap',
  sleep: 'The Midnight Drift',
  stillness: 'The Stillness Trigger',
};

const FIT_CALL_URL = 'https://calendly.com/braveworksrn/coaching-fit-call?utm_source=bpquiz&utm_medium=email&utm_content=quiz-result';

const PRESSURE_TO_TRIGGER ={ stress: 'stress', sugar: 'sugar', pipes: 'sodium', all: 'stress' };

const BLUEPRINT_FILE = path.join(process.cwd(), 'public', 'downloads', 'bp-blueprint.pdf');
const BLUEPRINT_URL = `${SITE_URL}/downloads/bp-blueprint.pdf`;

// Cache the attachment across warm invocations. Read from the deployment's
// filesystem first (public/ ships with the function, same pattern as
// products.json below); fall back to fetching our own CDN; fall back to
// sending WITHOUT the attachment (the body always carries a download link).
let _blueprintB64 = null;
async function getBlueprintAttachment() {
  if (_blueprintB64) return _blueprintB64;
  try {
    _blueprintB64 = fs.readFileSync(BLUEPRINT_FILE).toString('base64');
    return _blueprintB64;
  } catch {
    /* fall through to fetch */
  }
  try {
    const r = await fetch(BLUEPRINT_URL);
    if (r.ok) {
      _blueprintB64 = Buffer.from(await r.arrayBuffer()).toString('base64');
      return _blueprintB64;
    }
  } catch {
    /* send without attachment */
  }
  return null;
}

// Email 1 — deliver the Blueprint + confirm hope. Pure delivery, zero offer.
// The open loop at the close pulls into Day 2 (triangle-lead-cron.js).
function renderEmailOne({ firstName, triggerName, unsubUrl, attached }) {
  const bodyHtml = [
    p(`Hey ${firstName || 'there'},`),
    p('Your results are in.'),
    triggerName
      ? p(`Based on what you told me, your loudest driver right now is <strong>${triggerName}</strong>.`)
      : p('Based on what you told me, your loudest driver is the one your quiz named on your result screen.'),
    p('Not a guess. Not a generic list. That is the pattern your own answers pointed to.'),
    attached
      ? p(`I have attached the full <strong>Blood Pressure Blueprint</strong>: all 5 hidden triggers, not just yours. Because most people are carrying two or three of these at once, and I would rather you see the whole picture than just the loudest piece of it. <a href="${BLUEPRINT_URL}" style="color:${PALETTE.accentClay};font-weight:700;">(If the attachment will not open, download your copy here.)</a>`)
      : p(`Here is your full <strong>Blood Pressure Blueprint</strong>: all 5 hidden triggers, not just yours. Because most people are carrying two or three of these at once, and I would rather you see the whole picture than just the loudest piece of it.`),
    ...(attached ? [] : [ctaButton('Download your Blueprint (PDF)', BLUEPRINT_URL)]),
    p('Here is what I want you to do with it: open it, find your trigger, and start with the 3 things on that page. An herb, a food swap, a lifestyle shift. Nothing complicated. Nothing you need to buy today. Just start.'),
    p('One more thing, before you go.'),
    p('You did not do this to yourself. I have spent 20 years in ICU and ER medicine watching good, careful people do everything right and still watch their numbers climb. It is never because they did not try hard enough. It is because nobody showed them where to actually look.'),
    p('That is what this is for.'),
    // 2026-11-25 (Joel go, Coach Brian 11-23): no Day 2 email is scheduled, so
    // the old "In my next note" open loop promised an email that never came.
    p('If you want help turning your result into a plan, book a free call with me. We will look at your result and your numbers and talk through your next step, alongside your doctor.'),
    ctaButton('Book a free call with Joel', FIT_CALL_URL),
    p(`Or come to my free class on Monday night. I teach the whole Triangle live and answer your questions. Save your seat here: <a href="${SITE_URL}/masterclass" style="color:${PALETTE.accentClay};font-weight:700;">bpquiz.com/masterclass</a>`),
    p('One trigger at a time.', { margin: '0 0 6px' }),
    p('Joel Polley, RN'),
    p('P.S. Save this email. You will want the Blueprint again later, I promise.'),
    // The Triangle quiz gate promises a free plant-based cookbook with the
    // result; this email is now the only capture email, so it delivers on
    // that promise for every lead.
    p(`P.P.S. Your free plant-based cookbook, Cook For Life, comes with your result too. <a href="${COOKBOOK_URL}" style="color:${PALETTE.accentClay};font-weight:700;">Download it here.</a>`),
  ].join('');

  const bodyText = `Hey ${firstName || 'there'},

Your results are in.

${triggerName ? `Based on what you told me, your loudest driver right now is ${triggerName}.` : 'Based on what you told me, your loudest driver is the one your quiz named on your result screen.'}

Not a guess. Not a generic list. That is the pattern your own answers pointed to.

${attached ? 'I have attached the full Blood Pressure Blueprint: all 5 hidden triggers, not just yours.' : 'Here is your full Blood Pressure Blueprint: all 5 hidden triggers, not just yours.'} Most people are carrying two or three of these at once, and I would rather you see the whole picture than just the loudest piece of it.
Download link: ${BLUEPRINT_URL}

Open it, find your trigger, and start with the 3 things on that page. An herb, a food swap, a lifestyle shift. Nothing complicated. Nothing you need to buy today. Just start.

One more thing, before you go. You did not do this to yourself. I have spent 20 years in ICU and ER medicine watching good, careful people do everything right and still watch their numbers climb. It is never because they did not try hard enough. It is because nobody showed them where to actually look.

That is what this is for.

If you want help turning your result into a plan, book a free call with me. We will look at your result and your numbers and talk through your next step, alongside your doctor.
Book a free call with Joel: ${FIT_CALL_URL}

Or come to my free class on Monday night. I teach the whole Triangle live and answer your questions. Save your seat here: ${SITE_URL}/masterclass

One trigger at a time.
Joel Polley, RN

P.S. Save this email. You will want the Blueprint again later, I promise.

P.P.S. Your free plant-based cookbook, Cook For Life, comes with your result too: ${COOKBOOK_URL}`;

  return buildEmail({
    preheader: 'Plus the full Blueprint, like I promised.',
    bodyHtml,
    bodyText,
    unsubUrl,
  });
}

// 2026-07-04: the BP ladder's legacy Stripe links are retired (Cures purge
// 06-09; premium link dead 05-09). BP cards route to the live funnel;
// cortisol / blood-sugar categories keep their still-active links.
function liveTierLink(t) {
  if (!t) return SITE_URL;
  const id = String(t.id || '');
  if (id === 'blood-pressure-cures' || id === 'bp-reset-kit') {
    return `${SITE_URL}/pay?tier=corner&corner=stress`;
  }
  if (id.endsWith('premium-coaching')) return `${SITE_URL}/case-review`;
  return t.stripe_payment_link || SITE_URL;
}
// 2026-05-14: Mailchimp retired. The env vars + dead `mailchimpUpsert_DEPRECATED`
// function removed in this commit. Vercel KV drip:* is the canonical
// subscriber store; Resend is the sending engine.

// ─────────────────────────────────────────────────────────────────────────
// VERIFIED CATEGORY-AWARE — do not flag as "hardcoded BP" without re-reading
//
// 2026-05-11 daily review re-audit: this file IS already category-aware
// and has been since at least 2026-04-19. Routing chain:
//   1. handler() reads `category: rawCategory` from POST body (line ~512)
//   2. normalizeCategory() maps to one of: blood_pressure / cortisol /
//      blood_sugar (falls through to blood_pressure for 'all' / unknown)
//   3. renderEmail({ category }) branches every customer-facing surface:
//        - CATEGORIES[category].pdf_file / pdf_name / subject_a / quick_win
//        - TIPS[category]            (3 tips per concern)
//        - TIPS_HEADING[category]    (heading sentence)
//        - tiersForCategory(category) (offer stack matches concern)
//   4. Resend send uses cat.subject_a — the category-specific subject
//
// If an audit flags "lead-magnet sends BP content to all categories", the
// audit is stale. Verify by sending a test POST with category: 'cortisol'
// and inspecting the resulting Resend email.
// ─────────────────────────────────────────────────────────────────────────

// Category → lead-magnet PDF + copy constants
const CATEGORIES = {
  blood_pressure: {
    label: 'blood pressure',
    short: 'BP',
    pdf_file: 'bp-reset-day1-and-beyond.pdf',
    pdf_name: 'The 10-Day BP Reset: Day 1 and the full reset',
    subject_a: 'Your BP protocol is inside. Day 1 attached',
    subject_b: "I've watched this move numbers. Here's Day 1",
    preview: 'Day 1 of the 10-Day BP Reset, plus the 3 next steps Joel would tell you to pick between.',
    quick_win:
      "Day 1 is the easiest one. It's the move I tell family to try first, and the one many people notice within a few days.",
    category_key: 'blood_pressure',
  },
  cortisol: {
    label: 'cortisol',
    short: 'cortisol',
    // pdf_file keeps the legacy filename until the asset on disk is renamed
    // (the URL must keep resolving) — the customer-facing name is below.
    pdf_file: 'cortisol-day1-diagnosis.pdf',
    pdf_name: 'The Cortisol Reset: Day 1, the Wired-and-Tired Check',
    subject_a: 'Your cortisol protocol, Day 1 inside',
    subject_b: 'Wired-tired? Day 1 is here',
    preview: 'Day 1 of the Cortisol Reset. Find your pattern first, then the three paths forward.',
    quick_win:
      "Day 1 is the pattern-finding step. Before you try a single supplement, you want to know which cortisol pattern is actually yours. Most people are wrong about this.",
    category_key: 'cortisol',
  },
  blood_sugar: {
    label: 'blood sugar',
    short: 'glucose',
    pdf_file: 'blood-sugar-day1.pdf',
    pdf_name: 'Blood Sugar Reset: Day 1',
    subject_a: 'Your glucose protocol, Day 1 inside',
    subject_b: 'Worried your A1C is creeping up? Day 1 is here',
    preview: 'Day 1 of the 10-Day Blood Sugar Reset, plus the three next-step options matched to you.',
    quick_win:
      "Day 1 is about what actually drives a flat glucose curve, which is almost never the thing people focus on first.",
    category_key: 'blood_sugar',
  },
};

const TIPS = {
  blood_pressure: [
    {
      title: 'Reduce sodium to under 2,000mg/day',
      body: 'Most people consume 3,400mg without realizing it. Even a two-week reduction moves systolic numbers for many people, and it is the fastest single lever you have.',
    },
    {
      title: 'Walk 20 minutes daily',
      body: 'Not for weight loss. For vasodilation. Evening walks move systolic numbers fastest. Consistency matters more than pace. This is the one I tell family to start the same day.',
    },
    {
      title: 'Prioritize 7+ hours of sleep',
      body: 'Poor sleep raises cortisol, which raises blood pressure. This one compounds everything else you do. Fix the sleep and the other levers work better.',
    },
  ],
  cortisol: [
    {
      title: 'Stop screens 60 minutes before bed',
      body: 'Blue light suppresses melatonin and keeps cortisol elevated past midnight. A single 60-minute wind-down window changes your morning cortisol curve faster than any supplement.',
    },
    {
      title: 'Practice slow, deep breathing for 5 minutes daily',
      body: 'Diaphragmatic breathing activates the vagus nerve, which directly lowers cortisol. Five minutes once a day, morning or evening, shifts your baseline within two weeks.',
    },
    {
      title: 'Eat a balanced meal every 4 hours',
      body: 'Skipping meals spikes cortisol. Your adrenals respond to low blood sugar like a stress event. Protein, fat, and fiber every 4 hours keeps the cortisol curve flat.',
    },
  ],
  blood_sugar: [
    {
      title: 'Eat fiber before carbohydrates',
      body: 'Starting a meal with vegetables or another fiber-rich food slows glucose absorption and flattens the post-meal spike by 20 to 30% in published studies. Order matters.',
    },
    {
      title: 'Walk 10 minutes after every meal',
      body: 'A short walk after eating drives glucose into muscle cells without insulin. This is the most consistent single intervention I\'ve seen move post-meal numbers. Even a slow stroll counts.',
    },
    {
      title: 'Stay hydrated with water throughout the day',
      body: 'Dehydration raises blood glucose by concentrating the sugar already in your blood. Consistent water intake keeps your baseline lower and your kidneys filtering.',
    },
  ],
};

const TIPS_HEADING = {
  blood_pressure: 'here are my top 3 tips for lowering blood pressure.',
  cortisol: 'here are my top 3 tips for managing cortisol.',
  blood_sugar: 'here are my top 3 tips for stabilizing blood sugar.',
};

// Load products.json once per cold-start
let PRODUCTS = null;
function loadProducts() {
  if (PRODUCTS) return PRODUCTS;
  try {
    const fp = path.join(process.cwd(), 'public', 'products.json');
    PRODUCTS = JSON.parse(fs.readFileSync(fp, 'utf8'));
  } catch (err) {
    console.error('lead-magnet: failed to load products.json', err.message);
    PRODUCTS = [];
  }
  return PRODUCTS;
}

function tiersForCategory(category) {
  const all = loadProducts();
  // 2026-06-09 (later same day): tier-3 cap LIFTED. products.json tier 3 is
  // now the $297 30-Day Personalized Sprint (Joel-approved) in all three
  // categories; the retired $97 Challenge entries are gone.
  return all
    .filter((p) => p.category === category)
    .sort((a, b) => a.tier - b.tier);
}

// Tier bands match QuizPage.jsx tierForScore. Tier 1 = $27 starter guide,
// Tier 2 = $47 reset kit, Tier 3 = $297 30-Day Personalized Sprint
// (personalized plan + 4 live group sessions; replaced the retired $97
// Challenge on 2026-06-09).
function recommendedTier(riskScore) {
  const s = Number(riskScore) || 0;
  if (s <= 3) return 1;  // $27 starter
  if (s <= 6) return 2;  // $47 reset kit
  return 3;              // $297 Personalized Sprint
}

function normalizeCategory(c) {
  if (!c) return 'blood_pressure';
  const cc = String(c).toLowerCase();
  if (cc === 'all') return 'blood_pressure';
  if (['blood_pressure', 'cortisol', 'blood_sugar'].includes(cc)) return cc;
  return 'blood_pressure';
}

// 2026-05-14: Beehiiv retired. The list write previously did two things:
//   (a) Add the subscriber to the Beehiiv mailing list
//   (b) Tag them for future segmentation
// Both jobs are now handled inline by the Vercel KV drip:* record — the
// `enrollInDrip` block below stores email, firstName, category (as a tag),
// tier (as a tag), and all answer fields. drip-cron + cohort-broadcast
// both read that record directly. No external list service needed.

// 2026-05-14: Removed `mailchimpUpsert_DEPRECATED` AND `listUpsert` (the
// beehiiv writer). Subscriber storage + segmentation is now Vercel KV
// (drip:*) only; sending engine is Resend. The KV enrollment block in the
// handler below tags every quiz taker with category-X/tier-N/meds-X/age-X/
// duration-X/barrier-X — the same taxonomy beehiiv was tracking, kept
// inline.

function renderEmail({ name, category, tier, tiers, unsubUrl }) {
  const cat = CATEGORIES[category];
  const firstName = (name || '').trim().split(/\s+/)[0] || '';
  const greeting = firstName ? `${firstName},` : 'Friend,';
  const pdfUrl = `${SITE_URL}/downloads/${cat.pdf_file}`;

  const tierCard = (t) => {
    const isRecommended = t.tier === tier;
    const accentBg = isRecommended ? '#6C3483' : '#F5F1E8';
    const accentFg = isRecommended ? '#FFFFFF' : '#2C3E50';
    const badge = isRecommended
      ? `<div style="display:inline-block;background:#B85A36;color:#fff;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;padding:4px 10px;border-radius:999px;margin-bottom:10px;">Matched to your score</div>`
      : '';
    const what = (t.what_inside || []).slice(0, 4)
      .map((w) => `<li style="margin:4px 0;color:${accentFg};opacity:0.9;">${w}</li>`)
      .join('');
    const outcome = (t.outcomes || [])[0] || '';
    // 2026-06-09: the old tier-3 "Premium bonuses" block (virtual ticket +
    // "kicks off May 1" challenge) was deleted — both claims belonged to
    // retired offers. Do not reinstate without a live bonus.
    const priceLine = t.original_price
      ? `<span style="font-family:Georgia,serif;font-size:28px;font-weight:500;">${t.price}</span> <span style="text-decoration:line-through;opacity:0.5;font-size:15px;margin-left:6px;">${t.original_price}</span>`
      : `<span style="font-family:Georgia,serif;font-size:28px;font-weight:500;">${t.price}</span>`;

    return `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0;background:${accentBg};border-radius:14px;border:1px solid rgba(0,0,0,0.08);">
        <tr><td style="padding:20px 22px;">
          ${badge}
          <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;opacity:0.7;color:${accentFg};margin-bottom:6px;">Level 0${t.tier} · ${t.tier_label}</div>
          <div style="font-family:Georgia,serif;font-size:20px;line-height:1.25;color:${accentFg};margin-bottom:6px;">${t.name}</div>
          <div style="font-size:14px;line-height:1.5;color:${accentFg};opacity:0.9;margin-bottom:12px;">${t.headline}</div>
          <ul style="font-size:13px;line-height:1.45;padding-left:18px;margin:8px 0 14px;">${what}</ul>
          ${outcome ? `<div style="font-size:13px;color:${accentFg};opacity:0.85;margin-bottom:10px;"><em>Outcome:</em> ${outcome}</div>` : ''}
          <div style="margin:10px 0 14px;">${priceLine}</div>
          <a href="${liveTierLink(t)}" style="display:inline-block;background:${isRecommended ? '#FFFFFF' : '#2C3E50'};color:${isRecommended ? '#6C3483' : '#FFFFFF'};padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600;font-size:15px;">
            ${t.tier === 3 ? 'Get the full program' : t.tier === 2 ? 'Get the complete kit' : 'Start with the guide'}
          </a>
        </td></tr>
      </table>
    `;
  };

  const tierHtml = tiers.map(tierCard).join('');

  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#FBF8F1;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF8F1;">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:18px;border:1px solid rgba(0,0,0,0.06);">
      <tr><td style="padding:32px 28px 8px;">
        <div style="font-family:Georgia,serif;font-size:13px;letter-spacing:0.14em;text-transform:uppercase;color:#B85A36;">Joel Polley, RN · Twenty years ICU &amp; emergency</div>
      </td></tr>

      <tr><td style="padding:18px 28px 0;">
        <h1 style="font-family:Georgia,serif;font-size:26px;line-height:1.25;color:#2C3E50;margin:8px 0 14px;font-weight:500;">
          ${greeting} ${TIPS_HEADING[category]}
        </h1>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
          ${TIPS[category].map((tip, i) => `
          <tr>
            <td style="width:34px;vertical-align:top;padding-top:2px;">
              <div style="width:26px;height:26px;background:#6C3483;border-radius:50%;color:#fff;font-weight:700;font-size:13px;text-align:center;line-height:26px;">${i + 1}</div>
            </td>
            <td style="${i < TIPS[category].length - 1 ? 'padding-bottom:14px;' : ''}">
              <div style="font-size:15px;font-weight:600;color:#2C3E50;margin-bottom:3px;">${tip.title}</div>
              <div style="font-size:13px;line-height:1.55;color:#5A5A5A;">${tip.body}</div>
            </td>
          </tr>`).join('')}
        </table>
      </td></tr>

      <tr><td style="padding:6px 28px 10px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F1E8;border-radius:14px;">
          <tr><td style="padding:22px 22px;">
            <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#6C3483;margin-bottom:8px;">Start here · free</div>
            <div style="font-family:Georgia,serif;font-size:19px;color:#2C3E50;margin-bottom:6px;">${cat.pdf_name}</div>
            <p style="font-size:14px;line-height:1.55;color:#3A3A3A;margin:0 0 14px;">${cat.quick_win}</p>
            <a href="${pdfUrl}" style="display:inline-block;background:#6C3483;color:#FFFFFF;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600;font-size:15px;">
              Download Day 1 (PDF)
            </a>
          </td></tr>
        </table>
      </td></tr>

      ${(() => {
        const featured = tiers.find(t => t.tier === 2) || tiers.find(t => t.tier === 1) || tiers[0];
        if (!featured) return '';
        return `<tr><td style="padding:18px 28px 4px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#2C3E50;border-radius:14px;">
          <tr><td style="padding:22px 24px;">
            <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:rgba(255,255,255,0.7);margin-bottom:8px;">Most popular</div>
            <div style="font-family:Georgia,serif;font-size:21px;color:#FFFFFF;margin-bottom:6px;font-weight:500;">${featured.name} · ${featured.price}</div>
            <p style="font-size:14px;line-height:1.55;color:rgba(255,255,255,0.85);margin:0 0 16px;">
              ${featured.headline}
            </p>
            <a href="${liveTierLink(featured)}" style="display:inline-block;background:#B85A36;color:#FFFFFF;padding:13px 24px;border-radius:10px;text-decoration:none;font-weight:700;font-size:15px;">
              Get the kit →
            </a>
          </td></tr>
        </table>
      </td></tr>`;
      })()}

      <tr><td style="padding:22px 28px 4px;">
        <div style="border-top:1px solid rgba(0,0,0,0.08);padding-top:20px;">
          <h2 style="font-family:Georgia,serif;font-size:20px;line-height:1.3;color:#2C3E50;margin:0 0 6px;font-weight:500;">
            Want the full protocol? Pick the level that fits.
          </h2>
          <p style="font-size:14px;line-height:1.55;color:#5A5A5A;margin:0 0 6px;">
            Two paths. Same nurse. Read both and trust your gut.
          </p>
        </div>
      </td></tr>

      <tr><td style="padding:0 20px 6px;">${tierHtml}</td></tr>

      ${category === 'blood_pressure' ? `
      <tr><td style="padding:14px 28px 6px;">
        <div style="background:#F5F1E8;border-radius:12px;padding:18px 20px;">
          <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#B85A36;margin-bottom:8px;">The cheapest rung · $12.99</div>
          <div style="font-family:Georgia,serif;font-size:17px;color:#2C3E50;margin-bottom:6px;">The 10-Day Nurse's Reset Companion</div>
          <p style="font-size:13px;line-height:1.55;color:#3A3A3A;margin:0 0 10px;">
            The research shelf behind the kit. The claim, the dose, and the exact question to take to your prescriber for every remedy I teach: hibiscus, beets, garlic, magnesium, and the rest. About the price of one supplement bottle you might have wasted on a guess.
          </p>
          <a href="https://buy.stripe.com/bJe4gzeIrfme9ft3B7fnO02" style="color:#B85A36;font-weight:600;font-size:14px;text-decoration:underline;">Get the Companion ($12.99) →</a>
        </div>
      </td></tr>` : ''}

      <tr><td style="padding:14px 28px 24px;">
        <div style="background:#FBF8F1;border-radius:12px;padding:18px 20px;border:1px dashed rgba(0,0,0,0.12);">
          <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#6C3483;margin-bottom:8px;">Bonus · free</div>
          <div style="font-family:Georgia,serif;font-size:17px;color:#2C3E50;margin-bottom:6px;">Cook For Life: plant-based cookbook</div>
          <p style="font-size:13px;line-height:1.5;color:#3A3A3A;margin:0 0 10px;">
            Forty-five plant-based recipes, a 14-day meal plan, and the shopping lists I give family. Built around the foods that move the numbers, not the ones that fight the protocol.
          </p>
          <a href="${COOKBOOK_URL}" style="color:#6C3483;font-weight:600;font-size:14px;text-decoration:underline;">Download the cookbook →</a>
        </div>
      </td></tr>

      <tr><td style="padding:10px 28px 24px;">
        <p style="font-size:13px;color:#3A3A3A;line-height:1.55;margin:0 0 10px;">
          Reply to this email if you have a question about your score, your meds, or which level to start with. I read what you send.
        </p>
        <p style="font-size:13px;color:#3A3A3A;line-height:1.55;margin:0 0 14px;">
          Joel
        </p>
      </td></tr>

      <tr><td style="padding:0 28px 28px;">
        <hr style="border:none;border-top:1px solid rgba(0,0,0,0.08);margin:20px 0;" />
        <p style="font-size:11px;color:#9A9A9A;line-height:1.5;margin:0;">
          Joel Polley, RN · Naturopathic practitioner · <a href="${SITE_URL}" style="color:#9A9A9A;">${SITE_URL.replace(/^https?:\/\//, '')}</a>
          <br/>Educational content only. Not medical advice. Always complement, never replace, care from your physician.
          <br/>You received this because you completed the BPQuiz assessment.${unsubUrl ? ` <a href="${unsubUrl}" style="color:#9A9A9A;">Unsubscribe</a>` : ''}
          <br/>${`Joel Polley, RN${process.env.BUSINESS_POSTAL_ADDRESS ? ' · ' + process.env.BUSINESS_POSTAL_ADDRESS : ''}` /* CAN-SPAM requires a physical postal address — Joel must set BUSINESS_POSTAL_ADDRESS in Vercel. */}
        </p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}

// 2026-05-17: rewritten from Mailchimp-backed dedupe to KV-backed.
// Mailchimp was retired 2026-05-14 but THIS function was missed — the
// bare `MAILCHIMP_API_KEY` identifier was throwing ReferenceError on
// every quiz submission, killing the lead-magnet endpoint (~30 500s
// per day silently dropping email captures).
//
// New strategy: read the drip:<email> KV record's `lastQuizTakenAt`
// timestamp. If it was set within the dedupe window, this is a rapid
// retake — skip the Resend send.
async function recentLeadMagnetSend({ email, windowMinutes = 5 }) {
  if (!process.env.KV_REST_API_URL) return false; // can't check, default to send
  try {
    const dripKey = `drip:${email.trim().toLowerCase()}`;
    const existing = await kv.get(dripKey);
    if (!existing || !existing.lastQuizTakenAt) return false;
    const lastTakenMs = new Date(existing.lastQuizTakenAt).getTime();
    const cutoff = Date.now() - windowMinutes * 60 * 1000;
    return lastTakenMs > cutoff;
  } catch (err) {
    console.error('lead-magnet: dedupe check failed (defaulting to send)', err.message);
    return false;
  }
}

// Per-IP rate limit. The lead-magnet endpoint sends an email to whatever
// address the request supplies, so without throttling a single attacker can
// spam thousands of inboxes (Resend abuse + sender-reputation burn). 10 sends
// per IP per hour is generous for legitimate household / shared-network usage
// — most users hit the form once, retake the quiz once, and stop.
async function checkRateLimit(ip) {
  if (!process.env.KV_REST_API_URL || !ip) return { ok: true };
  try {
    const key = `lm-rl:${ip}`;
    const count = (await kv.get(key)) || 0;
    if (count >= 10) {
      return { ok: false, count };
    }
    // Increment with 1-hour TTL. First write also sets the TTL.
    if (count === 0) {
      await kv.set(key, 1, { ex: 3600 });
    } else {
      await kv.incr(key);
    }
    return { ok: true, count: count + 1 };
  } catch (err) {
    // Don't block legitimate users on KV outage.
    console.warn('lead-magnet: rate-limit check failed (allowing):', err.message);
    return { ok: true };
  }
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return req.headers['x-real-ip'] || req.socket?.remoteAddress || '';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Rate-limit FIRST so we don't let attackers exhaust Resend or burn sender rep.
  const ip = getClientIp(req);
  const rl = await checkRateLimit(ip);
  if (!rl.ok) {
    console.warn(`lead-magnet: rate-limited ip=${ip} count=${rl.count}`);
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }

  // ── foods101-v1 DELEGATION (2026-07-26) ───────────────────────────────
  // The 101 Foods squeeze (homepage variant B + /101foods) posts here with
  // magnet:'foods101'. That funnel has its own capture rules (no quiz, no
  // trigger, guide LINKED not attached, masterclass auto-registered, per-email
  // NX send guard), all of which live in _foods101-capture.js so the dedicated
  // endpoint api/foods101-optin.js and this path can never drift.
  //
  // Everything BELOW this block is the untouched quiz-capture path. Do not
  // thread foods101 conditionals through it.
  if (req.body?.magnet === 'foods101') {
    if (!looksLikeValidEmail(req.body?.email)) {
      return res.status(400).json({ error: 'Valid email is required' });
    }
    const f = await captureFoods101({
      email: req.body.email,
      name: req.body.name,
      tags: req.body.tags,
      utm: req.body.utm,
      source: req.body.source,
      // 2026-08-26 (Joel): default flipped ON -> OFF. Masterclass pulled from
      // all advertising; no new auto-enrollments.
      autoMasterclass: req.body.autoMasterclass === true,
    });
    const thanks = '/101foods-thanks';
    const thanksFailed = `${thanks}?capture=failed`;
    if (!f.enrolled && !f.emailSent && !f.deduped && !f.suppressed) {
      return res.status(500).json({ error: 'Capture failed', redirect: thanksFailed });
    }
    if (f.sendError) {
      // Stored, but the guide never left. Not a 200: the visitor is owed the
      // file and the thank-you page's failed branch is where they get it.
      return res.status(502).json({
        error: 'Guide send failed',
        enrolled: f.enrolled,
        emailSent: false,
        redirect: thanksFailed,
      });
    }
    return res.status(200).json({
      success: true,
      magnet: 'foods101',
      deduped: f.deduped,
      suppressed: f.suppressed,
      enrolled: f.enrolled,
      emailSent: f.emailSent,
      masterclass: f.masterclass,
      // &reason=suppressed: an unsubscribed address is a successful outcome,
      // not a breakage, and the thank-you page branches on this to say so.
      redirect: f.suppressed ? `${thanksFailed}&reason=suppressed` : thanks,
    });
  }

  const {
    email, name, category: rawCategory, pressure, riskScore, answers, tags: extraTags,
    trigger: rawTrigger,
  } = req.body || {};

  // Resolve the lead's hidden trigger: an explicit valid trigger from the
  // triggers quiz wins, else derive from the Triangle quiz's pressure key.
  // The display name is ALWAYS derived server-side from the slug. Never trust
  // a client-supplied triggerName: this endpoint is unauthenticated and the
  // name is interpolated into Joel-branded email HTML (injection surface).
  const trigger = TRIGGER_NAMES[rawTrigger]
    ? rawTrigger
    : PRESSURE_TO_TRIGGER[pressure] || null;
  const triggerName = trigger ? TRIGGER_NAMES[trigger] : null;

  // 2026-05-13 hardening: tightened from `.includes('@')` to the shared
  // looksLikeValidEmail() which also blocks CRLF header-injection.
  if (!looksLikeValidEmail(email)) {
    return res.status(400).json({ error: 'Valid email is required' });
  }

  const category = normalizeCategory(rawCategory);
  const tier = recommendedTier(riskScore);
  // 2026-07-16: the products.json tier lookup (tiersForCategory) is no longer
  // used by the capture email (Email 1 replaced the tier-card email), and its
  // old empty-check 500'd the ENTIRE capture BEFORE the KV enroll ran, i.e. a
  // missing/unbundled products.json would silently lose every lead with no
  // alert. Removed; nothing below depends on it.

  // Dedupe: skip the Resend send if this email got a lead magnet in the
  // last 5 minutes. The KV enrollment below still runs so updated quiz
  // answers / tier / category get recorded on the drip:* record.
  const isDuplicate = await recentLeadMagnetSend({ email: email.trim() });

  // ── ENROLL FIRST, SEND SECOND (2026-06-09 reorder) ────────────────────
  // The Resend send used to run first and `return 500` on failure, so a
  // Resend outage (quota, key rotation, API blip) lost the capture ENTIRELY
  // — no KV record, no email — and the quiz client fire-and-forgets, so
  // nobody would notice. Same silent-loss class as the May 14-17
  // MAILCHIMP_API_KEY incident. The captured email is the asset: save it
  // before attempting delivery, and alert Joel on partial failure.
  let enrolled = false;
  let enrollError = null;
  // Captured inside the legacy enroll block so the triangle dual-write below
  // can respect a legacy unsubscribe without a second KV read.
  let legacyRecord = null;

  // 2026-05-14: Beehiiv retired. List storage + segmentation tags now live
  // entirely in the Vercel KV drip:* record. This block:
  //   - Creates a fresh drip enrollment for new quiz takers
  //   - Refreshes tags + answer-derived metadata for repeat takers
  //   (matches the previous beehiiv upsert behavior — tags stay current
  //   even if a subscriber retakes the quiz with different answers)
  if (process.env.KV_REST_API_URL) {
    const dripKey = `drip:${email.trim().toLowerCase()}`;
    const a = answers || {};
    const newTags = ['quiz-taker', `category-${category}`, `tier-${tier}`];
    if (trigger) newTags.push(`trigger-${trigger}`);
    if (a.medication) newTags.push(`meds-${a.medication}`);
    if (a.age) newTags.push(`age-${a.age}`);
    if (a.duration) newTags.push(`duration-${a.duration}`);
    if (a.barrier) newTags.push(`barrier-${a.barrier}`);
    if (Array.isArray(extraTags)) {
      for (const t of extraTags) if (typeof t === 'string' && t.trim()) newTags.push(t.trim());
    }
    try {
      const existing = await kv.get(dripKey);
      legacyRecord = existing;
      const nowIso = new Date().toISOString();
      // YYYY-MM-DD in UTC for the daily lead-log set. UTC is the right
      // bucket key here — we want "what happened in this 24h window" not
      // "what happened on Joel's local Wednesday." Joel can convert at
      // read-time if he wants ET-day buckets.
      const dayKey = nowIso.slice(0, 10);
      const emailLower = email.trim().toLowerCase();

      if (existing) {
        // Refresh tags + answers metadata, preserve enrollment date.
        // State-machine rule (2026-05-17, amended 2026-06-09): never
        // downgrade a paying buyer back to 'lead' — but a fresh quiz take
        // IS a re-opt-in, so records parked in 'newsletter' re-enter the
        // lead arc at Day 0 (they were getting nothing: newsletter-cron
        // isn't scheduled, so 'newsletter' state is a dead end today).
        const reEnterLead = !existing.state || existing.state === 'newsletter';
        const stateFields = !reEnterLead ? {} : {
          state: 'lead',
          stateEnteredAt: existing.state === 'newsletter'
            ? nowIso
            : (existing.stateEnteredAt || existing.enrolledAt || nowIso),
        };
        await kv.set(dripKey, {
          ...existing,
          firstName: name || existing.firstName || '',
          // 2026-06-03 instrumentation: backfill firstSeen on every write so
          // older records get a real timestamp the next time they take the
          // quiz. New records below get firstSeen at enrollment.
          firstSeen: existing.firstSeen || existing.enrolledAt || nowIso,
          riskScore: riskScore || existing.riskScore || '',
          answers: a,
          tags: Array.from(new Set([...(existing.tags || []), ...newTags])),
          lastQuizTakenAt: nowIso,
          ...stateFields,
        });
      } else {
        // Fresh quiz capture — state machine enters at 'lead'.
        await kv.set(dripKey, {
          email: emailLower,
          firstName: name || '',
          cohort: 'quiz',
          enrolledAt: nowIso,
          // 2026-06-03 instrumentation: firstSeen is THE canonical
          // "when did this lead first land" field. Use this for trafficmetrics.
          firstSeen: nowIso,
          lastSentDay: 0,
          optedIn: true, // taking the quiz IS the opt-in
          source: 'quiz-lead-magnet',
          riskScore: riskScore || '',
          answers: a,
          tags: newTags,
          // State-machine (2026-05-17): Stage 0 (lead arc, 10 emails / 21 days)
          state: 'lead',
          stateEnteredAt: nowIso,
        });
      }

      // 2026-06-03 instrumentation: push email to a daily set so we can
      // ask "how many quiz takers in the last 24h" with a single SCARD,
      // independent of firstSeen-field coverage. 90-day TTL keeps the
      // set bounded. SADD is idempotent — repeat takers don't double-count.
      try {
        await kv.sadd(`lead-log:${dayKey}`, emailLower);
        await kv.expire(`lead-log:${dayKey}`, 90 * 86400);
      } catch (logErr) {
        console.warn('lead-magnet: daily lead-log write failed (non-fatal)', logErr.message);
      }

      // 2026-06-04 — live "Triangles Mapped Today" hero counter. Raw INCR
      // (not a deduped set) so the public number feels alive. Read by
      // GET /api/triangles-today. 48h TTL keeps yesterday's key around long
      // enough to avoid a midnight-rollover flash of 0. This is a
      // quiz-completion counter, NOT an outcomes claim — zero FTC exposure.
      try {
        const tKey = `triangles:${dayKey}`;
        await kv.incr(tKey);
        await kv.expire(tKey, 48 * 3600);
      } catch (tErr) {
        console.warn('lead-magnet: triangles-today incr failed (non-fatal)', tErr.message);
      }
      enrolled = true;
    } catch (err) {
      enrollError = err.message;
      console.error('lead-magnet: drip-kv enroll failed', err.message);
    }
  }

  // ── TRIANGLE DUAL-WRITE (2026-07-03) ──────────────────────────────────
  // The triangle lead machine (bwbp:drip:* + triangle-lead-cron) was orphaned:
  // nothing on the live site called capture-lead.js, so no new lead ever
  // entered it. We now dual-write: every quiz/homepage capture ALSO upserts
  // the bwbp:drip:<email> record in the EXACT shape capture-lead.js writes
  // (email, firstName, corner, readiness, scores, state, stateEnteredAt,
  // enrolledAt, source). Quiz pressure keys map to triangle corners:
  //   stress → stress · sugar → sugar · pipes → sodium · all → stress
  // Idempotent like capture-lead: never demote a buyer, never reset an
  // existing record's state/stateEnteredAt — enrich missing fields only.
  // Best-effort: a failure here never fails the request.
  // Whether the triangle rail is open for this address (used below to mark
  // leadDay0Sent after a successful Email 1 send).
  let triangleWritable = false;
  if (process.env.KV_REST_API_URL) {
    try {
      // The trigger slugs double as fulfillment corner keys (all 5 are valid
      // corners since 2026-07-16); a Triangle-quiz lead's corner comes from
      // the same pressure mapping.
      const corner = trigger || null;
      const emailLower = email.trim().toLowerCase();

      // Respect a legacy unsubscribe: if drip:<email> is opted out, do not
      // open a second mail rail for the same address (CAN-SPAM).
      if (legacyRecord && legacyRecord.unsubscribed) {
        console.log(`lead-magnet: skipped triangle dual-write for ${emailLower} (legacy unsubscribed)`);
      } else {
        triangleWritable = true;
        const triKey = `bwbp:drip:${emailLower}`;
        const triExisting = await kv.get(triKey);
        const nowIso = new Date().toISOString();
        if (triExisting) {
          // Enrich without touching an in-flight sequence's state/timer, and
          // never demote a buyer back to a lead. The corner/trigger fields
          // take the LATEST quiz result when one was captured (a retake with a
          // new loudest trigger must not deliver the old kit or personalize
          // the drip to a stale trigger), else keep what we had.
          await kv.set(triKey, {
            ...triExisting,
            firstName: triExisting.firstName || (name || ''),
            corner: corner || triExisting.corner,
            trigger: trigger || triExisting.trigger,
            triggerName: triggerName || triExisting.triggerName,
            riskScore: riskScore || triExisting.riskScore || '',
            answers: answers || triExisting.answers || null,
            lastCaptureAt: nowIso,
          });
        } else {
          await kv.set(triKey, {
            email: emailLower,
            firstName: name || '',
            corner,
            trigger,
            triggerName,
            readiness: null,
            scores: null,
            riskScore: riskScore || '',
            answers: answers || null,
            state: 'lead',
            stateEnteredAt: nowIso,
            enrolledAt: nowIso,
            source: 'quiz-lead-magnet',
          });
        }
      }
    } catch (triErr) {
      // Non-fatal: the legacy rail already captured the lead.
      console.warn('lead-magnet: triangle dual-write failed (non-fatal)', triErr.message);
    }
  }

  // ── SEND (a failure here no longer loses the lead) ────────────────────
  // 2026-07-16 Annie-v2: the immediate email is now Email 1 of the Hidden
  // Triggers sequence (deliver the Blueprint + confirm hope, zero offer),
  // with the Blueprint PDF attached per the sequence spec. Days 2-15 send
  // from triangle-lead-cron.js. The old category/tier lead-magnet email
  // (renderEmail above) is retired for quiz captures.
  let sent = false;
  let sendError = null;
  // Never send to a tombstoned address. Both unsubscribe endpoints tombstone
  // drip:<email>, so legacyRecord (already read above) is the authority. This
  // endpoint is unauthenticated: without this gate a third party could POST
  // an opted-out address and trigger a CAN-SPAM send.
  const isUnsubscribed = Boolean(legacyRecord && legacyRecord.unsubscribed);
  if (isUnsubscribed) {
    console.log(`lead-magnet: skipped Email 1 for ${email.trim()} (unsubscribed)`);
  }
  if (!isDuplicate && !isUnsubscribed) {
    // RFC 8058 one-click unsubscribe via /api/unsubscribe (CAN-SPAM compliance).
    // The token is HMAC-signed so addresses can't be forged. This endpoint
    // tombstones BOTH rails (drip:* and bwbp:drip:*), so one click stops the
    // whole sequence. Computed BEFORE render so the in-body unsubscribe link
    // (16 CFR 316.5) renders too.
    const unsubToken = signUnsubTokenInline(email.trim().toLowerCase());
    const unsubUrl = `${SITE_URL}/api/unsubscribe?token=${unsubToken}`;
    const firstName = (name || '').trim().split(/\s+/)[0] || '';
    const blueprintB64 = await getBlueprintAttachment();
    const { html, text } = renderEmailOne({
      firstName,
      triggerName,
      unsubUrl,
      attached: Boolean(blueprintB64),
    });
    const subject = firstName
      ? `Here's your result, ${firstName}`
      : 'The trigger driving your numbers up';
    try {
      await getResend().emails.send({
        from: 'Joel Polley, RN <joel@bpquiz.com>',
        to: email.trim(),
        replyTo: 'braveworksrn@gmail.com',
        subject,
        html,
        text,
        ...(blueprintB64
          ? { attachments: [{ filename: 'The-Blood-Pressure-Blueprint.pdf', content: blueprintB64 }] }
          : {}),
        headers: {
          'List-Unsubscribe': `<${unsubUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      });
      sent = true;
      // Mark Email 1 as delivered on the triangle record so the lead cron's
      // Day 0 safety net never double-sends it. Non-fatal on failure (the
      // worst case is one duplicate delivery email tomorrow).
      if (triangleWritable) {
        try {
          const triKey = `bwbp:drip:${email.trim().toLowerCase()}`;
          const rec = await kv.get(triKey);
          if (rec && !rec.leadDay0Sent) {
            await kv.set(triKey, {
              ...rec,
              leadDay0Sent: true,
              leadDay0SentAt: new Date().toISOString(),
            });
          }
        } catch (flagErr) {
          console.warn('lead-magnet: leadDay0Sent flag write failed (non-fatal)', flagErr.message);
        }
      }
    } catch (err) {
      sendError = err.message;
      console.error('lead-magnet: resend failed', err.message);
    }
  } else {
    console.log(`lead-magnet: dedupe skipped duplicate send to ${email.trim()} (within 5min window)`);
  }

  // ── ALERT on partial failure — never lose a capture silently again ────
  if (enrollError || sendError) {
    try {
      await getResend().emails.send({
        from: 'BraveWorks Ops <noreply@bpquiz.com>',
        to: ['braveworksrn@gmail.com'],
        subject: `[ALERT] lead-magnet partial failure for ${email.trim()}`,
        text: `A quiz lead hit a partial capture failure.\n\nEmail: ${email.trim()}\nCategory: ${category}\nKV enroll: ${enrollError ? `FAILED — ${enrollError}` : 'ok'}\nDay-1 send: ${sendError ? `FAILED — ${sendError}` : (isDuplicate ? 'skipped (5-min dedupe)' : 'ok')}\n\nIf the enroll failed, re-enroll manually (the lead-cron won't know this person exists). If only the send failed, the lead-cron picks them up at Day 0 tomorrow — no action needed.`,
      });
    } catch (alertErr) {
      console.error('lead-magnet: alert send also failed', alertErr.message);
    }
  }

  // Hard-fail only when BOTH rails died — if either the KV record or the
  // Day-1 email made it, the lead is recoverable.
  if (!enrolled && !sent && !isDuplicate) {
    return res.status(500).json({ error: 'Capture failed' });
  }
  return res.status(200).json({ success: true, category, tier, deduped: isDuplicate, enrolled, emailSent: sent });
}
