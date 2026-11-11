# ROUNDS

One entry per round, newest last. Template and rules: `ROUND-RULES.md`.

## Round 00: baseline (2026-11-11)
**Why.** Starting point for every before shot.
**What changed.** Nothing in the funnel. Phase 0 docs only.
**Before / after.** screenshots/r00-home-squeeze-mobile.png
**Verified on https://bpquiz-5j0nvbs6y-joels-projects-48352ae4.vercel.app.** `/`, `/quiz`, `/oto`, `/welcome` return 200. `/api/get-checkout-session` returns 500 (no Production keys on previews).
**Not verified.** Everything API-backed on the preview.
**Joel reads this before deploy.** Nothing.
**Commit.** see `git log`

## Round 01: end the home A/B, every visitor gets the squeeze form (2026-11-11)
**Why.** Home is the biggest leak: 2,251 visitors, 453 quiz starts (20%), PostHog 10-23 to 11-11 (`PHASE0.md`). Half of those visitors still got the arm that captures fewer emails: squeeze 185 of 1,099 (16.8%) vs quiz-first 152 of 1,152 (13.2%), z ≈ 2.4. Kit buyers 4 vs 3, so revenue shows no difference at this size. Gem 1 (revenue first, emails second: revenue ties, emails win) and gem 5 (Joel's data beats Priestley's no-squeeze advice). Expected effect: blended emails per visitor rises from about 15.0% to about 16.8%, about 60 more emails a month at about 3,400 visitors a month (`BACKLOG.md` leak scale). The tradeoff: the quiz-first arm got more quiz finishers (205 vs 150) and slightly more kit checkout clicks (19 vs 17), so fewer people may reach the results offers. Watch revenue per visitor against the $0.30 kill line (gem 1).
**What changed.** `src/pages/QuizFirstHome.jsx` only.
1. `pickArm()` returns `squeeze` for every visitor, including browsers that had saved `quizfirst`. `?sq=0` still shows the quiz-first hero for testing and is no longer saved to `localStorage`, so one test visit cannot stick a browser on the old arm. The comment above it holds the numbers and how to restart the test.
2. `home_variant_viewed` carries a new property `home_test: 'squeeze-100-2026-11-11'`, so PostHog can split the post-change window cleanly.
3. Squeeze inputs get `min-height:46px`. They measured 43 px on a 375 px phone, under the 44 px tap rule, and every visitor now taps them.
No buyer-facing words changed, so no compliance pass was needed.
**Before / after.** screenshots/r01-squeeze100-before-mobile.png → screenshots/r01-squeeze100-after-mobile.png, and screenshots/r01-squeeze100-before-desktop.png → screenshots/r01-squeeze100-after-desktop.png. Before is `/?sq=0`, the arm that goes away; after is plain `/`. Headless Chrome crops the mobile shots at the right edge (its minimum window width); the built-in browser at 375x812 showed the full layout.
**Verified on https://bpquiz-gusuqka7o-joels-projects-48352ae4.vercel.app** (first pass on https://bpquiz-c2h0g0zt2-joels-projects-48352ae4.vercel.app, before the tap-size fix).
1. A browser with `bwbp_home_arm_squeeze_2026_10 = quizfirst` saved loads `/` and gets the squeeze form (eyebrow "Results sent to your inbox", no Question 1).
2. `/?sq=0` shows Question 1 with 5 answers and leaves the key unset (`null`).
3. Squeeze path: empty submit shows "Please enter your first name."; `Test Buyer` / `delivered@resend.dev` submit lands on `/quiz?sq=1` at Question 1 of 7; 7 questions; the gate is prefilled with both values; results show "Your number one trigger is The Sugar Surge." with "Get Steady tea, $60" first.
4. Quiz-first path (`?sq=0`): tap A goes to `/quiz?p=stress` at Question 2 of 7; results name The Stress Spike; tea card first, "No thanks, not the tea" shows "The Complete BP Reset. All of it.", "No thanks" shows "No problem at all. One more free thing." with the class. Joel's order holds.
5. Home links: `/masterclass`, `/privacy`, `/terms` return 200.
6. Sabbath: `/?sabbath=force` and `/?sq=0&sabbath=force` stay open; `/case-review?sabbath=force` shows "Closed for the Sabbath".
7. Phone, 375x812: scroll width 375 (no sideways scroll); name 46 px, email 46 px, button 46 px; button bottom at 529 px and disclaimer bottom at 716 px, all above the 812 px fold. Desktop 1440x900: form, bio, and disclaimer above the fold.
8. Console, errors only: 500s from `/api/capture-lead` and `/api/lead-magnet` plus "lead-magnet capture failed after retry". Expected on a preview (keys are Production only).
**Not verified.**
1. `/api/capture-lead` saving the squeeze lead, and the results email from the gate: preview APIs return 500. The code path is unchanged; the squeeze arm already ran it for 1,099 visitors.
2. PostHog receipt of the new `home_test` property: previews have no PostHog key.
3. Revenue effect: needs the post-deploy window. Query `home_variant_viewed` where `home_test = squeeze-100-2026-11-11`.
**Found, not fixed (new backlog R3).** The results page says "Your full write-up ... is landing in your inbox right now." even when the email capture failed (`TriggerQuizPage.jsx` lines 772 to 775 have no `captureFailed` check). Seen on the preview; on production it shows only when the API fails.
**Joel reads this before deploy.** Nothing a person receives changes. One flag: this ends the 50/50 test you started on 2026-10-22. It is code only (no PostHog flag or experiment). To restart it, restore the old `pickArm()` from the commit before this one.
**Commit.** c41ebe6
