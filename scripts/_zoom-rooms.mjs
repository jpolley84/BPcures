// SINGLE SOURCE OF TRUTH for Zoom rooms in BraveWorks emails.
//
// WHY THIS FILE EXISTS
// On 2026-08-03 two sessions sent two different Zoom links for the SAME 7pm
// event: 10 coaching clients were pointed at the old standing group room while
// 496 masterclass registrants got the real one. Nobody was wrong on purpose;
// there was simply no shared definition, so each script hardcoded whatever the
// last conversation happened to mention. Import from here instead of pasting a
// URL into a new script.
//
// RULES
//   1. Every BraveWorks event runs on EASTERN time. Write "Eastern" in copy,
//      never bare "7pm", and never "Central" (a 7pm-Central mistake already
//      cost an apology broadcast to 496 people on 2026-08-03).
//   2. Never reuse a RETIRED room. assertLiveRoom() throws if you try.
//   3. Adding a room? Put it here first, then import it.

// The live room. Scheduled 2026-08-09 for the BRING HER BACK Masterclass and
// now the standing BraveWorks room. Passcode is embedded in the link, waiting
// room OFF so a few hundred people can walk straight in.
export const ZOOM_MAIN = 'https://us06web.zoom.us/j/82851715003?pwd=lIUouxtODo0AbyAf9MV7fFYtr1XKwL.1';

// Life Change Accelerator coaching room (Wednesdays 11:00 AM Central). Joel
// confirmed 2026-10-21 this is the standing Accelerator room, separate from
// ZOOM_MAIN. Passcode is embedded in the link.
export const ZOOM_ACCELERATOR = 'https://us06web.zoom.us/j/89350950543?pwd=toPU7vNDWN5Hgib57aZ4EyxrIH1cB2.1';
export const ZOOM_ACCELERATOR_ID = '893 5095 0543';

// Retired rooms — kept ONLY so the guard below can recognize and reject them.
// Do not send these to anyone. Historical scripts that already sent them are
// left untouched on purpose; rewriting a sent email's source is a lie.
export const RETIRED_ROOMS = {
  '81541901408': 'Old standing group room. RETIRED 2026-08-03 by Joel after the double-booking incident.',
  '81893444167': 'Personal room belonging to a named individual, so the host name showed on every recording. RETIRED 2026-08-09 by Joel.',
};

// Call this before sending any link built from a variable.
export function assertLiveRoom(url) {
  for (const [id, why] of Object.entries(RETIRED_ROOMS)) {
    if (String(url).includes(id)) {
      throw new Error(`Zoom room ${id} is RETIRED and must not be emailed. ${why} Use ZOOM_MAIN from scripts/_zoom-rooms.mjs.`);
    }
  }
  return url;
}
