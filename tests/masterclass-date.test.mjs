// The masterclass date, checked in every place it lives. No network, no KV, no sends.
// Run:  node --test tests/masterclass-date.test.mjs
//
// Why (2026-11-16): the class date lives in the page, two browser scripts, the
// seat email, and the server. Twice the page kept selling a class that was over
// (2026-11-10 and 2026-11-16). These tests lock in:
//   1. The date in api/_masterclass-schedule.js is real: the weekday it names,
//      7:00 PM Eastern, 90 minutes.
//   2. Every copy a browser reads agrees with it (the page, the two scripts).
//   3. A seat is saved only until the class ends. After that, and for the page
//      of a class that is over, the sign-up goes to the waitlist.
//   4. The seat email names this class's day and no other.
//   5. The calendar link gives the next Monday at 6:00 PM Central for 90
//      minutes and points "Class details" at /masterclass.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { MASTERCLASS, classIsOpen, seatDecision, WAITLIST_SOURCE } from '../api/_masterclass-schedule.js';
import { NEXT_MASTERCLASS } from '../src/lib/nextMasterclass.js';
import { seatSavedEmail } from '../api/_masterclass-enroll.js';
import calendarHandler from '../api/masterclass-calendar.js';

const read = (rel) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// The class start, as a clock on the wall in one US time zone.
function wallClock(ms, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false, weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
  }).formatToParts(new Date(ms));
  const g = (t) => parts.find((p) => p.type === t)?.value;
  return { weekday: g('weekday'), ymd: `${g('year')}-${g('month')}-${g('day')}`, hour: +g('hour') % 24, minute: +g('minute'), zone: g('timeZoneName') };
}

const eastern = wallClock(MASTERCLASS.startsAt, 'America/New_York');
const [, mm, dd] = MASTERCLASS.eventKey.split('-').map(Number);
const monthDay = `${MONTHS[mm - 1]} ${dd}`; // "November 23"

