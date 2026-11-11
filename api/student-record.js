// api/student-record.js — one merged money-and-status record per student.
//
// The client portal (a separate Vercel project) calls this server-to-server
// to render a student's page. It is read-only: it joins the onboarding record
// (onboard:<email>), the coaching record (bwbp:allin:<email>), the Stripe
// charges for that email, and the Cuff classroom visit counters, and returns
// them in one JSON body. It never writes KV and never sends anything.
//
//   GET /api/student-record?email=<addr>   one student, with Stripe
//   GET /api/student-record?all=1          summary list, no Stripe calls
//
// Auth: Authorization: Bearer ${CRON_SECRET} (or CRON_AUTH_TOKEN), via the
// shared isAuthorizedCron helper.
//
// Stripe net-paid rule (same as scripts/accelerator-balances.mjs): charges
// matched on billing_details.email OR receipt_email, succeeded only,
// net = amount - amount_refunded. A Stripe failure never 500s the record;
// it comes back as stripe: { error } so the portal still renders.

import { kv } from '@vercel/kv';
import Stripe from 'stripe';
import { isAuthorizedCron } from './_cron-auth.js';
import {
  getRecord,
  INDEX_KEY,
  TIERS,
  LINKS,
  signUrl,
  cuffClassroomLink,
} from './_buyer-onboarding.js';

let _stripe = null;
function getStripe() {
  if (!_stripe) {
    if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set');
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return _stripe;
}

const norm = (e) => String(e || '').trim().toLowerCase();

async function kvJson(key) {
  let r = await kv.get(key);
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch { r = null; } }
  return r && typeof r === 'object' ? r : null;
}

function tierInfo(key) {
  const T = key ? TIERS[key] : null;
  if (!T) return null;
  return { key, name: T.name, price: T.price, agreementTier: T.agreementTier || null };
}

function plusOneName(rec) {
  const p = rec?.plusOne;
  if (!p) return null;
  if (typeof p === 'string') return p;
  return p.name || [p.first, p.last].filter(Boolean).join(' ') || null;
}

function buildLinks(email, rec) {
  const T = rec?.tier ? TIERS[rec.tier] : null;
  const isCuff = rec?.tier === 'cuff297';
  const needsSign = !!(T && T.agreementTier && !rec.agreementSignedAt);
  return {
    zoom: LINKS.zoom || null,
    zoomId: LINKS.zoomId || null,
    oneOnOne: LINKS.oneOnOne || null,
    skool: LINKS.skoolAccelerator || null,
    whatsapp: LINKS.whatsapp || null,
    assessment: LINKS.assessment || null,
    labHacks: LINKS.labHacks || null,
    travel: LINKS.travel || null,
    ...(isCuff ? { classroom: cuffClassroomLink(email) } : {}),
    ...(needsSign ? { signUrl: signUrl(email, rec.tier) } : {}),
  };
}

function buildAgreement(email, rec) {
  const T = rec?.tier ? TIERS[rec.tier] : null;
  const needsSign = !!(T && T.agreementTier && !rec.agreementSignedAt);
  return {
    sentAt: rec?.agreementSentAt || null,
    signedAt: rec?.agreementSignedAt || null,
    signedName: rec?.signedName || null,
    nudges: rec?.nudges ?? 0,
    signUrl: needsSign ? signUrl(email, rec.tier) : null,
  };
}

async function stripeCharges(email) {
  try {
    const stripe = getStripe();
    const q = `status:'succeeded' AND (billing_details.email:'${email}' OR receipt_email:'${email}')`;
    const res = await stripe.charges.search({ query: q, limit: 100 });
    const seen = new Set();
    const charges = [];
    for (const c of res.data || []) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      if (c.status !== 'succeeded') continue;
      charges.push({
        id: c.id,
        created: new Date(c.created * 1000).toISOString(),
        amountCents: c.amount || 0,
        refundedCents: c.amount_refunded || 0,
        description: c.description || c.calculated_statement_descriptor || null,
        status: c.status,
      });
    }
    charges.sort((a, b) => a.created.localeCompare(b.created));
    const netPaidCents = charges.reduce((s, c) => s + c.amountCents - c.refundedCents, 0);
    return { netPaidCents, charges };
  } catch (err) {
    return { error: err?.message || String(err), netPaidCents: null, charges: [] };
  }
}

async function cuffVisits(email) {
  try {
    const [firstSeen, lastSeen, visits] = await Promise.all([
      kv.hget('cuff:firstseen', email),
      kv.hget('cuff:lastseen', email),
      kv.hget('cuff:visits', email),
    ]);
    if (firstSeen == null && lastSeen == null && visits == null) return null;
    return {
      firstSeen: firstSeen ?? null,
      lastSeen: lastSeen ?? null,
      visits: visits == null ? 0 : Number(visits) || 0,
    };
  } catch {
    return null;
  }
}

async function oneStudent(email) {
  const [onboard, allin, stripe, cuff] = await Promise.all([
    getRecord(email),
    kvJson(`bwbp:allin:${email}`),
    stripeCharges(email),
    cuffVisits(email),
  ]);
  const rec = onboard || {};
  return {
    ok: true,
    email,
    onboard,
    allin,
    tier: tierInfo(rec.tier),
    links: buildLinks(email, onboard),
    agreement: buildAgreement(email, onboard),
    plusOne: rec.plusOne || null,
    stripe,
    cuff,
  };
}

async function allStudents() {
  const members = (await kv.smembers(INDEX_KEY)) || [];
  const emails = [...new Set(members.map(norm).filter(Boolean))].sort();
  const students = await Promise.all(emails.map(async (email) => {
    const rec = (await getRecord(email)) || {};
    return {
      email,
      tier: tierInfo(rec.tier),
      paidInFull: !!rec.paidInFull,
      enrolledAt: rec.enrolledAt || null,
      agreementSignedAt: rec.agreementSignedAt || null,
      agreementSentAt: rec.agreementSentAt || null,
      nudges: rec.nudges ?? 0,
      plusOneName: plusOneName(rec),
    };
  }));
  return { ok: true, students };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' });
  if (!isAuthorizedCron(req)) return res.status(401).json({ ok: false, error: 'unauthorized' });

  const q = req.query || {};
  try {
    if (q.all === '1' || q.all === 'true') {
      return res.status(200).json(await allStudents());
    }
    const email = norm(q.email);
    if (!email || !email.includes('@')) {
      return res.status(400).json({ ok: false, error: 'email or all=1 required' });
    }
    return res.status(200).json(await oneStudent(email));
  } catch (err) {
    console.error('student-record failed', err);
    return res.status(500).json({ ok: false, error: err?.message || 'failed' });
  }
}
