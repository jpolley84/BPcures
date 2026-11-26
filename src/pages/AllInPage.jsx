// AllInPage (route: /allin) — "The Life Change Accelerator" CHECKOUT.
//
// ── 2026-09-27: Joel's v7 design, wired ──────────────────────────────────
// He supplied life-change-accelerator-allin-v7-clean-proof.html and said to
// use it instead of the old page. His design is ported here rather than
// rebuilt as a static file, because this route is a React page and the JSX is
// the source of truth for what ships.
//
// What changed from his file, and why:
//   1. Every selector is scoped under `.lca`. His file styled bare body, h1,
//      input and footer; unscoped in this SPA those rules would follow the
//      visitor onto every other page.
//   2. His checkout card had demo name/email inputs plus an "insert your
//      checkout embed here" box. Those are replaced by the REAL Stripe
//      embedded checkout ($500 deposit, tier allin-deposit). Stripe collects
//      email and card itself, so hand-rolled copies are redundant and a
//      liability.
//   3. His two photo placeholders now carry Joel's photos.
//   4. His single video slot carries Brenda's blood pressure story. Joel
//      confirmed her consent on 2026-09-27; the record is in
//      testimonials/records + CONSENT-LOG.md.
//   5. "Add the exact balance and payment terms here" is filled in with the
//      real terms: $500 deposit credited, $7,000 balance, plans up to 12
//      months, chosen on /payment.
//   6. His guarantee section shipped with participation terms full of blanks
//      and a note saying not to invent them. Joel chose (09-27) to publish
//      the guarantee exactly as he said it on the 09-24 call instead.
//
// ── RULES THIS FILE KEEPS ────────────────────────────────────────────────
// Not wrapped in SiteLayout (focused page, no nav to leak clicks).
// ZERO em dashes in visible copy.
// SPOTS is a live scarcity claim shown to customers. It must stay true.
// Education alongside the doctor, never a replacement.

import { useEffect, useState } from 'react';
import { track, getDistinctId, getAbHomeVariant } from '../utils/analytics';
import AllInEnrollForm from '../components/AllInEnrollForm';
import JoelPhoto from '../components/JoelPhoto';
// 2026-11-23 (Joel, BP-only overhaul): Joel leads. His own photos replace the
// duo photo. Both live in /public, so they are plain URLs.
const scrubsImg = '/joel-2026-10.jpg';


// ─── the numbers. One place each. ────────────────────────────────────────
const PRICE = '$7,500';
const DEPOSIT = '$500';
const BALANCE = '$7,000';
const CORE_VALUE = '$23,197';   // sum of STACK
const TOTAL_VALUE = '$37,197';  // CORE_VALUE + the bonuses (2026-11-10: +$2,500, monthly check-ups replace the single $500 session; 2026-11-23: -$500, Skin + Hair bonus removed)

// ⚠️ Live scarcity claim, rendered to customers three times. Keep it true.
const SPOTS = 4; // Joel, 2026-09-27: 4 open spots
// 2026-11-09 (Joel): "i want the 2k offer removed. only the 7500 offer there."
// The $2,000 Life Change Activated tier is gone from /allin. Its own page,
// bpquiz.com/life-change-activated, and its Stripe prices are untouched.
// The Accelerator pays through the embedded form (AllInEnrollForm).
const ACCEL_EMBED = true; // Joel approved the Accelerator welcome email, 2026-10-29 12:50 CT

// Two offers since 2026-11-10: the $7,500 Accelerator and the $21,000 Healcation.
const TIERS = [
  {
    key: 'accelerator',
    enroll: ACCEL_EMBED ? 'life-change-accelerator' : undefined,
    tier: 'allin-deposit',
    name: 'The Life Change Accelerator™',
    price: '$7,500',
    priceNote: `Start today for ${'$500'}. Balance on your schedule.`,
    tag: 'The full program',
    featured: true,
    // 2026-11-10 Grand Slam rebuild (Joel: "lets make these changes"): sell the promise, not the stack.
    blurb: "Over a full year of weekly coaching, you walk into your doctor's office with your numbers, a log your doctor can read, habits you like, and a plan you both understand. Joel, an RN, beside you the whole way, alongside your doctor, never instead of your doctor.",
    yes: [
      '12 months of weekly coaching + live Q&A',
      'All three phases and the Easy-Fit System',
      'Exclusive access to the expert team',
      'Your doctor in the loop: a doctor printout of your 90-day log',
      'Monthly one-on-one check-up sessions', // Joel, 2026-11-10: was a single 1:1 session
      'One year of access',
      'Every bonus: Healing Circle, Know Your Labs, Two For One',
      'The 90-Day Log Guarantee',
    ],
    no: [],
    cta: 'Save My Spot · $500',
    fine: 'The $500 deposit is non-refundable and comes off the price. The $7,000 balance goes on a plan you pick next, up to 12 months.',
    // 2026-11-25 (Joel approved as written ~20:35 ET): matches the agreement's accelerator Refund Policy.
    refunds: 'Refunds: the 90 days start at your first coaching call. Log your readings, come to at least 10 of the first 13 weekly calls live, and follow your plan. If on day 90 you do not have habits you can keep and a log your doctor can read, we refund every payment you made toward the $7,000, and any payments still due are cancelled. Your own word decides whether you have them. To claim, email care@bpquiz.com within 30 days after day 90. We pay within 14 days, to the original payment method. Except as stated here, payments are non-refundable, including the $500 deposit.',
    spots: true,
  },
  // 2026-11-10 (Joel): "only the 7500 and our 21k offer. the 21k offer includes
  // the in person healcation ... 3 days at a retreat with in person healing and
  // spa-like treatments to rejuvenate the body with teaching that doesn't
  // overwhelm." Price shown as the anchor; no checkout, the call closes it
  // (Joel chose "show price + book a call"). Dates, place, and inclusions are
  // not set yet, so the card promises only what Joel described.
  {
    key: 'healcation',
    book: 'https://calendly.com/braveworksrn/coaching-fit-call?utm_source=bpquiz&utm_medium=allin&utm_content=healcation',
    name: 'The Healcation',
    price: '$21,000',
    priceNote: 'By application, for people who want us close for a year and can travel for three days.',
    tag: 'In person, with us',
    featured: false,
    blurb: 'Three days in person with Joel at a healing retreat, then a year of private monthly check-ups. Your plan is built on you, by hand, and kept with you every month.',
    yes: [
      'Everything in the Life Change Accelerator',
      '3 days and 2 nights at a retreat with Joel',
      'Your health review in person on day one',
      'Hands-on natural care: hydrotherapy, massage, and simple plant-based meals we cook together',
      'Teaching in small, simple pieces, never too much at once',
      'A written plan you take home',
      '12 private monthly one-on-one calls with Joel, booked the day you enroll',
      'Bring a plus-one to the retreat at no charge',
    ],
    no: [],
    cta: 'Book a call to apply',
    fine: 'No payment today. We share the dates and the place on your call. The 90-Day Log Guarantee covers the coaching; the retreat is non-refundable once booked.',
  },
];


