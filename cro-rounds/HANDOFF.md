# HANDOFF

- **State:** Round 01 done. The home A/B is ended on this branch: every visitor to `/` gets the squeeze form; `?sq=0` shows the quiz-first hero for testing and is not saved. Squeeze inputs are 46 px tall. Not on production.
- **Worktree:** `C:/Users/jpoll/Desktop/braveworks-health/.claude/worktrees/bpquiz-cro-rounds`, branch `cro/15-rounds-2026-11`, base `eeee954`.
- **Last preview:** https://bpquiz-gusuqka7o-joels-projects-48352ae4.vercel.app (round 01).
- **Last round:** 01. Code commit `c41ebe6`; docs commits follow it.
- **Next item:** R1 in `BACKLOG.md` (score 12.0): keep the loop open after a tea click. It changes the tea yes-path, so flag that for Joel in its write-up. H2 is tied at 12.0 if R1 turns out to need a Joel ruling.
- **Next command:** a round agent reads `cro-rounds/ROUND-RULES.md` and starts at step 1.
- **Open Joel flags:**
  1. The six items under "Joel's calls, not rounds" in `BACKLOG.md`.
  2. Round 01 ends the 50/50 home test he started on 2026-10-22 (code only, no PostHog flag). After he ships it, track revenue per visitor on `home_variant_viewed` where `home_test = squeeze-100-2026-11-11`; kill line $0.30.
- **Background processes:** none.
