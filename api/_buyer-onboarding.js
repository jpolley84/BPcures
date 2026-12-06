// api/_buyer-onboarding.js — ONE module for what every buyer is owed after
// paying, and the Claudette emails that deliver it.
//
// 2026-11-11 (Joel): "i need the whole buyer automation built ... emails we
// send out to buyers of 17, 297, 1997, 7500, 21000 ... especially the paid in
// full emails that include the plus one mention ... make sure the emails that
// go out when they buy include [the deliverables] ... some command that will
// generate their coaching agreement AND follow up if they haven't signed it.
// These emails should be from our assistant Claudette."
//
// How it fits the existing code:
//   - Joel's own welcome emails (triangle-webhook sendAllInConfirmation,
//     deposit-confirmed buildBuyerWelcome, the kit delivery, the Cuff welcome)
//     STAY. They are his voice. They now say the agreement comes from Claudette.
//   - enrollBuyer() is called right after each of those, once per purchase.
//     It writes onboard:<email>, sends Claudette's Day 0 "everything you own"
//     email with the coaching agreement attached and a personal sign link, and
//     schedules the follow-ups.
//   - onboarding-cron.js runs runOnboardingCron() daily: the scheduled
//     Claudette follow-ups, the unsigned-agreement nudges on days 2, 5 and 10,
//     and one escalation to Joel on day 14. A signature stops the nudges.
//   - agreement-sign.js is the sign page. It records the typed name, the time,
//     the IP, and (paid in full) the plus one, which until today had nowhere to
//     be written (memory project_paid_in_full_entitlements_2026-11-04).
//
// Deliverables per tier are the /allin page, the Cuff page and Joel's rulings
// of 2026-11-03 and 2026-11-10. Two bonuses (Restore Your Glow, Skin + Hair)
// still have no asset; Claudette says Joel and Annie send them, with no date.
//
// Everything that renders is PURE so scripts/render-onboarding.mjs can write
// every tier and step to disk for Joel to read before anything ships.

import crypto from 'crypto';
import { kv } from '@vercel/kv';
import { renderClaudette, sendClaudette } from './_claudette.js';
import { generateCoachingAgreementPDF, TIER_PRICES } from './_coaching-agreement.js';
import { ZOOM_ACCELERATOR, ZOOM_ACCELERATOR_ID } from '../scripts/_zoom-rooms.mjs';

export const SITE_URL = process.env.VITE_SITE_URL || 'https://bpquiz.com';
const JOEL = process.env.JOEL_NOTIFY_EMAIL || 'braveworksrn@gmail.com';

// ── Links. One place; a link change is one edit here. ─────────────────────
export const LINKS = {
  assessment: 'https://bpquiz.com/accelerator-assessment',
  zoom: ZOOM_ACCELERATOR,
  zoomId: ZOOM_ACCELERATOR_ID,
  oneOnOne: 'https://calendly.com/braveworksrn/60min',
  labHacks: 'https://bpquiz.com/downloads/joel-lab-hacks.pdf',
  travel: 'https://bpquiz.com/downloads/joel-travel-companion.pdf',
  skoolAccelerator: 'https://www.skool.com/life-change-accelerator-6423/about',
  skoolFree: 'https://www.skool.com/braveworksrn/about',
  library: 'https://bpquiz.com/library',
  payment: 'https://bpquiz.com/payment',
  activatedBalance: 'https://bpquiz.com/life-change-activated/balance/',
  sprintBalance: 'https://bpquiz.com/sprint-balance',
  // The Accelerator WhatsApp group invite is not in the repo (the only
  // chat.whatsapp.com link in code is the habits challenge group). Set
  // ACCELERATOR_WHATSAPP_URL in Vercel; until then Claudette says Joel adds
  // the buyer's number by hand.
  whatsapp: process.env.ACCELERATOR_WHATSAPP_URL || null,
  // The client app (client-portal, portal.bpquiz.com). Her Profile there
  // holds every link in this email, her meetings calendar, and her agreement.
  portal: process.env.PORTAL_URL || 'https://portal.bpquiz.com',
};
const PORTAL_TIERS = new Set(['sprint1997', 'activated2000', 'accelerator7500', 'healcation21000']);

// Cuff classroom door: /classroom/?e=<b64url email>&t=<HMAC>, the same recipe
// as bloodpressurerepair-site/api/_cuff.js. Needs CUFF_LINK_SECRET in this
// project's env too; without it Claudette offers to resend the link by hand.
export function cuffClassroomLink(email) {
  const s = process.env.CUFF_LINK_SECRET;
  if (!s) return null;
  const norm = String(email || '').trim().toLowerCase();
  const t = crypto.createHmac('sha256', s).update(norm).digest('base64url').slice(0, 32);
  return `https://bloodpressurerepair.com/classroom/?e=${Buffer.from(norm).toString('base64url')}&t=${t}`;
}