// 2026-09-24 call, verbatim, confirmed for publication 09-27.
// 2026-11-10 (Joel adopted the Grand Slam rebuild): the old line promised "results"
// while the fine print promised no medical result, so a careful buyer trusted neither.
const GUARANTEE_NAME = 'The 90-Day Log Guarantee';
const GUARANTEE = 'Do the work for 90 days: log your readings, come to at least 10 of the first 13 weekly calls live, and follow your plan. If you do not have habits you can keep and a log your doctor can read, we refund your balance.';

const PHASES = [
  {
    n: 1,
    title: 'Start With What Matters',
    body: 'First, we look at your numbers, symptoms, habits, and where to start.',
    items: [
      'Your Health Review',
      'Life Change Blueprint + your numbers',
      'Deeply Nourished family-friendly meal plan',
      'Herbs + supplements guidance',
      'Your clear starting priorities',
    ],
  },
  {
    n: 2,
    title: 'Work Your Plan',
    body: 'Next, you use proven lifestyle changes and see what helps your numbers move.',
    items: [
      'Steady Numbers Blueprint',
      'Understand your symptoms',
      'Fun + Freedom movement',
      'Easy-Fit System',
      'Doctor conversation support',
    ],
  },
  {
    n: 3,
    title: 'Keep Your Progress',
    body: 'Then, we help you keep the changes going so your progress can last.',
    items: [
      'Food That Loves You Back',
      'Whole-person expert support',
      'Healing from the past',
      'Build habits you can actually keep',
    ],
  },
];

const INCLUDES = [
  ['Evidence-Based Lifestyle Plan', 'Food, movement, sleep, stress, hydration, and other proven lifestyle methods chosen around your needs.'],
  ['Your Health Review', 'We start with you, your health, and what you need.'],
  ['Your Written Plan', 'A clear plan built around what matters most for you.'],
  ['Step-by-Step Help', 'You will know what to do next. No trying everything at once.'],
  ['Weekly Coaching + Live Q&A', 'Bring your questions, wins, problems, and numbers each week.'],
  ['Guest Expert Help', 'Get extra help from guest experts when you need it.'],
  ['Progress Check-Ins', 'We check what is changing and where you need more help.'],
  ['Support + Community', 'You will be with other people who are doing the work too.'],
  ['Help Staying on Track', 'We help you keep going, even when life gets busy.'],
];

// ⚠️ NUMBER-BASED PROOF. Every quote is verbatim from a named source, checked
// against the file before publishing. Joel approved each one 2026-09-27.
//   Brenda  : 2026-09-23 Life Change Accelerator call, Whisper transcript.
//             She is STILL ON her medication and reads before her morning dose.
//             That caveat travels with the quote. Never imply she is off it.
//   Eunice  : 2026-08-26 one-on-one, Zoom transcript 13:37:04.
//   Stella  : 2026-08-26 one-on-one, Zoom transcript 09:12:56 and 09:12:58 (kg).
//   Alicia  : 2026-07-22 one-on-one, Zoom transcript 15:00:58.
//   Drago + "124/80": already published by Joel on the challenge page.
//   The 67-year-old woman: the slide Joel read aloud on the 2026-09-24 call.
//             She is unnamed in the source, so she stays unnamed here.
const QUOTES = [
  {
    text: 'My blood pressure the past five days have been between 97 and 117 over 74 and 65.',
    who: 'Brenda',
    stat: '97-117 / 65-74',
    note: 'Readings taken each morning before her blood pressure medication. She remains on it.',
  },
  {
    text: '14 pills a day to seven pills a day.',
    who: 'Community member, 67',
    stat: '14 pills to 7',
  },
  {
    text: 'Averaging 113 over 68 from 140 with 14 pills a day.',
    who: 'Community member, 67',
    stat: '140 to 113/68',
  },
  {
    text: 'Yeah, getting off, because I was on two, and now they put me on one.',
    who: 'Alicia',
    stat: '2 BP meds to 1',
  },
  {
    text: 'From my 20s to now being 67yo, being on 3 blood pressure meds, you have been the only person that has ever made any impact in my BP journey.',
    who: 'Drago, 67',
    stat: '40 years, 3 BP meds',
  },
  {
    text: 'My blood pressure is back to normal: 124/80. Reduced salt, started little exercises.',
    who: 'Community member',
    stat: '124/80',
  },
];

// Russell-style stack. The line values come from the 2026-09-24 call, where
// Annie announced the program at $23,197 and $35,197 with the bonuses.
// Phase 1 ($5,700) and Phase 2 ($11,500) are exactly as spoken. Phase 3 was
// spoken as "$25,000", which cannot be right: it alone exceeds the $23,197
// subtotal she announced two minutes later. Joel chose (09-27) to keep the
// totals buyers actually heard, so the remaining $5,997 of the subtotal is
// split across phase 3, the expert access and Easy-Fit, and the bonuses carry
// the $12,000 that separates $23,197 from $35,197.
// ⚠️ Every column must keep adding up. CORE_VALUE = sum of STACK values.
// TOTAL_VALUE = CORE_VALUE + sum of BONUSES values.
const STACK = [
  ['Phase 1: Reset and rebuild your body', '$5,700', 'Your health review, the Life Change Blueprint, the family-friendly meal plan, herbs and supplements guidance.'],
  ['Phase 2: Renew your body', '$11,500', 'The Steady Numbers Blueprint, symptom decoding, movement that fits your body, and how to talk to your doctor.'],
  ['Phase 3: Reclaim your future', '$3,500', 'Healing from the past and the Food That Loves You Back playbook.'],
  ['Exclusive access to the expert team', '$1,497', 'Naturopaths, a trauma expert, and Joel\'s 20 years of nursing, plus paid guest experts.'],
  ['The Easy-Fit System', '$1,000', 'About 15 minutes a day, built from walking, and doable from a chair.'],
];

