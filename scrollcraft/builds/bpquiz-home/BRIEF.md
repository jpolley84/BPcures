# BRIEF: bpquiz.com homepage (test copy)

**Self-authored under explicit creative delegation.** Joel, 2026-11-30 22:01 CT, verbatim: "use the new tools we have installed for ui to upgrade bpquiz with motion graphics scrollcraft and other things to make it no longer feel like any other site. Keep the copy. Remove video placeholders for now." Not interviewed. Evidence: his words, the existing page, the brand colors. Everything marked (authored) is my decision.

## The eight topics

1. **Vibe (authored).** Quiet clinic, printed chart, morning light. Calm, premium, medical-adjacent. References from other media: a hospital annual report on heavy paper, a barometer dial, a Dieter Rams scale. No site references.
2. **Journey (authored, in his page order).** Hero, featured-in, the position, the three steps, the report, who Joel is, the close. The order of the copy does not change.
3. **Energy curve (authored).** Quiet all the way down, one swell at the report, quiet again to the end. Nothing is ever loud. The report is the only act that holds the screen.
4. **Feeling curve and the one moment.** Below.
5. **One thing no site does (authored).** A blood pressure dial that finds your number while you scroll. It is the seed of the signature move.
6. **Range (authored).** Premium-minimal, editorial. The audience is executives over 50. No brutalism, no play.
7. **One world or distinct scenes (authored).** Distinct scenes, printed chapters with hard changes of ground. Not a worldflight.
8. **Assets.** One real photo set of Joel in navy scrubs (`public/private-assessment-joel.png`, a 255 px circle, and the larger original `public/joel-scrubs-full.jpg` already in the repo). No generation, no spend. Depth is built from CSS, SVG and the real photo.

## Grammar

**Chaptered editorial**, with one adjustment: the hero carries a portrait, because Joel's brief asks for a designed portrait composition where the video slot was. The other seven lost for these reasons: filmic one-shot needs scrub video and a fixed CTA bar (heavy, and four builds already used it); live surface needs a real product to run; continuous world needs travel through a place; typographic poster drops the one real photo and the report sheets; gallery has no objects; split stage has no two-sided argument; rhythmic cutlist is loud, which this audience does not want.

Chaptered editorial forbids: full-bleed scrub hero, pinned crossfade type, magnetic CTA, centred hero copy, continuous drift. This build honors all five. Hard cuts between grounds: paper, navy band, paper, ice, navy (the report), paper, ice.

## Feeling curve

| Act | Feeling | What causes it |
|---|---|---|
| Hero | Recognition, then ease | A portrait in an arch with layers that move at different rates; a dial of ticks behind it; the headline on plain paper |
| Featured in | Credibility, quietly | A navy band, four names, no motion |
| Position | Being understood | One large serif line left, three plain paragraphs right, a lot of paper |
| Journey | Orientation | Three words (Discover. Decode. Decide.) as an indented contents list, hairlines that draw |
| **Report (peak)** | **Anticipation, then clarity** | The ground goes navy. Two sheets rise. The marker rides the gauge and settles on 64 as the four lines light |
| About Joel | Trust, intimacy | The portrait again, closer, on paper |
| Close | Resolve, calm | Ice ground, the monitor arrives and holds at 118 over 76, one button |

Adjacent acts never share a feeling. The act before the peak (journey) is the quietest, which is why the peak can arrive.

## The peak

"The page went dark and my score's dial swept across and stopped on my number." Lives in the Report act. It holds the most scroll room: a pinned stage, 2.6 viewport heights on desktop. It is the only dark chapter that is large.

## Signature move

**The gauge needle.** The marker on the sample report gauge rides the arc from the red end, overshoots slightly, and settles on 64 as the visitor scrolls the report chapter. It is driven by scroll position, so it reverses when they scroll back. Bespoke SVG and one custom property. `transform` only.

## Tell-someone sentence

"It's the site where the dial swings across the gauge and lands on your number while you scroll."

## Authored silence

None. There is no empty viewport. Quiet comes from paper and space, not from blank screens.

## Hard-rule table check

No scroll cue. No counters (the copy's own "Step 01" labels stay because they are copy). No em dash added (the one in Joel's copy stays because it is copy). No gradient text. No neon. Only `transform` and `opacity` animate. No kie.ai, no spend.

## Conversion and speed contract

- Headline and first CTA above the fold at 375x812 and 1366x768.
- Hero text is never hidden by an entrance animation (no LCP cost). Only the portrait planes animate in.
- Added JS: one small effect hook in the component, no library. Under 60 KB gzipped added.
- Reduced motion: no scroll code runs, the page is the complete static layout.
- Text stays real and selectable. AA contrast measured on the render.
- Everything scoped under `.pa`.

## Journey of the work

1. Remove video placeholders. 2. New hero portrait composition. 3. Chapters and the report peak with the needle. 4. About and close. 5. Verify with shoot.mjs at desktop, 390x844, reduced motion.
