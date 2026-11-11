# HANDOFF

- **State:** Round 02 done. On the results page, both "Get Steady tea, $60" links open hormoneteas.com in a new tab, and the page moves on to the $17 kit with the note "Your tea is open in a new tab". The tea-decline path is unchanged. Round 01 (squeeze for every visitor) is still in. Neither round is on production.
- **Worktree:** `C:/Users/jpoll/Desktop/braveworks-health/.claude/worktrees/bpquiz-cro-rounds`, branch `cro/15-rounds-2026-11`, base `eeee954`.
- **Last preview:** https://bpquiz-i877utoqa-joels-projects-48352ae4.vercel.app (round 02).
- **Last round:** 02. Code commit `98ae2bd`; docs commits follow it.
- **Next item:** H2 in `BACKLOG.md` (score 12.0): remove the home top bar that sends every visitor to a masterclass dated November 9, 2026, which has passed.
- **Next command:** a round agent reads `cro-rounds/ROUND-RULES.md` and starts at step 1.
- **Open Joel flags:**
  1. The six items under "Joel's calls, not rounds" in `BACKLOG.md`.
  2. Round 01 ends the 50/50 home test he started on 2026-10-22 (code only, no PostHog flag). After he ships it, track revenue per visitor on `home_variant_viewed` where `home_test = squeeze-100-2026-11-11`; kill line $0.30.
  3. Round 02 changes the tea yes-path inside his 11-08 order: a tea yes now opens the shop in a new tab and shows the $17 kit behind it. To undo it, revert `98ae2bd`. After he ships it, watch `checkout_clicked` where `after_tea = true`, and tea clicks per results viewer (about 16% now).
  4. Backlog R4: the kit card line "you have been watching it come down at home" reads as a blood pressure promise. It is his copy, so he reads the rewrite before deploy.
- **Background processes:** none.