const BONUSES = [
  ['One Year of Access', '$4,000', 'Your weekly coaching and your access both run the full year, because life happens and you should not have to start over alone.'],
  ['The Healing Circle', '$3,000', 'Community, daily support, accountability and guidance.'],
  ['Know Your Labs', '$2,000', 'Understand your numbers and know the stronger questions to ask your doctor.'],
  ['Two For One', '$2,000', 'Bring your spouse or a family member at no extra cost.'],
  ['Monthly one-on-one check-ups', '$3,000', 'A private check-up every month for the year, 12 in all. Personal eyes on your numbers and your plan.'],
];

const FAQ = [
  ['What am I paying today?', `A ${DEPOSIT} deposit. It is credited toward your total.`],
  ['What happens with the remaining balance?', `After your ${DEPOSIT} deposit, the remaining ${BALANCE} goes on the payment schedule you choose. Terms are available up to 12 months, and you pick yours on the next page. Paying in full is the cheapest route, and third-party financing counts as paying in full.`],
  ['Is the deposit refundable?', `No. The ${DEPOSIT} deposit is non-refundable. It holds a limited spot and comes off your price.`],
  ['Do I have to fill out the application first?', 'No. You can go straight to checkout and secure your spot. The application is really more for you than for us: it puts you in the mindset of deciding whether you want this and why.'],
  ['Is this a video course?', 'No. There is no video library to work through. There are already plenty of videos from Joel online, and the point of this program is that you do not have to watch them all. You get coaching that works at your pace and gives you what you need, when you need it.'],
  ['Does it include all three phases?', 'Yes. All three phases, 12 months of weekly coaching, and a full year of access to the community and the weekly Q&A.'],
  ['Will this work for me? My situation is different.', 'That is the first thing we look at. Your health review comes first, and the plan is built around your body, your history and what you can actually do. If your situation needs care beyond coaching, we say so and help you find it.'],
  ['What if I am dealing with a serious diagnosis?', 'This is coaching and education alongside your medical team, never a replacement for it. We help you work on the food, movement, sleep and stress side, and we reassess with you as you go. Keep your doctor in the loop, and never stop or change prescribed medication on your own.'],
  ['When does the program start?', 'You are added to the group and the community after you enroll, and the weekly coaching and Q&A begin from there.'],
];

