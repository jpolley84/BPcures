# BACKLOG: candidate changes, scored and ranked

**Score = leak × evidence ÷ effort.** **Bar = 4.0.** When the top open item scores below 4.0, the rounds stop.

- **Leak (1-5):** 5 = home exit (80% of about 3,400 visitors a month leave on screen one). 4 = the results-to-kit step or every buyer's post-purchase screen. 3 = a few dozen high-intent people a month. 2 = small. 1 = cosmetic.
- **Evidence (1-5):** 5 = Joel's numbers plus expert agreement. 4 = Joel's numbers or a hard fact (Stripe, code, a live page). 3 = expert consensus. 2 = one expert or thin data. 1 = opinion.
- **Effort (1-5):** 1 = one file, under an hour. 2 = two or three files. 3 = a new flow or API path. 4 = several systems. 5 = a new system.

Numbers come from `PHASE0.md` unless a row says otherwise. Gem numbers refer to `GEMS.md`.

## Ranked

| Rank | ID | Change | Step | Leak | Evid | Effort | Score | Gems | Status |
|---|---|---|---|---|---|---|---|---|---|
| 1 | E1 | Replace the retired $47 kit link in the six email modules (`api/_drip-emails.js`, `_tier-1-emails.js`, `_tier-2-emails.js`, `_tier-3-emails.js`, `_tier-4-emails.js`, `_tier-lead-emails.js`) with a live offer. Stripe: 51 sessions, 0 paid in 30 days, for a kit the $17 already includes. First find which sends still run. Email text: Joel reads it verbatim before deploy. | Email | 3 | 5 | 2 | **7.5** | 15, 22 | open |
| 2 | H4 | One proof line on the home page from a testimonial with a consent record. If no consented quote exists, mark this item blocked and take the next. | Home | 5 | 3 | 2 | **7.5** | 20 | open |
| 3 | O1 | /oto: replace the "The 100 g pouch is sold out" first screen with a tea offer a buyer can take, inside Joel's 10-21 order (tea primary, free class on a no). No new price and no new charge path; the 150 g bag at its live price is fine. Stripe: 0 tea one-clicks in 30 days; 15 viewers, 1 accept click since 10-21. | /oto | 4 | 5 | 3 | **6.7** | 12, 13, 14, 15 | open |
| 4 | M1 | `/masterclass` still sells "Monday, November 9, 7 PM ET" (`public/masterclass/index.html` lines 175, 187, 388), a class that has passed. Round 03 removed the home bar, but emails, `MasterclassBanner.jsx`, `OtoCompletePage.jsx`, and other pages still link to it. Swap the dated block for the waitlist form (a waitlist version exists at `3c37e30`; `src/lib/nextMasterclass.js` already falls back to the waitlist after `endsAt`). The page names Annie as co-host: change only the date and form block, none of her words, and check that no RestoreHER page loads it. If Joel has a new date, he sets it instead. | Masterclass | 3 | 4 | 2 | **6.0** | 15, 21 | open |
| 5 | T1 | `/welcome`: replace "Shop Steady, $48" (a Stripe Payment Link for the sold-out 100 g pouch) with the live tea offer, and use one guarantee length that matches the product page. | Thank-you | 3 | 4 | 2 | **6.0** | 15, 18 | open |
| 6 | P1 | /pay message match: the results page sells "The Complete BP Reset. All of it." and /pay says "Finally Get Ahead Of the Stress Spike ..." and "Your Sodium Reset Kit" (preview checked round 05). Its stack rows "Your 10-Day Reset Plan, built for your trigger" and "Your Herb Guide for that trigger" (`src/data/kitStack.js`) undersell what the $17 delivers since 2026-08-29: all three corners and the Finale (`api/_kit-manifest.js`). One promise, same words, top of the page; rename the kit and fix those two rows (the $ values stay). Since round 05 the $209 and $17 already match. 23 of 173 kit sessions paid (13.3%). The embedded Stripe form cannot be tested on a preview. | Checkout | 4 | 3 | 2 | **6.0** | 8, 19 | open |
| 7 | Q2 | Quiz copy bugs: Q7 says "Pick ALL that fit you, then tap Next" on a single-answer question with a "See My Results" button; Q3 option F has no letter. | Quiz | 1 | 4 | 1 | **4.0** | 6 | open |
| 8 | R3 | Results page promises "Your full write-up ... is landing in your inbox right now." even when the email capture failed (`TriggerQuizPage.jsx` lines 805 to 808 since round 02 have no `captureFailed` check; the class step later says "our email system hit a snag"). Seen on the round 01 preview. Production shows it only on an API failure. Wrap the line in `!captureFailed`. | Results | 1 | 4 | 1 | **4.0** | 25 | open |
| 9 | Q1 | Squeeze buyers skip the second email ask at the result gate (send the stored email straight to `/api/lead-magnet`). Since round 01 this is every visitor. Only 2 of 150 squeeze finishers dropped there (`PHASE0.md`). | Quiz gate | 2 | 3 | 2 | 3.0 | 6 | below bar |
| 10 | H5 | Desktop home starts the quiz at 9% vs 27% on phones (quiz-first arm). Since round 01 desktop gets the squeeze, so re-measure as squeeze submits per desktop visitor before acting. Cause unknown; needs session replays first. | Home | 2 | 2 | 3 | 1.3 | 24 | below bar |
| - | R4 | Kit card appointment paragraph ends on checking your own numbers at home, knowing which habits move them, and notes for your doctor, not "watching it come down at home". Joel reads the before and after in `ROUNDS.md` round 06. | Results | 4 | 2 | 1 | 8.0 | 18, 25 | done r06 |
| - | R2 | Kit card on the results page states the $209 stack value (`KIT_STACK_TOTAL`), "You pay today $17", and the cost of saying no above the $17 button. Same words as /pay. | Results | 4 | 2 | 1 | 8.0 | 16, 17 | done r05 |
| - | H3 | Squeeze form asks for the email only (first-name field removed). 83% left at the squeeze (914 of 1,099). `/api/capture-lead`, the gate prefill, and every email greeting already handle a blank name. | Home | 5 | 2 | 1 | 10.0 | 3, 6, 24 | done r04 |
| - | H2 | Remove the home top bar "Join the free live masterclass ... Save your seat". Since round 01 it sits above the squeeze form on every visit. It sends every visitor to a class dated Monday, November 9, 2026, which has passed (live page checked 2026-11-11). Second action on the screen; 8 people clicked it 11-10 to 11-11. | Home | 3 | 4 | 1 | 12.0 | 3, 15, 21 | done r03 |
| - | R1 | Keep the loop open after a tea click: tea opens in a new tab and the results page moves on to the $17 kit. | Results | 4 | 3 | 1 | 12.0 | 10, 11 | done r02 |
| - | H1 | End the home A/B: squeeze arm to 100% of `/`, `?sq=0` override kept and unsaved. | Home | 5 | 4 | 1 | 20.0 | 1, 5 | done r01 |

