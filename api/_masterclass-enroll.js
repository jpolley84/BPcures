// api/_masterclass-enroll.js: shared "Life Beyond the Numbers" masterclass registration core.
//
// 2026-07-26 (foods101-v1): extracted VERBATIM from api/masterclass-register.js
// so more than one funnel can put someone in Monday night's class without
// duplicating the KV shapes, the Resend audience mirror, or the confirmation
// email. api/masterclass-register.js is now a thin HTTP wrapper over this
// module and its public POST contract is unchanged
// (public/masterclass/index.html still posts to it and redirects on data.ok).
//
// Callers today:
//   - api/masterclass-register.js   (the /masterclass page form)
//   - api/_foods101-capture.js      (auto-registration at the 101 Foods opt-in)
//
// KV shapes (unchanged):
//   masterclass:count           -> integer counter (INCR)
//   masterclass:members         -> set of normalized emails
//   masterclass:reg:<email>     -> { email, name, phone, joinedAt, source, utm? }
//
// Behavior contract:
//   - Idempotent per email. A second call returns { already: true } and does
//     NOT re-send the confirmation, re-INCR the counter, or reset the record.
//   - The per-email record is the durable truth. The set / counter / Resend
//     mirror / confirmation send are all non-fatal conveniences.
//   - Throws only when storage is unusable (KV not configured, or the record
//     write itself failed). Callers decide whether that is fatal to them.

import { kv } from '@vercel/kv';
// 2026-10-15 (Joel): "monday isnt a masterclass its the challenge. this weeks
// masterclass is sunday night." Oct 18 is World Menopause Day, so this week
// the class is SUNDAY Oct 18, and Monday Oct 19 is the Change My Life
// Challenge, not a class. Clock times are unchanged (6pm CT / 7pm ET), so
// only the day word moves. SELF-EXPIRING: after the class starts these fall
// back to the standing Monday wording with no further edit.
const WMD_SUNDAY_MS = Date.parse('2026-10-18T23:00:00Z'); // 6pm CT Sun Oct 18
const isWmdWeek = () => Date.now() < WMD_SUNDAY_MS;
const classDay = () => (isWmdWeek() ? 'Sunday, October 18' : 'Monday');
const classDayShort = () => (isWmdWeek() ? 'Sunday' : 'Monday');

import { Resend } from './_resend.js';
import { MASTERCLASS } from './_masterclass-schedule.js';

// 2026-11-24 (Joel: "go as claudette tho"): seat-saved emails come from Claudette.
import { CLAUDETTE_FROM, CLAUDETTE_REPLY_TO } from './_claudette.js';
const FROM_ADDRESS = CLAUDETTE_FROM;
const REPLY_TO = CLAUDETTE_REPLY_TO;
const CLAUDETTE_SIG = '<p style="margin-top:2rem;">Claudette Michaels<br/>Personal Assistant to Joel Polley, RN<br/>braveworksrn@gmail.com</p>';

// Weekly Zoom (Mondays 7pm ET / 6pm CT, moved 2026-08-03), provided by Joel 2026-07-20.
// 2026-08-09: room 81893444167 was a personal room carrying an individual's
// full name, which showed on every recording. Retired. Canon: scripts/_zoom-rooms.mjs.
export const ZOOM_JOIN_URL = 'https://us06web.zoom.us/j/82851715003?pwd=lIUouxtODo0AbyAf9MV7fFYtr1XKwL.1';
export const ZOOM_MEETING_ID = '828 5171 5003';
export const ZOOM_PASSCODE = '027302';
// 2026-09-14: Zoom's generated .ics link started returning a "meeting doesn't
// exist" page. Calendar links now come from our own api/masterclass-calendar.js,
// which carries the same Zoom room, ID and passcode as this email.
const CALENDAR_ICS_URL = 'https://bpquiz.com/api/masterclass-calendar';
const CALENDAR_GOOGLE_URL = 'https://bpquiz.com/api/masterclass-calendar?google=1';

export function clean(s, max = 80) {
  return typeof s === 'string' ? s.trim().slice(0, max) : '';
}

export function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function cleanUtm(utm) {
  if (!utm || typeof utm !== 'object' || Array.isArray(utm)) return undefined;
  const out = {};
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) {
    if (typeof utm[k] === 'string' && utm[k]) out[k] = utm[k].trim().slice(0, 60);
  }
  return Object.keys(out).length ? out : undefined;
}