// ── Tier map ──────────────────────────────────────────────────────────────
// key            what Joel calls it            price    agreement tier
// kit17          BP Reset Kit                  $17      none
// cuff297        Life Beyond the Cuff          $297     none (Family Pass = plus one for everyone)
// sprint1997     Life Change Sprint            $1,997   sprint
// activated2000  Life Change Activated         $2,000   activated   (hand-sold since 11-10)
// accelerator7500 Life Change Accelerator      $7,500   accelerator
// healcation21000 The Healcation               $21,000  healcation
export const TIERS = {
  kit17: {
    name: 'The BP Reset Kit',
    short: 'BP Reset Kit',
    price: '$17',
    agreementTier: null,
    plusOneOnFull: false,
    // Joel's delivery email already carries the files. Claudette does not
    // send a second email at purchase; her first touch is the day-1 check.
    skipDay0: true,
    schedule: [{ key: 'day1-check', day: 1 }],
  },
  cuff297: {
    name: 'Life Beyond the Cuff',
    short: 'Life Beyond the Cuff',
    price: '$297',
    agreementTier: null,
    plusOneOnFull: false,
    familyPass: true,
    schedule: [{ key: 'day3-check', day: 3 }],
  },
  sprint1997: {
    name: 'The Life Change Sprint',
    short: 'Life Change Sprint',
    price: '$1,997',
    agreementTier: 'sprint',
    plusOneOnFull: false,
    schedule: [],
  },
  // Legacy: the $1,997 Life Change Accelerator sold Aug-Oct 2026, before the
  // Nov 11 onboarding. No checkout enrolls it; records are seeded by
  // scripts/seed-legacy-sign-records.mjs so those clients can sign online.
  accelerator1997: {
    name: 'The Life Change Accelerator',
    short: 'Life Change Accelerator',
    price: '$1,997',
    agreementTier: 'accelerator-1997',
    plusOneOnFull: false,
    schedule: [],
  },
  activated2000: {
    name: 'Life Change Activated',
    short: 'Life Change Activated',
    price: '$2,000',
    agreementTier: 'activated',
    plusOneOnFull: true,
    schedule: [],
  },
  accelerator7500: {
    name: 'The Life Change Accelerator',
    short: 'Life Change Accelerator',
    price: '$7,500',
    agreementTier: 'accelerator',
    plusOneOnFull: true,
    schedule: [],
  },
  healcation21000: {
    name: 'The Healcation',
    short: 'Healcation',
    price: '$21,000',
    agreementTier: 'healcation',
    plusOneOnFull: true, // the plus one comes with the Healcation regardless
    plusOneAlways: true,
    schedule: [],
  },
};

// Unsigned-agreement nudges (days after enrollment) and the escalation day.
export const AGREEMENT_NUDGE_DAYS = [2, 5, 10];
export const AGREEMENT_ESCALATE_DAY = 14;

// ── Sign tokens ───────────────────────────────────────────────────────────
function signSecret() {
  const s = process.env.AGREEMENT_SIGN_SECRET || process.env.UNSUB_SECRET || process.env.CRON_SECRET;
  if (!s) throw new Error('AGREEMENT_SIGN_SECRET (or UNSUB_SECRET / CRON_SECRET) is not set');
  return s;
}
export function signToken(email, tier) {
  const e = String(email || '').trim().toLowerCase();
  const payload = `${e}|${tier}`;
  const sig = crypto.createHmac('sha256', signSecret()).update(payload).digest('hex').slice(0, 24);
  return Buffer.from(`${payload}|${sig}`).toString('base64url');
}
export function verifyToken(token) {
  try {
    const raw = Buffer.from(String(token || ''), 'base64url').toString('utf8');
    const parts = raw.split('|');
    if (parts.length !== 3) return null;
    const [e, tier, sig] = parts;
    const expect = crypto.createHmac('sha256', signSecret()).update(`${e}|${tier}`).digest('hex').slice(0, 24);
    if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
    if (!TIERS[tier]) return null;
    return { email: e, tier };
  } catch {
    return null;
  }
}
export function signUrl(email, tier) {
  return `${SITE_URL}/api/agreement-sign?t=${signToken(email, tier)}`;
}

// ── KV ────────────────────────────────────────────────────────────────────
export const recKey = (email) => `onboard:${String(email).trim().toLowerCase()}`;
export const INDEX_KEY = 'onboard:index';

