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

## Round 02: a tea click opens Shopify in a new tab and the results page moves on to the $17 kit (2026-11-11)
**Why.** A tap on "Get Steady tea, $60" sent the buyer to hormoneteas.com in the same tab, so the funnel ended there: she never saw the $17 kit or the free class. Since tea went first, 16 of 103 results viewers clicked the tea (PostHog 11-09 to 11-11, `PHASE0.md`), and none of those 16 saw the kit unless they found the back button. Kit checkout clicks per results viewer fell from 18.7% (kit first, 10-28 to 11-07) to 6.8% (tea first). Gem 11 (keep the buying loop open; a click that leaves the funnel must not end it) and gem 10 (Joel's order stays: tea, then kit, then class). Expected effect: the tea clickers (about 16% of results viewers) now see the kit too. If they click the kit at the 18.7% rate the kit-first page got, that adds about 3 kit clicks per 100 results viewers, which lifts the kit click rate from 6.8% toward about 9.8%. Shopify tea orders should not drop, because the tea link still goes to the same page with the same UTM tags.
**What changed.** `src/pages/TriggerQuizPage.jsx` only.
1. Both tea links (the card and the sticky bar) open in a new tab (`target="_blank" rel="noopener"`).
2. A tea click fires `quiz_tea_clicked` with a new property `opens: 'new-tab'`, then, 150 ms later (so the link opens first), moves the page to the kit step and scrolls the kit into view with an instant scroll. The page CSS sets smooth scrolling, and a smooth scroll stalled in this test pane, so the code asks for an instant one.
3. On that path the kit step opens with a note, and the kit card label changes. The tea-decline path is unchanged ("While that lands in your inbox").
4. `checkout_clicked` now carries `after_tea: true|false`, so PostHog can count kit clicks that come after a tea click.
5. The kit "No thanks" still goes to the free class, and "Actually, let me see the kit again" still works. The order is still tea, then kit, then class.
Compliance: the five greps from `vault-feedback/implement.md` on the new words returned 0 hits each (NEWSTART foods and practices, cure and treat claims, venture names, the Triangle order, em dashes). No promise about blood pressure.
**Before / after.** No PNGs this round. This state takes taps (7 answers, the gate, then the tea tap), and headless Chrome cannot tap. The built-in browser shows what changed:
- Before, on https://bpquiz-gusuqka7o-joels-projects-48352ae4.vercel.app: both "Get Steady tea, $60" links had `target=""` (same tab). Tapping one would leave the funnel.
- After, on https://bpquiz-i877utoqa-joels-projects-48352ae4.vercel.app: both links have `target="_blank"`. After a tap, the tab shows the note "YOUR TEA IS OPEN IN A NEW TAB" 12 px from the top of the screen, then "THE REST OF YOUR PLAN" above "The Complete BP Reset. All of it.", and the sticky bar now reads "Get the Complete Kit, $17".
**Verified on https://bpquiz-i877utoqa-joels-projects-48352ae4.vercel.app** (first pass on https://bpquiz-nuvp8fjwa-joels-projects-48352ae4.vercel.app, before the scroll fix). In every test, a capture-phase listener cancelled the Shopify navigation, so no tab opened on hormoneteas.com. React's click handler still ran.
1. `?sq=1`, phone 375x812: 7 answers, then the gate with `Test Buyer` / `delivered@resend.dev`. Result: "Your number one trigger is The Stress Spike." Tea card tap: URL `utm_content=stress-card`. The page moved to the kit, scrollY 755, note top 12 px, scroll width 375 (no sideways scroll). Tap heights: tea 57 px, kit card button 83 px, kit "No thanks" 53 px, sticky kit 56 px. All are 44 px or more.
2. First pass, phone: Sugar Surge result, tea tap, then the kit "No thanks" showed "No problem at all. One more free thing." with "Join the next masterclass". "Actually, let me see the kit again" brought back the note and "THE REST OF YOUR PLAN". "Get the Complete Kit, $17" went to `/pay?tier=corner&corner=sugar` on the preview.
3. Desktop: a tap on the sticky-bar tea link (`utm_content=sodium-sticky` on the first pass, `sleep-sticky` on the second) moved the page to the kit. On the second preview scrollY was 567 and the note sat 12 px from the top; the note named "the Midnight Drift". On the first preview the smooth scroll stalled at scrollY 0, which is why the scroll is now instant.
4. `?sq=0`, phone: tap A on home went to `/quiz?p=stress`, the home key stayed `null`, and the result was The Stress Spike. "No thanks, not the tea" showed the kit with the old label "WHILE THAT LANDS IN YOUR INBOX" and no note. The decline path is unchanged.
5. Sabbath: `/?sabbath=force` stays open. `/case-review?sabbath=force` shows "Closed for the Sabbath". `/quiz` is not in `SELLING_PATHS` and did not change.
6. Console, errors only: 500s from the preview APIs and "lead-magnet capture failed after retry". Both are expected, because the keys are on Production only.
7. `npm run build` passes, with 10 prerendered routes and 0 failures. `npx eslint src/pages/TriggerQuizPage.jsx` reports 1 error, `react-refresh/only-export-components` at line 17 (`export const TRIGGERS`). The same error shows on the base commit, so this round did not cause it.
**Not verified.**
1. A real new tab opening on hormoneteas.com. Each test cancelled it on purpose to keep Shopify sessions clean. `target="_blank"` on a plain link is standard browser behavior.
2. In-app browsers (TikTok, Facebook, Instagram). Some open a `_blank` link in the same webview. There the buyer still leaves the page, and on return the kit shows only if the webview kept the page in memory. That is no worse than before.
3. PostHog receipt of `opens` and `after_tea`: previews have no PostHog key.
4. Whether tea orders hold: Shopify orders from `utm_source=bpquiz` are not attributed yet (`PHASE0.md`).
5. `/pay` beyond the route: the Stripe form needs Production keys.
**Joel reads this before deploy.** No email changes. One flag on your 11-08 order: the order stays tea, then kit, then class, but the tea "yes" now opens the tea shop in a new tab and shows the $17 kit behind it. A buyer who says yes to the tea now sees the kit too. Today she sees nothing after the tea. If you want a tea yes to end the funnel, revert `98ae2bd`. After you ship it, watch two numbers in PostHog: `checkout_clicked` where `after_tea = true`, and tea clicks per results viewer, which should stay near 16%.
**Commit.** 98ae2bd