// The consent basis printed in the footer. This is the ONLY true line for
// someone who filled in the form on public/masterclass/index.html. Every other
// funnel must pass its own `provenance`, or the email states a consent basis
// that never happened (foods101 leads never visited /masterclass).
const DEFAULT_PROVENANCE = 'you saved a seat at bpquiz.com/masterclass';

// `provenance` is caller-supplied, never body-supplied: masterclass-register.js
// passes an explicit field list, so an unauthenticated POST cannot steer this
// wording. It is cleaned and escaped anyway, because it lands in Joel-branded
// HTML.
function confirmationEmail({ firstName, provenance }) {
  const name = firstName ? escapeHtml(firstName) : 'friend';
  const why = escapeHtml(clean(provenance, 160) || DEFAULT_PROVENANCE);
  const postal = process.env.BUSINESS_POSTAL_ADDRESS
    ? `<p style="color:#9A9A9A;font-size:0.78rem;margin-top:0.4rem;">Joel Polley, RN &middot; ${escapeHtml(process.env.BUSINESS_POSTAL_ADDRESS)}</p>`
    : '';
  return `<!doctype html>
<html><body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:560px;margin:0 auto;padding:1.5rem;color:#1E2B2A;line-height:1.6;background:#FAF6EF;">
<p style="font-size:0.8rem;letter-spacing:0.14em;text-transform:uppercase;color:#B93C20;font-weight:700;margin:0 0 1rem;">The 4 Biggest Mistakes Behind Rising Blood Pressure &middot; Free Live Masterclass</p>
<h2 style="margin:0 0 1rem;font-weight:600;">Your seat is saved, ${name}.</h2>
<p>My name is Claudette Michaels. I am Joel Polley's personal assistant. Joel asked me to tell you that your seat is saved.</p>
<p>Joel's free live masterclass, <strong>The 4 Biggest Mistakes Behind Rising Blood Pressure</strong>, runs live ${isWmdWeek() ? 'this <strong>Sunday, October 18</strong>' : 'every Monday night'} at <strong>7:00 pm Eastern</strong> (6:00 pm Central &middot; 4:00 pm Pacific).</p>
<div style="background:#F4E6DE;border-radius:12px;padding:1rem 1.2rem;margin:1.2rem 0;">
  <p style="margin:0 0 0.6rem;"><strong>Your join link (save this email):</strong></p>
  <p style="margin:0 0 0.6rem;"><a href="${ZOOM_JOIN_URL}" style="display:inline-block;background:#DB4E2E;color:#ffffff;text-decoration:none;font-weight:700;padding:0.7rem 1.4rem;border-radius:999px;">Join the Masterclass on Zoom &rarr;</a></p>
  <p style="margin:0;color:#4A5A58;font-size:0.9rem;">Meeting ID: <strong>${ZOOM_MEETING_ID}</strong> &middot; Passcode: <strong>${ZOOM_PASSCODE}</strong><br/>
  <a href="${CALENDAR_ICS_URL}" style="color:#B93C20;">Add it to your calendar</a> (or <a href="${CALENDAR_GOOGLE_URL}" style="color:#B93C20;">Google Calendar</a>) so ${classDayShort()} night finds you ready.</p>
</div>
<p><strong>What Joel will cover:</strong> the 4 mistakes that keep blood pressure climbing even when you do what you were told. The habit almost nobody connects to their readings, the "healthy" trap working against you, and the one everyone blames for the wrong reason.</p>
<p>Joel helps your doctor get you off blood pressure medications safely and permanently. Please keep taking what your doctor prescribed. Only your doctor changes your medicine.</p>
<p><strong>Do one thing before ${classDayShort()}:</strong> if you haven't taken the free BP quiz yet, it takes 2 minutes and tells you which trigger is loudest for you. <a href="https://bpquiz.com/quiz" style="color:#B93C20;">Take it here</a>.</p>
<p>Questions? Just reply to this email. I will help, or pass your question to Joel.</p>
<p style="margin-top:1.4rem;padding:0.9rem 1rem;background:#FFFFFF;border:1px solid #E4DACE;border-radius:10px;"><strong>P.S.</strong> If you want a head start before ${classDayShort()}, Steady is the tea Joel drinks every day: hibiscus, hawthorn and ten more whole botanicals, caffeine free, 60 cups a pouch, 30-day guarantee. <a href="https://hormoneteas.com/products/steady?utm_source=bpquiz&amp;utm_medium=email&amp;utm_campaign=masterclass-seat-saved" style="color:#B93C20;font-weight:700;">Get Steady here</a>. It joins your doctor's plan, it never replaces it.</p>
${CLAUDETTE_SIG}
<hr style="margin:1.6rem 0 0.8rem;border:none;border-top:1px solid #E4DACE;">
<p style="color:#9A9A9A;font-size:0.78rem;margin:0;">You're getting this because ${why}. Results vary. Educational content only, not medical advice. Never start, stop, or adjust medication without your doctor. Don't want class emails? Reply "remove" and I will take you off.</p>
${postal}
</body></html>`;
}

