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

## Round 03: remove the home top bar that sent every visitor to the passed November 9 masterclass (2026-11-11)
**Why.** Since round 01, every home visitor sees a dark top bar, "FREE Join the free live masterclass with Joel & Annie, RNs. Save your seat →", above the squeeze form. It links to `/masterclass`, which still sells "Monday, November 9, 7 PM ET" (`public/masterclass/index.html` lines 175 and 187, and the live page checked 2026-11-11 per `BACKLOG.md`). That class has passed. The bar was also a second action on a screen where 83% of visitors leave at the squeeze (`BACKLOG.md` H3), and 8 people clicked it on 11-10 to 11-11 (`BACKLOG.md` H2). Gem 3 (one clear action per screen; removing a second button counts as the change), gem 15 (never show a buyer an offer they cannot take, including a past date), and gem 21 (real deadlines only). Expected effect: those visitors stay on the squeeze form instead of landing on a dead class page, and the form sits 12 px higher on a phone. The free class still reaches every quiz finisher as the last results step, inside Joel's 11-08 order.
**What changed.** `src/pages/QuizFirstHome.jsx` only.
1. The `<a className="qfh-banner" href="/masterclass">` bar and its `home_masterclass_banner_clicked` event are gone. A comment in its place says why and how to restore it from git once a new class date is set.
2. The 21 lines of banner CSS are gone. The column layout stays, so `.qfh-body` (photo and form) still fills the screen and the form stays centered.
No words were added, so no compliance pass was needed. The headline is unchanged (Joel's 2026-10-27 ruling).
**Before / after.** screenshots/r03-nobar-before-mobile.png → screenshots/r03-nobar-after-mobile.png, and screenshots/r03-nobar-before-desktop.png → screenshots/r03-nobar-after-desktop.png. Before is round 02's preview; after is this round's. Headless Chrome crops the mobile shots at the right edge (its minimum window width); the built-in browser at 375x812 showed the full layout.
**Verified on https://bpquiz-5mbunblhs-joels-projects-48352ae4.vercel.app.**
1. Home `/`, phone 375x812: no `.qfh-banner` element, 0 links to `/masterclass`; the only links left are `/privacy` and `/terms`. Scroll width 375 (no sideways scroll). Name, email, and button are each 46 px tall. The button bottom sits at 517 px (529 px before) and the disclaimer bottom at 704 px, both above the 812 px fold.
2. Squeeze path (`?sq=1`): an empty submit shows "Please enter your first name."; `Test Buyer` / `delivered@resend.dev` lands on `/quiz?sq=1` at Question 1 of 7; 7 questions; the gate is prefilled with both values; the result reads "Your number one trigger is The Stress Spike." with "Get Steady tea, $60" first. "No thanks, not the tea" shows "The Complete BP Reset. All of it."; its "No thanks" shows "No problem at all. One more free thing." with "Join the next masterclass →". Joel's order holds.
3. Quiz-first path (`?sq=0`), phone: 5 answers, each 53 px tall, no bar. Tap A goes to `/quiz?p=stress` at Question 2 of 7, the home key stays `null`, and the result is The Stress Spike with the tea first.
4. Links: `/privacy` 200, `/terms` 200. `/masterclass` still returns 200 for anyone who reaches it from elsewhere.
5. Sabbath: `/?sabbath=force` stays open with the squeeze form. `/case-review?sabbath=force` shows "Closed for the Sabbath".
6. Desktop 1024x768 (pane) and 1440x900 (headless): the photo fills the left column from top to bottom, and the form and disclaimer sit above the fold (disclaimer bottom 650 px of 768).
7. Console, errors only: 500s from the preview APIs and "lead-magnet capture failed after retry". Both are expected, because the keys are on Production only.
8. `npm run build` passes, with 10 prerendered routes and 0 failures. `npx eslint src/pages/QuizFirstHome.jsx` reports 0 problems.
**Not verified.**
1. `/api/capture-lead` and the gate email: preview APIs return 500. This round did not touch either path.
2. PostHog: previews have no PostHog key. After deploy, `home_masterclass_banner_clicked` should drop to 0 and squeeze submits per home visitor (`squeeze_email_submitted` ÷ `home_variant_viewed` where `home_test = squeeze-100-2026-11-11`) should hold or rise.
3. The results-page class step on a live server: its one-click posts to `/api/masterclass-register`, which needs Production keys. `src/lib/nextMasterclass.js` says that after `endsAt` (2026-11-10 01:30 UTC) the button stops naming a date and saves her to the waitlist; read in code, not run.
**Found, not fixed (new backlog M1).** `/masterclass` itself still sells the passed Monday, November 9 class, and its success message says "See you Monday, November 9 at 7 PM Eastern." Emails and other pages still link to it. A waitlist version of the page exists in git (`3c37e30`).
**Joel reads this before deploy.** Nothing a person receives changes. One flag: you pointed this bar at `/masterclass` on 2026-10-27. It is gone because the page it opens sells a class that has passed. When you set the next class date, restore the bar from the commit before `9ed3d35`, or tell a round to.
**Commit.** 9ed3d35

## Round 04: the home squeeze asks for the email only (2026-11-11)
**Why.** Since round 01 every home visitor gets the squeeze form, and 83% of squeeze visitors left without giving an email: 914 of 1,099 (PostHog 10-23 to 11-11, `PHASE0.md`). The form asked for two things, a first name and then the email, and refused to go on without the name ("Please enter your first name."). We need only the email: the results email, the drip, and the class one-click all run on it, and every email already greets "Hey there," or "Friend," when the name is blank (`api/lead-magnet.js` lines 81, 329, and 870 to 872; `api/_tier-lead-emails.js` line 162). Gem 3 (one clear action per screen; removing something counts), gem 24 (phone first: one less box to tap and type on a 375 px screen), and gem 6 (do not ask for more than you need before the value). Expected effect: more squeeze submits per home visitor than the 16.8% baseline. Joel has no field-count number of his own, so the size of the lift is unknown; judge it on `squeeze_email_submitted` ÷ `home_variant_viewed` where `squeeze_fields = email-only-2026-11-11`, and on revenue per visitor against the $0.30 kill line (gem 1). The tradeoff: fewer first names on file. The result gate still offers "First name (optional)", and `api/lead-magnet.js` line 704 writes that name onto the lead record, so names keep coming from anyone who types one there.
**What changed.** `src/pages/QuizFirstHome.jsx` only.
1. The "First name" input, its state, and the "Please enter your first name." check are gone. The form is one email box (now `inputMode="email"` for the phone keyboard) and the "Start my free quiz →" button.
2. `/api/capture-lead` gets `firstName: ''`. The endpoint already accepts that (`clean()` returns `''`), and on a later capture it fills a blank name (`existing.firstName || normFirst`).
3. `localStorage.bwbp_squeeze` saves `{ name: '', email }`, so the result gate prefills the email and leaves "First name (optional)" empty. `MasterclassNextButton.jsx` already handles a blank name.
4. `home_variant_viewed` and `squeeze_email_submitted` carry a new property `squeeze_fields: 'email-only-2026-11-11'`, so PostHog can split the email-only window. `home_test` is unchanged, so round 01's query still works.
5. A dated comment above the constant holds the numbers and how to undo it.
No words were added; the only text removed is the name box and its error. No compliance pass was needed. The headline is unchanged (Joel's 2026-10-27 ruling).
**Before / after.** screenshots/r04-emailonly-before-mobile.png → screenshots/r04-emailonly-after-mobile.png, and screenshots/r04-emailonly-before-desktop.png → screenshots/r04-emailonly-after-desktop.png. Before is round 03's preview; after is this round's. Headless Chrome crops the mobile shots at the right edge (its minimum window width); the built-in browser at 375x812 showed the full layout.
**Verified on https://bpquiz-6z3v0wgog-joels-projects-48352ae4.vercel.app.**
1. Home `/`, phone 375x812, cleared storage: the form holds 1 input (type `email`, `inputMode` `email`, placeholder "Your best email", 46 px tall) and the button (46 px). Button bottom 491 px (517 px in round 03) and disclaimer bottom 678 px (704 px), both above the 812 px fold. Scroll width 375 (no sideways scroll). Links: `/privacy` 200, `/terms` 200, nothing else.
2. An empty submit and a `bad-email` submit both show "Please enter a valid email." and stay on the page.
3. Squeeze path: `delivered@resend.dev` lands on `/quiz?sq=1` at Question 1 of 7. Storage: `bwbp_squeeze` = `{"name":"","email":"delivered@resend.dev"}`, `bwbp_lead_email` set. `/api/capture-lead` was called (500 on the preview, expected). 7 questions; the gate shows "First name (optional)" empty and the email prefilled. With `Test Buyer` typed in, the result reads "Your number one trigger is The Stress Spike." with both "Get Steady tea, $60" links (`target=_blank`). "No thanks, not the tea" shows "The Complete BP Reset. All of it."; its "No thanks" shows "No problem at all. One more free thing." with "Join the next masterclass →". Joel's order holds.
4. Quiz-first path (`?sq=0`), phone: Question 1 with 5 answers (52.7 px, 52.7 px, 52.7 px, 52.7 px, 44 px tall). Tap A goes to `/quiz?p=stress` at Question 2 of 7; the home key stays `null`. Gate submitted with the name left blank: the result is The Stress Spike, tea first, and no "undefined" or "null," shows on the page.
5. Sabbath: `/?sabbath=force` stays open with the one-field form. `/case-review?sabbath=force` shows "Closed for the Sabbath".
6. Desktop 1024x768 (pane) and 1440x900 (headless): scroll width 1024, one input, button bottom 490 px, disclaimer bottom 624 px of 768.
7. Console, errors only: 500s from the preview APIs and "lead-magnet capture failed after retry". Both are expected, because the keys are on Production only.
8. `npm run build` passes, with 10 prerendered routes and 0 failures. `npx eslint src/pages/QuizFirstHome.jsx` reports 0 problems.
**Not verified.**
1. `/api/capture-lead` writing a lead with a blank first name, and the gate email: preview APIs return 500. Read in code: `clean('')` returns `''`, and the record is written the same way.
2. The emails a nameless lead receives: read in code, not sent. See below.
3. PostHog receipt of `squeeze_fields`: previews have no PostHog key.
4. The lift itself: needs the post-deploy window.
**Joel reads this before deploy.** No email copy changes. One effect on what people receive: a squeeze lead who leaves "First name (optional)" blank at the result gate now gets the no-name versions that already exist in code. Today the squeeze forces a name, so they rarely go out from this path.
- Results email subject. With a name: `Here's your result, Test` → without: `The trigger driving your numbers up` (`api/lead-magnet.js` lines 870 to 872).
- Results email first line. With a name: `Hey Test,` → without: `Hey there,` (`api/lead-magnet.js` line 81).
- Tips email greeting. With a name: `Test,` → without: `Friend,` (`api/lead-magnet.js` line 329).
- Drip emails. With a name: `Hi Test,` → without: `Hi there,` (for example `api/_tier-lead-emails.js` line 162).
To undo, restore the name input from the commit before `73cada3`.
**Commit.** 73cada3

## Round 05: the results kit card states the $209 value and the cost of saying no above the $17 button (2026-11-11)
**Why.** The kit card on the results page asked for $17 without ever saying what the kit is worth. The buyer first saw a value only after the click, on `/pay`, which lists eleven documents worth $209. Since tea went first, 7 of 103 results viewers clicked the kit (6.8%), down from 41 of 219 (18.7%) when the kit came first (PostHog 11-09 to 11-11 and 10-28 to 11-07, `PHASE0.md`). Gem 17 (Myron: price is the result of value stated plainly; name the cost of saying no) and gem 16 (price shows on offer screens only, after the value). Expected effect: more kit clicks per kit-card viewer, because the $17 now sits under a $209 anchor and the same two numbers meet her again on `/pay`. Joel has no anchor test of his own, so the size of the lift is unknown. Judge it on `checkout_clicked` where `kit_card = value-anchor-2026-11-11`, against kit-card views (`quiz_tea_declined` plus `quiz_tea_clicked`). The tradeoff: the in-card button sits about 220 px lower on a phone. The sticky bar keeps "Get the Complete Kit, $17" on screen the whole time.
**What changed.** `src/pages/TriggerQuizPage.jsx` only.
1. A small white box between the four checklist rows and the in-card button. Row 1: "Real value of the eleven documents" and `$209`. Row 2, in bold clay: "You pay today" and `$17`. Under them: "Saying no costs nothing today. It also means more of what you are doing now, and that is what brought you to this quiz."
2. Both numbers come from `src/data/kitStack.js` (`KIT_STACK_TOTAL`, `KIT_PRICE`), so they cannot drift from `/pay`. The labels are the words `/pay` uses. No strikethrough, per the 2026-07-26 rule in `PayPage.jsx`.
3. The in-card button reads from `KIT_PRICE` and still renders "Get the Complete Kit, $17".
4. The fine print under the button changes from "One time $17 for the whole thing. Yours right away. No subscription, nothing else to buy." to "One payment. Yours right away. No subscription, nothing else to buy." The box above it now states the price.
5. `checkout_clicked` and `kit_offer_declined` carry a new property `kit_card: 'value-anchor-2026-11-11'`.
6. The "watching it come down at home" line (backlog R4) is unchanged. It is Joel's copy and its own item.
Compliance: the five greps from `vault-feedback/implement.md` on the new words returned 0 hits each (NEWSTART foods and practices; cure, treat, lower-your-blood-pressure, and medication claims; venture names; the Triangle order; em dashes). The new words make no promise about blood pressure and say nothing about medication.
**Before / after.** screenshots/r05-kitvalue-before-mobile.png → screenshots/r05-kitvalue-after-mobile.png, and screenshots/r05-kitvalue-before-desktop.png → screenshots/r05-kitvalue-after-desktop.png. Each shot is the kit card after "No thanks, not the tea", scrolled so the in-card button sits just above the sticky bar. Headless Chrome cannot tap, so a small CDP (Chrome DevTools Protocol) script answered the 7 questions, filled the gate, and tapped the tea decline. The script is `cro-rounds/tools/kitshot.mjs`, so later rounds can reuse it. Before is round 04's preview; after is this round's.
**Verified on https://bpquiz-5zawi6y7z-joels-projects-48352ae4.vercel.app** (first pass on https://bpquiz-ez0barypi-joels-projects-48352ae4.vercel.app, before the label fix).
1. Squeeze path (`?sq=1`), phone 375x812, cleared storage: `delivered@resend.dev` in the squeeze lands on `/quiz?sq=1` at Question 1 of 7. After 7 questions the gate shows "First name (optional)" empty with the email prefilled; `Test Buyer` typed in. The result reads "Your number one trigger is The Sugar Surge." with "Get Steady tea, $60" first. "No thanks, not the tea" shows the kit card with the new box.
2. First pass: on a 375 px phone "You pay today, one time" wrapped onto two lines and the box stood 234 px tall. The label is now "You pay today", the same as `/pay`, and the box is 205 px: row 1 is 53 px (the label wraps once), row 2 is 42 px, and the cost line is 85 px.
3. Quiz-first path (`?sq=0`), phone: Question 1 shows 5 answers. Tap C goes to `/quiz?p=sodium` at Question 2 of 7, and the home key stays `null`. The result is The Sodium Trap, tea first. The kit card shows the box, and its label still reads "While that lands in your inbox".
4. Kit card buttons: in-card "Get the Complete Kit, $17" is 83 px tall, the kit "No thanks" is 53 px, and the sticky "Get the Complete Kit, $17" is 57 px. All are 44 px or more. "No thanks" shows "No problem at all. One more free thing." with "Join the next masterclass →". "Actually, let me see the kit again" brings the card back. The in-card button then goes to `/pay?tier=corner&corner=sodium` on the preview.
5. Message match on `/pay` (preview): it shows the same "Real value of the eleven documents $209" and "You pay today $17". Its Stripe form shows "Checkout is briefly unavailable", which is expected without Production keys.
6. Phone: scroll width 375 (no sideways scroll). Desktop 1440x900 (headless): scroll width 1440, each row on one line, and the box, button, and fine print above the sticky bar.
7. Sabbath: `/?sabbath=force` stays open with the squeeze form and the 2026-10-27 headline. `/case-review?sabbath=force` shows "Closed for the Sabbath". `/quiz` is not in `SELLING_PATHS` and did not change.
8. Console, errors only: two 500s from the preview APIs and "lead-magnet capture failed after retry". Both are expected, because the keys are on Production only.
9. `npm run build` passes, with 10 prerendered routes and 0 failures. `npx eslint src/pages/TriggerQuizPage.jsx` reports 1 error, `react-refresh/only-export-components` at line 23 (`export const TRIGGERS`). Round 02 found the same error on the base commit; it moved from line 17 to 23 because of the new import and constant.
**Not verified.**
1. PostHog receipt of `kit_card`: previews have no PostHog key.
2. The Stripe form on `/pay` and the purchase after it: preview keys are missing, and production checkout stays unloaded on purpose.
3. The lift itself: needs the post-deploy window.
4. The kit card after a tea click (round 02's path). The box sits inside the same card and renders on both paths, but this round tapped only the tea decline, to keep Shopify sessions clean.
**Found, not fixed.**
1. `/pay` sells "Your Sodium Reset Kit", with stack rows "Your 10-Day Reset Plan, built for your trigger" and "Your Herb Guide for that trigger". Since 2026-08-29 the $17 delivers the complete kit (`api/_kit-manifest.js`), which is what the results card says. Folded into backlog P1.
2. `/pay` shows a "30-day Feel-It-or-Free promise" and says that if you do not feel a difference, your money comes back. That guarantees a felt result, against gem 18, and its 30 days clash with the 60 days `PHASE0.md` records for `/pay`. It is refund terms, so it goes to Joel (backlog "Joel's calls" item 5).
**Joel reads this before deploy.** No email copy changes. A buyer on the results page now reads these new words on the kit card, above the $17 button:
- "Real value of the eleven documents" `$209`
- "You pay today" `$17`
- "Saying no costs nothing today. It also means more of what you are doing now, and that is what brought you to this quiz."
- Fine print before: "One time $17 for the whole thing. Yours right away. No subscription, nothing else to buy." After: "One payment. Yours right away. No subscription, nothing else to buy."
The $209 is the same sum `/pay` already shows. No price changed. To undo, revert `e7c2518`.
**Commit.** e7c2518

## Round 06: the kit card's appointment picture ends on home numbers and notes for the doctor, not on numbers coming down (2026-11-11)
**Why.** The first paragraph of the kit card, read right above the $17 button, ended "You already know roughly what it is going to say, because you have been watching it come down at home. That is what this is for." That sells the kit as the thing that brings blood pressure down: a medical result, which gem 18 (guarantee delivery and support, never a medical result) and gem 25 (compliance is a security bug) rule out, and which round rules step 5 forbids ("no promise that anything lowers blood pressure"). Every kit-card viewer reads it: 25 tea declines plus 16 tea clicks of 103 results viewers in three days, about 40% (PostHog 11-09 to 11-11, `PHASE0.md`). Backlog R4, score 8.0. Expected effect: the same risk-free picture of the next appointment, with a payoff the kit really delivers: her own home readings, which habits move them, and notes for the doctor (the "Bring This To Your Doctor sheets" row in the same card). The kit click rate should hold; the gain is a card that no reader, platform, or regulator can read as a cure claim. Joel wrote the old line, so he reads the new one before deploy.
**What changed.** `src/pages/TriggerQuizPage.jsx` only.
1. The first kit-card paragraph keeps Joel's opening two sentences and his closing "That is what this is for." The middle sentence changes from a result (numbers coming down) to a process (checking her own numbers, knowing what moves them, walking in with notes).
2. A dated comment above the paragraph records the old words, the reason, and the gems.
3. `KIT_CARD_VERSION` stays `value-anchor-2026-11-11`. Rounds 05 and 06 ship together, so one version covers both card changes.
4. `cro-rounds/tools/kitshot.mjs` takes an optional 6th argument `top`, which keeps the card headline and first paragraph in the shot instead of scrolling to the button.
Compliance: the five greps from `vault-feedback/implement.md` on the new paragraph returned 0 hits each (NEWSTART foods and practices; cure, treat, heal, reverse, lower-your-blood-pressure, medication, diagnose, prescribe, and guarantee; venture names; the Triangle order; em dashes). An extra grep for "come down", "drop", and "lower blood pressure" across `TriggerQuizPage.jsx` finds one customer line: line 206, "hawthorn can lower blood pressure more, so tell your doctor you drink it." That is a drug-interaction caution, not a promise, so it stays. The other hits are this round's code comment.
**Before / after.** screenshots/r06-cuffline-before-mobile.png → screenshots/r06-cuffline-after-mobile.png, and screenshots/r06-cuffline-before-desktop.png → screenshots/r06-cuffline-after-desktop.png. Each shot is the top of the kit card after "No thanks, not the tea" (Stress Spike result), taken with `node cro-rounds/tools/kitshot.mjs <preview> <png> 390 844 mobile top` and `1440 900 desktop top`. Before is round 05's preview; after is this round's. On a 390 px phone the paragraph grows from 7 lines to 8.
**Verified on https://bpquiz-8jwid7ivf-joels-projects-48352ae4.vercel.app.**
1. Squeeze path (`?sq=1`), phone 375x812, cleared storage: the home shows the 2026-10-27 headline and an email-only squeeze, button 46 px tall at 445 px from the top. `delivered@resend.dev` lands on `/quiz?sq=1` at Question 1 of 7. Seven answers reach the gate with the email prefilled; `Test Buyer` typed in. The result reads "Your number one trigger is The Sugar Surge." with "Get Steady tea, $60" first. Both tea links point to `hormoneteas.com/products/steady?utm_source=bpquiz...` with `target="_blank"`, 57 px tall (read, not clicked, to keep Shopify sessions clean).
2. "No thanks, not the tea" shows the kit card under "WHILE THAT LANDS IN YOUR INBOX". The first paragraph reads, word for word, the new text below. The old words "come down" appear nowhere on the page.
3. Kit card buttons: in-card "Get the Complete Kit, $17" 83 px, kit "No thanks" 53 px, sticky "Get the Complete Kit, $17" 57 px. All are 44 px or more. Kit "No thanks" shows "No problem at all. One more free thing." with "Join the next masterclass →"; "Actually, let me see the kit again" brings the card back with the new paragraph.
4. Quiz-first path (`?sq=0`), phone: Question 1 shows 5 answers. Tap A goes to `/quiz?p=stress` at Question 2 of 7, and the home key stays `null`. The result is The Sodium Trap, tea first; the decline shows the kit card with the new paragraph.
5. Phone: scroll width 375 on the home and the results page (no sideways scroll). Desktop 1440x900 (headless): scroll width 1440; the paragraph sits on 4 lines.
6. Sabbath: `/?sabbath=force` stays open with the squeeze form. `/case-review?sabbath=force` shows "Closed for the Sabbath". `/quiz` is not in `SELLING_PATHS` and did not change.
7. Console, errors only: five 500s from the preview APIs and "lead-magnet capture failed after retry" twice. All expected, because the keys are on Production only.
8. `npm run build` passes, with 10 prerendered routes and 0 failures. `npx eslint src/pages/TriggerQuizPage.jsx` reports the known 1 error, `react-refresh/only-export-components` at line 23 (`export const TRIGGERS`), from the base commit.
**Not verified.**
1. The in-card kit button's trip to `/pay` on the preview. The permission classifier blocked the click this round. The code is unchanged: the button calls `navigate(\`/pay?tier=corner&corner=${t.slug}\`)` (`TriggerQuizPage.jsx` line 507), and round 05 saw it reach `/pay?tier=corner&corner=sodium` on the preview.
2. The kit card after a tea click (round 02's path). The paragraph sits in the same card on both paths; the tea link was not clicked, to keep Shopify sessions clean.
3. Any effect on kit clicks: needs the post-deploy window. Judge it with round 05's `kit_card` property.
**Joel reads this before deploy.** No email changes. One paragraph of your kit-card copy on the results page changes. A buyer reads it right above the $17 button.
- Before: "Picture the next appointment. The cuff goes on, and for the first time in years you are not bracing. You already know roughly what it is going to say, because you have been watching it come down at home. That is what this is for."
- After: "Picture the next appointment. The cuff goes on, and for the first time in years you are not bracing. You have been checking your own numbers at home, you know which of your habits move them, and you walk in with notes for your doctor. That is what this is for."
Why: "watching it come down" promises a lower blood pressure reading. The new middle sentence describes what the kit gives her (home numbers, what moves them, the doctor sheets) and promises no reading. To undo, revert `30dede6`.
**Commit.** 30dede6
