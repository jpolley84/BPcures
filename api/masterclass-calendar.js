// api/masterclass-calendar.js — "Add to calendar" for the standing Monday
// masterclass. Replaces the Zoom-generated .ics links (2026-09-14: both the
// confirmation-email link and the /registered/ page link returned Zoom's
// "meeting doesn't exist" HTML page instead of a calendar file).
//
//   GET /api/masterclass-calendar           -> .ics download (Apple / Outlook / Google import)
//   GET /api/masterclass-calendar?google=1  -> 302 to a Google Calendar "add event" page
//
// Both carry the SAME event: weekly Monday 6:00 PM Central (7:00 PM Eastern),
// 90 minutes, Zoom join link + meeting ID + passcode in the body. The Zoom room
// is the canonical ZOOM_MAIN from scripts/_zoom-rooms.mjs; keep the three
// constants below in step with api/_masterclass-enroll.js.
//
// 2026-11-16: two fixes found while putting the Monday class page back.
//   - "Class details" linked to /masterclass/v3/, which still shows the
//     October 26 "Restore Your Glow" class. It now links to /masterclass.
//   - The event ran 60 minutes. The page and the seat email both say 90
//     (7:00 to 8:30 PM Eastern), so the calendar entry now does too.

import { MASTERCLASS } from './_masterclass-schedule.js';

const ZOOM_JOIN_URL = 'https://us06web.zoom.us/j/82851715003?pwd=lIUouxtODo0AbyAf9MV7fFYtr1XKwL.1';
const ZOOM_MEETING_ID = '828 5171 5003';
const ZOOM_PASSCODE = '027302';
const PAGE_URL = 'https://bpquiz.com/masterclass';
const TITLE = 'Free Live Masterclass with Joel Polley, RN (Zoom)';
const START_HOUR_CT = 18;
const DURATION_MIN = 90;
const TZ = 'America/Chicago';

const DESCRIPTION_LINES = [
  'Free live masterclass with Joel Polley, RN: the 5 costly mistakes entrepreneurs and executives with high blood pressure make, keeping them from their highest earning potential and missing out on precious family moments.',
  'Mondays at 6:00 PM Central / 7:00 PM Eastern, live on Zoom.',
  '',
  `Join here: ${ZOOM_JOIN_URL}`,
  `Meeting ID: ${ZOOM_MEETING_ID}`,
  `Passcode: ${ZOOM_PASSCODE}`,
  '',
  `Class details: ${PAGE_URL}`,
];

function chicagoParts(date) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(date);
  const g = (t) => parts.find((p) => p.type === t)?.value;
  return { y: +g('year'), m: +g('month'), d: +g('day'), h: +g('hour') % 24, min: +g('minute'), wd: g('weekday') };
}

// Next Monday (today included if the class hasn't ended yet), as a Chicago calendar date.
function nextMondayCT() {
  const now = Date.now();
  for (let add = 0; add < 8; add++) {
    const p = chicagoParts(new Date(now + add * 86400000));
    if (p.wd !== 'Mon') continue;
    // Today counts until the class has ended (start + DURATION_MIN, in minutes of the day).
    if (add === 0 && p.h * 60 + p.min >= START_HOUR_CT * 60 + DURATION_MIN) continue;
    return p;
  }
  return chicagoParts(new Date(now + 7 * 86400000));
}

const pad = (n) => String(n).padStart(2, '0');
const stampLocal = (p, h, min) => `${p.y}${pad(p.m)}${pad(p.d)}T${pad(h)}${pad(min)}00`;

