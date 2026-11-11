// PayPage (route: /pay) — EMBEDDED Stripe checkout, ported into bpquiz-site so
// the reverted old site charges the new Triangle kits INLINE (no buy.stripe.com
// redirect, which was the step cold buyers abandoned).
//
// 2026-07-13 checkout overhaul (10-expert panel + leak audit):
//   - Standalone route (App.jsx no longer wraps this in SiteLayout): the old
//     Navbar dangled a competing FREE Skool CTA above the card form. This page
//     now renders its own minimal locked header with zero exits.
//   - Order-summary card restates the offer at the point of payment (product,
//     price, contents recap, one-time, delivery promise).
//   - Branded Feel-It-or-Free promise replaces the generic guarantee line.
//   - Instrumented: pay_page_viewed / checkout_form_mounted /
//     checkout_start_failed — this was the funnel's only blind page.
//   - Loading + retry states, Sabbath-aware session minting.
//
// 2026-07-16 Annie-v2 kit frame: the $17 kit branch adopts Annie's checkout
// frame (personalized trigger hook, what's-inside value stack, nurse bio,
// FAQ) with the Stripe form embedded right on the page: no more clicks at
// this point. Corners expanded from the 3 Triangle corners to all 5 quiz
// triggers (sleep = The Midnight Drift, stillness = The Stillness Trigger),
// each a real product set in api/_kit-manifest.js.
//
// Contract (shared with api/create-embedded-checkout.js):
//   POST { tier?='corner', corner?, email? } -> { clientSecret }
// tier is read from ?tier= (corner|tea-48|tea-120). corner is read
// from ?corner= (URL wins), else the quiz result in sessionStorage bp_quiz,
// else null. On completion Stripe returns the top frame to return_url
// (/welcome or /tea-thanks), configured server-side. ZERO em-dashes.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, ShieldCheck } from 'lucide-react';
import { loadStripe } from '@stripe/stripe-js';
import { STRIPE_PUBLISHABLE_KEY } from '../lib/loadEnv';
import { track, getDistinctId, getAbHomeVariant, getFirstTouchUtm } from '../utils/analytics.js';
import { sabbathStatus } from '../utils/sabbath';
import { KIT_STACK, KIT_STACK_TOTAL } from '../data/kitStack.js';


