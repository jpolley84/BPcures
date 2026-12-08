// api/_masterclass-schedule.js — the ONE dated masterclass the site sells now.
//
// 2026-12-05 (Joel): the next class is Tuesday, December 8, 2026 at 7:00 PM
// Eastern (6:00 PM Central), Joel and Annie together, 90 minutes, on ZOOM_MAIN.
// It is the standing joint Monday class.
//
// Why this file exists. The class date lived in five files, and after each
// class the site kept selling a class that was over:
//   - 2026-11-10: 84 people saw the passed November 9 page and 9 saved a seat
//     for it, each sent a Zoom email for a class that had ended (PostHog).
//   - 2026-11-16: the birthday page stayed up after the class, countdown at zero.
// Now the server reads the date from here, and everything that saves a dated
// seat stops by itself at `endsAt` and saves to the waitlist instead.
//
// TO SET THE NEXT CLASS, change MASTERCLASS below, then the copies that a
// browser reads (they cannot import this file):
//   public/masterclass/index.html   every line marked DATE
//   src/lib/nextMasterclass.js      NEXT_MASTERCLASS
//   public/masterclass-next.js      NEXT
// Then run:  node --test tests/masterclass-date.test.mjs
// That test fails if any copy disagrees, if the day is not the weekday it
// names, or if startsAt is not 7:00 PM Eastern on that day.

export const MASTERCLASS = {
  eventKey: '2026-12-08', // Eastern calendar date. KV: masterclass:event:<eventKey>:*
  title: '5 Costly Mistakes Entrepreneurs & Executives With High Blood Pressure Make, Keeping Them From Their Highest Earning Potential and Missing Out on Precious Family Moments',
  dayLong: 'Tuesday, December 8',
  dayShort: 'Tuesday, Dec 8',
  startsAt: Date.parse('2026-12-09T00:00:00Z'), // Tue Dec 8, 7:00 PM Eastern (EST)
  endsAt: Date.parse('2026-12-09T01:30:00Z'), // Tue Dec 8, 8:30 PM Eastern, class over
};

export function classIsOpen(now = Date.now()) {
  return now < MASTERCLASS.endsAt;
}

// Sources that ask for a seat in the dated class above.
//   masterclass-4-hidden-mistakes   the /masterclass seat form (bpquiz.com,
//                                   changemylifechallenge.com, and the copy on
//                                   restoreherhormones.com)
//   next-masterclass-oneclick       a thank-you box marked data-dated (none today)
const DATED_SOURCES = new Set(['masterclass-4-hidden-mistakes', 'next-masterclass-oneclick']);

// Pages for classes that are over. A tab left open on one, or a cached copy,
// must not save a seat or send a "your seat is saved" email.
//   masterclass-birthday-glow   Annie's birthday class, Monday 2026-11-16
const ENDED_SOURCES = new Set(['masterclass-birthday-glow']);

// Thank-you boxes that show no date (Joel, 2026-11-13). Always the waitlist.
export const WAITLIST_SOURCE = 'next-masterclass-waitlist';

/**
 * What a sign-up from `source` gets right now.
 *   'seat'      a seat in MASTERCLASS, with its Zoom email
 *   'waitlist'  saved to waitlist:masterclass, nothing sent
 *   'standing'  the older undated registration (kit-oto, glow-masterclass, a
 *               missing source). Unchanged by the 2026-11-16 work.
 */
export function seatDecision(source, now = Date.now()) {
  const s = String(source || '');
  if (DATED_SOURCES.has(s)) return classIsOpen(now) ? 'seat' : 'waitlist';
  if (ENDED_SOURCES.has(s) || s === WAITLIST_SOURCE) return 'waitlist';
  return 'standing';
}