export async function getRecord(email) {
  let r = await kv.get(recKey(email));
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch { r = null; } }
  return r && typeof r === 'object' ? r : null;
}
async function saveRecord(rec) {
  await kv.set(recKey(rec.email), rec);
  await kv.sadd(INDEX_KEY, rec.email);
}

// Mirror the agreement stamps onto the coaching record the audit script reads.
async function stampAllIn(email, fields) {
  const key = `bwbp:allin:${String(email).trim().toLowerCase()}`;
  try {
    let rec = await kv.get(key);
    if (typeof rec === 'string') { try { rec = JSON.parse(rec); } catch { rec = null; } }
    if (rec && typeof rec === 'object') await kv.set(key, { ...rec, ...fields });
  } catch (err) {
    console.warn('onboarding: bwbp:allin stamp failed (non-fatal)', email, err.message);
  }
}

// ── Copy ──────────────────────────────────────────────────────────────────
// ctx: { first, email, tier, paidInFull, agreementAttached, signUrl, classroomUrl }
const INTRO = (ctx) => `I am Claudette, Joel Polley's assistant. Joel asked me to make sure you have everything that came with your purchase, in one place, so you never have to hunt for it.`;

const REPLY_CLOSE = 'Reply to this email with anything that is missing or unclear. I handle it from here.';

function plusOneBlock(ctx, T) {
  const reason = T.plusOneAlways
    ? 'Your Healcation includes a plus one at no extra cost.'
    : 'Paying in full unlocked a free seat for someone you choose. A full seat, not a guest pass: the same program, the same calls, the same materials.';
  return [
    'YOUR PLUS ONE',
    '',
    reason,
    '',
    'I need three things to set them up:',
    '',
    '1. Their full name',
    '2. Their email address',
    '3. The best mobile number for them',
    '',
    ctx.signUrl
      ? 'The easiest way is to type them in when you sign your agreement at the link below. Or reply to this email with those three lines.'
      : 'Reply to this email with those three lines.',
    '',
    'Joel says the person who comes to mind first is usually the one you have been quietly worried about.',
    '',
  ];
}

function agreementBlock(ctx, T) {
  const attached = ctx.agreementAttached;
  return [
    'YOUR COACHING AGREEMENT',
    '',
    attached
      ? `It is attached to this email, already filled in with your name and your ${T.price} ${ctx.paidInFull ? 'paid in full' : 'plan'}. Read it through, especially the Important Health Notice.`
      : 'It comes in its own email from me shortly, already filled in with your name. Read it through, especially the Important Health Notice.',
    '',
    'Then sign it here. It takes about one minute, and you get a signed copy back by email:',
    '',
    ctx.signUrl,
    '',
    'If you would rather sign on paper, print the last page, sign it, take a photo with your phone, and reply to this email with the photo. Either way counts.',
    '',
  ];
}