/**
 * The seat-saved email for the dated "4 Hidden Health Mistakes" class.
 * Joel approved this text verbatim 2026-11-08, for Monday, November 9, 2026.
 * 2026-11-16: the day now comes from api/_masterclass-schedule.js (Monday,
 * November 23). The subject and the first sentence carry it; every other word
 * is as approved. Same Zoom room, calendar links, and consent footer as the
 * weekly email.
 */
export function hiddenMistakesSubject(cls = MASTERCLASS) {
  return `Your seat is saved: The 4 Biggest Mistakes Behind Rising Blood Pressure (${cls.dayShort}, 7 PM ET)`;
}

function hiddenMistakesEmail({ firstName, provenance, cls = MASTERCLASS }) {
  const name = firstName ? escapeHtml(firstName) : 'friend';
  const why = escapeHtml(clean(provenance, 160) || DEFAULT_PROVENANCE);
  const postal = process.env.BUSINESS_POSTAL_ADDRESS
    ? `<p style="color:#9A9A9A;font-size:0.78rem;margin-top:0.4rem;">Joel Polley, RN &middot; ${escapeHtml(process.env.BUSINESS_POSTAL_ADDRESS)}</p>`
    : '';
  return `<!doctype html>
<html><body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:560px;margin:0 auto;padding:1.5rem;color:#102b47;line-height:1.6;background:#FFFFFF;">
<p style="font-size:0.8rem;letter-spacing:0.14em;text-transform:uppercase;color:#a4772d;font-weight:700;margin:0 0 1rem;">The 4 Biggest Mistakes Behind Rising Blood Pressure &middot; Free Live Masterclass</p>
<h2 style="margin:0 0 1rem;font-weight:600;">Your seat is saved, ${name}.</h2>
<p>My name is Claudette Michaels. I am Joel Polley's personal assistant. Joel asked me to tell you that your seat is saved.</p>
<p>Joel's free live masterclass, The 4 Biggest Mistakes Behind Rising Blood Pressure, is live this <strong>${escapeHtml(cls.dayLong)}, at 7:00 PM Eastern</strong> (6:00 PM Central &middot; 5:00 PM Mountain &middot; 4:00 PM Pacific). It runs 90 minutes. It is live only. There is no replay.</p>
<div style="background:#edf5fa;border-top:3px solid #d7b579;padding:1rem 1.2rem;margin:1.2rem 0;">
  <p style="margin:0 0 0.6rem;"><strong>Your join link (save this email):</strong></p>
  <p style="margin:0 0 0.6rem;"><a href="${ZOOM_JOIN_URL}" style="display:inline-block;background:#102b47;color:#ffffff;text-decoration:none;font-weight:700;padding:0.7rem 1.4rem;border-radius:2px;">Join the Masterclass on Zoom &rarr;</a></p>
  <p style="margin:0;color:#334e65;font-size:0.9rem;">Meeting ID: <strong>${ZOOM_MEETING_ID}</strong> &middot; Passcode: <strong>${ZOOM_PASSCODE}</strong><br/>
  <a href="${CALENDAR_ICS_URL}?event=dated" style="color:#a4772d;">Add it to your calendar</a> (or <a href="${CALENDAR_GOOGLE_URL}&event=dated" style="color:#a4772d;">Google Calendar</a>) so ${escapeHtml(cls.dayLong.split(',')[0])} night finds you ready.</p>
</div>
<p><strong>What Joel will cover:</strong> the four mistakes keeping your blood pressure climbing, even when you do what you were told, and how to:</p>
<ul style="padding-left:1.2rem;margin:0 0 1rem;">
  <li>spot where your numbers may be getting pushed up</li>
  <li>connect the dots between your readings, your stress, your sleep, and your daily habits</li>
  <li>see why more effort hasn't been enough</li>
  <li>stop the cycles that keep you starting over</li>
</ul>
<p>Joel helps your doctor get you off blood pressure medications safely and permanently. Please keep taking what your doctor prescribed. Only your doctor changes your medicine.</p>
<p><strong>Do one thing before ${escapeHtml(cls.dayLong.split(',')[0])}:</strong> take the free 2-minute BP quiz. It shows which trigger is loudest for you. <a href="https://bpquiz.com/quiz" style="color:#a4772d;">Take it here</a>.</p>
<p>Questions? Just reply to this email. I will help, or pass your question to Joel.</p>
<p style="margin-top:1.4rem;padding:0.9rem 1rem;background:#FFFFFF;border:1px solid #d9e5ed;"><strong>P.S.</strong> If you want a head start before ${escapeHtml(cls.dayLong.split(',')[0])}, Steady is the tea Joel drinks every day: hibiscus, hawthorn, and ten more whole botanicals, caffeine free, 60 cups a pouch, 30-day guarantee. <a href="https://hormoneteas.com/products/steady?utm_source=bpquiz&amp;utm_medium=email&amp;utm_campaign=masterclass-hidden-mistakes" style="color:#a4772d;font-weight:700;">Get Steady here</a>. It joins your doctor's plan, it never replaces it.</p>
${CLAUDETTE_SIG}
<hr style="margin:1.6rem 0 0.8rem;border:none;border-top:1px solid #d9e5ed;">
<p style="color:#9A9A9A;font-size:0.78rem;margin:0;">You're getting this because ${why}. Results vary. Educational content only, not medical advice. Never start, stop, or adjust medication without your doctor. Don't want class emails? Reply "remove" and I will take you off.</p>
${postal}
</body></html>`;
}