// His stylesheet, scoped. Every rule that was bare (body, h1, section,
// footer, input, details) now hangs off `.lca` so it cannot escape this page.
const CSS = `
.lca{
  --ink:#182a27; --ink-soft:#354b47; --muted:#536560;
  --cream:#F7F4EC; --white:#fff; --soft:#EFEBE2; --line:#DDD6C8;
  --navy:#103a36; --navy-2:#082825; --teal:#23675f; --teal-soft:#e7f0e9;
  --gold:#C9A24A; --gold-dark:#9D7A2F; --coral:#c9513e;
  --shadow:0 12px 34px rgba(24,42,39,.08); --radius:18px; --max:1120px;
  font-family:Arial,Helvetica,sans-serif; color:var(--ink); background:var(--cream);
  line-height:1.6; -webkit-font-smoothing:antialiased;
}
.lca *,.lca *::before,.lca *::after{box-sizing:border-box}
.lca img{max-width:100%;display:block}
.lca a{text-decoration:none;color:inherit}
.lca button,.lca input{font:inherit}
.lca .wrap{width:min(calc(100% - 44px),var(--max));margin:0 auto}
.lca .narrow{width:min(calc(100% - 44px),820px);margin:0 auto}

/* one type scale, used everywhere */
.lca h1,.lca h2,.lca h3{margin:0;font-family:Georgia,"Times New Roman",serif;color:var(--navy-2);
  line-height:1.08;letter-spacing:-.02em;font-weight:700;overflow-wrap:break-word;text-wrap:balance}
.lca h1{font-size:clamp(2.1rem,3.6vw,3.1rem)}
.lca h2{font-size:clamp(1.75rem,2.8vw,2.4rem);margin-bottom:14px}
.lca h3{font-size:clamp(1.15rem,1.6vw,1.35rem)}
.lca p{margin:0;font-size:1.05rem;color:var(--ink-soft);text-wrap:pretty}
.lca .lead{font-size:clamp(1.1rem,1.5vw,1.3rem);max-width:720px;color:var(--ink)}
.lca .eyebrow{font-weight:800;letter-spacing:.1em;text-transform:uppercase;font-size:.76rem;color:var(--teal);margin-bottom:12px}
.lca .center{text-align:center}
.lca .center .lead{margin:0 auto}
.lca .center h2{margin-left:auto;margin-right:auto;max-width:820px}

.lca section{padding:72px 0}
.lca .white{background:var(--white)}
.lca .deep{background:var(--navy-2);color:#fff}
.lca .deep h2,.lca .deep h3{color:#fff}
.lca .deep p{color:rgba(255,255,255,.8)}

.lca .topbar{background:var(--navy-2);color:#fff;font-weight:800;text-transform:uppercase;letter-spacing:.08em;
  font-size:.78rem;text-align:center;padding:10px 16px;position:sticky;top:0;z-index:100}

/* buttons: one style, two colours */
.lca .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:15px 24px;border-radius:8px;
  font-weight:800;font-size:1rem;border:2px solid var(--coral);background:var(--coral);color:#fff;cursor:pointer;
  text-align:center;line-height:1.2;transition:.15s ease;min-height:52px}
.lca .btn:hover{background:#a43b2e;border-color:#a43b2e}
.lca .btn.gold{background:var(--coral);border-color:var(--coral);color:#fff}
.lca .btn.ghost{background:transparent;color:var(--navy-2);border-color:var(--line)}
.lca .btn.ghost:hover{background:#fff;border-color:var(--navy-2)}
.lca .btn.full{width:100%}

/* hero */
.lca .hero{padding:56px 0 60px;background:var(--cream);border-bottom:1px solid var(--line)}
.lca .hero-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:48px;align-items:center}
.lca .hero-copy .lead{margin-top:14px}
.lca .hero-sub{margin-top:14px;max-width:640px;font-size:1.05rem}
.lca .trust-line{display:flex;flex-wrap:wrap;gap:10px 22px;margin-top:22px;color:var(--ink-soft);font-size:.92rem;font-weight:700}
.lca .trust-line span::before{content:"✓";color:var(--teal);margin-right:7px;font-weight:900}
.lca .hero-actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:26px}
.lca .hero-photo{margin:0;justify-self:end;width:min(100%,420px)}
.lca .hero-photo img{width:100%;height:auto;border-radius:var(--radius);box-shadow:var(--shadow);aspect-ratio:644/1063;object-fit:cover;max-height:520px;object-position:top}
.lca .hero-photo figcaption{margin-top:10px;font-size:.84rem;color:var(--muted);text-align:center}

.lca .strip{padding:18px 0;background:var(--white);border-bottom:1px solid var(--line)}
.lca .strip-inner{display:flex;flex-wrap:wrap;justify-content:center;gap:10px 26px;text-align:center;font-weight:800;font-size:.9rem;color:var(--navy)}

.lca .statement{padding:60px 0;background:var(--navy-2);color:#fff;text-align:center}
.lca .statement h2{max-width:760px;margin:0 auto;color:#fff}
.lca .statement p{color:rgba(255,255,255,.78);margin:16px auto 0;max-width:680px;font-size:1.1rem}

/* three phases */
.lca .phases{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin-top:36px}
.lca .phase{background:#fff;border:1px solid var(--line);border-top:4px solid var(--coral);border-radius:var(--radius);padding:24px}
.lca .phase .num{display:inline-flex;width:36px;height:36px;align-items:center;justify-content:center;border-radius:50%;
  background:var(--teal-soft);color:var(--teal);font-weight:900;margin-bottom:14px;font-family:Arial,sans-serif}
.lca .phase p{margin-top:10px;font-size:.98rem}
.lca .phase ul{padding:0;margin:16px 0 0;list-style:none}
.lca .phase li{padding:9px 0;border-top:1px solid var(--soft);font-weight:700;color:var(--ink);font-size:.95rem}

.lca .includes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:34px}
.lca .include-item{display:flex;gap:12px;align-items:flex-start;background:#FCFBF8;border:1px solid var(--line);border-radius:14px;padding:16px}
.lca .check{width:24px;height:24px;flex:0 0 24px;border-radius:50%;background:var(--teal-soft);color:var(--teal);display:grid;place-items:center;font-weight:900;font-size:.85rem}
.lca .include-item strong{display:block;margin-bottom:2px;color:var(--ink)}
.lca .include-item span{color:var(--ink-soft);font-size:.92rem;line-height:1.5}

/* the team */
.lca .team{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:44px;align-items:center}
.lca .team > *,.lca .checkout-wrap > *{min-width:0}
.lca .team-photo{border-radius:var(--radius);overflow:hidden;border:1px solid var(--line);box-shadow:var(--shadow)}
.lca .team-photo{max-width:440px;margin-inline:auto}.lca .team-photo img{display:block;width:100%;height:auto;aspect-ratio:4/5;object-fit:cover}
.lca .team .lead{margin-top:14px}
.lca .mini-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:22px}
.lca .mini{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 16px;font-weight:700;font-size:.95rem}

/* proof: the challenge page's cards, to the letter */
.lca .video-proof{display:grid;grid-template-columns:1fr;max-width:360px;margin:32px auto 0}
.lca .video-card{background:#111;border-radius:var(--radius);overflow:hidden;box-shadow:var(--shadow);border:1px solid var(--line)}
.lca .video-card video{width:100%;aspect-ratio:9/16;object-fit:cover;background:#111;display:block}
.lca .video-caption{background:#fff;padding:14px 16px}
.lca .video-caption strong{display:block;color:var(--ink)}
.lca .video-caption span{display:block;color:var(--ink-soft);font-size:.88rem;margin-top:3px}
.lca .testimonials{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:34px}
.lca .testimonial{background:#fff;border:1px solid var(--line);border-radius:18px;padding:22px 22px 20px;position:relative;display:flex;flex-direction:column}
.lca .testimonial::before{content:"★★★★★";display:block;color:var(--gold);letter-spacing:.18em;font-size:.9rem;font-weight:900;margin-bottom:12px}
.lca .testimonial blockquote{font-family:Georgia,"Times New Roman",serif;font-size:1.12rem;line-height:1.42;margin:0 0 12px;color:var(--ink);flex:1}
.lca .testimonial cite{font-style:normal;font-weight:800;color:var(--muted);font-size:.86rem;display:block}
.lca .t-note{display:block;margin-top:8px;font-size:.8rem;color:var(--muted);line-height:1.45}
.lca .disclaimer{font-size:.8rem;color:var(--muted);margin-top:20px;text-align:center}

/* the stack */
.lca .stack{margin-top:32px;border:1px solid var(--line);border-radius:var(--radius);overflow:hidden;background:#fff}
.lca .stack-row{display:flex;justify-content:space-between;gap:24px;padding:16px 22px;border-bottom:1px solid var(--soft)}
.lca .stack-row:last-child{border-bottom:0}
.lca .stack-row > div{display:flex;flex-direction:column;gap:3px}
.lca .stack-row strong{color:var(--ink)}
.lca .stack-detail{color:var(--ink-soft);font-size:.9rem;line-height:1.45}
.lca .stack-value{font-weight:900;color:var(--teal);white-space:nowrap;font-variant-numeric:tabular-nums;font-family:Georgia,serif;font-size:1.05rem}
.lca .bonus-row{background:#FFFCF4}
.lca .bonus-row .stack-value{color:var(--gold-dark)}
.lca .stack-total{background:var(--navy-2);color:#fff}
.lca .stack-total strong{color:#fff}
.lca .stack-total .stack-value{color:#fff;font-size:1.25rem}
.lca .investment{margin-top:32px;text-align:center}
.lca .value-line{font-weight:800;color:var(--ink)}
.lca .price{font-family:Georgia,"Times New Roman",serif;font-size:clamp(3.4rem,7vw,5.6rem);line-height:.95;font-weight:700;color:var(--coral);letter-spacing:-.03em;margin:12px 0 8px}
.lca .today{display:inline-block;margin-top:16px;padding:10px 16px;border-radius:999px;background:var(--teal-soft);color:var(--teal);font-weight:800}

/* checkout */
.lca .checkout-wrap{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:40px;align-items:start}
.lca .steps{display:grid;gap:14px;margin-top:22px}
.lca .step{display:flex;gap:12px;align-items:flex-start}
.lca .step-num{width:30px;height:30px;flex:0 0 30px;border-radius:50%;background:var(--teal-soft);color:var(--teal);display:grid;place-items:center;font-weight:900;font-size:.9rem}
.lca .step strong{color:var(--ink)}
.lca .checkout-card{background:#fff;border-radius:var(--radius);padding:24px;border:1px solid var(--line);box-shadow:var(--shadow)}
.lca .checkout-error{margin:18px auto 0;max-width:720px;background:#FFF4F2;border:1px solid #E9C4BC;border-radius:12px;padding:14px;color:#8A3524;font-size:.94rem}
.lca .checkout-error a{text-decoration:underline;font-weight:800}
.lca .secure{margin-top:12px;font-size:.84rem;color:var(--muted);text-align:center}

/* bonuses band */
.lca .bonus-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:34px}
.lca .bonus{border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:22px;background:rgba(255,255,255,.05)}
.lca .bonus h3{margin-bottom:6px;font-size:1.15rem}
.lca .bonus-value{color:#E7D28C;font-weight:900;font-size:.88rem;margin-bottom:8px;font-family:Arial,sans-serif}
.lca .bonus p{font-size:.95rem}

/* the three faucets (2026-11-10) */
.lca .faucets{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin-top:30px}
.lca .faucet{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:22px;box-shadow:var(--shadow);text-align:center}
.lca .faucet h3{font-size:1.3rem;color:var(--navy-2)}
.lca .faucet p{margin-top:8px;font-size:.98rem}
@media (max-width:820px){ .lca .faucets{grid-template-columns:1fr} }
/* guarantee + faq */
.lca .guarantee-box{border:1px solid var(--gold);border-radius:var(--radius);padding:40px;background:#FFFCF4;text-align:center;box-shadow:var(--shadow)}
.lca .guarantee-box .seal{width:60px;height:60px;border-radius:50%;background:var(--teal);color:#fff;display:grid;place-items:center;margin:0 auto 16px;font-size:1.5rem;font-weight:900}
.lca .guarantee-box p{max-width:680px;margin:14px auto 0}
.lca .guarantee-quote{font-family:Georgia,"Times New Roman",serif;font-size:clamp(1.15rem,2vw,1.5rem);font-weight:700;color:var(--navy-2)}
.lca .guarantee-fine{font-size:.82rem;color:var(--muted);margin-top:18px}
.lca .faq{margin-top:32px;border:1px solid var(--line);border-radius:var(--radius);overflow:hidden;background:#fff}
.lca .faq details{border-bottom:1px solid var(--soft)}
.lca .faq details:last-child{border-bottom:0}
.lca .faq summary{cursor:pointer;list-style:none;padding:16px 22px;font-weight:800;color:var(--ink);display:flex;justify-content:space-between;gap:16px;align-items:center;min-height:54px}
.lca .faq summary::-webkit-details-marker{display:none}
.lca .faq summary::after{content:"+";color:var(--teal);font-weight:900;font-size:1.1rem}
.lca .faq details[open] summary::after{content:"–"}
.lca .faq .answer{padding:0 22px 18px;color:var(--ink-soft);font-size:.96rem;line-height:1.6}

.lca .final{text-align:center;padding:72px 0 84px;background:var(--navy-2);color:#fff}
.lca .final h2{color:#fff}
.lca .final p{color:rgba(255,255,255,.78);margin:16px auto 0;max-width:680px;font-size:1.08rem}
.lca .final .btn{margin-top:26px}
.lca footer{background:#061d1b;color:#AAB4B0;text-align:center;padding:22px;font-size:.8rem;line-height:1.55}
.lca .footer-links{display:flex;gap:16px;justify-content:center;flex-wrap:wrap;margin-bottom:10px}
.lca .footer-links a{text-decoration:underline}
.lca .tiers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;margin-top:36px;align-items:stretch}
.lca .tiers.single{grid-template-columns:minmax(0,560px);justify-content:center}
.lca .tier{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:26px;display:flex;flex-direction:column;box-shadow:var(--shadow)}
.lca .tier.featured{border:2px solid var(--teal);position:relative}
.lca .tier-tag{display:inline-block;align-self:flex-start;font-size:.72rem;font-weight:900;letter-spacing:.08em;text-transform:uppercase;
  background:var(--teal-soft);color:var(--teal);border-radius:999px;padding:5px 10px;margin-bottom:12px}
.lca .tier.featured .tier-tag{background:var(--teal);color:#fff}
.lca .tier h3{font-size:1.45rem}
.lca .tier-blurb{margin-top:8px;font-size:.98rem}
.lca .tier-price{font-family:Georgia,"Times New Roman",serif;font-size:2.6rem;line-height:1;color:var(--navy-2);margin-top:18px;letter-spacing:-.02em}
.lca .tier-price-note{color:var(--ink-soft);font-size:.92rem;margin-top:6px}
.lca .tier-spots{display:inline-block;align-self:flex-start;margin-top:12px;font-size:.8rem;font-weight:900;color:var(--coral);letter-spacing:.04em;text-transform:uppercase}
.lca .tier-list{list-style:none;padding:0;margin:18px 0 22px;flex:1}
.lca .tier-list li{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px solid var(--soft);font-size:.95rem;line-height:1.45}
.lca .tier-list li > span:first-child{flex:0 0 22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:.8rem;font-weight:900;margin-top:1px}
.lca .tier-list li.in > span:first-child{background:var(--teal-soft);color:var(--teal)}
.lca .tier-list li.in{color:var(--ink);font-weight:700}
.lca .tier-list li.out{color:var(--muted)}
.lca .tier-list li.out > span:first-child{background:#F3E4E1;color:var(--coral)}
.lca .tier-list li.out > span:last-child{text-decoration:line-through;text-decoration-color:rgba(83,101,96,.5)}
.lca .tier-fine{margin-top:10px;font-size:.82rem;color:var(--muted);text-align:center;line-height:1.45}
@media (max-width:820px){ .lca .tiers{grid-template-columns:1fr} }
.lca .enroll-card{max-width:620px;margin:34px auto 0;background:#fff;border:2px solid var(--teal);border-radius:var(--radius);padding:26px;box-shadow:var(--shadow);scroll-margin-top:20px}
.lca .enroll-head h3{font-size:1.4rem;margin:0}.lca .enroll-head p{margin:4px 0 0;color:var(--ink-soft)}
.lca .enroll-switch{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.lca .enroll-switch button{flex:1 1 200px;border:2px solid var(--line);background:#fff;border-radius:10px;padding:10px 12px;font-weight:800;font-size:.9rem;cursor:pointer;color:var(--ink)}
.lca .enroll-switch button.on{border-color:var(--teal);background:var(--teal-soft)}
.lca .enroll-price{display:flex;align-items:baseline;gap:10px;margin:18px 0 6px}
.lca .enroll-amt{font-family:Georgia,"Times New Roman",serif;font-size:2.6rem;color:var(--navy-2);line-height:1}
.lca .enroll-note{color:var(--ink-soft);font-weight:700}
.lca .enroll-meta{display:grid;gap:4px;font-size:.9rem;color:var(--ink-soft);margin-bottom:12px}
.lca .enroll-meta > span{display:flex;justify-content:space-between;gap:10px}
.lca .enroll-payfull{display:flex;gap:10px;align-items:flex-start;border:2px solid var(--teal);background:var(--teal-soft);border-radius:10px;padding:12px 14px;margin:8px 0 16px;cursor:pointer}
.lca .enroll-payfull input{width:20px;height:20px;margin-top:2px;flex:none;accent-color:var(--teal)}
.lca .enroll-payfull strong{display:block}.lca .enroll-payfull small{display:block;color:var(--ink-soft);font-size:.85rem;line-height:1.45}
.lca .enroll-card form > label,.lca .enroll-row label{display:block;font-size:.85rem;font-weight:800;margin-bottom:12px}
.lca .enroll-card input[name]{display:block;width:100%;margin-top:5px;height:46px;border:1px solid var(--line);border-radius:8px;padding:10px 12px;font:inherit;font-size:16px}
.lca .enroll-row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.lca .enroll-pay-head{display:flex;justify-content:space-between;font-weight:800;margin:6px 0 10px}.lca .enroll-pay-head span{font-size:.8rem;color:var(--muted)}
.lca .enroll-element{min-height:20px;margin-bottom:10px}.lca .enroll-loading{color:var(--muted);font-size:.9rem}
.lca .enroll-hint{font-size:.85rem;color:var(--ink-soft);margin:6px 0 14px}
@media (max-width:560px){ .lca .enroll-row{grid-template-columns:1fr;gap:0} .lca .enroll-card{padding:18px} }
.lca .mobile-cta{display:none}

@media (max-width:1024px){
  .lca .includes,.lca .bonus-grid,.lca .testimonials{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:900px){
  .lca .hero-grid,.lca .team,.lca .checkout-wrap{grid-template-columns:1fr}
  .lca .hero-photo{justify-self:center;width:min(100%,360px)}
  .lca .hero-photo img{max-height:440px}
  .lca .phases{grid-template-columns:1fr}
  .lca section{padding:56px 0}
  .lca .hero{padding:40px 0 44px}
}
@media (max-width:640px){
  .lca .wrap,.lca .narrow{width:calc(100% - 40px)}
  .lca .includes,.lca .bonus-grid,.lca .testimonials{grid-template-columns:1fr}
  .lca h1{font-size:2rem}
  .lca .hero{padding:30px 0 36px}
  .lca .hero-actions .btn{width:100%}
  .lca .statement{padding:44px 0}
  .lca .guarantee-box{padding:26px 18px}
  .lca .stack-row{flex-direction:column;gap:6px;padding:14px 16px}
  .lca .stack-value{align-self:flex-start}
  .lca .checkout-card{padding:18px}
  .lca .topbar{font-size:.7rem}
  .lca .mobile-cta{display:block;position:fixed;left:0;right:0;bottom:0;z-index:120;background:rgba(8,40,37,.97);padding:10px 14px}
  .lca .mobile-cta a{display:block;text-align:center;background:var(--coral);color:#fff;font-weight:900;padding:14px;border-radius:8px;min-height:52px}
  .lca .final{padding-bottom:110px}
}
@media (prefers-reduced-motion:reduce){ .lca *{transition:none !important} }
`;

