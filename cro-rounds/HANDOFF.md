# HANDOFF

- **State:** Round 05 done. The results-page kit card shows "Real value of the eleven documents $209", "You pay today $17", and one cost-of-saying-no line above the $17 button, in the same words `/pay` uses. Rounds 01 (squeeze for every visitor), 02 (tea opens in a new tab, the page moves on to the $17 kit), 03 (home top bar removed), and 04 (squeeze asks for the email only) are still in. None of the five rounds is on production.
- **Worktree:** `C:/Users/jpoll/Desktop/braveworks-health/.claude/worktrees/bpquiz-cro-rounds`, branch `cro/15-rounds-2026-11`, base `eeee954`.
- **Last preview:** https://bpquiz-5zawi6y7z-joels-projects-48352ae4.vercel.app (round 05).
- **Last round:** 05. Code commit `e7c2518`; docs commits follow it.
- **Next item:** R4 in `BACKLOG.md` (score 8.0): reword the kit-card line "you have been watching it come down at home" (`src/pages/TriggerQuizPage.jsx` line 889) to a process line. It is Joel's copy, so the round pastes the before and after under "Joel reads this before deploy". E1 (7.5) and H4 (7.5) follow.
- **Next command:** a round agent reads `cro-rounds/ROUND-RULES.md` and starts at step 1.
- **Tool for tapped states:** headless Chrome cannot tap, so round 05 drove it over CDP (Chrome DevTools Protocol) with a Node script that answers the quiz, fills the gate, taps the tea decline, and screenshots the kit card. The script is `cro-rounds/tools/kitshot.mjs`. Run it from any folder: `node cro-rounds/tools/kitshot.mjs <preview URL> <out.png> 390 844 mobile`, or `1440 900` for desktop. It loads `/quiz?sq=0`, never production checkout.
- **Open Joel flags:**
  1. The six items under "Joel's calls, not rounds" in `BACKLOG.md`. Item 5 now also holds the `/pay` "30-day Feel-It-or-Free promise", which guarantees a felt result.
  2. Round 01 ends the 50/50 home test he started on 2026-10-22 (code only, no PostHog flag). After he ships it, track revenue per visitor on `home_variant_viewed` where `home_test = squeeze-100-2026-11-11`; kill line $0.30.
  3. Round 02 changes the tea yes-path inside his 11-08 order: a tea yes now opens the shop in a new tab and shows the $17 kit behind it. To undo it, revert `98ae2bd`. After he ships it, watch `checkout_clicked` where `after_tea = true`, and tea clicks per results viewer (about 16% now).
  4. Round 03 removes the home bar he pointed at `/masterclass` on 2026-10-27. When he sets the next class date, restore the bar from the commit before `9ed3d35`.
  5. Backlog M1: `/masterclass` still sells the passed November 9 class to anyone who reaches it from emails or other pages. A round can swap in the waitlist form, or Joel sets a new date.
  6. Backlog R4: the kit card line "you have been watching it come down at home" reads as a blood pressure promise. It is his copy, so he reads the rewrite before deploy.
  7. Round 04 drops the squeeze first-name box. A squeeze lead who also leaves the gate name blank gets the no-name email versions that already exist. Full list in `ROUNDS.md` round 04. To undo, restore the name input from the commit before `73cada3`. After he ships it, compare `squeeze_email_submitted` ÷ `home_variant_viewed` where `squeeze_fields = email-only-2026-11-11` against 16.8%.
  8. Round 05 adds new buyer-facing words on the kit card (verbatim in `ROUNDS.md` round 05). To undo, revert `e7c2518`. After he ships it, compare `checkout_clicked` where `kit_card = value-anchor-2026-11-11` against kit-card views, against the 6.8% kit clicks per results viewer baseline.
- **Background processes:** none.