/**
 * The seat-saved email one registration gets, as { subject, html }. Exported
 * so a test can read exactly what a registrant receives without sending.
 * A seat in the dated class (api/_masterclass-schedule.js) gets the 4 Hidden
 * Health Mistakes email; every other registration gets the standing one.
 */
export function seatSavedEmail({ eventKey, firstName, provenance } = {}) {
  if (eventKey && eventKey === MASTERCLASS.eventKey) {
    return { subject: hiddenMistakesSubject(), html: hiddenMistakesEmail({ firstName, provenance }) };
  }
  return {
    subject: `Your seat is saved for The 4 Biggest Mistakes Behind Rising Blood Pressure (${classDayShort()} night)`,
    html: confirmationEmail({ firstName, provenance }),
  };
}

/**
 * Enroll into the lead-nurture drip (bwbp:drip:*), the same machine the
 * quiz EmailGate feeds via capture-lead.js. Rules mirrored from there:
 * enrich-only if a record exists (never reset state/timer, never demote a
 * buyer back to 'lead'); new emails start at Day 0 of the lead sequence.
 * Non-fatal: logs and returns on any KV error.
 * 2026-09-16: extracted so api/birthday-register.js shares it.
 */
export async function enrollLeadDrip({ email, firstName = '', source, tag }) {
  try {
    const dripKey = `bwbp:drip:${email}`;
    const drip = await kv.get(dripKey);
    if (drip) {
      await kv.set(dripKey, {
        ...drip,
        firstName: drip.firstName || firstName,
        tags: Array.from(new Set([...(drip.tags || []), tag])),
        lastCaptureAt: new Date().toISOString(),
      });
    } else {
      const now = new Date().toISOString();
      await kv.set(dripKey, {
        email,
        firstName,
        corner: null,
        readiness: null,
        scores: null,
        state: 'lead',
        stateEnteredAt: now,
        enrolledAt: now,
        // 2026-07-26: was hardcoded 'masterclass-page'; now carries the caller's
        // source so funnels stay separable in analytics.
        source,
        tags: [tag],
      });
    }
  } catch (err) {
    console.warn('masterclass-enroll: drip enroll failed (non-fatal)', err.message);
  }
}

/**
 * Register an address for the weekly masterclass.
 *
 * @param {object}  opts
 * @param {string}  opts.email             already-validated address (callers use looksLikeValidEmail)
 * @param {string} [opts.name]             full name; the first token is used in copy
 * @param {string} [opts.phone]
 * @param {string} [opts.source]           attribution label stored on the record
 * @param {object} [opts.utm]              { utm_source, utm_medium, utm_campaign }
 * @param {string} [opts.provenance]       the true consent basis for THIS caller,
 *                                         printed in the confirmation footer as
 *                                         "You're getting this because <provenance>."
 *                                         Defaults to the /masterclass form basis.
 *                                         Pass it whenever the registrant did not
 *                                         fill in the form on /masterclass.
 * @param {boolean}[opts.sendConfirmation] default true; set false to register silently
 * @returns {Promise<{ already: boolean }>}
 * @throws  {Error} when KV is not configured or the record write fails
 */
