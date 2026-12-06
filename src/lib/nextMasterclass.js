// The next free masterclass, in one place for the browser. The server keeps
// the master copy in api/_masterclass-schedule.js (MASTERCLASS); change both
// together when a new class is set, then run
// node --test tests/masterclass-date.test.mjs (it fails if they disagree).
//
// After `endsAt`, the one-click button stops naming a date and saves her to
// the waitlist instead ("we will email you the next date").
// 2026-12-05 (Joel): Monday, December 7, Joel.
export const NEXT_MASTERCLASS = {
  eventKey: '2026-12-07',
  title: 'The 4 Biggest Mistakes Behind Rising Blood Pressure',
  when: 'Monday, December 7, 7 PM Eastern (6 PM Central)',
  endsAt: Date.parse('2026-12-08T01:30:00Z'), // Mon Dec 7, 8:30 PM Eastern, class over
};

export function nextClassIsSet(now = Date.now()) {
  return now < NEXT_MASTERCLASS.endsAt;
}