export default function AllInPage() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [enrollProgram, setEnrollProgram] = useState('life-change-accelerator');
  const enrollPrograms = ['life-change-accelerator'];
  function chooseEnroll(p) {
    setEnrollProgram(p);
    track('allin_checkout_click', { tier: p });
    setTimeout(() => document.getElementById('enroll-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  useEffect(() => {
    track('allin_view', { page: 'allin', mode: 'two-tier', design: 'v7' });
    const prev = document.title;
    document.title = 'The Life Change Accelerator | A Year of Blood Pressure Coaching with Joel Polley, RN';
    const root = document.documentElement;
    const prevScroll = root.style.scrollBehavior;
    root.style.scrollBehavior = 'smooth';
    return () => {
      document.title = prev;
      root.style.scrollBehavior = prevScroll;
    };
  }, []);

  // One hosted Stripe Checkout per click. Nothing is created on page load.
  async function startCheckout(tier) {
    if (busy) return;
    setError('');
    setBusy(tier);
    track('allin_checkout_click', { tier });
    try {
      const res = await fetch('/api/create-hosted-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, distinctId: getDistinctId(), abHomeVariant: getAbHomeVariant() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.message || data.error || 'Could not start checkout');
      window.location.assign(data.url);
    } catch (err) {
      setBusy('');
      setError(err.message || 'Could not start checkout. Please try again.');
    }
  }

  return (
    <div className="lca">
      <style>{CSS}</style>

      <div className="topbar">{`${SPOTS} spots open`}</div>

      <header className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <div className="eyebrow">12 months of blood pressure coaching with Joel Polley, RN</div>
            <h1>The Life Change Accelerator™</h1>
            <p className="lead">
              <strong>We help your doctor get you off blood pressure medications safely and permanently.</strong>
            </p>
            <p style={{ fontSize: '.8rem', lineHeight: 1.45, color: 'var(--muted)', margin: '2px 0 14px' }}>
              Results vary. Education only, not medical advice. Never stop or change a medicine without your doctor.
            </p>
            <p className="hero-sub">
              For men and women ready to invest in their health. Over the next 12 months, you use
              proven, evidence-based lifestyle changes to support a healthier blood pressure, and
              you learn the habits that keep it there.
            </p>

            <div className="trust-line">
              <span>A plan made for you</span>
              <span>Evidence-based lifestyle methods</span>
              <span>Weekly help + live Q&amp;A</span>
            </div>

            <div className="hero-actions">
              <a href="#tiers" className="btn gold">See how to join ↓</a>
              <a href="#journey" className="btn ghost">See how it works ↓</a>
            </div>
          </div>

          <figure className="hero-photo">
            <img src={scrubsImg} alt="Joel Polley, RN" width="960" height="1200" />
            <figcaption>Joel Polley, RN · Your guide for 12 months</figcaption>
          </figure>
        </div>
      </header>

      <section className="strip">
        <div className="wrap strip-inner">
          <span>Blood Pressure</span>
          <span>Stress</span>
          <span>Sugar</span>
          <span>Sodium</span>
          <span>Movement</span>
          <span>Sleep</span>
        </div>
      </section>

      <section className="statement">
        <div className="narrow">
          <h2>Do less.<br />In the right order.</h2>
          <p>
            You do not need more things to try. You need to know what to do first, what to do next,
            and who to ask when you need help.
          </p>
          <JoelPhoto file="joel-boardroom-table" alt="Joel Polley, RN, seated at a boardroom table, smiling" caption="Joel Polley, RN" maxWidth={320} />
        </div>
      </section>

      <section id="journey">
        <div className="wrap">
          <div className="center">
            <h2>Your next year can be simple.</h2>
            <p className="lead">
              We help you focus on the changes most likely to move your numbers in the right
              direction. Then we help you stay with them long enough to see what works for your body.
            </p>
          </div>

          <div className="phases">
            {PHASES.map((p) => (
              <article className="phase" key={p.n}>
                <div className="num">{p.n}</div>
                <h3>{p.title}</h3>
                <p>{p.body}</p>
                <ul>{p.items.map((i) => <li key={i}>{i}</li>)}</ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="white">
        <div className="wrap">
          <div className="center">
            <h2>You will know what to do next, and why it matters.</h2>
          </div>
          <div className="includes">
            {INCLUDES.map(([title, body]) => (
              <div className="include-item" key={title}>
                <div className="check">✓</div>
                <div><strong>{title}</strong><span>{body}</span></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="wrap team">
          <div className="team-photo">
            <img src="/img/joel/joel-blazer-hallway.webp" alt="Joel Polley, RN, smiling in a blazer in a bright hallway" width="800" height="1000" loading="lazy" decoding="async" style={{ objectPosition: 'center 12%' }} />
          </div>
          <div>
            <h2>You will have real people to help you.</h2>
            <p className="lead" style={{ marginTop: 20 }}>
              You will not get a pile of lessons and get left alone. Joel will help you
              understand your numbers, choose your next steps, and stay with the plan. We also
              bring in other experts when they can help.
            </p>
            <div className="mini-grid">
              <div className="mini">Joel Polley, RN</div>
              <div className="mini">Naturopathic support</div>
              <div className="mini">Trauma expertise</div>
              <div className="mini">Experienced nursing guidance</div>
            </div>
          </div>
        </div>
      </section>

      <section className="white" id="proof">
        <div className="wrap">
          <div className="center">
            <h2>Real people. Real changes.</h2>
          </div>

          <div className="video-proof">
            <article className="video-card">
              <video
                controls
                playsInline
                preload="none"
                poster="/video/brenda-bp-win-poster.jpg"
                onPlay={() => track('allin_proof_video_play', { video: 'brenda-bp-win' })}
              >
                <source src="/video/brenda-bp-win.mp4" type="video/mp4" />
              </video>
              <div className="video-caption">
                <strong>Brenda</strong>
                <span>Her blood pressure story, in her own words.</span>
              </div>
            </article>
          </div>

          <div className="testimonials">
            {QUOTES.map((q) => (
              <article className="testimonial" key={q.who + q.text.slice(0, 14)}>
                <blockquote>{`“${q.text}”`}</blockquote>
                <cite>{q.who}</cite>
                {q.note && <span className="t-note">{q.note}</span>}
              </article>
            ))}
          </div>

          <div className="disclaimer">
            Health outcomes differ by person. Medication decisions should be made with the
            prescribing clinician.
          </div>
        </div>
      </section>

      <section className="white" style={{ paddingTop: 0 }}>
        <div className="narrow">
          <div className="center">
            <h2>Everything inside the Accelerator.</h2>
            <p className="lead">
              You get the plan. You get the coaching. You get support. And when your numbers,
              symptoms, or progress raise a question, you have a place to ask.
            </p>
          </div>

          <div className="stack">
            {STACK.map(([name, value, detail]) => (
              <div className="stack-row" key={name}>
                <div><strong>{name}</strong><span className="stack-detail">{detail}</span></div>
                <span className="stack-value">{value}</span>
              </div>
            ))}
            {BONUSES.map(([name, value, detail]) => (
              <div className="stack-row bonus-row" key={name}>
                <div><strong>{`Bonus: ${name}`}</strong><span className="stack-detail">{detail}</span></div>
                <span className="stack-value">{value}</span>
              </div>
            ))}
            <div className="stack-row stack-total">
              <div><strong>Total value</strong></div>
              <span className="stack-value">{TOTAL_VALUE}</span>
            </div>
          </div>

          <div className="investment">
            <div className="eyebrow" style={{ marginTop: 40 }}>Your investment</div>
            <p className="value-line">{`The program alone is valued at ${CORE_VALUE}. With the bonuses, ${TOTAL_VALUE}.`}</p>
            <div className="price">{PRICE}</div>
            <p>{`The full 12-month program is ${PRICE}.`}</p>
            <div className="today">{`Start today for ${DEPOSIT}`}</div>
            <p style={{ marginTop: 16, fontSize: '.92rem' }}>
              {`Your ${DEPOSIT} saves your spot and comes off the total. The remaining ${BALANCE} goes on the payment schedule you choose, with terms available up to 12 months. Paying in full is the cheapest route.`}
            </p>
          </div>
        </div>
      </section>

      {/* 2026-11-10 Grand Slam rebuild: the mechanism in one picture, above the
          price. The buyer who sees why the number moves believes it can move. */}
      <section className="soft">
        <div className="wrap">
          <div className="center">
            <div className="eyebrow">Why your number keeps climbing</div>
            <h2>Three faucets. One sink.</h2>
            <p className="lead">
              Picture three faucets pouring into one sink: Stress, Sugar, and Sodium. The cuff only
              reads how full the sink is. Pills can lower the water for a while, but the faucets keep
              running. We find the faucet pouring the most for you and turn it down first.
            </p>
          </div>
          <div className="faucets">
            {[
              ['Stress', 'Stress squeezes your blood vessels and keeps your body on alert.'],
              ['Sugar', 'High insulin tells your kidneys to hold on to salt and water.'],
              ['Sodium', 'Hidden salt in packaged food holds water in your blood.'],
            ].map(([name, body]) => (
              <div className="faucet" key={name}>
                <h3>{name}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="checkout" className="white">
        <div className="wrap" id="tiers">
          <div className="center">
            <div className="eyebrow">How you can work with us</div>
            <h2>Two ways to work with us.</h2>
            <p className="lead">Both include the full 12 months with Joel coaching you the whole way. The Healcation adds 3 days in person.</p>
          </div>

          <div className={`tiers${TIERS.length === 1 ? ' single' : ''}`}>
            {TIERS.map((t) => (
              <article className={`tier${t.featured ? ' featured' : ''}`} key={t.key}>
                <div className="tier-tag">{t.tag}</div>
                <h3>{t.name}</h3>
                <p className="tier-blurb">{t.blurb}</p>
                <div className="tier-price">{t.price}</div>
                <div className="tier-price-note">{t.priceNote}</div>
                {t.spots && <div className="tier-spots">{`${SPOTS} open spots`}</div>}

                <ul className="tier-list">
                  {t.yes.map((line) => (
                    <li className="in" key={line}><span aria-hidden="true">✓</span><span>{line}</span></li>
                  ))}
                  {t.no.map((line) => (
                    <li className="out" key={line}><span aria-hidden="true">✕</span><span>{line}</span></li>
                  ))}
                </ul>

                {t.book ? (
                  <a
                    className="btn gold full"
                    href={t.book}
                    target="_blank"
                    rel="noopener"
                    onClick={() => track('allin_book_call_click', { tier: t.key })}
                  >
                    {t.cta}
                  </a>
                ) : t.enroll ? (
                  <button type="button" className="btn gold full" onClick={() => chooseEnroll(t.enroll)}>
                    {t.cta}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn gold full"
                    disabled={busy === t.tier}
                    onClick={() => startCheckout(t.tier)}
                  >
                    {busy === t.tier ? 'Opening secure checkout...' : t.cta}
                  </button>
                )}
                <div className="tier-fine">{t.fine}</div>
                {t.refunds && <div className="tier-fine">{t.refunds}</div>}
              </article>
            ))}
          </div>

          {error && (
            <div className="checkout-error">
              {error}{' '}
              <a href="mailto:braveworksrn@gmail.com">Email us</a> and we will send you a working
              payment link by hand.
            </div>
          )}
          <div className="secure">🔒 Secure checkout by Stripe. Your card details never touch this page.</div>
          <AllInEnrollForm program={enrollProgram} onProgramChange={setEnrollProgram} programs={enrollPrograms} />
        </div>
      </section>

      <section className="deep">
        <div className="wrap">
          <div className="center"><h2>We made room for real life.</h2></div>
          <div className="bonus-grid">
            {BONUSES.map(([title, value, body]) => (
              <div className="bonus" key={title}>
                <h3>{title}</h3>
                <div className="bonus-value">{`${value} value`}</div>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="narrow">
          <div className="guarantee-box">
            <div className="seal">✓</div>
            <h2>Give Us 90 Days.</h2>
            <div className="eyebrow" style={{ marginTop: 8 }}>Life Change Accelerator only</div>
            <div className="eyebrow" style={{ marginTop: 8 }}>{GUARANTEE_NAME}</div>
            <p className="guarantee-quote">{GUARANTEE}</p>
            <p>
              Come in. Follow your plan. Show up for the coaching. Ask for help when you need it.
              Give the process an honest 90 days.
            </p>
            <p><strong>You do the work. We will do ours.</strong></p>
            <div className="guarantee-fine">
              The deposit is non-refundable. This guarantee is about the work and the log, so it does
              not promise a specific medical result and does not replace
              individualized medical care. Individual outcomes vary. Never stop or change prescribed
              medication without your prescribing clinician.
            </div>
          </div>

          <div className="faq">
            {FAQ.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <div className="answer">{a}</div>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="final">
        <div className="narrow">
          <h2>You still have a lot of life to live.</h2>
          <p>This starts with your numbers, but it is really about what better health lets you do next.</p>
          <p style={{ marginTop: 24, color: '#F4F2EC', fontWeight: 700 }}>
            Be there. Enjoy your family. Take the trip. Do the work you love. Live your life.
          </p>
          <JoelPhoto file="joel-tan-blazer-office" alt="Joel Polley, RN, smiling in a tan blazer in his office" caption="Joel Polley, RN" maxWidth={300} />
          <a href="#tiers" className="btn gold">See how to join ↓</a>
        </div>
      </section>

      <div className="mobile-cta">
        <a href="#tiers">{`Save your spot · ${DEPOSIT} down`}</a>
      </div>

      <footer>
        <div className="footer-links">
          <a href="/terms">Program Terms</a>
          <a href="/privacy">Privacy Policy</a>
          <a href="mailto:braveworksrn@gmail.com">Contact Support</a>
        </div>
        <div>
          The Life Change Accelerator is an educational and coaching program and is not a substitute
          for diagnosis, treatment, or medical care from your licensed healthcare professional.
          Individual results vary. If you have an urgent or emergency medical concern, seek
          appropriate medical care immediately.
        </div>
      </footer>
    </div>
  );
}
