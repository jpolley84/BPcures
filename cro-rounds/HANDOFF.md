# HANDOFF

- **State:** Round 04 done. The home squeeze asks for the email only; the first-name box is gone, and the result gate still offers "First name (optional)". Rounds 01 (squeeze for every visitor), 02 (tea opens in a new tab, the page moves on to the $17 kit), and 03 (home top bar removed) are still in. None of the four rounds is on production.
- **Worktree:** `C:/Users/jpoll/Desktop/braveworks-health/.claude/worktrees/bpquiz-cro-rounds`, branch `cro/15-rounds-2026-11`, base `eeee954`.
- **Last preview:** https://bpquiz-6z3v0wgog-joels-projects-48352ae4.vercel.app (round 04).
- **Last round:** 04. Code commit `73cada3`; docs commits follow it.
- **Next item:** R2 in `BACKLOG.md` (score 8.0): the results-page kit card states the stack values from `src/data/kitStack.js` and the cost of staying the same before the $17. R4 (8.0, Joel's kit-card line) ties and ranks second; both sit on the same card, so a round can check R4's line while it is there but changes only one thing.
- **Next command:** a round agent reads `cro-rounds/ROUND-RULES.md` and starts at step 1.
- **Open Joel flags:**
  1. The six items under "Joel's calls, not rounds" in `BACKLOG.md`.
  2. Round 01 ends the 50/50 home test he started on 2026-10-22 (code only, no PostHog flag). After he ships it, track revenue per visitor on `home_variant_viewed` where `home_test = squeeze-100-2026-11-11`; kill line $0.30.
  3. Round 02 changes the tea yes-path inside his 11-08 order: a tea yes now opens the shop in a new tab and shows the $17 kit behind it. To undo it, revert `98ae2bd`. After he ships it, watch `checkout_clicked` where `after_tea = true`, and tea clicks per results viewer (about 16% now).
  4. Round 03 removes the home bar he pointed at `/masterclass` on 2026-10-27. When he sets the next class date, restore the bar from the commit before `9ed3d35`.
  5. Backlog M1: `/masterclass` still sells the passed November 9 class to anyone who reaches it from emails or other pages. A round can swap in the waitlist form, or Joel sets a new date.
  6. Backlog R4: the kit card line "you have been watching it come down at home" reads as a blood pressure promise. It is his copy, so he reads the rewrite before deploy.
7. Round 04 drops the squeeze first-name box. A squeeze lead who also leaves the gate name blank gets the no-name email versions that already exist: subject "The trigger driving your numbers up" instead of "Here's your result, <name>", and "Hey there," instead of "Hey <name>,". Full list in `ROUNDS.md` round 04. To undo, restore the name input from the commit before `73cada3`. After he ships it, compare `squeeze_email_submitted` ÷ `home_variant_viewed` where `squeeze_fields = email-only-2026-11-11` against 16.8%.
- **Background processes:** none.
