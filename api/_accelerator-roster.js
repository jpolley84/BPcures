// Life Change Accelerator - the 12-week coaching cohort Joel + Annie run
// jointly (Annie's "GLOW Bootcamp" branding on the handouts). Meets
// Wednesdays 11:00 AM Central / 12:00 PM Eastern.
//
// This list is the single source of truth for cohort sends. Until 2026-09-23
// it lived only in memory and scattered Gmail threads, which is how that
// Wednesday's Zoom link got missed entirely.
//
// Beverly Brewster was REMOVED 2026-09-16 (Joel): never paid. Do not re-add.
// Chuck (Priscilla's +1) and Jason (Amanda's +1, added 2026-11-18) are men -
// never address the group as "ladies" in anything that reaches them.
//
// REMOVED 2026-11-18 (Joel: "remove and delete anyone that isn't in the
// program"): Stella (withdrawn 10-28, refund demand declined 11-15), Rahab
// (left 10-01, refunded), Shirley (paid $200 of $1,997, never picked a plan)
// and Yvonne (paid a $200 deposit, asked to pause 10-25). Do not re-add any of
// them without Joel's word. All four are in the KV set bwbp:neversend, which
// is what keeps them out of every bulk send now that their rows are gone.
//
// To change the roster, edit this file. Nothing reads it from KV.
export const ACCELERATOR_ROSTER = [
  { first: 'Balinda', email: 'bwvhoney300@yahoo.com' },
  { first: 'Luvenia', email: 'luvenia.truss@aol.com' },
  { first: 'Janie', email: 'kyquiltergirl@icloud.com' },
  { first: 'Deborah', email: 'debdcon@gmail.com', note: 'Zoom-chat trouble' },
  { first: 'Carolyn', email: 'carolynroyster@msn.com' },
  { first: 'Brenda', email: 'aka68@verizon.net' },
  { first: 'Brenda', email: 'llady1_2000@yahoo.com' },
  { first: 'Priscilla', email: 'priscilla.harlins@gmail.com' },
  { first: 'Chuck', email: 'chuckharlins@gmail.com', note: "Priscilla's +1" },
  { first: 'Sandra', email: 'sandravwilliams2013@gmail.com' },
  // Added 2026-10-21: joined on the $7,500 tier at $350/mo, Accelerator
  // intake submitted 2026-10-20. She was missing from this file, so the
  // 10-21 replay send would have skipped her.
  { first: 'Karen', email: 'kpaug19@gmail.com', note: 'joined 2026-10-20' },
  // Added 2026-10-22: first Life Change Activated buyer, $200 deposit paid
  // 2026-10-22 19:00. Her welcome email promises Wednesday reminders, and
  // accelerator-reminder.js reads this file, so she has to be here for
  // that promise to hold.
  { first: 'Aurelia', email: 'smit842@cs.com', note: 'Life Change Activated, joined 2026-10-22' },
  // Added 2026-10-28 (Joel). Six Life Change Activated buyers who paid on
  // 10-26/10-27 and have open plans in the portal, but were never put in this
  // file. They got the 10-28 class link only because it was sent by hand. The
  // Wednesday reminder reads this list, so without these rows they would have
  // silently missed every class from 11-04 on.
  { first: 'Amanda', email: 'aphillips102@myyahoo.com', note: 'Life Change Activated, joined 2026-10-27' },
  { first: 'Chandra', email: 'chanchans@hotmail.com', note: 'Life Change Activated, joined 2026-10-27' },
  { first: 'Melissa', email: 'julienmelissa@yahoo.com', note: 'Life Change Activated, joined 2026-10-27' },
  { first: 'Renea', email: 'rcrc2016@yahoo.com', note: 'Life Change Activated, joined 2026-10-27' },
  { first: 'Sandra', email: 'sandylhazzard@verizon.net', note: 'Life Change Activated, joined 2026-10-27; second Sandra on the roster' },
  { first: 'Odessa', email: 'o.carter716@gmail.com', note: 'Life Change Activated, paid 2026-10-26, intake 2026-10-27' },
  // Added 2026-11-04 (Joel). Life Beyond the Cuff course buyer, $297 paid
  // 2026-10-30. Her purchase owes her four Wednesday 11:00 AM CT calls on
  // Nov 4, 11, 18 and 25, and she was never put in this file, so she would
  // have silently missed every one of them. SECOND Janie on the roster:
  // 'Janie' at kyquiltergirl@icloud.com is Janie Osborne, a different client.
  { first: 'Janie', email: 'jtmitche_1999@yahoo.com', note: 'Life Beyond the Cuff course, paid 2026-10-30; owed 4 Wednesday calls Nov 4/11/18/25; second Janie on the roster' },
  // Added 2026-11-09 (Joel). Chandra Sawyer's free plus one (Two For One, paid in
  // full 2026-10-24). Named on Chandra's intake; welcome email sent 2026-11-09.
  { first: 'Youlander', email: 'youlander@hotmail.com', note: "Chandra Sawyer's plus one, welcomed 2026-11-09" },
  // Added 2026-11-18 (Joel: "add jason"). Amanda Phillips's free plus one, her
  // husband (Two For One; Amanda paid in full 2026-10-27). Assessment
  // 2026-11-01, welcomed 2026-11-10. Joel reviews any group email that gives
  // health instructions (a cleanse, a fast, salt, water, herbs) before it
  // reaches him.
  { first: 'Jason', email: 'j.juniverse4@gmail.com', note: "Amanda Phillips' plus one (husband); assessment 2026-11-01; welcomed 2026-11-10" },
  // Added 2026-11-18 (Joel: "Add her"). Renea Wiley's free plus one, her best
  // friend (Two For One; Renea paid in full). Named 2026-11-18 after Renea's
  // 1:1; welcome email sent 2026-11-18. No assessment yet.
  { first: 'Lorraine', email: 'lmcknight@brighterhope.info', note: "Renea Wiley's plus one (best friend); welcomed 2026-11-18" },
];
