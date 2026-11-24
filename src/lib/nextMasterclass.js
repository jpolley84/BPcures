// The next free masterclass, in one place for the browser. The server keeps
// the master copy in api/_masterclass-schedule.js (MASTERCLASS); change both
// together when a new class is set, then run
// node --test tests/masterclass-date.test.mjs (it fails if they disagree).
//
// After `endsAt`, the one-click button stops naming a date and saves her to
// the waitlist instead ("we will email you the next date").
// 2026-11-24 (Joel): Monday, November 30, Joel.
export const NEXT_MASTERCLASS = {
  eventKey: '2026-11-30',
  title: 'The 4 Biggest Mistakes Behind Rising Blood Pressure',
  when: 'Monday, November 30, 7 PM Eastern (6 PM Central)',
  endsAt: Date.parse('2026-12-01T01:30:00Z'), // Mon 8:30 PM Eastern, class over
};

export function nextClassIsSet(now = Date.now()) {
  return now < NEXT_MASTERCLASS.endsAt;
}