function programBlocks(ctx, T) {
  const B = [];
  const tier = ctx.tier;

  if (tier === 'kit17') {
    B.push(
      'WHAT YOU OWN',
      '',
      `${T.name}: your protocol, the Herb Formulary, the Bring This To Your Doctor sheet, and your bonuses. Joel sent the download links in his email a few minutes ago.`,
      '',
      'Everything also lives in your library, and your access never expires:',
      '',
      LINKS.library,
      '',
      'Your purchase includes a free 7 day trial of the Skool community, where Joel teaches live and answers questions:',
      '',
      LINKS.skoolFree,
      '',
    );
  }

  if (tier === 'cuff297') {
    B.push(
      'WHAT YOU OWN',
      '',
      'Life Beyond the Cuff: all eight modules, lifetime access, four live Wednesday calls with Joel, and a Family Pass for one person in your household.',
      '',
      'YOUR CLASSROOM',
      '',
      ...(ctx.classroomUrl
        ? ['This link is personal to you. Keep it; it is your door into every module:', '', ctx.classroomUrl, '']
        : ['Your personal classroom link came in Joel\'s "doors open" email. If you cannot find it, reply here and I send it again the same day.', '']),
      'YOUR LIVE CALLS',
      '',
      'Wednesdays at 11:00 AM Central, 12:00 PM Eastern, on Zoom:',
      '',
      LINKS.zoom,
      `Meeting ID: ${LINKS.zoomId}`,
      '',
      'You get a reminder with that link before each call.',
      '',
      'YOUR FAMILY PASS',
      '',
      'One person in your household can walk through the course with you at no cost. Reply with their full name and email and I set them up.',
      '',
    );
  }

  if (tier === 'sprint1997') {
    B.push(
      'WHAT YOU OWN',
      '',
      'The Life Change Sprint: six weeks of weekly coaching and live Q&A with Joel, your health review, and your written plan. Every dollar you paid is credited toward the full Life Change Accelerator if you decide to move up.',
      '',
      ...(ctx.paidInFull
        ? ['Because your Sprint is paid in full, a private one-on-one session with Joel is included. Pick your time here:', '', LINKS.oneOnOne, '']
        : ['Your remaining balance and plan options are here:', '', LINKS.sprintBalance, '']),
    );
  }

  if (tier === 'activated2000' || tier === 'accelerator7500') {
    const isAcc = tier === 'accelerator7500';
    B.push(
      'WHAT YOU OWN',
      '',
      isAcc
        ? 'The Life Change Accelerator: 12 months of weekly coaching and live Q&A with Joel, your written plan built from your assessment, monthly one-on-one check-ups, the Easy-Fit plan, and one full year of access to the materials and replays.'
        : 'Life Change Activated: eight weeks of weekly coaching and live Q&A with Joel, your written plan built from your assessment, and the classroom with BP Reset, Stress Reset and Sugar Reset.',
      '',
      ...(ctx.paidInFull
        ? []
        : [isAcc
          ? 'Your balance options (one payment, or 6, 9 or 12 monthly payments) are here:'
          : 'Your balance options are here:', '', isAcc ? LINKS.payment : LINKS.activatedBalance, '']),
    );
    if (ctx.paidInFull) {
      B.push(
        'YOUR ONE-ON-ONE SESSION',
        '',
        'Sixty minutes on Zoom with Joel, included with your tuition. Pick your time:',
        '',
        LINKS.oneOnOne,
        '',
        'YOUR PAY-IN-FULL BONUS',
        '',
        'Know Your Labs is ready now. It is Joel\'s plain-language guide to fourteen lab tests, so you know what to ask at your next appointment:',
        '',
        LINKS.labHacks,
        '',
      );
    }
  }

  if (tier === 'healcation21000') {
    B.push(
      'WHAT YOU OWN',
      '',
      'The Healcation: three days and two nights in person with Joel, a day-one review, hydrotherapy and massage, plant-based meals cooked together, your written plan, and twelve private monthly calls over the year that follows. Your plus one joins you at the retreat at no extra cost.',
      '',
      'Joel confirms the dates and the place with you directly, and I book your twelve monthly calls with you once the first one is set.',
      '',
    );
  }

  return B;
}

function startBlocks(ctx, T) {
  const tier = ctx.tier;
  if (!['sprint1997', 'activated2000', 'accelerator7500', 'healcation21000'].includes(tier)) return [];
  const B = [
    'TWO THINGS TO DO THIS WEEK',
    '',
    '1. Fill out your assessment. Joel builds your plan from it, so the sooner it is in, the sooner your plan exists:',
    '',
    LINKS.assessment,
    '',
    '2. Join the Wednesday call, 11:00 AM Central, 12:00 PM Eastern:',
    '',
    LINKS.zoom,
    `Meeting ID: ${LINKS.zoomId}`,
    '',
    'You get a reminder with that link before every call, so you do not have to keep this email.',
    '',
  ];
  B.push(
    'YOUR APP',
    '',
    'Everything in this email also lives in your app, under My profile: your links, your downloads, your agreement, your plus one, and a calendar of every meeting Joel schedules. Your login invitation comes from Joel in its own email; if it is not in your inbox within the hour, check spam, then reply here and I resend it.',
    '',
    LINKS.portal,
    '',
  );
  if (tier === 'activated2000' || tier === 'accelerator7500') {
    B.push(
      'YOUR CLASSROOM AND GROUP',
      '',
      'The materials and replays live in the Skool classroom. Click JOIN GROUP and we approve you:',
      '',
      LINKS.skoolAccelerator,
      '',
      LINKS.whatsapp
        ? 'The group WhatsApp, where Joel answers between calls:'
        : 'Joel adds your mobile number to the group WhatsApp, where he answers between calls. If the number on your order is not your WhatsApp number, reply with the right one.',
      ...(LINKS.whatsapp ? ['', LINKS.whatsapp] : []),
      '',
    );
  }
  if (tier === 'accelerator7500' || tier === 'healcation21000') {
    B.push(
      'ONE MORE THING',
      '',
      'Joel\'s Travel Companion, so eating out and traveling do not undo your work:',
      '',
      LINKS.travel,
      '',
    );
  }
  return B;
}

const DOCTOR_LINE = 'Joel asked me to say this plainly: this program is education and lifestyle support alongside your doctor, never instead of them. Your doctor makes every call about your medication.';

