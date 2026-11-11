# Phase 0: the bpquiz.com funnel as it is (2026-11-11)

Branch `cro/15-rounds-2026-11`, cut from `eeee954` (the `allin-accelerator-only` tip that production runs from). Venture: BraveWorks RN only.

## 1. The flow, step by step

Sources: the code in this worktree and a buyer walk of bpquiz.com on 2026-11-11 (desktop full, mobile partial).

1. **Home `/`** (`src/pages/QuizFirstHome.jsx`). A 50/50 test since 2026-10-22, sticky per browser (`localStorage bwbp_home_arm_squeeze_2026_10`, `?sq=1` squeeze, `?sq=0` quiz-first).
   - Both arms: a dark top bar "FREE Join the free live masterclass with Joel & Annie, RNs. Save your seat →" to `/masterclass`; headline "More pills. Same high numbers. Find the cause."; Joel photo and one-line ICU bio; disclaimer. No testimonials, no numbers.
   - Squeeze arm: first name + email, button "Start my free quiz →", posts `/api/capture-lead`, then `/quiz?sq=1`.
   - Quiz-first arm: Question 1 inline; a tap goes to `/quiz?p=<key>` at Question 2.
2. **Quiz `/quiz`** (`src/pages/TriggerQuizPage.jsx`, questions in `src/data/triggerQuestions.js`). 7 questions, 5 tap-to-advance, Q6 multi-select "Next", Q7 single answer "See My Results". Bugs: Q7 says "Pick ALL that fit you, then tap Next"; Q3 option F has no letter.
3. **Result gate**, same page: "Your results are ready." First name (optional) + email, "Reveal My Results". Squeeze-arm buyers see it again, prefilled.
4. **Results**, same page, one offer at a time (Joel's ruling 2026-11-08: tea, then kit, then class):
   1. Named trigger, one habit for today, "your full write-up is landing in your inbox".
   2. Tea card: "Start tonight with the tea Joel drinks every day." Button "Get Steady tea, $60" links out to `hormoneteas.com/products/steady` (Shopify). "30-day guarantee." Sticky bar repeats it.
   3. On "No thanks, not the tea": the kit card "The Complete BP Reset. All of it." Button "Get the Complete Kit, $17" to `/pay?tier=corner&corner=<slug>`.
   4. On "No thanks": "No problem at all. One more free thing." One-click masterclass seat.
5. **Checkout `/pay?tier=corner`** (`src/pages/PayPage.jsx`): Stripe embedded checkout, created on page mount. Not loaded in this walk (it creates a live session).
6. **`/oto`** (`src/pages/OtoCompletePage.jsx` + `src/components/TeaOneClickOffer.jsx`): the return URL after a $17 buy. Primary: Steady $48 one-click on the saved card. Since KV `tea:legacy100:left` hit 0 (2026-10-27), every buyer sees "The 100 g pouch is sold out. The 150 g bag ships from our tea shop." and a "Shop Steady 150 g" button that opens Shopify in a new tab. Decline goes to a free class seat, then `/welcome`.
7. **Thank-you `/welcome`**: "Purchase confirmed", the full download library, Skool trial, "Shop Steady, $48" (a Stripe Payment Link for the sold-out 100 g pouch), a $297 case review, the waitlist. It renders the same with no purchase at all.
8. **After purchase, by email**: `api/purchase-confirmation.js` (delivery) and the drip modules. Six modules still set `RESET_KIT_URL` to the retired $47 kit Payment Link `cNieVdeIrca2fDR1sZfnO0k`: `api/_drip-emails.js`, `_tier-1-emails.js`, `_tier-2-emails.js`, `_tier-3-emails.js`, `_tier-4-emails.js`, `_tier-lead-emails.js`.

Sabbath gate: `src/components/SabbathGate.jsx`, allow-list `SELLING_PATHS`. Home and quiz stay open (verified `/?sabbath=force` renders open). `/offer` redirects to the home page in-app, so test the closed state on `/allin?sabbath=force` or `/case-review?sabbath=force`, never on `/pay`. `?sabbath=force` works on any host, including a preview.

## 2. The numbers

PostHog, home-arm visitors 2026-10-23 to 2026-11-11 (person-level, `home_variant_viewed` with `home_arm`):

| Arm | Visitors | Gave email | Started quiz | Finished | Email at gate | Kit checkout click | /pay view | Kit buyers |
|---|---|---|---|---|---|---|---|---|
| Squeeze | 1,099 | 185 (16.8%) at the squeeze | 180 | 150 | 148 | 17 | 17 | 4 |
| Quiz-first | 1,152 | 152 (13.2%) at the gate | 273 | 205 | 152 | 19 | 19 | 3 |

- Mobile is 77% of home visitors (1,742 of 2,251). Desktop quiz-start rate is 9% (18 of 195, quiz-first arm) against 27% on mobile (242 of 907).
- Emails per visitor: squeeze 16.8% vs quiz-first 13.2%, z ≈ 2.4. Kit buyers 4 vs 3: no revenue difference you can see at this size.
- Quiz completion: 78% of answerers reach Q7 (774 answered Q1, 606 answered Q7, all entry points). The quiz is not the leak.

PostHog, results page by day (all entry points): before tea-first (2026-10-28 to 11-07), 219 offer viewers, 41 kit checkout clicks (18.7%), 9 kit buys. After tea-first (2026-11-09 to 11-11), 103 viewers, 16 tea clicks to Shopify, 25 tea declines, 7 kit clicks (6.8%), 1 kit buy. Three days of data; Shopify tea orders from the quiz are not attributed yet.

Stripe (live, read-only list calls, Checkout Sessions and PaymentIntents created since 2026-10-12):
- $17 kit (`tier=corner`) sessions: 173 created, 23 paid (13.3%). Paid by ISO week: 6, 5, 8, 3, then 1 so far in week 46.
- /oto tea one-click (`metadata.flow = tea_one_click`): **0** PaymentIntents in 30 days. PostHog: 15 people saw the /oto tea offer since 2026-10-21, 1 clicked accept.
- Retired $47 kit Payment Link: **51** Checkout Sessions, **0** paid, spread over every day through 2026-11-11.

## 3. The three biggest leaks

1. **Home to quiz start.** 2,251 visitors, 453 started (20%). 80% of the paid and organic traffic leaves on the first screen. Desktop is worst at 9%.
2. **Results page to $17 checkout.** Kit checkout clicks per results viewer fell from 18.7% to 6.8% when the tea moved in front on 2026-11-08 (Joel's ruling). Before that, about 4 of 100 viewers bought the kit. This is Joel's call to keep or change; see the open decision in `BACKLOG.md`.
3. **After the $17 purchase.** The /oto one-click has charged nobody in 30 days (Stripe: 0) because the first thing a new buyer reads is "sold out". The follow-up emails send buyers to a retired $47 kit 51 times a month with 0 sales, for a kit the $17 already includes.

Also seen: /pay converts 13.3% of sessions it creates (Stripe), and `/welcome` unlocks every download with no purchase.

## 4. What was not verified

- Mobile walk of the quiz, gate, and results page (desktop only).
- `/pay`, `/tea-thanks`, `/library`, `/success`, and every Stripe or Shopify destination (not loaded on purpose).
- Shopify tea orders attributed to `utm_source=bpquiz` (Shopify not queried).
- Revenue per visitor by arm: purchase events join to only part of the visitors, so the buyer counts above undercount.
