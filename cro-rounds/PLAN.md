# PLAN: 15 conversion rounds on bpquiz.com

Goal: raise conversion on the bpquiz.com funnel, one verified change per round, up to 15 rounds, stopping early when the top backlog item scores below 4.0.

1. **Phase 0, research (Commander, done 2026-11-11).** `PHASE0.md` (flow, numbers, three leaks), `GEMS.md` (25 rules), `BACKLOG.md` (scored), `ROUND-RULES.md`, `vault-evidence.md`.
2. **Phase 1, rounds 1 to 15.** A workflow runs them in order. Each round is a new Opus 5.5 agent that follows `ROUND-RULES.md`, then a Sonnet buyer check walks its preview. On a failed check, one Opus repair agent fixes the round or reverts it.
3. **Phase 2, Joel.** Joel reads `ROUNDS.md`, the "Joel reads this before deploy" blocks, and the "Joel's calls" list in `BACKLOG.md`, then decides what merges and ships. Nothing reaches production before that.

Finish line: `ROUNDS.md` has an entry for every round run, ending in either round 15 or a "Stopped" entry, and every round has a commit on `cro/15-rounds-2026-11`.
