// api/_calendly-invitee-emails.js — the two warm notes that go to the person
// who booked, not to Joel. The alert to Joel in
// calendly-poll-cron.js tells Joel; this tells her.
//
// 2026-10-27 (Joel): "I need these wired up." Two emails, both signed Joel &
// Annie, both personalised from her own Calendly answers:
//   confirmation  — after she books
//   reschedule    — after she cancels
//
// WHY NO LLM. Joel's brief says write the personal lines "naturally, not as
// copied-and-pasted questionnaire answers", and "if a response is missing,
// rewrite the sentence naturally without inventing details". A model would do
// the first and risk the second, and these go out unattended. So the lines are
// built from her own words by rule: we reuse her phrasing, fix only casing,
// spacing and a short list of health-word typos, and when she wrote nothing we
// drop the sentence entirely rather than guess. Nothing here can state a fact
// she did not write.
//
// EVENT TYPES. Only the types in ALLOWED_EVENTS get these. A "30 Minute
// Check-In" is an existing coaching client; "we're excited to explore what's
// possible" would be wrong for her.
//
// EXISTING CLIENTS. A client can still book a Discovery Call (Karen Purvis did,
// on 2026-10-26, to ask about scheduling and course materials). The caller must
// pass `isClient` so she gets no prospect email at all.

// 2026-11-12 (Joel): Coaching Fit Call bookers get the same confirmation,
// half-hour reminder and in-room note. They got none of them from 11-09 to
// 11-12 because this list only named the Discovery Call.
export const ALLOWED_EVENTS = ['Discovery Call', 'Coaching Fit Call'];
// 2026-12-09 (Joel): the timed notes (reminder, 15-minute link, "I'm in the
// room") also go to coaching clients. They say only when and where, so they
// are right for a client; the confirmation and reschedule copy is not.
export const TIMED_EVENTS = [
  'Discovery Call', 'Coaching Fit Call',
  '30 Minute Check-In with Joel', 'Accelerator 1:1 with Joel and Annie',
];
// The reschedule note promises "a couple of things you can start on by
// yourself", which contradicts the Fit Call page ("we cannot give you health
// advice on this call"), so it stays Discovery Call only.
export const RESCHEDULE_EVENTS = ['Discovery Call'];

// 2026-11-24 (Joel: "go as claudette tho"): these notes come from Claudette
// Michaels, Joel's personal assistant. She relays; every clinical line is
// Joel's. Sender and reply-to match api/_claudette.js.
import { CLAUDETTE_FROM, CLAUDETTE_REPLY_TO, CLAUDETTE_SIGNATURE } from './_claudette.js';
export const FROM = CLAUDETTE_FROM;
export const REPLY_TO = CLAUDETTE_REPLY_TO;
const INTRO = 'My name is Claudette Michaels. I am Joel Polley\'s personal assistant.';
const MEDS = 'Please keep taking what your doctor prescribed. Only your doctor changes your medicine.';

// Calendly mints a NEW Zoom meeting for every single booking, so the join link
// is per-person and must never be hardcoded. On 2026-10-28 Joel sent one
// booking's link to paste into the template; it was Sylvia Denson's 10 AM room,
// and baking it in would have walked every later booker straight into her
// private call. Read it off the event instead.
//
// Canon for STANDING rooms is scripts/_zoom-rooms.mjs. The ids below are only a
// tripwire, duplicated on purpose so api/ needs no cross-directory import: a
// retired room must never reach an inbox again.
const RETIRED_ROOM_IDS = ['81541901408', '81893444167'];