export async function registerMasterclass({
  email,
  name,
  phone,
  source,
  utm,
  provenance,
  eventKey,
  marketingConsent,
  site,
  sendConfirmation = true,
} = {}) {
  if (!process.env.KV_REST_API_URL) {
    const err = new Error('Storage not configured');
    err.code = 'KV_NOT_CONFIGURED';
    throw err;
  }

  const normEmail = String(email).trim().toLowerCase();
  const normName = clean(name);
  const firstName = normName.split(/\s+/)[0] || '';
  const normPhone = clean(phone, 30);
  const normSource = clean(source, 40) || 'masterclass-page';
  const normUtm = cleanUtm(utm);
  // A dated class (eventKey) counts seats per class, so a past registrant
  // still gets this class's Zoom email. No eventKey = the standing weekly key.
  const normEvent = clean(eventKey, 20);
  const recordKey = normEvent ? `masterclass:event:${normEvent}:reg:${normEmail}` : `masterclass:reg:${normEmail}`;

  // Idempotent path, already registered. No second confirmation, no second
  // INCR, no record reset.
  const existing = await kv.get(recordKey);
  if (existing && existing.email) {
    return { already: true };
  }

  await kv.set(recordKey, {
    email: normEmail,
    name: normName,
    phone: normPhone,
    joinedAt: new Date().toISOString(),
    source: normSource,
    ...(normUtm ? { utm: normUtm } : {}),
    ...(normEvent ? { event: normEvent } : {}),
    ...(typeof marketingConsent === 'boolean' ? { marketingConsent } : {}),
    ...(site ? { site: clean(site, 60) } : {}),
  });
  if (normEvent) {
    try {
      await kv.sadd(`masterclass:event:${normEvent}:members`, normEmail);
      // Keep the standing record too, so every class list still finds her.
      const standing = await kv.get(`masterclass:reg:${normEmail}`);
      if (!standing) {
        await kv.set(`masterclass:reg:${normEmail}`, { email: normEmail, name: normName, phone: normPhone, joinedAt: new Date().toISOString(), source: normSource });
      }
    } catch (err) {
      console.warn('masterclass-enroll: event set failed (non-fatal)', err.message);
    }
  }

  try {
    await kv.sadd('masterclass:members', normEmail);
    await kv.incr('masterclass:count');
  } catch (err) {
    // Set/counter are conveniences for segmentation + the ops dashboard;
    // the per-email record above is the durable truth. Non-fatal.
    console.warn('masterclass-enroll: sadd/incr failed (non-fatal)', err.message);
  }

  await enrollLeadDrip({ email: normEmail, firstName, source: normSource, tag: 'masterclass' });

  // Mirror into the Resend audience so Joel can segment/broadcast from the
  // Resend dashboard too. KV stays the source of truth; non-fatal.
  if (process.env.RESEND_API_KEY && process.env.RESEND_MASTERCLASS_AUDIENCE_ID) {
    try {
      const resend = new Resend(process.env.RESEND_API_KEY);
      await resend.contacts.create({
        audienceId: process.env.RESEND_MASTERCLASS_AUDIENCE_ID,
        email: normEmail,
        firstName: firstName || undefined,
        unsubscribed: false,
      });
    } catch (err) {
      console.warn('masterclass-enroll: Resend audience add failed (non-fatal)', err.message);
    }
  }

  // Confirmation email, non-fatal if it bounces or Resend hiccups.
  if (sendConfirmation && process.env.RESEND_API_KEY) {
    try {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const mail = seatSavedEmail({ eventKey: normEvent, firstName, provenance });
      await resend.emails.send({
        from: FROM_ADDRESS,
        to: normEmail,
        reply_to: REPLY_TO,
        campaign: 'masterclass-seat-saved',
        subject: mail.subject,
        html: mail.html,
      });
    } catch (err) {
      console.warn('masterclass-enroll: confirmation send failed (non-fatal)', err.message);
    }
  }

  return { already: false };
}
