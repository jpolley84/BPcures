// The next free masterclass, in one place for the browser. The server keeps
// the master copy in api/_masterclass-schedule.js (MASTERCLASS); change both
// together when a new class is set, then run
// node --test tests/masterclass-date.test.mjs (it fails if they disagree).
//
// After `endsAt`, the one-click button stops naming a date and saves her to
// the waitlist instead ("we will email you the next date").
// 2026-11-16 (Joel): Monday, November 23, Joel and Annie together.
export const NEXT_MASTERCLASS = {
  eventKey: '2026-11-23',
  title: '4 Hidden Health Mistakes',
  when: 'Monday, November 23, 7 PM Eastern (6 PM Central)',
  endsAt: Date.parse('2026-11-24T01:30:00Z'), // Mon 8:30 PM Eastern, class over
};

export function nextClassIsSet(now = Date.now()) {
  return now < NEXT_MASTERCLASS.endsAt;
}