// Day 0: everything you own.
export function buildDay0(ctx) {
  const T = TIERS[ctx.tier];
  const withPlusOne = T.plusOneAlways || (T.plusOneOnFull && ctx.paidInFull);
  const paragraphs = [
    INTRO(ctx),
    '',
    ctx.paidInFull && T.agreementTier
      ? `You paid the ${T.price} tuition in full. There is no balance to think about.`
      : `Welcome to ${T.name}.`,
    '',
    ...programBlocks(ctx, T),
    ...(withPlusOne ? plusOneBlock(ctx, T) : []),
    ...(T.agreementTier ? agreementBlock(ctx, T) : []),
    ...startBlocks(ctx, T),
    ...(T.agreementTier ? [DOCTOR_LINE, ''] : []),
    REPLY_CLOSE,
  ];
  const subject = T.agreementTier
    ? (withPlusOne
      ? `Everything your ${T.short} tuition includes, plus your agreement to sign`
      : `Everything your ${T.short} includes, plus your agreement to sign`)
    : `Everything that came with your ${T.short}`;
  return { subject, ...renderClaudette({ first: ctx.first, paragraphs }) };
}

// Scheduled follow-ups that are not about the agreement.
export function buildStep(ctx, stepKey) {
  const T = TIERS[ctx.tier];
  if (stepKey === 'day1-check') {
    return {
      subject: 'Did your kit open?',
      ...renderClaudette({
        first: ctx.first,
        paragraphs: [
          'Quick check from Claudette, Joel Polley\'s assistant. Your BP Reset Kit went out yesterday.',
          '',
          'If the download opened and you have read Day 1, you are set. If anything did not open, or the email never arrived where you expected it, reply here and I send everything again within the day.',
          '',
          'Your library always has every file:',
          '',
          LINKS.library,
          '',
          'One line from Joel: take your baseline blood pressure this week, same arm, seated five minutes, and write it down. That number is your starting line.',
          '',
          REPLY_CLOSE,
        ],
      }),
    };
  }
  if (stepKey === 'day3-check') {
    return {
      subject: 'Your classroom and your Wednesday call',
      ...renderClaudette({
        first: ctx.first,
        paragraphs: [
          'Claudette here, Joel Polley\'s assistant. Three days in, a quick check.',
          '',
          ...(ctx.classroomUrl
            ? ['Your personal classroom link, in case it slipped away:', '', ctx.classroomUrl, '']
            : ['If your personal classroom link has slipped away, reply here and I send it again today.', '']),
          'Your next live call with Joel is Wednesday at 11:00 AM Central, 12:00 PM Eastern:',
          '',
          LINKS.zoom,
          `Meeting ID: ${LINKS.zoomId}`,
          '',
          'If you have not named your Family Pass person yet, reply with their full name and email and I set them up.',
          '',
          REPLY_CLOSE,
        ],
      }),
    };
  }
  throw new Error(`unknown step ${stepKey} for ${ctx.tier}`);
}

// Unsigned-agreement nudges. n = 1, 2, 3.
export function buildAgreementNudge(ctx, n) {
  const T = TIERS[ctx.tier];
  const openers = [
    `Claudette here, Joel Polley's assistant. Your ${T.short} agreement is still waiting for your signature.`,
    `Claudette again, Joel Polley's assistant. I have not seen your signature on your ${T.short} agreement yet, so here is the link once more.`,
    `Claudette here, Joel Polley's assistant. This is my last reminder about your ${T.short} agreement before I hand it to Joel to raise with you on your call.`,
  ];
  const paragraphs = [
    openers[Math.min(n, 3) - 1],
    '',
    'It is the document that protects both of us and puts the Important Health Notice in your hands in writing. Signing takes about one minute and you get a signed copy back by email:',
    '',
    ctx.signUrl,
    '',
    'If you already signed on paper and sent a photo, reply "signed" and I mark it done. If anything in the agreement raised a question, reply with the question and Joel answers it himself.',
    '',
    REPLY_CLOSE,
  ];
  const subjects = [
    'Your coaching agreement is waiting for your signature',
    'One minute: sign your coaching agreement',
    'Last reminder from me about your agreement',
  ];
  return { subject: subjects[Math.min(n, 3) - 1], ...renderClaudette({ first: ctx.first, paragraphs }) };
}

// Signed confirmation (sent by the sign page).
export function buildSignedConfirmation(ctx, { signedName, signedAt, plusOne }) {
  const T = TIERS[ctx.tier];
  const when = new Date(signedAt).toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'long', timeStyle: 'short' });
  const paragraphs = [
    `Claudette here, Joel Polley's assistant. Your ${T.short} agreement is signed and on file. Thank you.`,
    '',
    'YOUR SIGNATURE RECORD',
    '',
    `Signed by: ${signedName}`,
    `Date: ${when} (Central)`,
    ctx.plusOneOf ? `Program: ${T.name}, included as ${ctx.plusOneOf}'s plus one` : `Program: ${T.name}, ${ctx.paidText || T.price}`,
    '',
    'Your copy of the agreement is attached. Keep it with your records.',
    '',
    ...(plusOne && plusOne.name
      ? ['YOUR PLUS ONE', '', `${plusOne.name} is set as your plus one. I send them their own welcome and their own copy of the agreement to sign, so the Important Health Notice applies to them directly.`, '']
      : []),
    REPLY_CLOSE,
  ];
  return { subject: `Signed: your ${T.short} agreement`, ...renderClaudette({ first: ctx.first, paragraphs }) };
}