// Which /tea split arm middleware.js bucketed this visitor into.
// Read-only on purpose: checkout must never create an assignment.
function readTeaArm() {
  try {
    const m = document.cookie.match(/(?:^|;\s*)tea_arm=(legacy|shopify)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

// One Stripe instance at module load (Stripe's recommended pattern). Null when
// the publishable key is not set, so the page degrades to a clear message.
const pk = STRIPE_PUBLISHABLE_KEY();
const stripePromise = pk ? loadStripe(pk) : null;

// 2026-07-10: tea-48 / tea-120 added — the bpquiz.com/tea buy buttons come
// here instead of redirecting to buy.stripe.com. The API branch collects the
// shipping address in-checkout.
// 2026-07-13: 'top2' REMOVED — create-embedded-checkout has no top2 price, so
// accepting it here rendered a $17 order card and then looped 400 -> retry
// forever. Stale top2 links now degrade to the $17 corner offer instead of a
// dead register.
// 2026-10-21 (Joel): 'complete' REMOVED, the $47 kit is killed. A stale
// ?tier=complete link degrades to the $17 corner register here, and
// api/create-embedded-checkout.js folds it the same way server-side.
const VALID_TIERS = new Set(['corner', 'tea-48', 'tea-120']);
// 2026-07-16: all 5 quiz triggers are valid corners. Keep in sync with
// api/create-embedded-checkout.js VALID_CORNERS and api/_kit-manifest.js
// ALL_CORNERS.
const VALID_CORNERS = new Set(['stress', 'sugar', 'sodium', 'sleep', 'stillness']);
const TEA_TIERS = new Set(['tea-48', 'tea-120']);
// The triggers the $17 delivery ships a set for. Used by the round 10 hero
// line and the "Starts with" pill. Round 11 (2026-11-11): modulesForTier() in
// api/_kit-manifest.js now adds the Midnight Drift or Stillness set to the
// complete kit, so all five quiz triggers get the "start there" line.
const SET_CORNERS = VALID_CORNERS;

// 2026-07-26: ?src= names the funnel that sent this buyer to the register.
// ALLOWLISTED, never echoed raw: /pay takes an arbitrary ?src= from anyone on
// the internet, and an unbounded property value would blow up PostHog
// cardinality (and the funnel_version value space with it).
//   foods101 = the 101 Foods squeeze -> thank-you OTO (FoodsGuideThanks.jsx:40)
//   skipquiz = TriggerLanding's skip-the-quiz buy link
const VALID_SRC = new Set(['foods101', 'skipquiz']);
// Only funnels with their OWN label appear here; everything else keeps
// 'annie-v2', so variant A and the existing dashboards do not move.
const FUNNEL_BY_SRC = { foods101: 'foods101-v1' };

// label = short product label; triggerName = the quiz result name used in the
// personalized hook and the "Built for your ..." badge.
const TRIGGER_META = {
  stress: { label: 'Stress', triggerName: 'The Stress Spike' },
  sugar: { label: 'Sugar', triggerName: 'The Sugar Surge' },
  sodium: { label: 'Sodium', triggerName: 'The Sodium Trap' },
  sleep: { label: 'Midnight Drift', triggerName: 'The Midnight Drift' },
  stillness: { label: 'Stillness', triggerName: 'The Stillness Trigger' },
};

function readContext() {
  // URL params are parsed OUTSIDE the storage reads: a blocked sessionStorage
  // (Chrome "block all cookies", some in-app webviews) or a corrupt bp_quiz
  // value must never discard the ?tier=/?corner= the buy link carried, or a
  // $47 complete link silently degrades to the generic $17 register.
  let tier = 'corner';
  let corner = null;
  let src = '';
  let sabbathOverride = null; // 'force' | 'off' | null
  // 2026-08-06 (Joel): ?focus=1 renders ONLY the embedded Stripe checkout
  // (plus the secure header and the legal footer). No hero, no order summary,
  // no What's-Inside, no FAQ. The homepage buy buttons use it: the buyer
  // already read the whole sales letter one click ago, and re-selling on the
  // pay page was measured friction. Quiz/trigger-funnel entries WITHOUT the
  // param keep the full frame.
  let focus = false;
  try {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('tier');
    tier = VALID_TIERS.has(t) ? t : 'corner';
    focus = params.get('focus') === '1';
    // ?corner= wins (the sale-first buy links pass corner=stress so a
    // quiz-skipper gets the Stress kit), else the quiz result, else null.
    const urlCorner = params.get('corner');
    if (VALID_CORNERS.has(urlCorner)) corner = urlCorner;
    const s = params.get('src');
    src = VALID_SRC.has(s) ? s : '';
    sabbathOverride = params.get('sabbath');
  } catch {
    /* defaults hold */
  }
  if (!corner) {
    try {
      const quiz = JSON.parse(sessionStorage.getItem('bp_quiz') || '{}');
      if (quiz && VALID_CORNERS.has(quiz.corner)) corner = quiz.corner;
    } catch {
      /* private mode / corrupt record */
    }
  }
  let email = '';
  try {
    email = localStorage.getItem('bwbp_lead_email') || '';
  } catch {
    /* private mode */
  }
  return { tier, corner, src, email, sabbathOverride, focus };
}

// Mirrors SabbathGate's host scope: only the apex storefront rests.
function isStoreHost() {
  try {
    const h = window.location.hostname;
    return h === 'bpquiz.com' || h === 'www.bpquiz.com';
  } catch {
    return false;
  }
}

// What the buyer is paying for, restated at the point of payment. Contents
// mirror api/_kit-manifest.js modulesForTier() EXACTLY (corner tier ships 11
// files — the trigger's protocol + formulary + doctor sheet plus the full
// 8-item library; complete ships 19). If the manifest changes, this copy and
// the CheckoutPage stack change with it, or buyers hit the not-received gap
// at the exact point of payment.
function orderSummary() {
  // 2026-10-21: the $47 complete branch is gone with the kit; every
  // non-tea tier renders the $17 corner summary.
  // 2026-11-11 (CRO round 10): the title used to be "Your <trigger> Reset
  // Kit", which sold a slice. The $17 delivers the complete kit
  // (normalizeTier() in api/_kit-manifest.js), and the results card that sent
  // her here sells "The Complete BP Reset". Same name on both screens, for
  // every trigger, so the summary no longer needs the tier or the corner.
  return {
    title: 'The Complete BP Reset Kit',
    price: '$17',
    body: 'All three 10-day plans (stress, sugar, sodium) and the Freedom Finale, the Herb Formulary for all three corners, and a Bring This To Your Doctor sheet for each. Plus the full library: the Master Blood Pressure Document, Top 10 Herbs Deep Dive, Cook For Life Cookbook, White Coat Syndrome Guide, BP FAQ, the Overmedicated Boomers book, your BP Tracker, and the Triangle Meal Plan.',
  };
}

const TEA_SUMMARY = {
  'tea-48': { title: 'Steady, 1-Month Supply', price: '$48', body: 'One 100g pouch, 50 to 60 cups of the daily ritual. Caffeine-free.' },
  'tea-120': { title: 'Steady, The Daily Ritual (90 days)', price: '$120', body: 'Three 100g pouches, roughly 150 to 180 cups. Caffeine-free. Ships free.' },
};

// The $17 kit's value stack, itemized at the point of payment (Hormozi stack:
// every deliverable named with its own value, totaled against the price).
// Items mirror api/_kit-manifest.js corner tier EXACTLY (11 downloads).
// Values are honest solo-price anchors, not invented retail claims.
//
// 2026-07-26 (foods101-v1): moved to src/data/kitStack.js so this page and the
// 101 Foods thank-you OTO render the SAME stack from ONE source. They used to
// be two hand-maintained copies, which is exactly how the $258 vs $209 drift
// between CheckoutPage and PayPage happened. Imported at the top of this file.

const WHATS_INSIDE = [
  // 2026-11-11 (CRO round 10): was "Your Trigger, Actually Addressed / A plan
  // built for your #1 cause." The kit now covers all three corners.
  {
    title: 'Your Trigger First, Then The Other Two',
    text: 'You start with your #1 cause. The kit also covers the two that feed it, so you are not fixing one while the other two run loose.',
  },
  {
    title: 'Become The Person Who Started',
    text: 'Most people mean to start. This helps you really do it. Today, not someday.',
  },
  {
    title: '10 Minutes To Your First Step',
    text: 'No homework. No list of 20 things to buy. Open it and you will know your first step.',
  },
  {
    title: 'Built By A Nurse, Not An Influencer',
    text: '20 years of ICU and ER nursing decided what belongs in here.',
  },
];

const FAQ = [
  {
    q: 'Is this a subscription?',
    a: 'No. You pay $17 one time. It is yours to keep. Nothing renews.',
  },
  {
    q: 'What do I get right away?',
    a: 'Everything, right away. Your files open on the next screen, and a copy goes to your email in about a minute. Nothing ships. No waiting.',
  },
  {
    q: 'What if it is not the right fit?',
    a: 'Run the full 10-day plan. If you do not feel a difference, reply with the word REFUND and your money comes back. Keep everything either way.',
  },
];

const serif = { fontFamily: "'Fraunces', Georgia, serif", fontWeight: 550 };

// 2026-11-11 (CRO round 10): the kit hero, summary title, and stack rows now
// match the results card ("The Complete BP Reset. All of it.").
const PAY_HERO_VERSION = 'complete-match-2026-11-11';

const sectionLabel = {
  fontSize: '0.7rem',
  fontWeight: 700,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  color: 'var(--sage-deep, #2E3A30)',
  margin: '0 0 0.8rem',
};

export default function PayPage() {
  const { tier, corner, src, email: initialEmail, sabbathOverride, focus } = useMemo(readContext, []);
  // Derived per view, never a persisted super property: this register serves
  // several live funnels at once, and a device-global label would follow the
  // buyer into every later event. '' src keeps the historic 'annie-v2' label,
  // so nothing that reads the existing dashboards moves.
  const funnelVersion = FUNNEL_BY_SRC[src] || 'annie-v2';
  // Prefill locks Stripe's email field (customer_email is not editable in
  // embedded checkout), so a typo'd quiz email or a shared device needs an
  // escape hatch: clearing this re-creates the session with a typeable field.
  const [email, setEmail] = useState(initialEmail);
  const containerRef = useRef(null);
  const [error, setError] = useState('');
  const [mounted, setMounted] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  // Bumped by the resting-watch interval the moment the Sabbath ends, so the
  // register wakes itself (SabbathGate's overlay lifts itself the same way; a
  // one-shot check here would leave a buyer staring at a dead page after
  // Saturday sundown).
  const [sabbathTick, setSabbathTick] = useState(0);
  const isTea = TEA_TIERS.has(tier);
  const isKit = tier === 'corner';
  const kit = orderSummary();
  const tea = TEA_SUMMARY[tier];
  const meta = corner ? TRIGGER_META[corner] : null;

  useEffect(() => {
    track('pay_page_viewed', {
      funnel_version: funnelVersion,
      src,
      tier,
      ...(corner ? { corner } : {}),
      // 2026-11-11 (CRO round 10): which /pay hero this buyer saw. Only the
      // kit branch outside focus mode renders the new hero.
      ...(tier === 'corner' && !focus ? { pay_hero: PAY_HERO_VERSION } : {}),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let checkout;
    let cancelled = false;

    // While the Sabbath overlay covers this page, do not mint a Stripe session
    // underneath it (they expire unpaid and pollute the created-session count).
    // Fail open exactly like SabbathGate: any doubt, the register works.
    const isResting = () => {
      const status = sabbathStatus(new Date());
      return (
        sabbathOverride === 'force' ||
        (status.active && sabbathOverride !== 'off' && isStoreHost())
      );
    };
    if (isResting()) {
      // Watch for sundown: the moment the Sabbath ends, bump sabbathTick so
      // this effect re-runs and mounts the form (matching SabbathGate's
      // self-lifting overlay).
      const id = setInterval(() => {
        if (!isResting()) setSabbathTick((t) => t + 1);
      }, 60 * 1000);
      return () => clearInterval(id);
    }

    async function init() {
      if (!stripePromise) {
        setError('Checkout is briefly unavailable. Please refresh in a moment, or use the button on the previous page again.');
        track('checkout_start_failed', { funnel_version: funnelVersion, src, tier, stage: 'no_key' });
        return;
      }
      try {
        const stripe = await stripePromise;
        checkout = await stripe.initEmbeddedCheckout({
          fetchClientSecret: async () => {
            const res = await fetch('/api/create-embedded-checkout', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              // src rides along so the server can stamp the originating funnel
              // onto the Stripe session metadata (and from there onto the
              // server-side purchase event). Extra body keys are ignored by
              // older server builds, so this is safe either way.
              body: JSON.stringify({ tier, corner, src, email, ph_did: getDistinctId(), ab_variant: getAbHomeVariant(), tea_arm: readTeaArm(), utm: getFirstTouchUtm() }),
            });
            // 409 already_purchased: the duplicate-purchase guard
            // (api/_dupe-guard.js) saw a completed paid order for this email
            // and tier in the last 30 minutes. Surface the real reason instead
            // of the generic "did not load" message, which previously led
            // buyers to try again and get charged twice.
            if (res.status === 409) {
              const dupe = await res.json().catch(() => ({}));
              if (dupe.error === 'already_purchased') {
                const e = new Error('already_purchased');
                e.userMessage = dupe.message;
                throw e;
              }
            }
            if (!res.ok) throw new Error('start_failed');
            const data = await res.json();
            if (!data.clientSecret) throw new Error('no_secret');
            return data.clientSecret;
          },
        });
        if (cancelled) {
          checkout.destroy();
          return;
        }
        checkout.mount(containerRef.current);
        setMounted(true);
        setError('');
        track('checkout_form_mounted', { funnel_version: funnelVersion, src, tier });
      } catch (err) {
        setMounted(false);
        setError(
          err?.message === 'already_purchased' && err.userMessage
            ? err.userMessage
            : 'The order form did not load. Your card was NOT charged. Tap below to try again.',
        );
        track('checkout_start_failed', {
          funnel_version: funnelVersion,
          src,
          tier,
          // 'no_secret' is a session-creation failure too (API 200 without a
          // clientSecret); only true mount/stripe-js failures land in 'mount'.
          stage:
            err && (err.message === 'start_failed' || err.message === 'no_secret')
              ? 'create_session'
              : 'mount',
        });
      }
    }

    init();
    return () => {
      cancelled = true;
      try {
        if (checkout) checkout.destroy();
      } catch {
        /* already gone */
      }
    };
    // src + funnelVersion are stable primitives derived once from the URL, so
    // listing them cannot re-mint a Stripe session; they are here only to keep
    // the dependency list honest.
  }, [tier, corner, src, funnelVersion, email, sabbathOverride, retryKey, sabbathTick]);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cream, #FBF8F1)' }}>
      {/* Minimal locked header: no nav, no competing offers, no exits. */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.6rem',
          padding: '0.9rem 1rem',
          borderBottom: '1px solid var(--line, #E5DFD2)',
          background: '#fff',
        }}
      >
        <span style={{ fontWeight: 800, color: 'var(--ink, #121110)', letterSpacing: '-0.01em' }}>
          BraveWorks<span style={{ fontStyle: 'italic', marginLeft: '0.12em', color: 'var(--clay, #B85A36)' }}>RN</span>
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8rem', color: 'var(--dark-gray, #555)' }}>
          <Lock size={13} aria-hidden /> Secure checkout · Joel Polley, Reg. Nurse
        </span>
      </header>

      <section style={{ maxWidth: 720, margin: '0 auto', padding: 'clamp(1.25rem, 4vw, 2.5rem) 1.25rem' }}>
        {/* ─── Hero (Annie-v2 frame for the $17 kit) ─────────────── */}
        {/* focus mode (?focus=1): the ONLY things on the page are the secure
            header, the Stripe embed, and the legal footer. */}
        {!focus && (isKit ? (
          <div style={{ textAlign: 'center', marginBottom: '1.2rem' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.68rem',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'var(--sage-deep, #2E3A30)',
                background: 'var(--sage-soft, #C5CDBF)',
                padding: '0.35rem 0.9rem',
                borderRadius: 999,
                marginBottom: '0.9rem',
              }}
            >
              Instant download. Yours to keep.
            </span>
            {/* 2026-11-11 (CRO round 10): message match. The results card that
                sends her here says "The Complete BP Reset. All of it." and this
                page used to answer "Finally Get Ahead Of the Stress Spike
                That's Been Driving Your Numbers Up" over "Your Stress Reset
                Kit", which read like a different, smaller product at the
                moment she pays. Same headline as the card now; her trigger
                stays as the place to start, as the card says. 23 of 173 kit
                sessions paid (13.3%, Stripe 10-12 to 11-11). Measure with
                pay_page_viewed -> purchase where pay_hero = PAY_HERO_VERSION. */}
            <h1
              style={{
                ...serif,
                fontSize: 'clamp(1.55rem, 5vw, 2.2rem)',
                lineHeight: 1.18,
                margin: '0 auto 0.7rem',
                maxWidth: '18ch',
                color: 'var(--ink, #121110)',
              }}
            >
              The Complete BP Reset.{' '}
              <em style={{ fontStyle: 'italic', color: 'var(--clay, #B85A36)' }}>All of it.</em>
            </h1>
            <p
              style={{
                fontSize: '0.98rem',
                lineHeight: 1.6,
                color: 'var(--ink-soft, #2B2824)',
                maxWidth: '56ch',
                margin: '0 auto 0.6rem',
              }}
            >
              {/* Round 10 showed this for the three Triangle corners only.
                  Round 11: the delivery now ships every trigger's set, so a
                  Midnight Drift or Stillness buyer gets it too. */}
              {SET_CORNERS.has(corner)
                ? `Your loudest trigger is ${meta.triggerName.replace('The ', 'the ')}, so you start there. `
                : ''}
              You get every part of the kit: all three corners, the Freedom Finale, and
              the full library. One payment. No subscription.
            </p>
            <p
              style={{
                fontSize: '0.85rem',
                fontStyle: 'italic',
                color: 'var(--sage-deep, #2E3A30)',
                maxWidth: '52ch',
                margin: '0 auto',
              }}
            >
              Why $17? Because I never want price to be the reason someone does not start.
            </p>
          </div>
        ) : (
          <div style={{ textAlign: 'center', marginBottom: '1.1rem' }}>
            <h1 style={{ fontSize: 'clamp(1.4rem, 4vw, 1.9rem)', margin: '0 0 0.5rem', color: 'var(--navy, #1a2b4a)' }}>
              {isTea ? 'Your Steady is almost on its way.' : `${kit.title}. ${kit.price}, one time.`}
            </h1>
          </div>
        ))}
        {!focus && (<>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '1.25rem', flexWrap: 'wrap', fontSize: '0.85rem', color: 'var(--dark-gray, #555)', marginBottom: '1.1rem' }}>
          <span>Encrypted, secured by Stripe</span>
          <span>{isTea ? '60-day guarantee · Ships in 5 to 7 business days' : '30-day Feel-It-or-Free promise'}</span>
        </div>

        {/* Order summary: the offer, restated where the money changes hands. */}
        <div
          style={{
            maxWidth: 560,
            margin: '0 auto 1.25rem',
            padding: '1rem 1.1rem',
            background: '#fff',
            border: '1px solid var(--line, #E5DFD2)',
            borderRadius: 12,
            fontSize: '0.9rem',
            lineHeight: 1.55,
            color: 'var(--ink-soft, #2B2824)',
          }}
        >
          {isKit && SET_CORNERS.has(corner) && (
            <span
              style={{
                display: 'inline-block',
                fontSize: '0.66rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'var(--clay, #B85A36)',
                background: '#F7EAE6',
                padding: '0.3rem 0.7rem',
                borderRadius: 999,
                marginBottom: '0.55rem',
              }}
            >
              Starts with your {meta.triggerName.replace('The ', '')}
            </span>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', fontWeight: 700, color: 'var(--ink, #121110)', marginBottom: '0.35rem' }}>
            <span>{isTea ? tea.title : kit.title}</span>
            <span>{isTea ? tea.price : kit.price}</span>
          </div>
          {isKit ? (
            <>
              <ul style={{ listStyle: 'none', margin: '0 0 0.6rem', padding: 0 }}>
                {KIT_STACK.map((item) => (
                  <li
                    key={item.name}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: '0.8rem',
                      alignItems: 'baseline',
                      padding: '0.32rem 0',
                      borderBottom: '1px dashed var(--line, #E5DFD2)',
                      fontSize: '0.86rem',
                    }}
                  >
                    <span>{item.name}</span>
                    <span style={{ whiteSpace: 'nowrap', color: 'var(--sage-deep, #2E3A30)', fontWeight: 600 }}>
                      ${item.value} value
                    </span>
                  </li>
                ))}
              </ul>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '0.8rem',
                  fontWeight: 700,
                  color: 'var(--ink, #121110)',
                  fontSize: '0.92rem',
                  marginBottom: '0.2rem',
                }}
              >
                {/* 2026-07-26: the strikethrough is GONE, deliberately. $209
                    is an honest sum of the eleven solo values, but it has
                    never been charged as a price, so rendering it crossed out
                    (and calling it "Total value" next to $17) read as a
                    former-price claim. The guide this funnel delivers promises
                    "no crossed out numbers that never existed". Same wording
                    as the guide and the 101 Foods OTO page. */}
                <span>Real value of the eleven documents</span>
                <span style={{ whiteSpace: 'nowrap', color: 'var(--clay, #B85A36)' }}>
                  ${KIT_STACK_TOTAL}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '0.8rem',
                  fontWeight: 800,
                  color: 'var(--clay, #B85A36)',
                  fontSize: '1.02rem',
                  marginBottom: '0.5rem',
                }}
              >
                <span>You pay today</span>
                <span>$17</span>
              </div>
            </>
          ) : (
            <p style={{ margin: '0 0 0.45rem' }}>{isTea ? tea.body : kit.body}</p>
          )}
          {!isTea && (
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--dark-gray, #555)' }}>
              One payment. Not a subscription. Nothing renews. Your kit opens on the next
              screen, and a copy goes to your email in about a minute.
            </p>
          )}
          {isTea && (
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--dark-gray, #555)' }}>
              One-time order. Blended by hand in small, dated batches and shipped to your door.
            </p>
          )}
        </div>
        </>)}

        {error && (
          <div style={{ textAlign: 'center', margin: '0 auto 1rem', maxWidth: '52ch' }}>
            <p role="alert" style={{ color: 'var(--clay, #b85a36)', margin: '0 0 0.7rem' }}>
              {error}
            </p>
            <button
              type="button"
              onClick={() => {
                setError('');
                setRetryKey((k) => k + 1);
              }}
              style={{
                background: 'var(--clay, #B85A36)',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '0.6rem 1.4rem',
                fontSize: '0.95rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
          </div>
        )}

        {/* Stripe mounts the embedded card form here: checkout right on the
            page, no further clicks. */}
        {!mounted && !error && (
          <p style={{ textAlign: 'center', color: 'var(--dark-gray, #666)', fontSize: '0.9rem', margin: '0 0 0.75rem' }}>
            Opening your secure checkout. One moment.
          </p>
        )}
        <div ref={containerRef} style={{ maxWidth: 680, margin: '0 auto', minHeight: 320 }} />

        {/* Stripe locks a prefilled email field. Give the buyer a way out of a
            typo'd or someone-else's saved email without leaving the page. */}
        {mounted && email && (
          <p style={{ textAlign: 'center', fontSize: '0.82rem', color: 'var(--dark-gray, #666)', margin: '0.6rem auto 0' }}>
            Wrong email on the form?{' '}
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem('bwbp_lead_email');
                } catch {
                  /* private mode */
                }
                setEmail('');
                setMounted(false);
                setError('');
                setRetryKey((k) => k + 1);
              }}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: 'var(--clay, #B85A36)',
                textDecoration: 'underline',
                cursor: 'pointer',
                font: 'inherit',
              }}
            >
              Tap here to type a different one
            </button>
            .
          </p>
        )}

        {/* Risk reversal, restated in full at the point of payment. Terms match
            CheckoutPage's live Feel-It-or-Free block verbatim in substance. */}
        {!focus && !isTea && (
          <div
            style={{
              display: 'flex',
              gap: '0.6rem',
              alignItems: 'flex-start',
              maxWidth: 560,
              margin: '1.25rem auto 0',
              padding: '0.8rem 1rem',
              background: '#FAF5FF',
              border: '1px solid #E9D5FF',
              borderRadius: 12,
              fontSize: '0.85rem',
              lineHeight: 1.55,
              color: '#3E2451',
            }}
          >
            <ShieldCheck size={18} aria-hidden style={{ flexShrink: 0, marginTop: 2, color: '#6C3483' }} />
            <p style={{ margin: 0 }}>
              <strong>Joel's promise:</strong> run the full 10-day plan. If you do not feel a
              difference, reply with the word <strong>REFUND</strong> and your money comes back.
              Keep the books either way. No hoops, no fine print.
            </p>
          </div>
        )}

        {/* ─── Annie-v2 trust stack under the register (kit only) ── */}
        {!focus && isKit && (
          <div style={{ maxWidth: 560, margin: '2rem auto 0' }}>
            <div style={sectionLabel}>What&rsquo;s Inside</div>
            {WHATS_INSIDE.map((item, i) => (
              <div
                key={item.title}
                style={{
                  display: 'flex',
                  gap: '0.85rem',
                  alignItems: 'flex-start',
                  padding: '0.85rem 0',
                  borderBottom: '1px solid var(--line, #E5DFD2)',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    flexShrink: 0,
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: 'var(--sage-soft, #C5CDBF)',
                    color: 'var(--sage-deep, #2E3A30)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                  }}
                >
                  {i + 1}
                </span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.93rem', color: 'var(--ink, #121110)', marginBottom: 2 }}>
                    {item.title}
                  </div>
                  <div style={{ fontSize: '0.87rem', lineHeight: 1.55, color: 'var(--ink-soft, #2B2824)' }}>{item.text}</div>
                </div>
              </div>
            ))}

            {/* Nurse bio */}
            <div
              style={{
                display: 'flex',
                gap: '0.9rem',
                alignItems: 'flex-start',
                background: 'var(--paper-warm, #EFE8DB)',
                borderRadius: 12,
                padding: '1.1rem 1.15rem',
                margin: '1.4rem 0',
              }}
            >
              <picture>
                <source srcSet="/headshot.webp" type="image/webp" />
                <img
                  src="/headshot.jpg"
                  alt="Joel Polley, RN"
                  width="52"
                  height="52"
                  loading="lazy"
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: '2px solid var(--line, #D8CFBD)',
                    flexShrink: 0,
                  }}
                />
              </picture>
              <div>
                <div style={{ ...serif, fontSize: '0.98rem', color: 'var(--sage-deep, #2E3A30)', marginBottom: 3 }}>
                  Joel Polley, RN
                </div>
                <p style={{ fontSize: '0.87rem', lineHeight: 1.6, color: 'var(--ink-soft, #2B2824)', margin: 0 }}>
                  ICU &amp; ER nurse, 20 years. I built this because &ldquo;eat better, move
                  more, stress less&rdquo; never told anyone how. This kit starts where the
                  free quiz ends.
                </p>
              </div>
            </div>

            {/* FAQ */}
            <div style={sectionLabel}>Questions</div>
            {FAQ.map((item) => (
              <div key={item.q} style={{ padding: '0.8rem 0', borderBottom: '1px solid var(--line, #E5DFD2)' }}>
                <div style={{ fontWeight: 700, fontSize: '0.91rem', color: 'var(--sage-deep, #2E3A30)', marginBottom: 4 }}>
                  {item.q}
                </div>
                <div style={{ fontSize: '0.87rem', lineHeight: 1.6, color: 'var(--ink-soft, #2B2824)' }}>{item.a}</div>
              </div>
            ))}
          </div>
        )}

        <p style={{ textAlign: 'center', color: 'var(--dark-gray, #666)', fontSize: '0.8rem', maxWidth: '58ch', margin: '1.5rem auto 0' }}>
          This is education and lifestyle support, not medical advice, diagnosis, or treatment. See our{' '}
          <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.
        </p>
      </section>
    </div>
  );
}
