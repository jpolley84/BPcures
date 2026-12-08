// The next free masterclass, in one place for the browser. The server keeps
// the master copy in api/_masterclass-schedule.js (MASTERCLASS); change both
// together when a new class is set, then run
// node --test tests/masterclass-date.test.mjs (it fails if they disagree).
//
// After `endsAt`, the one-click button stops naming a date and saves her to
// the waitlist instead ("we will email you the next date").
// 2026-12-05 (Joel): Tuesday, December 8, Joel.
export const NEXT_MASTERCLASS = {
  eventKey: '2026-12-08',
  title: '5 Costly Mistakes Entrepreneurs & Executives With High Blood Pressure Make, Keeping Them From Their Highest Earning Potential and Missing Out on Precious Family Moments',
  when: 'Tuesday, December 8, 7 PM Eastern (6 PM Central)',
  endsAt: Date.parse('2026-12-09T01:30:00Z'), // Tue Dec 8, 8:30 PM Eastern, class over
};

export function nextClassIsSet(now = Date.now()) {
  return now < NEXT_MASTERCLASS.endsAt;
}