// ── Agreement PDF ─────────────────────────────────────────────────────────
export async function buildAgreementPdf({ name, email, tier, paidInFull, amountCents, paidText, balanceText }) {
  const T = TIERS[tier];
  if (!T || !T.agreementTier) return null;
  const P = TIER_PRICES[T.agreementTier];
  const usd = (n) => '$' + Number(n).toLocaleString('en-US');
  const paid = paidText || (paidInFull
    ? `${T.price} (paid in full)`
    : (Number.isFinite(amountCents) && amountCents > 0 ? `${usd(amountCents / 100)} (paid today)` : ''));
  const balance = balanceText || (paidInFull
    ? 'None — paid in full'
    : (P && Number.isFinite(amountCents) && amountCents > 0 ? `${usd(P.fee - amountCents / 100)} — as agreed on the signature page` : ''));
  return generateCoachingAgreementPDF({ name, email, paid, balance, tier: T.agreementTier });
}

// ── Enroll ────────────────────────────────────────────────────────────────
// Called once per purchase by the webhooks (and by onboard-enroll.js by hand).
// Idempotent per (email, tier, source): a Stripe retry never sends twice.
export async function enrollBuyer({
  email, first = '', last = '', phone = '', tier, paidInFull = false, amountCents = null,
  source = 'unknown', sourceId = '', paidText, balanceText, dryRun = false,
}) {
  const T = TIERS[tier];
  if (!T) throw new Error(`unknown tier ${tier}`);
  const e = String(email || '').trim().toLowerCase();
  if (!e) throw new Error('email required');

  const nowIso = new Date().toISOString();
  const existing = dryRun ? null : await getRecord(e);
  if (existing && existing.tier === tier && existing.sourceId && existing.sourceId === sourceId) {
    return { ok: true, deduplicated: true };
  }

  const ctx = {
    first: (first || (existing && existing.first) || '').trim(),
    email: e,
    tier,
    paidInFull: !!paidInFull,
    classroomUrl: tier === 'cuff297' ? cuffClassroomLink(e) : null,
    signUrl: T.agreementTier ? signUrl(e, tier) : null,
    agreementAttached: false,
  };

  let pdf = null;
  if (T.agreementTier) {
    try {
      pdf = await buildAgreementPdf({ name: [first, last].filter(Boolean).join(' ').trim(), email: e, tier, paidInFull, amountCents, paidText, balanceText });
      ctx.agreementAttached = !!pdf;
    } catch (err) {
      console.error(`onboarding: agreement PDF failed for ${e} (${tier}); Day 0 goes out without it, send it by hand`, err.message);
    }
  }

  const day0 = T.skipDay0 ? null : buildDay0(ctx);
  if (dryRun) return { ok: true, dryRun: true, day0, agreementAttached: ctx.agreementAttached, signUrl: ctx.signUrl };

  const rec = {
    ...(existing || {}),
    email: e,
    first: ctx.first,
    last: (last || (existing && existing.last) || '').trim(),
    phone: (phone || (existing && existing.phone) || '').trim(),
    tier,
    paidInFull: !!paidInFull,
    amountCents,
    source,
    sourceId,
    enrolledAt: nowIso,
    steps: { ...((existing && existing.steps) || {}) },
    agreementTier: T.agreementTier,
    agreementSentAt: T.agreementTier && pdf ? nowIso : ((existing && existing.agreementSentAt) || null),
    agreementSignedAt: (existing && existing.agreementSignedAt) || null,
    nudges: 0,
    escalatedAt: null,
  };

  let id = null;
  if (day0) {
    id = await sendClaudette({
      to: e,
      subject: day0.subject,
      text: day0.text,
      html: day0.html,
      campaign: `onboard-${tier}-day0`,
      attachments: pdf ? [{ filename: 'BraveWorks-Coaching-Agreement.pdf', content: pdf }] : [],
    });
    rec.steps.day0 = nowIso;
    rec.day0EmailId = id || null;
  }
  await saveRecord(rec);
  if (T.agreementTier) await stampAllIn(e, { agreementSentAt: rec.agreementSentAt, agreementMissingReason: pdf ? null : 'pdf_generation_failed' });
  // 2026-11-11: give coaching buyers the app. The portal creates her account
  // and sends Joel's invite (client-portal api/enroll-hook.js). Non-fatal.
  let portal = null;
  if (PORTAL_TIERS.has(tier)) portal = await enrollInPortal({ email: e, fullName: [rec.first, rec.last].filter(Boolean).join(' ').trim() || rec.first || e });
  return { ok: true, sent: !!day0, emailId: id, agreementAttached: !!pdf, portal };
}

