// api/cleanse-optin.js: the bpquiz.com/cleanse squeeze capture.
//
// Joel, 2026-09-25: "a very basic bpquiz.com/cleanse site that gets name email
// and phone and gives the pdf." One job, done honestly:
//   1. validate the email, keep the phone if it looks like one, never block on it
//   2. suppress anyone who already unsubscribed (drip:<email> tombstone is the
//      CAN-SPAM authority across this whole app)
//   3. record the lead in its own namespace so this funnel stays separable
//   4. email the guide LINK once per address, idempotently
//   5. answer with the download url either way, so the page can hand her the
//      PDF on the spot even if the mail rail is having a bad day
//
// The guide is LINKED, not attached: 3.4 MB of PDF in every inbox is how you
// earn spam complaints. Same call the 101 Foods funnel makes.
import { kv } from '@vercel/kv';
import { Resend } from './_resend.js';
import { signUnsubToken } from './unsubscribe.js';
import { looksLikeValidEmail } from './_email-validation.js';
import { p, ctaButton, buildEmail, PALETTE } from './_triangle-email.js';

const SITE_URL = process.env.VITE_SITE_URL || 'https://bpquiz.com';
const GUIDE_URL = `${SITE_URL}/downloads/lemonade-detox-guide.pdf`;
// 2026-11-13 (Joel): every guide email invites her to the Lemonade Detox Club.
const CLUB_URL = 'https://www.skool.com/braveworksrn/about';
const CLUB_IMG = `${SITE_URL}/cleanse/img/lemonade-club-offer.jpg`;
const CLUB_QR = `${SITE_URL}/cleanse/img/lemonade-club-qr.png`;
// 2026-11-24 (Joel: "go as claudette tho"): the guide email comes from Claudette,
// Joel's personal assistant. Sender and reply-to match api/_claudette.js.
const FROM = 'Claudette Michaels <care@bpquiz.com>';
const REPLY_TO = 'braveworksrn@gmail.com';

// Tags every cleanse lead carries on both rails, so this funnel stays
// separable in later segmentation. 'no-quiz' matches the 101 Foods convention:
// this address arrived without taking the Triangle quiz.
const TAGS = ['cleanse', 'lemonade-detox', 'no-quiz'];
const SOURCE = 'cleanse-squeeze';

const K = {
  lead: (email) => `cleanse:lead:${email}`,
  set: 'cleanse:leads',
  sent: (email) => `cleanse:sent:${email}`,
};

function cleanName(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 80);
}
// Digits only, 7-15 after stripping formatting. A bad phone is stored empty and
// NEVER rejects the capture: the email is the thing we actually need.
function cleanPhone(raw) {
  const digits = String(raw || '').replace(/[^\d+]/g, '');
  const count = digits.replace(/\D/g, '').length;
  return count >= 7 && count <= 15 ? digits.slice(0, 20) : '';
}

