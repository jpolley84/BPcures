// api/masterclass-register.js — "Life Beyond the Numbers" weekly masterclass registration.
//
// 2026-07-26 (foods101-v1): this file is now a THIN HTTP WRAPPER. All of the
// registration behavior moved VERBATIM into api/_masterclass-enroll.js so the
// 101 Foods squeeze can auto-register a lead without duplicating the KV shapes
// or the confirmation email. The public POST contract below did NOT change —
// public/masterclass/index.html still posts here and redirects to
// /masterclass/registered/ on data.ok.
//
// Contract (UNCHANGED):
//   POST { name?, email, phone?, source?, utm? }
//   200  { ok: true, already: boolean }
//   400  { ok: false, error }   bad body / bad email
//   405  { ok: false, error }   non-POST
//   500  { ok: false, error }   storage not configured / write failed
//
// Behavior (see _masterclass-enroll.js for the implementation):
//   - Validate email (shared validator — also blocks CRLF header injection).
//   - Idempotent: re-submitting an email returns ok+already and does NOT
//     re-send the confirmation.
//   - Stores record at masterclass:reg:<email>, adds email to the
//     masterclass:members set (for /send-campaign segmentation: reminders,
//     replays, the cohort pitch follow-up), INCRs masterclass:count.
//   - Mirrors into a Resend audience if RESEND_MASTERCLASS_AUDIENCE_ID is
//     set (non-fatal; KV is the source of truth).
//   - Sends ONE transactional confirmation via Resend. Send failure is
//     non-fatal — the registration is already stored.
//   - Does NOT enroll into drip:* nurture machines. Class reminders and the
//     post-class arc go out via /send-campaign (dry-run + Joel approval)
//     against masterclass:members.

import { looksLikeValidEmail } from './_email-validation.js';
import { registerMasterclass } from './_masterclass-enroll.js';
import { kv } from '@vercel/kv';

// 2026-10-21: the consent line in the confirmation footer must describe what
// the person actually did. Keyed on the source label this server recognizes;
// a body-supplied provenance is never read (see _masterclass-enroll.js). Any
// other source keeps the default wording for the /masterclass form.
const PROVENANCE_BY_SOURCE = {
  'kit-oto': 'you saved a free seat right after your BP kit order at bpquiz.com',
  'masterclass-4-hidden-mistakes': 'you saved a free seat for the 4 Hidden Health Mistakes masterclass',
  'masterclass-birthday-glow': "you saved a free seat for Bring Sexy Back, Annie's Birthday Glow Masterclass",
};

// 2026-11-08: a dated class. Its seats are counted per class, so someone who
// registered for an earlier Monday still gets a Zoom email for this one
// instead of a silent "already". Keyed on the source this server recognizes.
const EVENT_BY_SOURCE = {
  'masterclass-4-hidden-mistakes': '2026-11-09',
  // 2026-11-11 (Joel): next class is Bring Sexy Back, Annie's Birthday Glow
  // Masterclass, Monday 2026-11-16 at 6 PM Central / 7 PM Eastern, ZOOM_MAIN.
  'masterclass-birthday-glow': '2026-11-16',
};

// 2026-11-08 (Joel): "every thank you page should have a join the masterclass
// next one button, one click signup." The button (src/components/
// MasterclassNextButton.jsx) posts source 'next-masterclass-oneclick' and this
// server decides what "next" means. Keep in step with src/lib/nextMasterclass.js.
// Before endsAt: a seat in that class, with its Zoom email. After: the
// waitlist, which sends nothing until Joel announces the next date.
const NEXT_MASTERCLASS = { eventKey: '2026-11-16', endsAt: Date.parse('2026-11-17T01:30:00Z') };
const NEXT_SOURCES = new Set(['next-masterclass-oneclick']);
// 2026-11-13 (Joel): thank-you pages other than /cleanse show NO date, so their
// box always saves to the waitlist and never seats anyone in a dated class.
const WAITLIST_SOURCE = 'next-masterclass-waitlist';
PROVENANCE_BY_SOURCE[WAITLIST_SOURCE] = 'you asked to hear about the next free masterclass';
PROVENANCE_BY_SOURCE['next-masterclass-oneclick'] = "you saved a free seat for Bring Sexy Back, Annie's Birthday Glow Masterclass";

// The v10 page is served on three hosts and posts here from each.
const ALLOWED_ORIGINS = new Set([
  'https://bpquiz.com',
  'https://www.bpquiz.com',
  'https://changemylifechallenge.com',
  'https://www.changemylifechallenge.com',
  'https://restoreherhormones.com',
  'https://www.restoreherhormones.com',
]);

function cors(req, res) {
  const origin = req.headers?.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) return req.body;
  if (req.body && typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf-8');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  try {
    return await handleRegister(req, res);
  } catch (err) {
    console.error('masterclass-register unhandled error:', err?.stack || err?.message || err);
    if (!res.headersSent) {
      if (err?.code === 'KV_NOT_CONFIGURED') {
        return res.status(500).json({ ok: false, error: 'Storage not configured' });
      }
      return res.status(500).json({ ok: false, error: 'Server error. Try again in a minute.' });
    }
  }
}

async function handleRegister(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ ok: false, error: 'Invalid request body, expected JSON' });
  }
  if (!looksLikeValidEmail(body.email)) {
    return res.status(400).json({ ok: false, error: 'That email doesn’t look right. Check it and try again.' });
  }

  const source = String(body.source || '');
  let eventKey = EVENT_BY_SOURCE[source];
  if (NEXT_SOURCES.has(source) || source === WAITLIST_SOURCE) {
    if (source !== WAITLIST_SOURCE && Date.now() < NEXT_MASTERCLASS.endsAt) {
      eventKey = NEXT_MASTERCLASS.eventKey;
    } else {
      // Class is over and no new date is set: save her to the waitlist.
      const email = String(body.email).trim().toLowerCase();
      const recordKey = `waitlist:masterclass:rec:${email}`;
      const existing = await kv.get(recordKey);
      if (!existing) {
        await kv.set(recordKey, { email, name: String(body.name || '').slice(0, 80), joinedAt: new Date().toISOString(), source: `${source}:${String(body.site || '').slice(0, 40)}` });
        await kv.sadd('waitlist:masterclass', email);
      }
      return res.status(200).json({ ok: true, waitlisted: true, already: Boolean(existing) });
    }
  }

  const { already } = await registerMasterclass({
    email: body.email,
    name: body.name,
    phone: body.phone,
    source: body.source,
    utm: body.utm,
    provenance: PROVENANCE_BY_SOURCE[String(body.source || '')],
    eventKey,
    marketingConsent: body.marketing_consent === true,
    site: body.site,
    sendConfirmation: true,
  });

  return res.status(200).json({ ok: true, already });
}