export function joinUrlOf(ev) {
  const u = String(ev?.location?.join_url || '').trim();
  if (!/^https:\/\/[a-z0-9.-]*zoom\.us\//i.test(u)) return '';
  if (RETIRED_ROOM_IDS.some((id) => u.includes(id))) {
    console.error('calendly-invitee: refusing a RETIRED Zoom room:', u);
    return '';
  }
  return u;
}

// 2026-12-09 (Joel): a Check-In is a phone call Joel places. Calendly stores
// the number the client typed as location.location on an 'outbound_call'.
export function phoneOf(ev) {
  if (String(ev?.location?.type || '') !== 'outbound_call') return '';
  const p = String(ev?.location?.location || '').replace(/\s+/g, ' ').trim();
  return /^[+\d][\d\s().-]{6,24}$/.test(p) ? p : '';
}

// Which timed note a call is due, from the minutes until it starts. The cron
// runs every 15 minutes, so each window catches exactly one run:
//   reminder  15 < mins <= 45   the run about 30 to 45 minutes out
//   inroom     1 < mins <= 15   the run about 15 minutes out
//   start    -12 <= mins <= 1   the run at start time
export function timedKindOf(mins) {
  if (mins > 15 && mins <= 45) return 'reminder';
  if (mins > 1 && mins <= 15) return 'inroom';
  if (mins >= -12 && mins <= 1) return 'start';
  return null;
}

// Two question schemas exist on the Discovery Call: the current three-question
// set and an older single "anything that will help prepare" field. Both carry
// the same thing for our purposes, so we match on the question text.
const CONCERN_Q = /#1 thing you want to change|one thing you most want to change|help prepare for our meeting/i;

// Answers that are a dropdown choice, not something she wrote. Never quote these.
const CHOICE_ANSWERS = [
  /^ready to invest/i, /^still exploring/i, /^not in a position/i,
  /^curious,/i, /^ready, but/i, /^100%/i, /^i just need/i,
];

// Her typos reach her own inbox quoted back at her, which reads careless.
// Health words and shorthand only. Nothing here changes what she said, and
// every pattern is word-bounded so it cannot fire inside another word.
const SPELLING = [
  [/\bblloysugar\b/gi, 'blood sugar'],
  [/\bblood ?sugat\b/gi, 'blood sugar'],
  [/\bbp\b/gi, 'blood pressure'],
  [/\bpre diabetes\b/gi, 'pre-diabetes'],
  [/\bloss of belly fat\b/gi, 'lose the belly fat'],
  [/\byrs\b/gi, 'years'],
  [/\bmths\b/gi, 'months'],
];

function clean(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

// "i want to lose weight, lower bp " -> "I want to lose weight, lower blood pressure"
function tidy(s) {
  let t = clean(s).replace(/\bi\b/g, 'I').replace(/\s+([,.;])/g, '$1');
  for (const [re, to] of SPELLING) t = t.replace(re, to);
  return t.replace(/[.\s]+$/, '');
}

function lowerFirst(s) {
  if (!s) return s;
  // Never lowercase a leading "I": "I want to lose weight" must not become "i want".
  if (/^I\b/.test(s)) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function firstNameOf(invitee) {
  const n = clean(invitee.first_name || invitee.name || '');
  const first = n.split(/\s+/)[0] || '';
  if (!first) return '';
  // "ODESSA" -> "Odessa", but leave "McWhorter"-style mixed case alone.
  return first === first.toUpperCase()
    ? first.charAt(0) + first.slice(1).toLowerCase()
    : first;
}

// Her own description of what she wants changed, or '' when she wrote nothing.
export function concernOf(invitee) {
  for (const qa of invitee.questions_and_answers || []) {
    if (!CONCERN_Q.test(qa.question || '')) continue;
    const a = clean(qa.answer);
    if (!a) continue;
    if (CHOICE_ANSWERS.some((re) => re.test(a))) continue;
    return tidy(a);
  }
  return '';
}

// The single personal paragraph. Returns '' when she gave us nothing, and the
// caller drops the paragraph rather than printing an empty frame.
export function personalLine(invitee) {
  const c = concernOf(invitee);
  if (!c) return '';
  return `You told Joel what you want to work on: ${lowerFirst(c)}. He read it, and that is where he will start.`;
}

// True when she explained why she cancelled. A written reason is usually a
// decision ("finances are a hurdle", "found another provider"), and answering
// it with a generic "want to pick another time?" reads like we never read it.
// Those go to Joel for a human reply instead of an automated one.
export function needsHumanReply(invitee) {
  const reason = clean((invitee.cancellation || {}).reason);
  return reason.length > 40;
}

export function fmtWhen(startIso, timezone) {
  if (!startIso) return '';
  try {
    const d = new Date(startIso);
    const tz = timezone || 'America/Chicago';
    const date = d.toLocaleString('en-US', {
      timeZone: tz, weekday: 'long', month: 'long', day: 'numeric',
    });
    const time = d.toLocaleString('en-US', {
      timeZone: tz, hour: 'numeric', minute: '2-digit',
    });
    const zone = (d.toLocaleTimeString('en-US', { timeZone: tz, timeZoneName: 'short' })
      .split(' ').pop()) || '';
    return `${date} at ${time} ${zone}`.trim();
  } catch {
    return '';
  }
}

function esc(t) {
  return String(t ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function wrap(text, links = []) {
  const paras = text.split('\n\n').filter((p) => p.trim());
  const body = paras.map((p) => {
    let h = esc(p).replace(/\n/g, '<br>');
    for (const u of links) {
      h = h.split(esc(u)).join(`<a href="${u}" style="color:#112d4d;font-weight:700">${esc(u)}</a>`);
    }
    return `<p style="margin:0 0 15px;font-size:16px;line-height:1.65;color:#1b2430">${h}</p>`;
  }).join('');
  return '<!doctype html><html><body style="margin:0;background:#f6f7f4">'
    + '<div style="max-width:580px;margin:0 auto;padding:30px 22px;'
    + 'font-family:-apple-system,Segoe UI,Arial,sans-serif">' + body
    + '</div></body></html>';
}

// ---------------------------------------------------------------- confirmation
export function buildConfirmation(invitee, startIso, joinUrl = '') {
  const first = firstNameOf(invitee) || 'there';
  const when = fmtWhen(startIso, invitee.timezone);
  const personal = personalLine(invitee);

  const L = [`Hi ${first},`, '', INTRO, '',
    'Joel asked me to tell you that your call with him is booked.', '',
    'Joel is looking forward to getting to know you, hearing your story, '
    + 'and talking through what is possible for your blood pressure and your health.', ''];

  if (personal) L.push(personal, '');

  L.push('Joel says the call is about you. Where you are now, where you would love '
    + 'to be, and what it would actually take to close that gap.', '');

  if (when) {
    L.push(`YOUR CALL: ${when}`, '',
      'That time is in your own timezone, the one you booked in.', '');
  }

  if (joinUrl) {
    L.push(`JOIN HERE: ${joinUrl}`, '',
      'That link is just for your call. I will send it again about half an '
      + 'hour before the call starts, and once more when Joel opens the room, so you do '
      + 'not have to keep this email.', '');
  }

  L.push('Come with your questions for Joel. If you have recent numbers, a blood pressure '
    + 'log or a lab result, have them nearby. You do not need to prepare anything '
    + 'else.', '',
    MEDS, '',
    'See you soon.', '', ...CLAUDETTE_SIGNATURE);

  const text = L.join('\n');
  return {
    subject: 'Your call with Joel is booked',
    text,
    html: wrap(text, joinUrl ? [joinUrl] : []),
  };
}

// ------------------------------------------------------- reminder / in-room
// Two notes, because Joel asked for both on 2026-10-28: the link about half an
// hour out so she can find it in advance, and "Joel is in the room" at start
// time so a late arrival still has one click in front of her. Sylvia Denson
// missed her 10 AM on 2026-10-28 for exactly this reason.
//
// Both are deliberately identity-neutral. They say when the call is and where
// to click and nothing else, so they are correct for a paying client as well
// as a prospect, which is why the cron does NOT apply the isClientEmail gate
// to either one.
function callNote(invitee, startIso, joinUrl, { subject, opening, closing }) {
  const first = firstNameOf(invitee) || 'there';
  const when = fmtWhen(startIso, invitee.timezone);

  const L = [`Hi ${first},`, '', INTRO, '', opening, ''];
  if (when) L.push(`YOUR CALL: ${when}`, '');
  if (joinUrl) L.push(`JOIN HERE: ${joinUrl}`, '');
  if (joinUrl) L.push('That link is yours for this call.', '');

  L.push('If you have recent numbers, a blood pressure log or a lab result, '
    + 'have them nearby. There is nothing else to prepare.', '',
    'If something came up and today will not work, reply to this email and I '
    + 'will find you another time with Joel. No problem at all.', '',
    closing, '', ...CLAUDETTE_SIGNATURE);

  const text = L.join('\n');
  return { subject, text, html: wrap(text, joinUrl ? [joinUrl] : []) };
}

export function buildReminder(invitee, startIso, joinUrl = '') {
  return callNote(invitee, startIso, joinUrl, {
    subject: 'Your call with Joel is coming up. Here is your link.',
    opening: 'Joel asked me to remind you that your call with him starts in about half an hour. Here is your '
      + 'link so you have it ready.',
    closing: 'See you shortly.',
  });
}

// 2026-12-09 (Joel): kind 'inroom' now goes out about 15 minutes BEFORE the
// call (same dedupe key as before), and the "in the room" note is buildStart.
export function buildInRoom(invitee, startIso, joinUrl = '') {
  return callNote(invitee, startIso, joinUrl, {
    subject: 'Your call with Joel starts in 15 minutes. Here is your link.',
    opening: 'Your call with Joel starts in about 15 minutes. Here is your link '
      + 'again so it is right in front of you.',
    closing: 'See you shortly.',
  });
}

// A Check-In is a call Joel places, so there is no link to send. One note,
// about half an hour out, from Claudette. No 15-minute or start note follows.
export function buildPhoneReminder(invitee, startIso, phone = '') {
  const first = firstNameOf(invitee) || 'there';
  const when = fmtWhen(startIso, invitee.timezone);

  const L = [`Hi ${first},`, '', INTRO, '',
    'Joel asked me to remind you that he will call you in about half an hour.', ''];
  if (when) L.push(`YOUR CALL: ${when}`, '');
  if (phone) L.push(`HE WILL CALL: ${phone}`, '');
  L.push('Keep your phone close.', '',
    'If that number is wrong, or something came up and today will not work, '
    + 'reply to this email and I will sort it out with Joel.', '',
    ...CLAUDETTE_SIGNATURE);

  const text = L.join('\n');
  return { subject: 'Joel will call you in about half an hour.', text, html: wrap(text) };
}

// Kind 'start': sent at start time, from Joel himself, not Claudette.
export const JOEL_FROM = 'Joel Polley, RN <joel@bpquiz.com>';
export const JOEL_REPLY_TO = 'braveworksrn@gmail.com';

export function buildStart(invitee, startIso, joinUrl = '') {
  const first = firstNameOf(invitee) || 'there';
  const L = [`Hi ${first},`, '',
    "I'm in the room now. Come on in whenever you are ready.", ''];
  if (joinUrl) L.push(`JOIN HERE: ${joinUrl}`, '');
  L.push('See you in a minute.', '', 'Joel Polley, RN');

  const text = L.join('\n');
  return {
    subject: "I'm in the room. Here is your link.",
    text,
    html: wrap(text, joinUrl ? [joinUrl] : []),
    from: JOEL_FROM,
    replyTo: JOEL_REPLY_TO,
  };
}

// ----------------------------------------------------------------- reschedule
export function buildReschedule(invitee) {
  const first = firstNameOf(invitee) || 'there';
  const link = invitee.reschedule_url || '';
  const personal = concernOf(invitee);

  const L = [`Hi ${first},`, '', INTRO, '',
    'I saw that your call with Joel was canceled, and I wanted to reach out myself rather '
    + 'than let it pass quietly.', '',
    'Life happens. No explanation needed.', ''];

  if (personal) {
    L.push('Joel did want you to know one thing. When you booked, you told him what '
      + `you wanted to work on: ${lowerFirst(personal)}.`, '',
      'Joel has not forgotten that, and he still thinks there is something useful he '
      + 'could tell you.', '');
  } else {
    L.push('Joel would still like to hear your story, even if today was the wrong day '
      + 'for it.', '');
  }

  L.push('Joel says that even if he is not the right fit for you, you would leave the call '
    + 'with a couple of things you can start on by yourself. That part costs you '
    + 'nothing either way.', '',
    'Would you like to pick another time?', '');

  if (link) L.push(link, '');

  L.push('And if the answer is no, that is a real answer. Joel is glad you came '
    + 'this far.', '', MEDS, '', ...CLAUDETTE_SIGNATURE);

  const text = L.join('\n');
  return {
    subject: 'Would you like to pick another time with Joel?',
    text,
    html: wrap(text, link ? [link] : []),
  };
}

// ---------------------------------------------------------------- client gate
// A coaching client who books a Discovery Call must get no prospect email at
// all. "We are so glad you booked, we are looking forward to getting to know
// you" is wrong for someone we already meet every Wednesday. Karen Purvis did
// exactly this on 2026-10-26.
//
// This reuses the never-send roster's three CLIENT sources only. It does NOT
// fold in Resend unsubscribes or manual opt-outs, because this is a
// transactional note about a call the person just booked themselves, and
// somebody who opted out of marketing still deserves their own confirmation.
//
// Fails CLOSED: if the client sources cannot be resolved we treat the invitee
// as a client and send nothing. A missing confirmation is recoverable; telling
// a paying client we are excited to meet her is not.
import { rosterEmails, allinEmails, payingCustomers } from './_never_send.js';

export async function isClientEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return true;
  try {
    const [allin, paying] = await Promise.all([allinEmails(), payingCustomers()]);
    return rosterEmails().has(e) || allin.has(e) || paying.has(e);
  } catch (err) {
    console.error('[calendly-emails] client gate failed, holding send:', err.message);
    return true;
  }
}
