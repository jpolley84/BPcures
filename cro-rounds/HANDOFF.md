# HANDOFF

- **State:** Round 03 done. The home page has no top bar now; the squeeze form is the only action on screen one. The bar sent every visitor to `/masterclass`, which still sells the passed Monday, November 9 class. Rounds 01 (squeeze for every visitor) and 02 (tea opens in a new tab, the page moves on to the $17 kit) are still in. None of the three rounds is on production.
- **Worktree:** `C:/Users/jpoll/Desktop/braveworks-health/.claude/worktrees/bpquiz-cro-rounds`, branch `cro/15-rounds-2026-11`, base `eeee954`.
- **Last preview:** https://bpquiz-5mbunblhs-joels-projects-48352ae4.vercel.app (round 03).
- **Last round:** 03. Code commit `9ed3d35`; docs commits follow it.
- **Next item:** H3 in `BACKLOG.md` (score 10.0): the squeeze form asks for the email only (drop the first-name field). Check first what reads `firstName` (`/api/capture-lead`, the result gate prefill, the `lead-magnet.js` greeting) and keep a safe fallback.
- **Next command:** a round agent reads `cro-rounds/ROUND-RULES.md` and starts at step 1.
- **Open Joel flags:**
  1. The six items under "Joel's calls, not rounds" in `BACKLOG.md`.
  2. Round 01 ends the 50/50 home test he started on 2026-10-22 (code only, no PostHog flag). After he ships it, track revenue per visitor on `home_variant_viewed` where `home_test = squeeze-100-2026-11-11`; kill line $0.30.
  3. Round 02 changes the tea yes-path inside his 11-08 order: a tea yes now opens the shop in a new tab and shows the $17 kit behind it. To undo it, revert `98ae2bd`. After he ships it, watch `checkout_clicked` where `after_tea = true`, and tea clicks per results viewer (about 16% now).
  4. Round 03 removes the home bar he pointed at `/masterclass` on 2026-10-27. When he sets the next class date, restore the bar from the commit before `9ed3d35`.
  5. Backlog M1: `/masterclass` still sells the passed November 9 class to anyone who reaches it from emails or other pages. A round can swap in the waitlist form, or Joel sets a new date.
  6. Backlog R4: the kit card line "you have been watching it come down at home" reads as a blood pressure promise. It is his copy, so he reads the rewrite before deploy.
- **Background processes:** none.