// Portal account. PORTAL_ENROLL_SECRET must match the client-portal project.
export async function enrollInPortal({ email, fullName }) {
  const secret = process.env.PORTAL_ENROLL_SECRET;
  if (!secret) return { skipped: 'no_secret' };
  try {
    const r = await fetch(`${LINKS.portal}/api/enroll-hook`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, fullName, track: 'bp' }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) console.error('onboarding: portal enroll failed', email, r.status, j && j.error);
    return j || { error: `http_${r.status}` };
  } catch (err) {
    console.error('onboarding: portal enroll unreachable', email, err.message);
    return { error: err.message };
  }
}

// ── Sign ──────────────────────────────────────────────────────────────────
export async function markSigned({ email, tier, signedName, plusOne = null, ip = '', ua = '' }) {
  const e = String(email).trim().toLowerCase();
  const T = TIERS[tier];
  const rec = (await getRecord(e)) || { email: e, tier, steps: {}, nudges: 0 };
  const nowIso = new Date().toISOString();
  if (rec.agreementSignedAt) return { ok: true, already: true, rec };
  rec.agreementSignedAt = nowIso;
  rec.signedName = String(signedName || '').trim().slice(0, 120);
  rec.signedIp = String(ip || '').slice(0, 64);
  rec.signedUa = String(ua || '').slice(0, 200);
  if (plusOne && (plusOne.name || plusOne.email)) {
    rec.plusOne = {
      name: String(plusOne.name || '').trim().slice(0, 120),
      email: String(plusOne.email || '').trim().toLowerCase().slice(0, 160),
      phone: String(plusOne.phone || '').trim().slice(0, 40),
      namedAt: nowIso,
    };
  }
  await saveRecord(rec);
  await stampAllIn(e, { agreementSignedAt: nowIso, agreementSignedName: rec.signedName, ...(rec.plusOne ? { plusOne: rec.plusOne } : {}) });

  // Signed copy to the buyer, with the PDF.
  const ctx = { first: rec.first || '', email: e, tier, paidInFull: !!rec.paidInFull, plusOneOf: rec.plusOneOf || '', paidText: rec.paidText || '' };
  let pdf = null;
  try {
    pdf = await buildAgreementPdf({ name: [rec.first, rec.last].filter(Boolean).join(' '), email: e, tier, paidInFull: rec.paidInFull, amountCents: rec.amountCents, paidText: rec.paidText, balanceText: rec.balanceText });
  } catch (err) {
    console.error('onboarding: signed-copy PDF failed', e, err.message);
  }
  const mail = buildSignedConfirmation(ctx, { signedName: rec.signedName, signedAt: nowIso, plusOne: rec.plusOne });
  try {
    await sendClaudette({ to: e, subject: mail.subject, text: mail.text, html: mail.html, campaign: `onboard-${tier}-signed`, attachments: pdf ? [{ filename: 'BraveWorks-Coaching-Agreement-signed.pdf', content: pdf }] : [] });
  } catch (err) {
    console.error('onboarding: signed confirmation send failed', e, err.message);
  }
  // Joel's notice: the signature, the plus one, and the roster to-do.
  try {
    await sendClaudette({
      to: JOEL,
      subject: `[SIGNED] ${rec.first || ''} ${rec.last || ''} signed the ${T ? T.short : tier} agreement${rec.plusOne && rec.plusOne.name ? ` + named plus one ${rec.plusOne.name}` : ''}`.replace(/\s+/g, ' '),
      text: [
        `${rec.first || ''} ${rec.last || ''} <${e}> signed the ${T ? T.short : tier} agreement.`,
        `Signed as: ${rec.signedName}`,
        `When: ${nowIso}`,
        `IP: ${rec.signedIp || '?'}`,
        rec.plusOne && rec.plusOne.name ? `PLUS ONE: ${rec.plusOne.name} <${rec.plusOne.email || 'no email'}> ${rec.plusOne.phone || ''}` : 'Plus one: not named',
        rec.plusOne && rec.plusOne.email ? `TO DO: add ${rec.plusOne.email} to api/_accelerator-roster.js and run the plus-one welcome (onboard-enroll.js, tier ${tier}, source plus-one).` : '',
        `Record: KV onboard:${e}`,
      ].filter(Boolean).join('\n'),
      html: undefined,
      campaign: 'ops-onboard-signed',
    });
  } catch (err) {
    console.error('onboarding: Joel signed notice failed', err.message);
  }
  return { ok: true, rec };
}

