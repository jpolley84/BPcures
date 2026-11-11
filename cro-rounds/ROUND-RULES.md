# Round rules (every round agent reads this first)

You are one round of up to 15. You are a fresh agent. You make **one** verified change to the bpquiz.com funnel, then hand off. Venture: BraveWorks RN only.

## Where you work

- Worktree: `C:/Users/jpoll/Desktop/braveworks-health/.claude/worktrees/bpquiz-cro-rounds`, branch `cro/15-rounds-2026-11`. Every path below is relative to it.
- Never edit, build, or deploy from `C:/Users/jpoll/Desktop/braveworks-health/bpquiz-site`. Other sessions work and ship production from there.
- Never switch branches, merge, rebase, push, or open a PR. Never run `vercel --prod`, `vercel deploy --prod`, `--target production`, `vercel promote`, or `vercel alias`. Production is Joel's to ship.
- Read first, in order: `cro-rounds/HANDOFF.md`, `cro-rounds/PHASE0.md`, `cro-rounds/GEMS.md`, `cro-rounds/BACKLOG.md`, `cro-rounds/ROUNDS.md`.

## Hard lines (stop and log, never work around)

1. **No sends.** No email, SMS, DM, post, or comment. Never run a `scripts/send-*` file, a cron URL, or any command with `--send`, `--live`, `--go`, `--execute`, or `--apply`.
2. **No money moves.** No new price, price change, refund, coupon, or new charge path (no new charge endpoint, no new Stripe Price or Payment Link). No Stripe, Shopify, or KV writes. Existing charge code may be re-pointed only to an offer that already sells at that price today.
3. **No settings.** Never change Vercel env vars or project settings, `vercel.json` crons, PostHog flags or experiments, DNS, or credentials.
4. **Joel's rulings stay:** results order tea, then $17 kit, then free class (2026-11-08); /oto tea primary, free class on a no (2026-10-21); the $47 kit stays killed and its Stripe links stay active (2026-10-22); the home headline (2026-10-27); Sabbath allow-list `SELLING_PATHS` (2026-11-02). Work inside them. If the top item needs one changed, mark it "needs Joel" in `BACKLOG.md` and take the next item.
5. **Never touch Annie's sites, copy, or lists:** anything `restoreher*`, the `steady-shopify-theme/`, `minoritypossible-site/`, or RestoreHER audiences.
6. **Email copy** may change in code only. Paste the full verbatim before and after text in `ROUNDS.md` under "Joel reads this before deploy".
7. **Never load production checkout:** no `https://bpquiz.com/pay`, `/allin/pay`, `/payment`, `checkout.stripe.com`, `buy.stripe.com`, or `hormoneteas.com` cart. Loading them creates live sessions. `/pay` on the preview is safe (it has no Stripe key).

## The round, step by step

1. **Pick.** Take the top `open` item in `BACKLOG.md`. If it scores below the bar (4.0), do not change code: append a "Stopped" entry to `ROUNDS.md`, commit the docs, and return `status: "stopped"`.
2. **State it.** One paragraph at the top of your `ROUNDS.md` entry: the leak, its number with source, the gem, the expected effect.
3. **Before shots.** Screenshot the current state from the last preview URL in `HANDOFF.md` (never production, so PostHog stays clean):
   `"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --hide-scrollbars --window-size=390,844 --virtual-time-budget=6000 --screenshot="C:\Users\jpoll\Desktop\braveworks-health\.claude\worktrees\bpquiz-cro-rounds\cro-rounds\screenshots\rNN-<slug>-before-mobile.png" "<preview URL + path>"`
   Repeat with `--window-size=1440,900` and `-desktop`. For a state that needs taps (results page, /oto), drive the built-in browser and write what you saw instead.
4. **Change one thing, boldly.** Copy, flow, layout, or interface on one funnel step. Removing something counts and is preferred on a crowded screen. Reverting an earlier round is allowed when it is the best move; say why with numbers. Keep the change in the JSX and `src/data/*.js`, never an HTML export.
5. **Compliance.** For any words a buyer reads, run the `copy-compliance-critic` agent if the Agent tool is available; otherwise run the five greps in `C:/Users/jpoll/.claude/skills/vault-feedback/implement.md` yourself. NEWSTART on every word (honey, bee pollen, propolis, and box breathing are fine). Stress, Sugar, Sodium. No promise that anything lowers blood pressure; never "stop your medication". Fix every defect.
6. **Build.** `npm run build` must pass (it runs the postbuild prerender scripts). Run `npx eslint <files you touched>`.
7. **Preview.** `vercel deploy --yes` from the worktree (run in the background, up to 10 minutes). Take the `https://bpquiz-*.vercel.app` URL it prints, or read it from the Vercel deployments list.
8. **Verify like a picky buyer on the preview**, with the built-in browser (`mcp__Claude_Browser__*`):
   - every link and button on the page you changed;
   - the quiz end to end on `?sq=1` and `?sq=0`, name `Test Buyer`, email `delivered@resend.dev`;
   - Sabbath: `/?sabbath=force` stays open, `/case-review?sabbath=force` shows the closed gate, and any selling page you touched gates too;
   - phone: `resize_window` preset `mobile`, reload, check above the fold, no sideways scroll, 44 px taps; then preset `desktop`;
   - console: `read_console_messages` with `onlyErrors`.
   Preview APIs return 500 because the keys live on Production only. The gate email, `/pay` Stripe form, `/oto` order lookup, and class sign-up therefore fail on the preview; that is expected. Verify those paths by reading the code, and list them under "not verified".
9. **Fix what you broke** before the round ends. Re-deploy and re-check.
10. **After shots** of the same views from the new preview, named `-after-`.
11. **Commit** only the files you changed plus `cro-rounds/`: `git add <files> cro-rounds && git commit -m "CRO round NN: <one-line change>"` with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` at the end of the message.
12. **Write it up.** Append to `ROUNDS.md` (template below). Re-rank `BACKLOG.md`: mark your item `done rNN`, re-score anything your change or your findings affect, add new candidates you found with scores, and add one line to the re-rank log. Refresh `HANDOFF.md` (state, last preview URL, last commit, next item, open Joel flags). Commit the docs.
13. **Return** the structured result. `top_remaining_score` is the score of the top `open` item after your re-rank.

## ROUNDS.md entry template

```
## Round NN: <change in one line> (YYYY-MM-DD)
**Why.** <leak, number + source, gem #, expected effect>
**What changed.** <files and what each now does>
**Before / after.** screenshots/rNN-...-before-mobile.png → screenshots/rNN-...-after-mobile.png (and desktop)
**Verified on <preview URL>.** <each check and its result>
**Not verified.** <each item and why>
**Joel reads this before deploy.** <verbatim copy for anything a person receives, or "nothing">
**Commit.** <hash>
```

Write every report per `~/.claude/rules/communication.md`: answer first, second person, active voice, present tense, plain words, no hype, numbered steps, sourced numbers.
