---
title: Vault feedback, bpquiz funnel rules for 15 conversion rounds
venture: braveworks-rn
date: 2026-11-11
question: "Which rules should guide 15 rounds of conversion changes to the bpquiz.com funnel?"
evidence_pack: pack-A.md to pack-E.md in this folder (scratch run)
tags: [vault-feedback]
---

# Rules for 15 rounds of bpquiz.com conversion changes

**Answer.** Run the 15 rounds as one change per round, judged on revenue per visitor first and emails per visitor second, because your own data shows emails alone misled you before. Keep the order you set on 2026-11-08 (tea, then $17 kit, then free class) and the /oto order you set on 2026-10-21 (tea, then free class) until a round proves otherwise. The biggest gap is measurement: the vault has no squeeze-vs-quiz-first result, no tea-first results-page result, and no /oto take rate.

Lane: this skill (new design and plan), with the playbooks `funnel-page`, `offer-and-price`, and `tea-sales` read in full. Scratch run: pack files and this report sit in the scratchpad folder; no vault output, Downloads copy, or CHANGELOG line was written.

## 1. Your own numbers and rulings, by funnel step

Playbook drift to know first: `_playbooks/funnel-page.md` (updated 2026-09-14) says "Keep the letter as the homepage." You overrode that on 2026-08-27 (quiz-first home) and 2026-10-22 (squeeze test). Joel's later rulings win. All three playbooks predate every ruling below.

**Home**
- Letter (A) vs quiz-first (B), 2026-07-21 to 2026-09-14: A 9,007 visitors, 83 buyers, 0.92 per 100, $0.38 per visitor. B 2,305 visitors, 13 buyers, 0.56 per 100, $0.13 per visitor. Split not 50/50, so directional. (`results/raw/offer-and-price-tests#w0`, pulled 2026-09-14)
- Earlier read, 2026-07-21: B out-led A by 36% on leads (272 vs 200) but sent 25% of offer viewers to checkout vs 56% for A. Revenue before 07-21 is unusable. (auto-memory `project_ab_test_homepage_2026-07-16.md`)
- Jul 20-31 squeeze vs letter: squeeze 22.0% gave email vs 7.8%, but revenue per visitor $0.31 vs $0.38, p about 0.67. Quiz emails earned $4.18 each vs $0.71 for squeeze emails. This is a code comment in `src/pages/QuizFirstHome.jsx` (dated 2026-08-27), not a results row.
- Quiz-first ship ruling 2026-08-27 with kill line: revert if revenue per visitor stays under $0.30 after three weeks (same file).
- Squeeze test: "name and email to start the quiz. lets see if this increases our email list building." 50/50 since 2026-10-22, kill line $0.30 per visitor, read by PostHog `home_arm`. No result is in the vault. (`project_quiz_squeeze_ab_2026-10-22.md`)
- 2026-10-27 homepage ruling: banner to `/masterclass`, new headline, no question count (`project_masterclass_waitlist_home_refresh_2026-10-27.md`).
- 2026-11-02 ruling: opt-ins, home, and quiz stay open on the Sabbath; only selling pages gate (`project_bpquiz_sabbath_gate.md`).
- Live check 2026-11-11: `https://bpquiz.com/?sq=1` shows the squeeze arm exactly as the code reads. I did not open `/masterclass`, `/oto`, or `/pay`. The browser pane's tab state was shared and unreliable.

**Quiz**
- Completion 76% to 83% of starters; email capture 53% (June), 59% (July), 68% (August), 58% (Sept 1-14). (`results/raw/lead-capture-by-month#w0`, pulled 2026-09-14)
- Checkout clicks fell from 506 (August) to 82 (Sept 1-14). Same file.
- Quiz is 7 questions, all multi-select, shared by both arms (code `src/data/triggerQuestions.js`; 5 scored, 1 belief, 1 spend question).
- DM-tagged traffic produced 61% of quiz starts and 59.5% of email captures in a 30-day window, before ManyChat was canceled 2026-09-26 (`braveworks-rn/wiki/manychat-delivery-economics#w1907`, wiki paraphrase). After the cancel, new drip subscribers fell and comment-gate captures went 243 to 0 (`project_monthly_performance_review_2026-10-21.md`, report dated 2026-10-21).