// ── Cron ──────────────────────────────────────────────────────────────────
const DAY_MS = 24 * 60 * 60 * 1000;
export function daysSince(iso, now = Date.now()) {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.floor((now - t) / DAY_MS) : 0;
}

// Pure: what the cron should do for one record right now.
export function planActions(rec, now = Date.now()) {
  const T = TIERS[rec.tier];
  if (!T || !rec.enrolledAt) return [];
  const d = daysSince(rec.enrolledAt, now);
  const out = [];
  for (const s of T.schedule) {
    if (d >= s.day && !(rec.steps && rec.steps[s.key])) out.push({ type: 'step', key: s.key });
  }
  if (T.agreementTier && !rec.agreementSignedAt && rec.agreementSentAt) {
    const n = rec.nudges || 0;
    if (n < AGREEMENT_NUDGE_DAYS.length && d >= AGREEMENT_NUDGE_DAYS[n]) out.push({ type: 'nudge', n: n + 1 });
    if (d >= AGREEMENT_ESCALATE_DAY && !rec.escalatedAt) out.push({ type: 'escalate' });
  }
  return out;
}

export async function runOnboardingCron({ dryRun = false, limit = 200, now = Date.now() } = {}) {
  const emails = (await kv.smembers(INDEX_KEY)) || [];
  const report = { scanned: 0, sent: [], skipped: [], errors: [] };
  for (const e of emails.slice(0, limit)) {
    report.scanned += 1;
    let rec;
    try { rec = await getRecord(e); } catch (err) { report.errors.push({ email: e, error: err.message }); continue; }
    if (!rec) { report.skipped.push({ email: e, reason: 'no_record' }); continue; }
    const actions = planActions(rec, now);
    if (!actions.length) continue;
    const ctx = {
      first: rec.first || '', email: e, tier: rec.tier, paidInFull: !!rec.paidInFull,
      classroomUrl: rec.tier === 'cuff297' ? cuffClassroomLink(e) : null,
      signUrl: TIERS[rec.tier].agreementTier ? signUrl(e, rec.tier) : null,
    };
    for (const a of actions) {
      try {
        if (a.type === 'step') {
          const m = buildStep(ctx, a.key);
          if (!dryRun) {
            await sendClaudette({ to: e, subject: m.subject, text: m.text, html: m.html, campaign: `onboard-${rec.tier}-${a.key}` });
            rec.steps = { ...(rec.steps || {}), [a.key]: new Date(now).toISOString() };
          }
          report.sent.push({ email: e, action: a.key, subject: m.subject });
        } else if (a.type === 'nudge') {
          const m = buildAgreementNudge(ctx, a.n);
          if (!dryRun) {
            await sendClaudette({ to: e, subject: m.subject, text: m.text, html: m.html, campaign: `onboard-${rec.tier}-nudge${a.n}` });
            rec.nudges = a.n;
            rec.lastNudgeAt = new Date(now).toISOString();
          }
          report.sent.push({ email: e, action: `nudge${a.n}`, subject: m.subject });
        } else if (a.type === 'escalate') {
          const T = TIERS[rec.tier];
          if (!dryRun) {
            await sendClaudette({
              to: JOEL,
              subject: `[UNSIGNED 14 DAYS] ${rec.first || ''} ${rec.last || ''} — ${T.name} agreement still unsigned`.replace(/\s+/g, ' '),
              text: [
                `${rec.first || ''} ${rec.last || ''} <${e}> enrolled ${rec.enrolledAt.slice(0, 10)} (${T.name}, ${rec.paidInFull ? 'paid in full' : 'on a plan'}).`,
                `Claudette sent the agreement on ${String(rec.agreementSentAt).slice(0, 10)} and ${rec.nudges || 0} reminders. No signature on file.`,
                'Raise it on the next call or reply to her thread yourself. Sign link for her:',
                signUrl(e, rec.tier),
                `If she signed on paper, mark it: POST /api/agreement-sign with the token and mode=manual (see onboard-enroll.js docs).`,
              ].join('\n'),
              campaign: 'ops-onboard-unsigned',
            });
            rec.escalatedAt = new Date(now).toISOString();
          }
          report.sent.push({ email: e, action: 'escalate' });
        }
      } catch (err) {
        report.errors.push({ email: e, action: a.type, error: err.message });
      }
    }
    if (!dryRun) {
      try { await saveRecord(rec); } catch (err) { report.errors.push({ email: e, action: 'save', error: err.message }); }
    }
  }
  return report;
}