function guideEmail({ firstName, unsubUrl }) {
  const hello = firstName ? `${firstName}, here` : 'Here';
  const bodyHtml = [
    p(`${hello} is your <strong>Complete Lemonade Detox Guide</strong> from Joel, the full 10 day protocol in one PDF. My name is Claudette Michaels. I am Joel Polley's personal assistant, and Joel asked me to send it to you.`),
    p('Inside you have the exact recipe, what to do each day, how to prepare before day 1, how to come off it '
      + 'safely, and what Joel says to do about the parts nobody warns you about.'),
    ctaButton('Download the guide', GUIDE_URL, { accent: PALETTE.accentClay }),
    p('Save the file somewhere you will find it again. The link stays live, so you can come back to it.'),
    p('Joel asks you to read the guide before you start, especially the section on who should not do this cleanse. If you take '
      + 'blood pressure, blood sugar or other prescribed medication, talk with your prescribing clinician first. '
      + 'Please keep taking what your doctor prescribed. Only your doctor changes your medicine.'),
    p('<strong>You are invited: the Lemonade Detox Club.</strong> Joel does not want you to do your 10 days alone. Do them with Joel, '
      + 'and a group of people doing it right beside you. You get every BraveWorks RN challenge free, group coaching, '
      + 'daily check-ins, step-by-step guidance, the full Master Cleanse ebook, and 6 bonuses. $47 a month, cancel any time.'),
    `<p style="margin:0 0 16px"><a href="${CLUB_URL}"><img src="${CLUB_IMG}" alt="The Lemonade Detox Club, $47 a month" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:8px"></a></p>`,
    ctaButton('Join the Lemonade Detox Club', CLUB_URL, { accent: PALETTE.accentClay }),
    `<p style="margin:0 0 16px;font-size:14px;color:#555">Reading this on a computer? Scan this with your phone camera to join from your phone.<br><img src="${CLUB_QR}" alt="QR code to join the Lemonade Detox Club" width="120" height="120" style="display:block;margin-top:8px;border:0"></p>`,
    p('Claudette Michaels<br>Personal Assistant to Joel Polley, RN<br>BraveWorks RN<br>braveworksrn@gmail.com'),
    // 2026-10-15 (Joel): P.S. invites to the free live masterclass.
    p('P.S. Want to know what to do after your 10 days? Joel teaches a free live masterclass, <strong>The 4 Biggest Mistakes Behind Rising Blood Pressure</strong>, on why your numbers keep rising even when you do what you were told. '
      + '<a href="https://bpquiz.com/masterclass?utm_source=cleanse&utm_medium=email&utm_campaign=guide-ps">Save your free seat here</a>.'),
  ].join('');
  const bodyText = [
    `${hello} is your Complete Lemonade Detox Guide from Joel, the full 10 day protocol in one PDF. My name is Claudette Michaels. I am Joel Polley's personal assistant, and Joel asked me to send it to you.`,
    `Download: ${GUIDE_URL}`,
    'Joel asks you to read the guide before you start, especially the section on who should not do this cleanse. If you take '
    + 'blood pressure, blood sugar or other prescribed medication, talk with your prescribing clinician first. '
    + 'Please keep taking what your doctor prescribed. Only your doctor changes your medicine.',
    'You are invited: the Lemonade Detox Club. Joel does not want you to do your 10 days alone. Do them with Joel, and a group of people doing it right beside you. You get every BraveWorks RN challenge free, group coaching, daily check-ins, step-by-step guidance, the full Master Cleanse ebook, and 6 bonuses. $47 a month, cancel any time.',
    `Join the Lemonade Detox Club: ${CLUB_URL}`,
    'Claudette Michaels\nPersonal Assistant to Joel Polley, RN\nBraveWorks RN\nbraveworksrn@gmail.com',
    'P.S. Want to know what to do after your 10 days? Joel teaches a free live masterclass, The 4 Biggest Mistakes Behind Rising Blood Pressure, on why your numbers keep rising even when you do what you were told. Save your free seat here: https://bpquiz.com/masterclass?utm_source=cleanse&utm_medium=email&utm_campaign=guide-ps',
  ].join('\n\n');
  const built = buildEmail({
    preheader: 'Your Complete Lemonade Detox Guide is inside.',
    bodyHtml,
    bodyText,
    unsubUrl,
  });
  const joels = (t) => t
    .split('my latest videos').join("Joel's latest videos")
    .split('asked for my BP teaching').join("asked for Joel's BP teaching");
  return { html: joels(built.html), text: joels(built.text) };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};

  const rawEmail = body.email;
  if (!looksLikeValidEmail(rawEmail)) {
    return res.status(400).json({ error: 'invalidEmail', message: 'Please check your email address.' });
  }
  const email = String(rawEmail).trim().toLowerCase();
  const firstName = cleanName(body.firstName || body.name).split(' ')[0];
  const phone = cleanPhone(body.phone);

  // Already unsubscribed? Record nothing new and send nothing, but still hand
  // her the file she just asked for. Suppression is about mail, not access.
  let suppressed = false;
  try {
    const drip = await kv.get(`drip:${email}`);
    suppressed = Boolean(drip && (drip.unsubscribed || drip.status === 'unsubscribed'));
  } catch { /* KV down: fall through and try to deliver */ }

  const nowIso = new Date().toISOString();

  try {
    const existing = await kv.get(K.lead(email));
    await kv.set(K.lead(email), {
      email,
      firstName: firstName || existing?.firstName || '',
      phone: phone || existing?.phone || '',
      magnet: 'lemonade-detox',
      source: SOURCE,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    });
    await kv.sadd(K.set, email);
  } catch (err) {
    console.error('cleanse-optin: KV write failed', err.message);
  }

  // ─── The list. Both mail rails, tagged, same as every other lead magnet ───
  // drip:<email> is the legacy subscriber + suppression store; bwbp:drip:<email>
  // is the rail the live crons read. corner/trigger stay null: this lead never
  // took the quiz, and nothing here may pretend she did.
  if (!suppressed) {
    try {
      const dripKey = `drip:${email}`;
      const legacy = await kv.get(dripKey);
      if (legacy) {
        const reEnterLead = !legacy.state || legacy.state === 'newsletter';
        await kv.set(dripKey, {
          ...legacy,
          firstName: firstName || legacy.firstName || '',
          phone: phone || legacy.phone || '',
          firstSeen: legacy.firstSeen || legacy.enrolledAt || nowIso,
          tags: Array.from(new Set([...(legacy.tags || []), ...TAGS])),
          lastCaptureAt: nowIso,
          ...(reEnterLead ? { state: 'lead', stateEnteredAt: legacy.stateEnteredAt || nowIso } : {}),
        });
      } else {
        await kv.set(dripKey, {
          email,
          firstName,
          phone,
          cohort: 'cleanse',
          enrolledAt: nowIso,
          firstSeen: nowIso,
          lastSentDay: 0,
          optedIn: true, // asking for the guide IS the opt-in
          source: SOURCE,
          answers: {},
          tags: TAGS,
          state: 'lead',
          stateEnteredAt: nowIso,
        });
      }
      try {
        const dayKey = nowIso.slice(0, 10);
        await kv.sadd(`lead-log:${dayKey}`, email);
        await kv.expire(`lead-log:${dayKey}`, 90 * 86400);
      } catch { /* non-fatal counter */ }
    } catch (err) {
      console.error('cleanse-optin: drip enroll failed', err.message);
    }

    try {
      const triKey = `bwbp:drip:${email}`;
      const tri = await kv.get(triKey);
      if (tri) {
        // A rail tombstoned on its own still means do not mail.
        if (tri.unsubscribed) {
          suppressed = true;
        } else {
          await kv.set(triKey, {
            ...tri,
            firstName: tri.firstName || firstName,
            phone: tri.phone || phone,
            tags: Array.from(new Set([...(tri.tags || []), ...TAGS])),
            lastCaptureAt: nowIso,
          });
        }
      } else {
        await kv.set(triKey, {
          email,
          firstName,
          phone,
          corner: null,
          trigger: null,
          triggerName: null,
          readiness: null,
          scores: null,
          state: 'lead',
          stateEnteredAt: nowIso,
          enrolledAt: nowIso,
          source: SOURCE,
          tags: TAGS,
        });
      }
    } catch (err) {
      console.warn('cleanse-optin: triangle enroll failed (non-fatal)', err.message);
    }
  }

  let emailed = false;
  if (!suppressed && process.env.RESEND_API_KEY) {
    let claimed = false;
    try {
      // One guide email per address, ever. A double submit re-saves the lead
      // (harmless) and never re-sends.
      claimed = Boolean(await kv.set(K.sent(email), new Date().toISOString(), { nx: true }));
    } catch { claimed = true; }
    if (claimed) {
      try {
        const unsubUrl = `${SITE_URL}/api/unsubscribe?token=${signUnsubToken({ email })}`;
        const { html, text } = guideEmail({ firstName, unsubUrl });
        const resend = new Resend(process.env.RESEND_API_KEY);
        await resend.emails.send({
          from: FROM,
          reply_to: REPLY_TO,
          to: email,
          subject: 'Your Complete Lemonade Detox Guide from Joel',
          html,
          text,
        });
        emailed = true;
      } catch (err) {
        console.error('cleanse-optin: send failed', err.message);
        // Release the guard so an honest retry can still deliver.
        try { await kv.del(K.sent(email)); } catch { /* noop */ }
      }
    }
  }

  return res.status(200).json({ ok: true, url: GUIDE_URL, emailed, suppressed });
}