test('the class date is real: right weekday, 7:00 PM Eastern, 90 minutes', () => {
  assert.match(MASTERCLASS.eventKey, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(eastern.ymd, MASTERCLASS.eventKey, 'startsAt falls on eventKey in Eastern time');
  assert.equal(eastern.hour, 19, 'class starts at 7 PM Eastern');
  assert.equal(eastern.minute, 0);
  assert.equal(MASTERCLASS.endsAt - MASTERCLASS.startsAt, 90 * 60 * 1000, 'class runs 90 minutes');
  assert.equal(MASTERCLASS.dayLong, `${eastern.weekday}, ${monthDay}`, 'dayLong names the true weekday and date');
  assert.equal(MASTERCLASS.dayShort, `${eastern.weekday}, ${MONTHS[mm - 1].slice(0, 3)} ${dd}`);
});

test('a seat is saved only until the class ends', () => {
  const before = MASTERCLASS.endsAt - 1;
  const after = MASTERCLASS.endsAt;
  assert.equal(classIsOpen(before), true);
  assert.equal(classIsOpen(after), false);
  for (const source of ['masterclass-4-hidden-mistakes', 'next-masterclass-oneclick']) {
    assert.equal(seatDecision(source, before), 'seat', `${source} before the end`);
    assert.equal(seatDecision(source, after), 'waitlist', `${source} after the end`);
  }
  // The birthday class (2026-11-16) is over: its page never saves a seat again.
  assert.equal(seatDecision('masterclass-birthday-glow', before), 'waitlist');
  assert.equal(seatDecision('masterclass-birthday-glow', after), 'waitlist');
  assert.equal(seatDecision(WAITLIST_SOURCE, before), 'waitlist');
  // Older undated sign-ups are untouched.
  for (const source of ['kit-oto', 'glow-masterclass', '', undefined]) {
    assert.equal(seatDecision(source, before), 'standing', `source ${JSON.stringify(source)}`);
  }
});

test('the /masterclass page agrees with the schedule', () => {
  const html = read('public/masterclass/index.html');

  const end = html.match(/var MC_CLASS_END = Date\.parse\('([^']+)'\)/);
  assert.ok(end, 'page defines MC_CLASS_END');
  assert.equal(Date.parse(end[1]), MASTERCLASS.endsAt, 'page switches to the waitlist exactly when the class ends');

  assert.ok(html.includes(`<h2 class="form-date">${MASTERCLASS.dayLong}</h2>`), 'seat panel shows the class day');
  assert.ok(html.includes(`LIVE • ${MASTERCLASS.dayLong.toUpperCase()}</span>`), 'top bar shows the class day');
  assert.ok(html.includes(`var CLASS_DAY = '${MASTERCLASS.dayLong}';`), 'success message names the class day');
  assert.equal(html.split(`seat-${MASTERCLASS.eventKey}`).length - 1, 2, 'PostHog form tag carries this class (2 places)');

  // The times on the page use the zone names that are true on the class day
  // (EST in November, EDT in summer).
  const zone = (tz) => wallClock(MASTERCLASS.startsAt, tz).zone;
  const time1 = html.match(/<p class="form-time">([^<]+)<\/p>/)[1];
  const time2 = html.match(/<p class="form-time-secondary">([^<]+)<\/p>/)[1];
  assert.equal(time1, `7:00–8:30 PM ${zone('America/New_York')} / 6:00–7:30 PM ${zone('America/Chicago')}`);
  assert.equal(time2, `5:00–6:30 PM ${zone('America/Denver')} / 4:00–5:30 PM ${zone('America/Los_Angeles')}`);

  // No other date is left anywhere a visitor can read. Comments are history, so skip them.
  const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const dates = [...visible.matchAll(new RegExp(`(?:(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday), )?(${MONTHS.join('|')}) (\\d{1,2})`, 'gi'))];
  assert.ok(dates.length >= 3, 'the class day appears on the page');
  for (const m of dates) {
    assert.equal(`${m[2]} ${m[3]}`.toLowerCase(), monthDay.toLowerCase(), `stray date on the page: "${m[0]}"`);
    if (m[1]) assert.equal(m[1].toLowerCase(), eastern.weekday.toLowerCase(), `wrong weekday on the page: "${m[0]}"`);
  }

  // Both states are in the file: the seat form and the waitlist form.
  assert.ok(html.includes('data-form="seat"') && html.includes('data-form="waitlist"'));
  assert.ok(html.includes("seat: '/api/masterclass-register'") && html.includes("waitlist: '/api/masterclass-waitlist'"));
});

test('the two browser copies agree with the schedule', () => {
  assert.equal(NEXT_MASTERCLASS.eventKey, MASTERCLASS.eventKey);
  assert.equal(NEXT_MASTERCLASS.endsAt, MASTERCLASS.endsAt);
  assert.equal(NEXT_MASTERCLASS.title, MASTERCLASS.title);
  assert.equal(NEXT_MASTERCLASS.when, `${MASTERCLASS.dayLong}, 7 PM Eastern (6 PM Central)`);

  const js = read('public/masterclass-next.js');
  const next = js.match(/var NEXT = \{ title: '([^']+)', when: '([^']+)', endsAt: Date\.parse\('([^']+)'\) \}/);
  assert.ok(next, 'public/masterclass-next.js defines NEXT');
  assert.equal(next[1], MASTERCLASS.title);
  assert.equal(next[2], NEXT_MASTERCLASS.when);
  assert.equal(Date.parse(next[3]), MASTERCLASS.endsAt);
});

test('the seat email names this class and no other day', () => {
  const { subject, html } = seatSavedEmail({ eventKey: MASTERCLASS.eventKey, firstName: 'Ruth', provenance: 'you saved a free seat for the 4 Hidden Health Mistakes masterclass' });
  assert.equal(subject, `Your seat is saved: The 4 Biggest Mistakes Behind Rising Blood Pressure (${MASTERCLASS.dayShort}, 7 PM ET)`);
  assert.ok(html.includes(`live this <strong>${MASTERCLASS.dayLong}, at 7:00 PM Eastern</strong>`));
  assert.ok(html.includes('Your seat is saved, Ruth.'));
  const dates = [...html.matchAll(new RegExp(`(${MONTHS.join('|')}) (\\d{1,2})`, 'g'))].map((m) => m[0]);
  assert.deepEqual([...new Set(dates)], [monthDay], 'only the class day appears in the email');
  // Our own calendar link, never a Zoom-generated .ics (it broke on 2026-09-14).
  // 2026-12-08: it links the dated event, so the calendar entry matches the email's day.
  assert.ok(html.includes('https://bpquiz.com/api/masterclass-calendar?event=dated"'));
  assert.ok(html.includes('https://bpquiz.com/api/masterclass-calendar?google=1&event=dated"'));
  const weekday = MASTERCLASS.dayLong.split(',')[0];
  for (const d of ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
    if (d !== weekday) assert.ok(!html.includes(d), `the email names ${d}, not ${weekday}`);
  }
  assert.ok(!/zoom\.us\/[^"]*ics/i.test(html), 'no Zoom-generated calendar file');
  assert.ok(html.includes('https://us06web.zoom.us/j/82851715003'), 'the main Zoom room');

  // Any other registration still gets the standing email.
  const standing = seatSavedEmail({ firstName: 'Ruth' });
  assert.match(standing.subject, /^Your seat is saved for The 4 Biggest Mistakes Behind Rising Blood Pressure/);
});

function callCalendar(query = {}) {
  const headers = {};
  const res = {
    statusCode: 0, body: '',
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    send(body) { this.body = body; return this; },
    end() { return this; },
  };
  calendarHandler({ query }, res);
  return { res, headers };
}

// 2026-12-08: the dated seat email links ?event=dated, which gives the dated
// class itself (any weekday, e.g. the Tuesday Dec 8 encore), once, no RRULE.
test('the dated calendar link gives the dated class at 6:00 PM Central, no repeat', () => {
  const key = MASTERCLASS.eventKey.replace(/-/g, '');
  const ics = callCalendar({ event: 'dated' }).res.body;
  const ev = ics.slice(ics.indexOf('BEGIN:VEVENT'));
  assert.ok(ev.includes(`DTSTART;TZID=America/Chicago:${key}T180000`), ev.match(/DTSTART[^\r\n]*/)?.[0]);
  assert.ok(ev.includes(`DTEND;TZID=America/Chicago:${key}T193000`));
  assert.ok(!ev.includes('RRULE'));
  const g = callCalendar({ event: 'dated', google: '1' });
  assert.equal(new URL(g.headers.location).searchParams.get('dates'), `${key}T180000/${key}T193000`);
});

test('the calendar link: next Monday 6:00 PM Central, 90 minutes, details at /masterclass', (t) => {
  // The standing weekly link only matches the dated class when it is a Monday.
  if (new Date(MASTERCLASS.startsAt).getUTCDay() !== 2) { t.skip('dated class is not a Monday (encore)'); return; }
  const vevent = (ics) => ics.slice(ics.indexOf('BEGIN:VEVENT'));
  const at = (iso) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) }); };
  t.after(() => mock.timers.reset());
  const key = MASTERCLASS.eventKey.replace(/-/g, '');

  // The day after the previous class: the link gives this class.
  const dayAfterPrev = new Date(MASTERCLASS.startsAt - 6 * 86400000).toISOString();
  at(dayAfterPrev);
  let ics = vevent(callCalendar().res.body);
  assert.ok(ics.includes(`DTSTART;TZID=America/Chicago:${key}T180000`), ics.match(/DTSTART[^\r\n]*/)?.[0]);
  assert.ok(ics.includes(`DTEND;TZID=America/Chicago:${key}T193000`), ics.match(/DTEND[^\r\n]*/)?.[0]);
  assert.ok(ics.includes('RRULE:FREQ=WEEKLY;BYDAY=MO'));
  assert.ok(ics.includes('SUMMARY:Free Live Masterclass with Joel Polley\\, RN (Zoom)'));
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('Class details: https://bpquiz.com/masterclass'), 'details link');
  assert.ok(!unfolded.includes('/masterclass/v3'), 'no link to the October 26 page');

  // While the class is running the link still gives tonight.
  at(new Date(MASTERCLASS.startsAt + 60 * 60 * 1000).toISOString());
  assert.ok(vevent(callCalendar().res.body).includes(`DTSTART;TZID=America/Chicago:${key}T180000`));

  // One minute after it ends, the link moves to the next Monday.
  at(new Date(MASTERCLASS.endsAt + 60 * 1000).toISOString());
  const next = new Date(Date.parse(`${MASTERCLASS.eventKey}T12:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10).replace(/-/g, '');
  assert.ok(vevent(callCalendar().res.body).includes(`DTSTART;TZID=America/Chicago:${next}T180000`));

  // Google Calendar gets the same event.
  at(dayAfterPrev);
  const g = callCalendar({ google: '1' });
  assert.equal(g.res.statusCode, 302);
  const url = new URL(g.headers.location);
  assert.equal(url.searchParams.get('dates'), `${key}T180000/${key}T193000`);
  assert.equal(url.searchParams.get('ctz'), 'America/Chicago');
});