function icsEscape(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
// RFC 5545 line folding at 75 octets.
function fold(line) {
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) return line;
  const out = [];
  let i = 0;
  while (i < bytes.length) {
    let end = Math.min(i + (i === 0 ? 75 : 74), bytes.length);
    while (end > i && end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--; // don't split a UTF-8 char
    out.push((i === 0 ? '' : ' ') + bytes.subarray(i, end).toString('utf8'));
    i = end;
  }
  return out.join('\r\n');
}

// 2026-09-16: ?event=birthday serves Joel's one-time birthday pop-up class
// (Friday 2026-09-18, 11:00 AM Central, same Zoom room, no RRULE).
const WEEKLY = {
  uid: 'masterclass-monday@bpquiz.com',
  title: TITLE,
  hour: START_HOUR_CT,
  rrule: 'RRULE:FREQ=WEEKLY;BYDAY=MO',
  description: DESCRIPTION_LINES,
  filename: 'bpquiz-masterclass.ics',
  start: () => nextMondayCT(),
};
const BIRTHDAY = {
  uid: 'birthday-popup-2026-09-18@bpquiz.com',
  title: "Birthday Masterclass: The #1 Thing Your Doctor Never Tests For (Zoom)",
  hour: 11,
  rrule: null,
  description: [
    'Free live birthday masterclass with Joel Polley, RN and Annie Chitate, RN: the #1 thing nobody tests for, and how it drives your blood pressure, your hormones, and your blood sugar all at once.',
    'Friday, September 18 at 11:00 AM Central / 12:00 PM Eastern, live on Zoom.',
    '',
    `Join here: ${ZOOM_JOIN_URL}`,
    `Meeting ID: ${ZOOM_MEETING_ID}`,
    `Passcode: ${ZOOM_PASSCODE}`,
    '',
    'Class details: https://bpquiz.com/birthday',
  ],
  filename: 'bpquiz-birthday-masterclass.ics',
  start: () => ({ y: 2026, m: 9, d: 18 }),
};

// 2026-12-08 (Joel): ?event=dated serves the ONE dated class in
// api/_masterclass-schedule.js (tonight's Tuesday encore), one time, no RRULE.
// The dated seat email links here so its calendar entry matches its date.
const DATED = {
  uid: `masterclass-${MASTERCLASS.eventKey}@bpquiz.com`,
  title: TITLE,
  hour: START_HOUR_CT,
  rrule: null,
  description: DESCRIPTION_LINES,
  filename: 'bpquiz-masterclass.ics',
  start: () => { const [y, m, d] = MASTERCLASS.eventKey.split('-').map(Number); return { y, m, d }; },
};

function buildIcs(start, ev = WEEKLY) {
  const endMin = ev.hour * 60 + DURATION_MIN;
  const dtstart = stampLocal(start, ev.hour, 0);
  const dtend = stampLocal(start, Math.floor(endMin / 60), endMin % 60);
  const now = new Date();
  const dtstamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BraveWorks RN//Masterclass//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE',
    `TZID:${TZ}`,
    'BEGIN:DAYLIGHT',
    'TZOFFSETFROM:-0600',
    'TZOFFSETTO:-0500',
    'TZNAME:CDT',
    'DTSTART:19700308T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:-0500',
    'TZOFFSETTO:-0600',
    'TZNAME:CST',
    'DTSTART:19701101T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:${ev.uid}`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART;TZID=${TZ}:${dtstart}`,
    `DTEND;TZID=${TZ}:${dtend}`,
    ...(ev.rrule ? [ev.rrule] : []),
    `SUMMARY:${icsEscape(ev.title)}`,
    `DESCRIPTION:${icsEscape(ev.description.join('\n'))}`,
    `LOCATION:${icsEscape(ZOOM_JOIN_URL)}`,
    `URL:${ZOOM_JOIN_URL}`,
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Masterclass starts in 30 minutes',
    'TRIGGER:-PT30M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

function googleUrl(start, ev = WEEKLY) {
  const endMin = ev.hour * 60 + DURATION_MIN;
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.title,
    dates: `${stampLocal(start, ev.hour, 0)}/${stampLocal(start, Math.floor(endMin / 60), endMin % 60)}`,
    ctz: TZ,
    details: ev.description.join('\n'),
    location: ZOOM_JOIN_URL,
    ...(ev.rrule ? { recur: ev.rrule } : {}),
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

export default async function handler(req, res) {
  const which = String(req.query?.event || '');
  const ev = which === 'birthday' ? BIRTHDAY : which === 'dated' ? DATED : WEEKLY;
  const start = ev.start();
  res.setHeader('Cache-Control', 'no-store');
  if (String(req.query?.google || '') === '1') {
    res.setHeader('Location', googleUrl(start, ev));
    return res.status(302).end();
  }
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${ev.filename}"`);
  return res.status(200).send(buildIcs(start, ev));
}