## Joel's calls, not rounds

These need Joel. No round touches them.

1. **Results order.** Kit checkout clicks per results viewer: 18.7% (10-28 to 11-07, kit first) vs 6.8% (11-09 to 11-11, tea first). Kit buys: 9 vs 1. Three days of data; Shopify tea sales from the quiz are not attributed. Keep tea first, or put the kit back first?
2. **Home headline** ("More pills. Same high numbers. Find the cause.") is Joel's 2026-10-27 ruling. Rounds keep it.
3. **`/welcome` gives away every download with no purchase.** The 41 MB complete-kit zip and 22 PDFs return 200 to anyone with the URL. This is access, not conversion.
4. **Preview env vars.** Stripe, PostHog, KV, and Resend keys are on Production only, so preview APIs return 500. Rounds verify every screen on the preview and verify API paths by reading code. Adding Preview-scope env vars in Vercel would let rounds test the gate email, `/pay`, and `/oto` end to end.
5. **Tea guarantee length.** 30 days (results page, confirmation email) vs 60 days (/oto, /pay). Use whatever the live hormoneteas.com product page states; if it states none, Joel picks. Round 05 adds: `/pay` for the $17 kit (preview) shows a "30-day Feel-It-or-Free promise" and says that if you do not feel a difference after the 10-day plan, your money comes back. That guarantees a felt result (gem 18 says guarantee delivery and support, never a medical result). It is refund terms, so a round does not reword it.
6. **The retired $47 Payment Link** stays active by Joel's 2026-10-22 ruling. Old emails in inboxes keep reaching it after E1.

## Re-rank log

Each round appends one line: `Round NN: <what changed in the scores and why>`.

Round 01: H1 done (squeeze to 100%). Added R3 at 4.0 (inbox promise shows after a failed capture, seen on the preview). Q1 and H2 now apply to every visitor; scores unchanged (Q1 drop is still 2 of 150). H5 needs re-measuring because desktop now gets the squeeze. Top open: R1 at 12.0.
Round 02: R1 done (tea opens in a new tab, the page moves on to the kit). Added R4 at 8.0: the kit card line "watching it come down at home" reads as a blood pressure promise; Joel wrote it, so he reads the rewrite. No other score changes: R2 and P1 may gain once kit views after a tea click show up in PostHog (`after_tea`). Top open: H2 at 12.0.
Round 03: H2 done (home top bar to the passed November 9 class removed). Added M1 at 6.0: `/masterclass` itself still sells the passed date and other pages and emails link to it. No other score changes; H3 (email-only squeeze) is now the only action change left on the home screen. Top open: H3 at 10.0.
Round 04: H3 done (squeeze asks for the email only). No new candidates. No score changes: Q1 (skip the second ask at the gate) stays at 3.0, because the gate now asks only for an optional name with the email prefilled; re-score it once PostHog shows gate drop-off for squeeze visitors. R2 and R4 tie at 8.0; R2 ranks first. Top open: R2 at 8.0.
Round 05: R2 done (kit card states $209 value, $17 today, and the cost of saying no). P1 rises from 4.0 to 6.0 (evidence 2 to 3): the preview `/pay` sells "Your Sodium Reset Kit" with per-trigger stack rows, while the $17 has delivered the complete kit since 2026-08-29. The `/pay` "Feel-It-or-Free" result guarantee goes to Joel's calls item 5 (refund terms). Top open: R4 at 8.0.
Round 06: R4 done (kit-card paragraph reworded from a blood pressure result to a process). No new candidates and no score changes: one customer line on the results page still names lowering blood pressure, the hawthorn caution at `TriggerQuizPage.jsx` line 206, and it is a drug-interaction warning, so it stays. E1 and H4 tie at 7.5; E1 ranks first. Top open: E1 at 7.5.