**Results page** (code `TriggerQuizPage.jsx`; Joel's order ruling 2026-11-08)
- Ruling: tea first ($60, link out to hormoneteas.com), on no the $17 kit, on no the free class (`project_masterclass_waitlist_home_refresh_2026-10-27.md`, 11-08 update). No row measures this order.
- 2026-07-17 ruling: offer comes before result content because only 8% scrolled to the $17 button (code comment).
- $17 kit: 645 units, $10,614 net, 27.0% of BraveWorks net, 1% refund by dollars. Steady tea: 108 units, $6,024, 15.3%, 6% refund. Accelerator: 24 units, $16,402, 41.7%, 10% refund. 14 of 21 offers each made under 1%. (`results/raw/best-and-worst-offers.md`, pulled 2026-09-14)
- Kit buyers: 10.9% bought a second product within one hour (64 of 586), 12.6% within 30 days; 21 bought tea within 90 days; average net spend $40.63. (`results/raw/ascension-front-end-to-second-purchase.md`, pulled 2026-09-14)
- Tea on Shopify has no ad tracking, so a click to hormoneteas.com cannot be tied to a sale in PostHog (`_playbooks/tea-sales.md`, checked 2026-09-15). The vault has no Shopify orders after mid-August (`results/raw/sales-by-product-by-month-braveworks-rn.md`).

**/oto**
- Ruling 2026-10-21 22:00 CT: "switch the upsell from 17 to the tea instead of the 47 kit. kill the kit." Free class is the downsell. Why: the $47 kit had 137 unpaid sessions and 0 sales in 30 days. Retired Stripe links stay active, do not re-ask (2026-10-22). (`project_oto_tea_primary_masterclass_downsell_2026-10-21.md`)
- Stock guard: the $48 one-click works only while KV `tea:legacy100:left` is above 0. Joel set it to 0 on 2026-10-25, so /oto should show the sold-out branch (150 g, hormoneteas.com). I did not read KV. This means the "$48 one-click" may not be what buyers see. Verify before any /oto round.
- Tea $48 vs $60 full split 08-16 to 09-14: $48 15 of 795 visitors, $1.19 per visitor; $60 8 of 746, $0.92; p = 0.19 conversion, 0.59 revenue, not proven. You went $60-only on 09-14 (`_playbooks/tea-sales.md`, corrected 2026-09-15). The older "$1.11 vs $1.10 tie" in `results/raw/offer-and-price-tests#w0` is superseded.
- Take rates for the tea one-click and the class seat: not measured. Events exist (`oto_viewed`, `oto_accepted`, `offer` and `placement` props); no export is in the vault.
- 2026-07-16 earlier /oto: $27 complete upgrade plus $48 tea. The $27 retired 2026-08-29 because the $17 kit already delivers the complete kit.

**Checkout**
- $16.99 to $17 (2026-07-01) and compare-at removal (2026-07-04) sit three days apart; cannot be credited. PostHog purchases before 2026-07-13 undercount about 50%. (`results/raw/offer-and-price-tests#w0`)
- 5 lifetime disputes, all $17 kits (2026-08-24 ruling); the refunds file lists 9 BraveWorks disputes by 2026-09-14 (`results/raw/refunds-and-disputes.md`). Do not touch `/pay` in a live test: loading it creates a Stripe session.
- Guarantee copy conflict: results-page tea says 30-day, /oto says 60-day; unverified which the Shopify 150 g carries (`project_oto_tea_primary_masterclass_downsell_2026-10-21.md`, "Still open").

**Thank-you pages**
- 2026-11-08 ruling: one-click free class button on 13 React thank-you pages, source `next-masterclass-oneclick`; seats go to the 2026-11-09 class until 01:30Z 11-10, then waitlist. Four places must change when a class date is set (`project_masterclass_waitlist_home_refresh_2026-10-27.md`). After 2026-11-10 the class has passed; check the live state.
- Open conflict: `_masterclass-enroll.js` still sends "every Monday night" confirmations (same file).
- Class outcomes: masterclass registrants (1,087) bought at 7.5% in window, $13,899 ($17 kit x72, upgrade x24, tea x18); paid challenge cohort 12.2% in window; free challenge 2.5%; Sept waitlist (201) 1.0%. (`results/raw/masterclass-and-challenge-results.md`, pulled 2026-09-14)
- Newest results row: discovery calls, 2026-10-27: 1 call booked, showed, closed, $2,000, source masterclass (`results/raw/discovery-calls.md`). One call proves nothing.

**Post-purchase email**
- All marketing sequences paused 2026-09-21 ("rebuilding everything from scratch"): lead arc, $17 buyer arc, evergreen, flash. Purchase and seat confirmations still run (`project_all_sequences_paused_2026-09-21.md`). The audit it names says the quiz-lead arc touched 53 of 91 charges in 30 days (`~/Downloads/Nurture-Sequences-2026-09-21.pdf`, 2026-09-21; I did not open the PDF).
- Claudette onboarding live 2026-11-11: kit buyers get no Day 0, only a day-1 "did it open" check; every clinical line attributed to Joel (`project_buyer_automation_claudette_2026-11-11.md`).
- Rule: every BraveWorks email carries an offer (`feedback_every_email_carries_an_offer_2026-08-16.md`).
- Confirmation-email P.S. says "30-day guarantee" vs 60-day on /oto (same open conflict).
- Masterclass blast 2026-09-14 listed 6 sales, $582 on each venture's send: that is the same 6 sales, count them once (`results/raw/email-campaigns-and-72h-sales#w1437`, both ventures).

## 2. What the experts say

### A. Daniel Priestley (leads on the quiz)
- Funnel shape: landing page with hook, then questions, then results customized to the answers. (`daniel-priestley/raw/youtube/2025-12-14-my-biggest-wins-of-2025-and-how-you-can-copy-them-8uxHIWoPyEw#551`)
- Question design: 10 to 50 yes-or-no questions, then a report on what to improve. (`daniel-priestley/raw/youtube/2023-08-06-your-product-is-not-making-money-daRJ__3ky9w#451`) A few revealing questions flag the buyer worth your time. (`daniel-priestley/raw/youtube/2023-10-01-make-money-with-these-4-products-AcDACphe0Qc#772`)
- Results page: the report carries recommendations and the next step; a scorecard bridges content to a warm signal. (`daniel-priestley/raw/youtube/2024-03-31-get-1000-s-of-warm-leads-from-social-media-step-by-step-tH4sesBtALQ#1651`)
- No squeeze: give a positive experience that lets people reach their own conclusion, do not apply pressure. (`daniel-priestley/raw/youtube/2026-01-10-the-marketing-strategy-for-1-million-in-2026-pzmItMP1UwE#527`)
- Signals of demand: name an official capacity, then generate 5 to 10 times more leads than that. (`daniel-priestley/raw/youtube/2024-09-15-5-steps-to-avoid-the-bad-economy-and-grow-your-business-w61NXrYIx6Y#64`) Signal-collection campaigns (scorecard, waitlist, registration) ask for interest, not a sale. (`daniel-priestley/raw/youtube/2025-07-06-the-business-lesson-everyone-forgets-after-day-one-gownAV1XFmw#504`)
- Waitlist: an MVP is a waitlist, with a few key questions on entry. (`daniel-priestley/raw/youtube/2025-09-04-give-me-29-minutes-and-i-ll-teach-you-to-make-1-million-72a1PjnZFIM#311`)
- Scarcity that works is constrained supply with excess demand, first come first served. (`daniel-priestley/raw/youtube/2026-10-31-if-you-don-t-understand-microeconomics-you-don-t-understand-business-cZSkucl4Png#1438`)
- Interview example (speaker unconfirmed, a guest-style show): a coach sold 12 places in 3 days after 150 signals. (`daniel-priestley/raw/youtube/2024-12-22-use-my-system-to-get-fully-booked-with-dream-clients-TCmX8hNqBpo#514`) Do not use it to settle a disagreement.
- Fit check: bpquiz has no capacity number. The free Monday class is not capacity-limited, so "oversubscribed" language would be false today.

### B. Alex Hormozi
- Guarantee: the seller has done it a hundred times, so shift risk to the seller. (`alex-hormozi/raw/youtube/2022-11-06-this-one-equation-will-make-you-rich-5MHQr-Z17Hc#w4250`) A guarantee is one component of risk reversal, not the only one. (`alex-hormozi/raw/youtube/2025-04-17-4-ways-to-get-ahead-of-99-of-people-s7QA1TJKlbQ#w2103`)
- Anchor: a price far above your menu frames every later number, and big numbers early help. (`alex-hormozi/raw/youtube/2024-12-03-the-3-fastest-ways-i-know-to-grow-any-business-ovL6Z5z0jxQ#w4739`)
- Downsell: step down in small moves (remove commitment, then price). (`alex-hormozi/raw/youtube/2020-10-27-how-to-close-everyone-downselling-like-a-pro-alex-hormozi-gza5RtQCVsA#w1185`) A cheaper way to solve the same need keeps the buyer. (`alex-hormozi/raw/youtube/2021-04-20-6-hacks-to-make-more-money-increase-ltv-without-more-customers-Q2VUuUGfpNY#w1445`)
- LTV is raised by price, then resells, upsells, cross-sells, downsells. (`alex-hormozi/raw/youtube/2021-10-04-never-lower-your-prices-BZQtuK-ucDM#w1195`)
- Upsell right after the first purchase via a problem reveal. This chunk sits in a multi-speaker video with no marker inside it, so treat as speaker unconfirmed: `alex-hormozi/raw/youtube/2025-08-17-100m-money-models-live-launch-6_CCutkM11g#w6997`.

### C. Russell Brunson
- Keep the buying loop open on upsell pages: no "thank you for your order." (`russell-brunson/raw/youtube/2019-11-22-sales-funnel-strategy-7-simple-hacks-to-get-your-sales-funnel-to-convert-Ip59Qbv6J_w#545`)
- Order-form bump between card number and submit, an impulse add-on, covers ad spend. (`russell-brunson/raw/youtube/2019-11-22-sales-funnel-strategy-7-simple-hacks-to-get-your-sales-funnel-to-convert-Ip59Qbv6J_w#493`)
- Upsell and downsell pages must look different from page to page, or buyers think they are looping and leave; the no-thanks link should carry some pain. (`russell-brunson/raw/youtube/2025-01-08-how-this-funnel-sold-100-000-books-step-by-step-breakdown-qptxHJGDD74#1278`)
- Landing page: simple plus curiosity; one test raised show-up from about 14-15% to 30%. (`russell-brunson/raw/youtube/2018-10-24-the-secret-to-a-high-converting-landing-page-in-2019-1tIHdFPMh4g#237`)
- Front of the value ladder sells the new opportunity. (`russell-brunson/raw/youtube/2025-08-15-i-paid-3500-for-a-lost-course-on-elite-marketing-i-m-exposing-it-all-Z7xm5gRCzjk#494`)
- Thank-you page offer wall: the Brunson show passages (`russell-brunson/raw/youtube/2020-01-23-russell-brunson-hosts-the-first-ever-marketing-secrets-live-show-ep-1-DUXCGMW9cnk#3858`) have no speaker labels. The same teaching sits in the solo video above.

### D. Myron Golden
- Never reveal price before value; if you do the answer is "no". (`myron-golden/raw/youtube/2024-06-23-the-hidden-reasons-people-don-t-buy-from-you-oTfYRaUkkoI#797`)
- A price is the result of value that is measurable, desirable, and stated clearly. (`myron-golden/raw/youtube/2023-02-17-high-ticket-sales-price-justification-mKU-ChYI7Nc#0`)
- When people lower price, the real problem is perceived value too low. (`myron-golden/raw/youtube/2024-06-23-the-hidden-reasons-people-don-t-buy-from-you-oTfYRaUkkoI#645`)
- Compare the price of "no" as much as the price of "yes". (`myron-golden/raw/youtube/2025-03-31-8-secrets-to-an-8-figure-business-without-spending-money-on-ads-xPJ7bp38WWY#2337`)
- Fit check: his examples are $350,000 programs. Use the principle (value before price, cost of staying the same), never the numbers, at $17 and $60.

### E. Dan Kennedy and Harry Dry
- Kennedy: a deadline is the most basic urgency-builder; keep it real. (`copywriting/raw/books/kennedy-ultimate-sales-letter/13-chapter-7#w1918`) Test one headline, photo, offer, bonus, or guarantee at a time against another. (`copywriting/raw/books/kennedy-ultimate-sales-letter/16-chapter-10#w245`) Checklist: list the reasons not to respond and answer them. (`copywriting/raw/books/kennedy-ultimate-sales-letter/14-chapter-8#w488`)
- Bly (added lens): "Lose 19 Pounds in Three Weeks" beats "Lose Weight Fast." (`copywriting/raw/books/bly-copywriters-handbook/09-2-writing-to-get-attention#w2632`) Testimonials use the customer's own words, unpolished. (`copywriting/raw/books/bly-copywriters-handbook/09-2-writing-to-get-attention#w1900`)
- Ed Lawrence (added): a bad headline names what you do; a good one promises a result. (`ed-lawrence/raw/youtube/2025-10-20-everything-i-learned-about-youtube-L95oDKoWr44#5524`) Headline, then proof, then problem. (`ed-lawrence/raw/youtube/2025-10-20-everything-i-learned-about-youtube-L95oDKoWr44#2299`)
- Harry Dry: no corpus in the vault. The only trace is a wiki line, "Proof is named + concrete (Harry Dry + Kennedy): Tufts 7.2 mmHg, 1,247 women" (`braveworks-rn/wiki/brand-voice-and-compliance#w0`, wiki paraphrase). Do not cite him as a source.
- Caples is OCR: paraphrase only. Whitman not used.

## 3. Disagreements

1. **Priestley vs your own letter test (no squeeze, quiz first) on the home page.** Your numbers: letter $0.38 per visitor vs quiz-first $0.13 (2026-09-14); squeeze emails earn $0.71 vs $4.18 for quiz emails (2026-08-27 code comment). Resolved by your numbers: judge squeeze vs quiz-first on revenue per visitor with the $0.30 kill line. Priestley's "do not squeeze" has no data against it yet; the squeeze arm is untested in the vault.
2. **Myron vs your `funnel-page` playbook on price placement.** Myron: value before price. Playbook: price in the first screen. Your data (letter with price above the fold won) supports the playbook for cold home traffic. It is silent on the results page, where the quiz result already is the value. Resolved by your numbers for home, open for results.
3. **Hormozi vs Macy McNeely (Salesgirls) on the word "guarantee" for health offers.** Hormozi (`alex-hormozi/raw/youtube/2022-11-06-this-one-equation-will-make-you-rich-5MHQr-Z17Hc#w4250`) says shift risk; Macy says drop the word where results depend on the buyer (`salesgirls/raw/youtube/2025-02-06-5-phrases-killing-your-sales-what-to-say-instead-hFal10nq478#231`, cited from the playbook; verify below). Your refunds: coaching 10%, tea 6%, $17 kit 1%. Supports Macy for coaching. For a $17 kit the data supports a plain guarantee. Guarantee delivery and access, never a pressure number.
4. **Hormozi (price anchor, high first) vs your /oto ruling (tea $48, then free class).** Hormozi: `alex-hormozi/raw/youtube/2024-12-03-the-3-fastest-ways-i-know-to-grow-any-business-ovL6Z5z0jxQ#w4739`. Your ruling: kit $47 had 0 sales in 137 sessions. Resolved by your ruling; no anchor tier is justified at your volume.
5. **Brunson (offer wall on the thank-you page, keep loop open) vs your Sabbath and no-pressure rulings.** Brunson's pages push another offer; you already put the free class on 13 thank-you pages. Data silent. Keep the free class as the only add; test before a paid wall.
6. **Priestley (oversubscribe, cap and waitlist) vs your waitlist rows.** Sept waitlist 201 registrants, 1.0% bought; free challenge 2.5% vs paid 12.2% (`results/raw/masterclass-and-challenge-results.md`). Supports "a signal alone does not sell" and Ed's shelf-life warning, not the oversubscribed claim without a real cap.
7. **Priestley (10 to 50 questions) vs a short quiz.** Your 7 questions complete at 76% to 83%. Supports a short quiz; silent on whether more questions would raise results trust. (Hormozi's lighter-ask tradeoff appears only inside the topic article `_topics/funnels-and-ascension/quizzes-and-scorecards.md`; the source chunk has 7 speaker turns, so it is not used.)

## 4. Candidate gems (35)

Tags: source, step, data (S supports, C contradicts, N silent).

1. One change per round, dated, 14-day before and after. `_playbooks/funnel-page.md`; all steps; S (price tests overlapped, offer-and-price-tests#w0).
2. Judge a home change on revenue per visitor, then emails per visitor. 2026-08-27 code comment; home; S.
3. Kill line $0.30 per visitor against a $0.38 baseline. `project_quiz_squeeze_ab_2026-10-22.md`; home; S.
4. Check arm counts weekly; a 9,007 vs 2,305 split made the first test directional only. offer-and-price-tests#w0; home; S.
5. Never compare events that fire in only one arm. `project_ab_test_homepage_2026-07-16.md`; all; S.
6. Do not ask the same thing twice: the squeeze arm re-shows a prefilled gate. Code; home, quiz; N.
7. Quiz-first emails earn more per email than squeeze emails. 2026-08-27 code comment; home; S.
8. No squeeze, give value first. `daniel-priestley/raw/youtube/2026-01-10-the-marketing-strategy-for-1-million-in-2026-pzmItMP1UwE#527`; home; C (squeeze arm untested, letter beat quiz-first on revenue).
9. Hook headline, then questions, then personal results. `daniel-priestley/raw/youtube/2025-12-14-my-biggest-wins-of-2025-and-how-you-can-copy-them-8uxHIWoPyEw#551`; home, quiz; S.
10. Keep the quiz short; 76% to 83% finish at 7 questions. lead-capture-by-month#w0; quiz; S.
11. Use a few revealing questions to sort buyers. `daniel-priestley/raw/youtube/2023-10-01-make-money-with-these-4-products-AcDACphe0Qc#772`; quiz; N.
12. Landing page: simple plus curiosity. `russell-brunson/raw/youtube/2018-10-24-the-secret-to-a-high-converting-landing-page-in-2019-1tIHdFPMh4g#237`; home; N.
13. Offer before result content. 2026-07-17 code comment; results; S.
14. Name the result, the why, and one move for today before the ask. 2026-07-21 memory; results; S.
15. Results page: one offer per screen, with a plain "no" that moves to the next. Code; results; N.
16. Tea first, then kit, then free class. Joel 2026-11-08; results; N (no row).
17. A link out to Shopify cannot be measured. tea-sales playbook; results; S (gap).
18. Do not claim a capacity you do not have. `daniel-priestley/raw/youtube/2024-09-15-5-steps-to-avoid-the-bad-economy-and-grow-your-business-w61NXrYIx6Y#64`; results, class; S.
19. A signal alone does not sell: waitlist 1.0%, free challenge 2.5%. masterclass-and-challenge-results; thank-you; S.
20. Keep the buying loop open on /oto: no "thank you" headline. `russell-brunson/raw/youtube/2019-11-22-sales-funnel-strategy-7-simple-hacks-to-get-your-sales-funnel-to-convert-Ip59Qbv6J_w#545`; /oto; N (code says "Order received").
21. Make each upsell or downsell page look different. `russell-brunson/raw/youtube/2025-01-08-how-this-funnel-sold-100-000-books-step-by-step-breakdown-qptxHJGDD74#1278`; /oto; N.
22. Tea primary, free class downsell; $47 kit killed (0 sales in 137 sessions). Joel 2026-10-21; /oto; S.
23. Read the stock guard before any tea one-click round. Joel 2026-10-21; /oto; S.
24. A downsell steps down in small moves; the free class is the last step. `alex-hormozi/raw/youtube/2020-10-27-how-to-close-everyone-downselling-like-a-pro-alex-hormozi-gza5RtQCVsA#w1185`; /oto; N.
25. Offer the add-on at the moment of purchase, one tap. `russell-brunson/raw/youtube/2019-11-22-sales-funnel-strategy-7-simple-hacks-to-get-your-sales-funnel-to-convert-Ip59Qbv6J_w#493`; checkout; N (bump unmeasured).
26. Guarantee your review and delivery, not a result. offer-and-price playbook; checkout; S (coaching 10% vs kit 1%).
27. One guarantee length on every surface (30 vs 60 days conflict). Joel memory 2026-10-21; all; S.
28. Value before price on pages where the buyer has seen no value yet. `myron-golden/raw/youtube/2024-06-23-the-hidden-reasons-people-don-t-buy-from-you-oTfYRaUkkoI#797`; results; N.
29. Price goes in the first screen for cold home traffic. funnel-page playbook; home; S.
30. Use a real deadline only. `copywriting/raw/books/kennedy-ultimate-sales-letter/13-chapter-7#w1918`; class, tea; N.
31. Specific beats vague in headlines. `copywriting/raw/books/bly-copywriters-handbook/09-2-writing-to-get-attention#w2632`; all; N.
32. Proof needs a consent record; thank-yous are not testimonials. `project_testimonial_consent_library_2026-08-03.md`; all; S (Joel ruling).
33. Every BraveWorks email carries an offer. `feedback_every_email_carries_an_offer_2026-08-16.md`; email; S.
34. Do not restart a sequence blind: read the 2026-09-21 audit first. `project_all_sequences_paused_2026-09-21.md`; email; S.
35. Add every new selling route to `SELLING_PATHS`; opt-ins stay open. `project_bpquiz_sabbath_gate.md`; all; S.

## Recommendation

Round 1 should be measurement, not copy: export the squeeze-vs-quiz-first result by `home_arm` (emails per visitor and revenue per visitor) and the `oto_*` take rates, and land them in `results/raw/offer-and-price-tests.md`. Then run one change per round on bpquiz.com in this order: (1) end or keep the squeeze arm on the $0.30 rule; (2) read `tea:legacy100:left` and fix /oto copy to match what buyers actually see; (3) one guarantee length everywhere; (4) results page tea card. Do not touch `/pay`.
**Your one ask:** Joel, should round 1 be the squeeze-arm read plus /oto stock check, by Friday November 13, 2026?

## Open decisions
- Tea guarantee: 30 days (quiz results, confirmation email P.S.) vs 60 days (/oto, `TeaOneClickOffer.jsx`). Default: use whatever Shopify 150 g states.
- Results-page tea warning text says hibiscus and hawthorn "can lower blood pressure more" (code, `TriggerQuizPage.jsx`); `tea-sales` playbook bans "lowers." Default: keep, it is a caution line; confirm under the RN-license claim check.
- `_masterclass-enroll.js` still says "every Monday night" while the class is dated one-offs (2026-11-08 memory).
- Playbook drift: `funnel-page` says keep the letter as homepage; your 2026-08-27 and 2026-10-22 rulings replace it. Two playbooks ban honey; your 2026-09-23 rule says honey is fine, not flagged.
- Pipe vs Sodium canon: new drafts say Stress, Sugar, Sodium.
- Whether a Shopify 10% reorder code and armed schedule line go live (`project_tea_review_cron_2026-10-27.md`).

## What changed
Nothing changed. Feedback only. Scratch pack files: `pack-A.md` to `pack-E.md`, `route-B.txt` to `route-E.txt`, `batch-out.txt` in this folder.

## Gaps
- No squeeze-vs-quiz-first results, no tea-first results-page result, no /oto take rate, no Shopify orders after mid-August. Fix: PostHog export by `home_arm` and `oto_*` events; Shopify orders next to Stripe. I did not run PostHog.
- `results/raw` data is pulled 2026-09-14 (47 days old); only discovery-calls is newer (2026-10-27).
- The two Downloads audits (Nurture-Sequences, Birthday-Send) were not opened. `BraveWorks_Funnel_Audit_Oct13_2026.pdf` and `Expert-Panel-fb-funnel-leaks-2026-10-12.md` exist in Downloads and were not read; they may hold newer funnel numbers.
- Harry Dry has no corpus. No chunk in the vault gives price-framing tests for health offers under $100.
- Email-marketing KB newest doc is 2026-09-14. No post-purchase email expert evidence was pulled beyond Brunson and Hormozi.

<details><summary>Sources checked</summary>

Lane: this skill, because the ask is a design and plan across a funnel. route.py ran once per part (A with default experts; B, C, D, E with `--experts hormozi`, `brunson`, `myron`, `kennedy,bly,ed`). Batch of 19 queries ran in one model load. Venture braveworks-rn; no RestoreHER or Annie numbers used (Satin and Replay rows excluded).
Speaker checks: Brunson #3858 and Hormozi #w6997 flagged unverified and not used to decide anything. The Priestley interview passage (Dream Clients show) is unconfirmed.
Dropped: one Hormozi passage (7 speaker turns) and one Ed Lawrence passage (800 waiting for 20 places, turn markers).
`route.py --verify-file` summary: 40 cited, 0 broken, 5 to check by hand, 0 shortened. The 5 CHECK lines: two Priestley passages flagged only by title words (his own channel, one speaker, read as solo); the guest-style Priestley interview, the Hormozi launch passage, and the Brunson show passage are labeled speaker unconfirmed and decide nothing.
</details>
