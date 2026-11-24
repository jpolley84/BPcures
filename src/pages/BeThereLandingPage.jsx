// /coaching (and /coaching-vip) — "Life Beyond the Numbers", the Be There
// 30-day program landing.
//
// 2026-07-17 v3: full rebuild on Annie's high-converting sales-page draft
// (Life-Beyond-the-Numbers-Sales-Page.html) at Joel's direction: her section
// order, her copy, her two-column editorial layout, plus her explicit design
// notes (big bold BE THERE tease with a gap before the breakdown, gold
// accents, visual panels, contrast tables, big serif band lines).
//
// Ecosystem-accuracy rules preserved from v2 (do NOT regress these):
//   - Credibility stays the verified claim: 20 years RN, ICU & Emergency
//     Medicine. Annie's draft's "22+ years nursing / 12+ years coaching" is
//     unverified and NOT used.
//   - Testimonials section OMITTED until real attributed quotes exist
//     (Joel-approved decision; draft only had placeholder screenshots).
//   - Every CTA routes to /apply (the prequalification wizard). The wizard's
//     thank-you screen carries the welcome video + investment reveal, so the
//     "what happens after you apply" steps on this page stay true.
//   - No pricing on this page. Zero em/en dashes in visible copy (draft copy
//     adapted to periods/commas). Compliance footer + hero disclaimer kept.
//   - Image slots render as branded visual panels (no "PLACEHOLDER" text on
//     a live page); swap in real photography when Annie supplies it.
//
// 2026-08-04 v4 (Joel, after Omar Eltakori's masterclass): copy restructured on
// the Matthew 11:28-30 (MSG) pattern. Six moves, in this order:
//   1. SELF-IDENTIFY with a question, not a claim. The passage does not ask
//      "are you a sinner," it asks whether you are burned out on the thing that
//      was supposed to fix you. Our version: she already takes the medication.
//   2. CONNECT before mechanism. Relational verbs only (walk with, work with).
//   3. ENROLL IN THE PAIN BEHIND THE PAIN. Not "your number is high." That is
//      the surface. The real wound is having done everything right and watched
//      the dose go up anyway, and what that made her believe about herself.
//   4. PAYOFF IN PICTURESQUE LANGUAGE, and the vacation behind the vacation:
//      not lower numbers, not even the grandbaby, but no longer living as a
//      patient. "Freely and lightly."
//   5. TELL AND SHOW.
//   6. MAKE YES OBVIOUSLY CHEAPER THAN NO by pre-answering the objection, the
//      way the passage promises nothing heavy or ill-fitting.
//
// 2026-11-23 (Joel, BP-only overhaul): SUPERSEDES the medication line below
// for this page. Joel chose, knowing the risk, to state the core promise
// verbatim: "We help your doctor get you off blood pressure medications
// safely and permanently." It always travels with its disclaimer, and the
// page still never tells anyone to stop a pill on their own. The audience is
// now men and women ready to invest in their health, not women over 40.
//
// ⚠️ (OLDER RULE, see note above) THE MEDICATION LINE, DO NOT CROSS IT. Joel's brief was "people who are on
// pills and want off." That desire is real and this page now speaks to it, but
// NOTHING here promises, implies, or hints that this program reduces or ends a
// prescription. That is a clinical decision, it is not ours, and a woman who
// stops a BP medication because a sales page made her feel brave can stroke.
// What we promise is the honest and still-valuable thing: we help her become
// the patient whose doctor CAN have that conversation with her, because she
// arrives with a month of her own data instead of a hope. Every med
// reference on this page must keep that shape. See the FAQ answer, which is
// deliberately long, and the "About the Pills" section.
//
// UI/UX: scroll-reveal (IntersectionObserver, fail-open), pulse hero rings,
// sticky mobile apply bar, animated FAQ accordion, reduced-motion safe.

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { track } from '../utils/analytics';

// ---- scroll-reveal ---------------------------------------------------------
function useReveal() {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const els = Array.from(document.querySelectorAll('.lbn [data-rv]'));
    const pending = new Set(els);
    const reveal = (el) => {
      el.classList.add('rv-in');
      pending.delete(el);
    };
    const revealAll = () => pending.forEach((el) => reveal(el));
    // FAIL-OPEN: content visibility must never depend on the observer
    // delivering callbacks.
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      revealAll();
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            reveal(e.target);
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
    );
    els.forEach((el) => io.observe(el));
    // Safety net for webviews that throttle or drop IO callbacks AFTER the
    // initial delivery (the old `fired` flag was defeated by that initial
    // delivery and never actually protected below-fold content): on every
    // scroll/resize, rAF-throttled, reveal any still-hidden element whose
    // rect is inside the viewport. Cheap (Set shrinks to zero) and keeps the
    // staggered reveal effect intact in healthy browsers.
    let rafId = 0;
    const sweep = () => {
      rafId = 0;
      if (!pending.size) return;
      const vh = window.innerHeight || document.documentElement.clientHeight;
      pending.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top < vh && r.bottom > 0) reveal(el);
      });
    };
    const onScroll = () => {
      if (!rafId && pending.size) rafId = requestAnimationFrame(sweep);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    sweep();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      io.disconnect();
    };
  }, []);
}

// ---- content ---------------------------------------------------------------
// The vacation behind the vacation. Each card names the obvious want in the
// label, then the line underneath goes one layer past it to the thing she
// actually misses. "Be there for the grandbaby" is the vacation. "Not be the
// one they worry about" is the vacation behind the vacation.
const PAYOFFS = [
  {
    label: 'So You Can Be There',
    h: 'Not as the one everybody is quietly keeping an eye on. Just as you.',
    p: 'The wedding. The graduation. The new grandbaby. And nobody scanning your face across the room to see if you look alright.',
  },
  {
    label: 'So You Can Go',
    h: 'Pack a bag without packing a plan for what might go wrong.',
    p: 'Not just get on the plane. Get on it without the mental list of the nearest hospital, the pill case, the what-if you never say out loud to anyone.',
  },
  {
    label: 'So You Can Stop Explaining',
    h: 'No more narrating your health at every dinner table.',
    p: 'You are tired of being the health conversation. You want to be in the conversation about something else, anything else, the way you used to be.',
  },
  {
    label: 'So You Can Have Your Name Back',
    h: 'Be yourself again instead of a condition being managed.',
    p: 'Eat without doing math. Stand up without bracing. Go a whole day without thinking about your blood pressure once, and only notice that night that you did not.',
  },
];

const ROOT_LIST = [
  'Years of stress that never truly turned off.',
  'Food choices built around getting through the day, not health.',
  'Sleep that keeps getting pushed to the bottom of the list.',
  'Plans so strict that one hard day broke the whole thing.',
];

const NOT_LIST = [
  'Another miracle pill or supplement stack.',
  'A detox you suffer through and never repeat.',
  'A list of forbidden foods that makes family meals miserable.',
  'Hours of exercise that punish your knees and your schedule.',
  'A perfect plan that only works during a perfect week.',
];

const IS_LIST = [
  'Simple shifts you can repeat.',
  'Food that still feels like food.',
  'Movement that meets you where you are.',
  'Stress and sleep changes that work in a real home.',
  'A way to bounce back before one hard day becomes one hard month.',
];

// 2026-08-06: aligned to Triangle canon (Stress · Sugar · Sodium) per Joel,
// replacing the Pressure/Plate/Pattern dialect this page inherited from
// Annie's sales page. Naming the loudest corner is part of the R (Read) step
// of a RESET. Canon: BRAVEWORKS_FRAMEWORK_BIBLE.md.
const TRIANGLE_CARDS = [
  {
    h: 'Stress',
    p: 'The weight you carry. The people you care for. The worries you keep swallowing. The sleep your mind keeps interrupting.',
    so: 'So you can feel calmer in your body instead of living on alert.',
  },
  {
    h: 'Sugar',
    p: 'The sweet stuff, the drinks, the sauces, and the portions that add up quietly. Not because you are careless. Nobody ever showed you a way that works in real life.',
    so: 'So you can enjoy food and still feel proud of how you are caring for yourself.',
  },
  {
    h: 'Sodium',
    p: 'The salt hiding in the packages, the takeout, and the quick meals a busy week demands. Water follows salt, and pressure follows water.',
    so: 'So your body can finally let go of what it has been holding.',
  },
];

// Approved, permission-granted testimonials ONLY. Source of truth:
// bpquiz-site/docs/testimonials.md. Every entry must have documented consent
// and carries "Results not typical." NEVER add a quote here without a matching
// GRANTED entry in that ledger. Joel's additional client wins get appended as
// he confirms permission for each.
const TESTIMONIALS = [
  {
    quote: 'My blood pressure is back to normal, 124/80. Reduced salt, started little exercises. I had a trigger that elevated it, and since then things have got back to normal.',
    name: 'BraveWorks reader',
    note: 'Shared with permission · results not typical',
  },
  // 2026-08-12 (Joel): two public social comments Joel supplied by screenshot.
  // Public statements, quoted as posted, first name only. Ledger entries in
  // docs/testimonials.md. Two more (Gary, Orlando) are HELD pending a consent
  // reply because they arrived by private DM — do not add without it.
  {
    quote: 'From my 20s to now being 67, on 3 blood pressure meds, you have been the only person that has ever made any impact in my BP journey. Raw garlic has been a life changer. Now I am adding hibiscus.',
    name: 'Drago, 67',
    note: 'Public comment, quoted as posted · results not typical',
  },
  {
    quote: 'You have no earthly idea how much I appreciate you. I am feeling so much better. 62 years old and was feeling pretty bad. I have to honestly say I love you.',
    name: 'Margie, 62',
    note: 'Public comment, quoted as posted · results not typical',
  },
  // 2026-08-12: Joel directed publication of the two DM quotes (first name
  // only). Gary's stays ONLY because the framing is doctor-led — his
  // cardiologist made every medication decision, which is exactly the
  // "doctor holding the pen" path this page promises. Never trim that
  // context out of the quote or the note.
  {
    quote: 'I approached my cardiologist, and based on what I relayed to her, she stopped me on Plavix and tapered me off of Metoprolol. I owe the majority of this to you. As I tapered off, I started using the natural ingredients you describe in your videos.',
    name: 'Gary',
    note: 'His doctor made every medication decision · results not typical',
  },
  {
    quote: 'Because of you my blood pressure is down tremendously. Following the things you say, I was able to pass my DOT physical and my blood pressure was normal. As a truck driver, thank you. You have made a big difference.',
    name: 'Orlando, truck driver',
    note: 'Shared with thanks · results not typical',
  },
];

const METHOD_STEPS = [
  { letter: 'B', title: 'Build Your Baseline', body: 'See what your days really look like, without shame. You stop trying to fix everything and learn where to begin.' },
  { letter: 'E', title: 'Examine Your Inputs', body: 'Find the stress, food, sleep, and routine patterns that keep pulling you backward.', strong: 'Clear answers replace guessing.' },
  { letter: 'T', title: 'Transform the Small Things', body: 'Make simple changes that work with your family, your budget, your body, and your week.', strong: 'Small enough to start. Strong enough to matter.' },
  { letter: 'H', title: 'Hold the Pattern', body: 'Learn how to keep going when the excitement fades, and how to restart fast when life gets messy.' },
  { letter: 'E', title: 'Equip Yourself', body: 'Learn your patterns. Track what matters. Stop feeling confused about your own health.' },
  { letter: 'R', title: 'Reclaim Your Confidence', body: 'Stop treating every reading or hard day like a final grade. See yourself as a person who knows how to care for your own health.' },
  { letter: 'E', title: 'Extend the Life You Love', body: 'Build your travel plan, holiday plan, and hard-week plan, so this becomes your new normal.' },
];

// THE RESET — the ten-day working unit inside the 30 days (locked by Joel
// 2026-08-06; canon in BRAVEWORKS_FRAMEWORK_BIBLE.md Part 1.4). BE THERE is
// the container, RESET is the engine that runs inside it. Copy obeys this
// page's hard rule: no promises about what the number will do.
const RESET_CYCLE = [
  { letter: 'R', title: 'Read', body: 'We read your body first. Which corner of the Triangle is loudest for you: Stress, Sugar, or Sodium. Your quiz result, your morning readings, your real week. Nothing changes yet.' },
  { letter: 'E', title: 'Eliminate', body: 'We take away the one thing pulling hardest on your number. One thing. Not your whole life.' },
  { letter: 'S', title: 'Swap', body: 'We swap in what helps. One habit and the right foods, chosen to fit the life you already have.' },
  { letter: 'E', title: 'Equip', body: 'We equip you with the supports that fit your case. Scaffolding while you rebuild, not a crutch you keep forever.' },
  { letter: 'T', title: 'Track', body: 'We track what changes, together. You stop guessing about your own body and start keeping a record your doctor can actually use.' },
];

const POSSIBILITIES = [
  { h: 'At Night', p: 'You settle down without the whole house feeling the fear in the room.' },
  { h: 'At the Table', p: 'You eat food you enjoy, make smarter choices, and do not feel punished.' },
  { h: 'On the Trip', p: 'You are present in the moment instead of scanning for everything that could go wrong.' },
  { h: 'In Your Business', p: 'You bring your energy back to the work, purpose, and people that still need your voice.' },
  { h: 'In the Mirror', p: 'You see a person taking your life back, not waiting to be rescued by the next shortcut.' },
  { h: 'With Your Family', p: 'Your children see you making strong, steady choices instead of living from scare to scare.' },
];

// INCLUDED (offer stack) removed 2026-07-17 per Joel; the program is revealed
// on the fit call, not itemized on the page.

const FOR_YES = [
  'To stop being the person everyone is quietly worried about.',
  'To check the cuff without it deciding what kind of day you get to have.',
  'To walk into your next appointment with evidence instead of a hope.',
  'To eat a meal without doing math and move without being punished for it.',
  'To give your children a different picture of what getting older looks like.',
  'To go a whole day without thinking about your blood pressure once.',
  'To look ahead and feel something other than braced.',
];

const FOR_NO = [
  'Anyone who tells you to stop a medicine on your own. Your doctor makes that call.',
  'One miracle pill, tea, powder, or supplement to do all the work.',
  'A punishment plan built on bland food and exhausting workouts.',
  'A one-week burst followed by another month of starting over.',
  'A guarantee about your numbers. Results vary, and we say so.',
  'Someone else to care more about your life than you are ready to.',
];

const APPLY_STEPS = [
  'Answer a few short questions',
  'If it looks like a fit, you get a link to book a call',
  'Talk with Joel about your case and the program',
  'Use the call to make a clear decision',
];

const FAQS = [
  {
    q: 'What if I already know what I should be doing?',
    a: 'Knowing is not the same as living it. Work, family, stress, and hard weeks break plans. This program turns what you know into what you live.',
  },
  {
    q: 'What if I have tried before and could not stay with it?',
    a: 'This was built for the person who started, stopped, and blamed themselves. You begin with support, smaller steps, and a plan for how to bounce back.',
  },
  {
    q: 'Will I have to give up all the food I love?',
    a: 'No. A plan you hate is a plan you will leave. You will learn how to make smarter choices and still enjoy eating like a real person with a real family and a real life.',
  },
  {
    q: 'Do I have to exercise for hours?',
    a: 'No. The goal is not to punish your body. It is to build movement you can repeat at your current starting point and grow from there.',
  },
  {
    q: 'I want to get off my medication. Can this help me do that?',
    a: 'That is what we work toward. We help your doctor get you off blood pressure medications safely and permanently. Your doctor holds the pen. Only the person who prescribed a medicine can lower it or stop it, and stopping a blood pressure medicine on your own can cause a stroke. What we change is the conversation. In thirty days you walk into that appointment with a month of your own readings and a written record of what you changed and what happened. Results vary, and we cannot say what your doctor will decide. We can promise you will stop walking in with nothing but a hope.',
  },
  {
    q: 'What if my blood pressure is very high right now?',
    a: 'Please get medical help right away. If you have chest pain, trouble breathing, sudden weakness, trouble speaking, or feel faint, call for emergency help now. Do not wait to apply.',
  },
  {
    q: 'Why do I have to apply?',
    a: 'Because this is personal work, and it is not the right fit for everyone. The application helps us both see if this is right for you.',
  },
  {
    q: 'When will I see the cost?',
    a: 'On your call with Joel. If your application fits, you book a call. Joel walks you through the whole program, the cost, and the payment options. Then you decide together.',
  },
  {
    q: 'Can I use HSA or FSA money?',
    a: 'Maybe. Please check with your plan first, every plan is different.',
  },
];

// ---- small components ------------------------------------------------------
function ApplyButton({ label, position, dark, onApply }) {
  return (
    <div className="lbn-btnwrap">
      <button type="button" className="lbn-btn" onClick={() => onApply(position)}>
        {label}
      </button>
      <span className={`lbn-btnsub${dark ? ' on-dark' : ''}`}>
        Takes about 3 minutes · No payment required to apply
      </span>
    </div>
  );
}

function FaqItem({ item, open, onToggle }) {
  return (
    <div className={`lbn-faq-item${open ? ' open' : ''}`}>
      <button type="button" className="lbn-faq-q" onClick={onToggle} aria-expanded={open}>
        <span>{item.q}</span>
        <span className="plus" aria-hidden="true">+</span>
      </button>
      <div className="lbn-faq-a" aria-hidden={!open}>
        <p>{item.a}</p>
      </div>
    </div>
  );
}

function GoldDivider() {
  return (
    <div className="gold-divider" aria-hidden="true">
      <span className="line" /><span className="dot" /><span className="line" />
    </div>
  );
}

// ---- page ------------------------------------------------------------------
export default function BeThereLandingPage() {
  const navigate = useNavigate();
  // 2026-08-12: warm-traffic source tag. Masterclass attendees arrive at
  // /coaching?src=masterclass; the tag rides through to /apply and into the
  // application record so Joel can attribute masterclass conversions.
  const [searchParams] = useSearchParams();
  const src = (searchParams.get('src') || '').slice(0, 40);
  const fromMasterclass = src === 'masterclass';
  const [openFaq, setOpenFaq] = useState(-1);
  const [showBar, setShowBar] = useState(false);
  const heroRef = useRef(null);

  useReveal();

  useEffect(() => {
    track('bethere_landing_viewed', { version: 'lbn-v3-annie', src: src || 'none' });
  }, []);

  // Sticky mobile apply bar: appears once the hero scrolls out of view.
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window) || !heroRef.current) {
      return undefined;
    }
    const io = new IntersectionObserver(([e]) => setShowBar(!e.isIntersecting), { threshold: 0 });
    io.observe(heroRef.current);
    return () => io.disconnect();
  }, []);

  function handleApply(position) {
    track('bethere_apply_clicked', { position, version: 'lbn-v3-annie', src: src || 'none' });
    navigate(src ? `/apply?src=${encodeURIComponent(src)}` : '/apply');
  }

  return (
    <main className="lbn">
      <style>{`
        .lbn{
          --bg:#FBF7F0; --bg-soft:#F2ECDD; --night:#1F3634; --night-soft:#2C4643;
          --lteal:#2E4A47; --teal-deep:#213735; --lsage:#8FA189; --sage-lt:#DCE3D3;
          --lclay:#BE7A57; --clay-lt:#EAD1BE; --lnk:#2B2A26; --lnk-soft:#665F54;
          --lcream:#FBF7F0; --lwhite:#FFFDF8;
          --gold:#C9A44C; --gold-soft:#EFE1BC; --gold-deep:#9C7B2E;
          --serif:'Fraunces', Georgia, serif;
          --sans:'Inter', 'Public Sans', -apple-system, sans-serif;
          font-family:var(--sans); color:var(--lnk); background:var(--bg);
          line-height:1.65; font-size:18px; -webkit-font-smoothing:antialiased;
        }
        .lbn *{margin:0;padding:0;box-sizing:border-box;}
        .lbn .wrap{max-width:980px;margin:0 auto;padding:0 28px;}
        .lbn .wrap-narrow{max-width:740px;margin:0 auto;padding:0 28px;}
        .lbn h1,.lbn h2,.lbn h3{font-family:var(--serif);font-weight:500;line-height:1.15;color:var(--night);}
        .lbn .eyebrow{
          font-size:13px;letter-spacing:0.18em;text-transform:uppercase;
          color:var(--lclay);font-weight:600;margin-bottom:18px;display:block;
        }
        .lbn .center{text-align:center;}

        /* reveal-on-scroll */
        .lbn [data-rv]{opacity:0;transform:translateY(26px);transition:opacity .7s ease, transform .7s cubic-bezier(0.22,1,0.36,1);}
        .lbn [data-rv].rv-in{opacity:1;transform:none;}
        .lbn [data-rv-child].rv-in > *{opacity:0;transform:translateY(18px);animation:lbnUp .65s cubic-bezier(0.22,1,0.36,1) forwards;}
        .lbn [data-rv-child].rv-in > *:nth-child(1){animation-delay:.05s}
        .lbn [data-rv-child].rv-in > *:nth-child(2){animation-delay:.15s}
        .lbn [data-rv-child].rv-in > *:nth-child(3){animation-delay:.25s}
        .lbn [data-rv-child].rv-in > *:nth-child(4){animation-delay:.35s}
        .lbn [data-rv-child].rv-in > *:nth-child(5){animation-delay:.45s}
        .lbn [data-rv-child].rv-in > *:nth-child(6){animation-delay:.55s}
        .lbn [data-rv-child].rv-in > *:nth-child(7){animation-delay:.65s}
        .lbn [data-rv-child].rv-in > *:nth-child(8){animation-delay:.75s}
        .lbn [data-rv-child].rv-in > *:nth-child(9){animation-delay:.85s}
        @keyframes lbnUp{to{opacity:1;transform:none;}}

        .lbn .lbn-btnwrap{display:inline-block;text-align:center;}
        .lbn .lbn-btn{
          display:inline-block;background:var(--lteal);color:var(--lcream);
          font-family:var(--sans);font-weight:600;font-size:17px;
          padding:18px 38px;border-radius:100px;border:none;cursor:pointer;
          box-shadow:0 8px 24px rgba(46,74,71,0.25);letter-spacing:0.01em;
          transition:transform .25s ease, box-shadow .25s ease, background .25s ease;
        }
        .lbn .lbn-btn:hover{background:var(--lclay);transform:translateY(-2px);box-shadow:0 12px 28px rgba(190,122,87,0.3);}
        .lbn .lbn-btn:focus-visible{outline:3px solid var(--lclay);outline-offset:3px;}
        .lbn .lbn-btnsub{display:block;font-size:13px;color:var(--lnk-soft);margin-top:12px;}
        .lbn .lbn-btnsub.on-dark{color:#B7BEB8;}

        /* gold divider */
        .lbn .gold-divider{display:flex;align-items:center;justify-content:center;gap:14px;max-width:220px;margin:0 auto;padding:40px 0;}
        .lbn .gold-divider .line{height:1px;flex:1;background:linear-gradient(90deg, transparent, var(--gold), transparent);}
        .lbn .gold-divider .dot{width:7px;height:7px;border-radius:50%;background:var(--gold);flex-shrink:0;}

        /* branded visual panels (real photography swaps in here later) */
        .lbn .vpanel{
          min-height:400px;display:flex;flex-direction:column;align-items:center;justify-content:center;
          text-align:center;padding:38px;border-radius:26px;
          background:linear-gradient(150deg, rgba(143,161,137,.34), rgba(234,209,190,.7));
          border:1px solid rgba(201,164,76,.35);
          box-shadow:0 20px 55px rgba(31,54,52,.12);
          font-family:var(--serif);font-style:italic;color:var(--lteal);
        }
        .lbn .vpanel .big{font-size:clamp(24px,3vw,32px);line-height:1.3;max-width:320px;}
        .lbn .vpanel.dark{
          background:linear-gradient(150deg,#2B403E,#172826);
          color:#EFE9DC;border-color:rgba(201,164,76,.4);box-shadow:none;min-height:460px;
        }
        .lbn .vpanel .clock{font-size:clamp(52px,7vw,84px);font-weight:600;color:var(--gold);font-style:normal;letter-spacing:0.02em;line-height:1;}
        .lbn .vpanel .clock-sub{margin-top:14px;font-size:17px;color:#C9D3CE;max-width:280px;}
        .lbn .vpanel svg{margin-bottom:22px;}
        .lbn .vpanel.photo{padding:0;position:relative;overflow:hidden;}
        .lbn .vpanel.photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center top;display:block;}
        .lbn .final-banner{display:block;width:100%;border-radius:22px;margin:0 0 50px;box-shadow:0 18px 44px rgba(31,54,52,.18);border:1px solid rgba(201,164,76,.35);}
        .lbn .apply-banner{display:block;width:100%;border-radius:18px;margin:0 0 44px;border:1px solid rgba(201,164,76,.4);}

        /* hero: two-column on the page cream. The studio portrait lives in a
           framed card (matching the site's vpanel language), so its white
           background reads as an intentional studio card, not a color break. */
        .lbn .hero{position:relative;padding:64px 0 70px;background:var(--bg);}
        .lbn .hero-grid{display:grid;grid-template-columns:1.06fr .94fr;gap:52px;align-items:start;}
        .lbn .hero-card{min-height:0;aspect-ratio:396/315;width:100%;margin-top:64px;}
        .lbn .hero h1{font-size:clamp(34px,5vw,58px);letter-spacing:-0.01em;margin-bottom:18px;}
        .lbn .hero .tagline{font-family:var(--serif);font-style:italic;font-size:clamp(21px,2.6vw,28px);color:var(--lteal);margin:0 0 22px;}
        .lbn .hero p.sub{font-size:18.5px;color:var(--lnk-soft);max-width:640px;margin:0 0 18px;}
        .lbn .hero .headline2{font-family:var(--serif);font-weight:500;font-size:clamp(21px,2.6vw,27px);color:var(--lteal);max-width:650px;margin:26px 0 30px;line-height:1.35;}
        .lbn .hero .disclaimer{font-size:13px;color:var(--lnk-soft);opacity:0.7;max-width:520px;margin:22px 0 0;}
        .lbn .hero-stage > *{opacity:0;transform:translateY(18px);animation:lbnUp .8s cubic-bezier(0.22,1,0.36,1) forwards;}
        .lbn .hero-stage > *:nth-child(1){animation-delay:.05s}
        .lbn .hero-stage > *:nth-child(2){animation-delay:.15s}
        .lbn .hero-stage > *:nth-child(3){animation-delay:.3s}
        .lbn .hero-stage > *:nth-child(4){animation-delay:.45s}
        .lbn .hero-stage > *:nth-child(5){animation-delay:.6s}
        .lbn .hero-stage > *:nth-child(6){animation-delay:.75s}
        .lbn .hero-stage > *:nth-child(7){animation-delay:.9s}

        /* night */
        .lbn .night{background:var(--night);color:#EFE9DC;padding:96px 0;}
        .lbn .night-grid{display:grid;grid-template-columns:.9fr 1.1fr;gap:56px;align-items:center;}
        .lbn .night .eyebrow{color:var(--gold);}
        .lbn .night h2{color:#FBF7F0;font-size:clamp(30px,4vw,42px);margin-bottom:30px;}
        .lbn .night .lines p{font-size:18.5px;color:#D8D2C3;margin:0 0 15px;}
        .lbn .night .closer{font-family:var(--serif);font-style:italic;font-size:22px;color:#EFC9A9;margin-top:30px;}

        /* turn band */
        .lbn .turn-band{padding:70px 0;background:var(--clay-lt);text-align:center;position:relative;}
        .lbn .turn-band:before,.lbn .turn-band:after{
          content:"";position:absolute;left:50%;transform:translateX(-50%);
          width:160px;height:1px;background:linear-gradient(90deg,transparent,var(--gold-deep),transparent);
        }
        .lbn .turn-band:before{top:34px;}
        .lbn .turn-band:after{bottom:34px;}
        .lbn .turn-band p{font-family:var(--serif);font-size:clamp(26px,3.8vw,42px);line-height:1.22;color:var(--night);max-width:880px;margin:0 auto;}

        /* desire / payoffs */
        .lbn .desire{padding:100px 0 90px;text-align:center;}
        .lbn .desire h2{font-size:clamp(30px,4vw,42px);margin-bottom:14px;}
        .lbn .desire .sub{color:var(--lnk-soft);font-size:18px;max-width:520px;margin:0 auto 50px;}
        .lbn .payoff-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:22px;max-width:880px;margin:0 auto;}
        .lbn .payoff-card{
          background:var(--lwhite);border:1px solid var(--sage-lt);border-radius:20px;
          padding:30px;text-align:left;box-shadow:0 12px 32px rgba(31,54,52,.07);
          border-top:3px solid var(--gold);
          transition:transform .3s ease, box-shadow .3s ease;
        }
        .lbn .payoff-card:hover{transform:translateY(-4px);box-shadow:0 18px 40px rgba(31,54,52,.11);}
        .lbn .payoff-card .label{display:block;margin-bottom:10px;color:var(--gold-deep);font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;}
        .lbn .payoff-card h3{font-size:23px;margin-bottom:12px;}
        .lbn .payoff-card p{font-size:16px;color:var(--lnk-soft);}
        .lbn .desire .quote{
          font-family:var(--serif);font-weight:500;font-size:clamp(25px,3.6vw,36px);
          color:var(--night);max-width:600px;margin:58px auto 44px;line-height:1.28;
        }

        /* root cause (dark) */
        .lbn .root{background:var(--teal-deep);padding:96px 0;color:#EFE9DC;}
        .lbn .root-grid{display:grid;grid-template-columns:1.05fr .95fr;gap:56px;align-items:center;}
        .lbn .root .eyebrow{color:var(--gold);}
        .lbn .root h2{color:#FBF7F0;font-size:clamp(28px,4vw,40px);margin-bottom:20px;}
        .lbn .root p.intro{color:#C9D3CE;font-size:17.5px;margin-bottom:16px;}
        .lbn .root-list{list-style:none;margin-top:24px;}
        .lbn .root-list li{position:relative;padding:15px 17px 15px 48px;margin-bottom:12px;border:1px solid rgba(201,164,76,.3);border-radius:15px;color:#EDF0EC;font-size:16.5px;}
        .lbn .root-list li:before{content:'✓';position:absolute;left:18px;top:14px;color:var(--gold);font-weight:700;}
        .lbn .root .no-shame{font-family:var(--serif);font-style:italic;font-size:22px;color:var(--gold-soft);margin-top:28px;}

        /* contrast */
        .lbn .contrast{background:var(--lwhite);padding:96px 0;}
        .lbn .contrast .head{text-align:center;max-width:810px;margin:0 auto;}
        .lbn .contrast h2{font-size:clamp(28px,4vw,38px);margin-bottom:24px;}
        .lbn .contrast .pill-line{font-family:var(--serif);font-style:italic;color:var(--lteal);font-size:20px;margin-top:8px;}
        .lbn .contrast-grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;max-width:920px;margin:44px auto 0;}
        .lbn .contrast-card{padding:32px;border-radius:22px;}
        .lbn .contrast-no{background:#F5E7DE;border:1px solid #E9C8B5;}
        .lbn .contrast-yes{background:var(--sage-lt);border:1px solid #C6D5BE;}
        .lbn .contrast-card h3{font-family:var(--sans);font-weight:700;font-size:16px;letter-spacing:0.04em;text-transform:uppercase;}
        .lbn .contrast-no h3{color:#A95A43;}
        .lbn .contrast-yes h3{color:var(--lteal);}
        .lbn .contrast-card ul{list-style:none;margin-top:18px;}
        .lbn .contrast-card li{position:relative;padding-left:29px;margin-bottom:12px;font-size:16px;}
        .lbn .contrast-no li:before{content:'×';position:absolute;left:0;color:#A95A43;font-weight:700;}
        .lbn .contrast-yes li:before{content:'✓';position:absolute;left:0;color:var(--lteal);font-weight:700;}

        /* triangle */
        .lbn .triangle{padding:96px 0 90px;text-align:center;}
        .lbn .triangle h2{font-size:clamp(30px,4vw,42px);margin-bottom:14px;}
        .lbn .triangle .lede{color:var(--lnk-soft);max-width:480px;margin:0 auto 54px;}
        .lbn .tri-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;}
        .lbn .tri-card{background:var(--lwhite);border-radius:20px;padding:36px 24px;border-top:4px solid var(--lsage);transition:transform .3s ease, box-shadow .3s ease;text-align:left;}
        .lbn .tri-card:hover{transform:translateY(-4px);box-shadow:0 14px 30px rgba(31,54,52,0.08);}
        .lbn .tri-card:nth-child(2){border-top-color:var(--lclay);}
        .lbn .tri-card:nth-child(3){border-top-color:var(--gold);}
        .lbn .tri-card h3{font-size:24px;margin-bottom:10px;}
        .lbn .tri-card p{font-size:16px;color:var(--lnk-soft);}
        .lbn .tri-card .so-that{margin-top:18px;color:var(--lteal);font-weight:700;font-size:15.5px;}

        /* BE THERE tease */
        .lbn .tease{background:var(--night);padding:88px 0 56px;text-align:center;overflow:hidden;}
        .lbn .tease .eyebrow{color:var(--gold);}
        .lbn .tease h2{color:#EFE9DC;font-size:clamp(22px,3vw,30px);font-weight:400;max-width:640px;margin:0 auto 6px;line-height:1.4;}
        .lbn .tease .gap-line{height:26px;}
        .lbn .tease .bethere-big{
          font-family:var(--serif);font-weight:600;font-style:italic;
          font-size:clamp(58px,13vw,148px);line-height:0.92;letter-spacing:-0.01em;
          color:var(--gold);
          background:linear-gradient(180deg, var(--gold-soft) 0%, var(--gold) 45%, var(--gold-deep) 100%);
          -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;
          margin:8px 0 18px;
        }
        .lbn .tease .sub{color:#C9D3CE;font-size:18px;max-width:520px;margin:0 auto;}

        /* method breakdown */
        .lbn .method{background:var(--teal-deep);padding:60px 0 96px;color:#EFE9DC;}
        .lbn .method .eyebrow{color:var(--clay-lt);}
        .lbn .method h2{color:#FBF7F0;font-size:clamp(28px,4vw,40px);margin-bottom:16px;}
        .lbn .method p.intro{color:#C9D3CE;max-width:520px;margin-bottom:56px;}
        .lbn .t-step{display:grid;grid-template-columns:64px 1fr;gap:22px;padding:22px 0;border-bottom:1px solid rgba(255,255,255,0.12);}
        .lbn .t-step:last-child{border-bottom:none;}
        .lbn .t-letter{
          font-family:var(--serif);font-size:34px;font-weight:600;font-style:italic;
          color:var(--gold);text-shadow:0 0 18px rgba(201,164,76,0.35);
        }
        .lbn .t-step h3{color:#FBF7F0;font-size:19px;margin-bottom:6px;font-family:var(--sans);font-weight:600;}
        .lbn .t-step p{color:#C9D3CE;font-size:16px;}
        .lbn .t-step p strong{color:#FFF;}

        /* the RESET (the ten-day working unit inside BE THERE) */
        .lbn .resetw{background:var(--night);padding:88px 0 96px;}
        .lbn .resetw .eyebrow{color:var(--gold);}
        .lbn .resetw h2{color:#FBF7F0;font-size:clamp(28px,4vw,40px);margin-bottom:16px;}
        .lbn .resetw p.intro{color:#C9D3CE;max-width:560px;margin-bottom:10px;}
        .lbn .resetw .reset-big{
          font-family:var(--serif);font-style:italic;font-weight:600;color:var(--gold);
          font-size:clamp(44px,7vw,72px);letter-spacing:0.04em;line-height:1;
          margin:28px 0 36px;text-shadow:0 0 22px rgba(201,164,76,0.3);
        }
        .lbn .resetw .outro{color:#EFE9DC;font-size:17px;max-width:560px;margin-top:40px;border-left:3px solid var(--gold);padding-left:18px;line-height:1.6;}

        /* joel */
        .lbn .joel{padding:96px 0;}
        .lbn .joel-grid{display:grid;grid-template-columns:260px 1fr;gap:52px;align-items:center;}
        .lbn .joel-photo{width:260px;height:260px;border-radius:26px;object-fit:cover;border:1px solid rgba(201,164,76,.45);box-shadow:0 18px 44px rgba(31,54,52,0.16);}
        .lbn .joel h2{font-size:clamp(26px,3.4vw,34px);margin-bottom:6px;}
        .lbn .joel .role{color:var(--gold-deep);font-weight:600;font-size:14px;letter-spacing:0.06em;text-transform:uppercase;margin-bottom:20px;}
        .lbn .joel p{color:var(--lnk-soft);font-size:17px;margin-bottom:14px;}
        .lbn .joel .bold-line{font-family:var(--serif);font-style:italic;color:var(--lteal);font-size:19px;}

        /* possibility */
        .lbn .possible{background:var(--sage-lt);padding:96px 0;}
        .lbn .possible .center-head{text-align:center;margin-bottom:52px;}
        .lbn .possible h2{font-size:clamp(30px,4vw,42px);}
        .lbn .possible .center-head p{color:var(--lnk-soft);max-width:480px;margin:14px auto 0;}
        .lbn .possibility-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;max-width:940px;margin:0 auto;}
        .lbn .possibility-card{background:rgba(255,253,248,.9);border:1px solid rgba(46,74,71,.1);border-top:3px solid var(--gold);border-radius:18px;padding:26px;text-align:left;}
        .lbn .possibility-card h3{font-size:21px;margin-bottom:8px;}
        .lbn .possibility-card p{font-size:15.5px;color:var(--lnk-soft);}

        /* included / offer stack */
        .lbn .included{background:var(--lwhite);padding:96px 0;}
        .lbn .included .center-head{text-align:center;margin-bottom:56px;}
        .lbn .included h2{font-size:clamp(30px,4vw,42px);}
        .lbn .included .center-head p{color:var(--lnk-soft);max-width:520px;margin:14px auto 0;}
        .lbn .inc-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:20px;}
        .lbn .inc-card{background:var(--bg);border:1px solid var(--sage-lt);border-radius:16px;padding:26px 24px;display:flex;gap:16px;align-items:flex-start;transition:transform .3s ease, box-shadow .3s ease;}
        .lbn .inc-card:hover{transform:translateY(-3px);box-shadow:0 12px 26px rgba(31,54,52,0.07);}
        .lbn .inc-dot{width:10px;height:10px;border-radius:50%;background:var(--gold);margin-top:8px;flex-shrink:0;}
        .lbn .inc-card h3{font-size:18px;font-family:var(--sans);font-weight:600;margin-bottom:5px;color:var(--night);}
        .lbn .inc-card p{font-size:15px;color:var(--lnk-soft);}
        .lbn .inc-card .offer-payoff{color:var(--lteal);font-weight:700;margin-top:10px;}

        /* group */
        .lbn .group{background:var(--bg-soft);padding:96px 0;}
        .lbn .group-grid{display:grid;grid-template-columns:1.06fr .94fr;gap:52px;align-items:center;}
        .lbn .group h2{font-size:clamp(28px,4vw,38px);margin-bottom:26px;}
        .lbn .group p{color:var(--lnk-soft);font-size:17px;margin-bottom:16px;}
        .lbn .group .exact{font-family:var(--serif);font-style:italic;font-size:23px;color:var(--lteal);}
        .lbn .group .note{font-size:14px;color:var(--lnk-soft);opacity:0.8;border-top:1px solid #D8CFBB;padding-top:22px;margin-top:26px;}

        /* for / not for */
        .lbn .forwho{padding:96px 0;}
        .lbn .forwho h2{text-align:center;font-size:clamp(28px,4vw,40px);margin-bottom:54px;}
        .lbn .fw-grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;}
        .lbn .fw-card{border-radius:20px;padding:34px 30px;}
        .lbn .fw-yes{background:var(--sage-lt);border-top:3px solid var(--gold);}
        .lbn .fw-no{background:var(--lwhite);border:1px solid #E7E1D4;}
        .lbn .fw-card h3{font-family:var(--sans);font-weight:700;font-size:16px;letter-spacing:0.04em;text-transform:uppercase;margin-bottom:18px;}
        .lbn .fw-yes h3{color:var(--lteal);}
        .lbn .fw-no h3{color:var(--lnk-soft);}
        .lbn .fw-card ul{list-style:none;}
        .lbn .fw-card li{font-size:16px;color:var(--lnk);margin-bottom:12px;padding-left:24px;position:relative;}
        .lbn .fw-yes li:before{content:"✓";position:absolute;left:0;color:var(--lteal);font-weight:700;}
        .lbn .fw-no li:before{content:"·";position:absolute;left:0;color:var(--lnk-soft);font-weight:700;}

        /* apply */
        .lbn .apply-section{background:var(--night);color:#EFE9DC;padding:104px 0;text-align:center;}
        .lbn .apply-section .eyebrow{color:var(--gold);}
        .lbn .apply-section h2{color:#FBF7F0;font-size:clamp(28px,4vw,40px);max-width:640px;margin:0 auto 24px;}
        .lbn .apply-section .lede{color:#D8D2C3;font-size:17px;max-width:520px;margin:0 auto 34px;}
        .lbn .apply-steps{max-width:480px;margin:0 auto 40px;text-align:left;list-style:none;counter-reset:step;}
        .lbn .apply-steps li{counter-increment:step;font-size:15.5px;color:#D8D2C3;padding:11px 0 11px 38px;position:relative;border-bottom:1px solid rgba(255,253,248,0.12);}
        .lbn .apply-steps li:last-child{border-bottom:none;}
        .lbn .apply-steps li:before{content:counter(step);position:absolute;left:0;top:9px;width:22px;height:22px;border-radius:50%;background:var(--gold);color:#1F3634;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;}
        .lbn .apply-section .note{font-size:15px;color:#C9D3CE;font-style:italic;margin-bottom:36px;max-width:480px;margin-left:auto;margin-right:auto;}
        .lbn .apply-section .lbn-btn{background:var(--lclay);}
        .lbn .apply-section .lbn-btn:hover{background:var(--gold-deep);}

        /* trust bar (hero social proof) */
        .lbn .trust-bar{display:flex;align-items:center;gap:20px;margin-top:22px;flex-wrap:wrap;}
        .lbn .trust-stat{display:flex;flex-direction:column;line-height:1.15;}
        .lbn .trust-stat .tnum{font-family:'Fraunces',Georgia,serif;font-weight:600;font-size:26px;color:var(--gold-deep);}
        .lbn .trust-stat .tlbl{font-size:12.5px;color:var(--lnk-soft);letter-spacing:.01em;}
        .lbn .trust-dot{width:5px;height:5px;border-radius:50%;background:var(--gold);opacity:.5;}
        /* testimonials */
        .lbn .wins{padding:92px 0;background:linear-gradient(180deg,#FBF9F4,#F6F2E9);}
        .lbn .wins .eyebrow,.lbn .wins h2{text-align:center;}
        .lbn .wins h2{font-size:clamp(26px,3.4vw,36px);margin:6px auto 44px;max-width:760px;}
        .lbn .wins-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:22px;max-width:960px;margin:0 auto;}
        .lbn .win-card{position:relative;background:#fff;border:1px solid rgba(46,74,71,.09);border-top:3px solid var(--gold);border-radius:18px;padding:34px 28px 26px;box-shadow:0 10px 30px rgba(70,60,35,.06);}
        .lbn .win-mark{position:absolute;top:8px;left:20px;font-family:'Fraunces',Georgia,serif;font-size:64px;line-height:1;color:var(--gold);opacity:.35;}
        .lbn .win-card blockquote{margin:0 0 18px;font-size:17px;line-height:1.6;color:var(--lnk);position:relative;z-index:1;}
        .lbn .win-card figcaption{display:flex;flex-direction:column;border-top:1px solid #EEE7D8;padding-top:12px;}
        .lbn .win-name{font-weight:600;color:var(--lnk);font-size:14.5px;}
        .lbn .win-note{font-size:12px;color:var(--lnk-soft);font-style:italic;}
        /* faq */
        .lbn .faq{padding:96px 0;}
        .lbn .faq h2{text-align:center;font-size:clamp(28px,3.6vw,38px);margin-bottom:50px;}
        .lbn .lbn-faq-item{border-bottom:1px solid #E7E1D4;}
        .lbn .lbn-faq-q{
          display:flex;justify-content:space-between;align-items:center;width:100%;
          cursor:pointer;font-family:var(--sans);font-weight:600;font-size:18px;
          color:var(--night);background:none;border:none;text-align:left;padding:22px 0;
        }
        .lbn .lbn-faq-q:focus-visible{outline:2px solid var(--lclay);outline-offset:2px;border-radius:6px;}
        .lbn .lbn-faq-q .plus{font-size:22px;color:var(--gold-deep);transition:transform .3s ease;flex-shrink:0;margin-left:20px;}
        .lbn .lbn-faq-item.open .plus{transform:rotate(45deg);}
        .lbn .lbn-faq-a{max-height:0;overflow:hidden;transition:max-height .35s ease;color:var(--lnk-soft);font-size:16px;}
        .lbn .lbn-faq-item.open .lbn-faq-a{max-height:640px;}
        .lbn .lbn-faq-a p{padding:0 40px 22px 0;}

        /* final */
        .lbn .final{background:linear-gradient(180deg, var(--bg) 0%, var(--sage-lt) 100%);padding:104px 0 100px;text-align:center;}
        .lbn .final .eyebrow{color:var(--gold-deep);}
        .lbn .final h2{font-size:clamp(28px,4vw,40px);margin-bottom:20px;}
        .lbn .final .brand-lines{font-family:var(--serif);font-style:italic;font-size:clamp(22px,3vw,30px);color:var(--lteal);margin:30px auto 36px;line-height:1.45;}
        .lbn .final .bethere{
          font-family:var(--serif);font-weight:600;font-style:italic;
          font-size:clamp(44px,8vw,84px);margin:10px 0 34px;
          background:linear-gradient(180deg, var(--gold-deep) 0%, var(--gold) 60%, var(--gold-deep) 100%);
          -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;
        }
        .lbn .final p.sub{color:var(--lnk-soft);font-size:18px;max-width:520px;margin:0 auto 22px;}
        .lbn .final .ps{max-width:520px;margin:50px auto 0;font-size:15px;color:var(--lnk-soft);text-align:left;border-top:1px solid #D8CFBB;padding-top:30px;}
        .lbn .final .ps b{color:var(--lnk);}
        .lbn .final .disclaimer{font-size:13px;color:var(--lnk-soft);opacity:0.75;max-width:480px;margin:30px auto 0;}
        .lbn .final .disclaimer a{color:var(--lnk-soft);}

        /* footer */
        .lbn .site-footer{background:var(--night-soft);padding:44px 0;text-align:center;}
        .lbn .site-footer p{font-size:12.5px;color:#B7BEB8;max-width:720px;margin:0 auto 14px;line-height:1.6;}
        .lbn .site-footer p:last-child{margin-bottom:0;}

        /* header + sticky bar */
        .lbn .topbrand{display:flex;justify-content:center;align-items:center;gap:10px;padding:18px 16px 0;font-size:14px;color:var(--lnk-soft);}
        .lbn .topbrand b{font-family:var(--serif);color:var(--night);font-weight:600;}
        .lbn .topbrand .dot{width:7px;height:7px;border-radius:50%;background:var(--gold);}
        .lbn .stickybar{
          position:fixed;left:0;right:0;bottom:0;z-index:60;display:none;
          background:rgba(31,54,52,0.97);backdrop-filter:blur(8px);
          padding:12px 16px calc(12px + env(safe-area-inset-bottom));
          transform:translateY(110%);transition:transform .4s cubic-bezier(0.22,1,0.36,1);
          box-shadow:0 -8px 30px rgba(31,54,52,0.3);
        }
        .lbn .stickybar.show{transform:translateY(0);}
        .lbn .stickybar button{
          display:block;width:100%;max-width:520px;margin:0 auto;
          background:var(--lclay);color:#FFF8EF;font-family:var(--sans);font-weight:700;
          font-size:16px;padding:14px 20px;border-radius:100px;border:none;cursor:pointer;
        }

        @media(max-width:840px){
          .lbn{font-size:17px;}
          .lbn .hero-grid{grid-template-columns:1fr;gap:30px;}
          .lbn .hero-card{order:-1;max-width:420px;margin:0 auto;}
          .lbn .hero-card{margin-top:0;}
          .lbn .night-grid,.lbn .root-grid,.lbn .group-grid{grid-template-columns:1fr;}
          .lbn .payoff-grid,.lbn .contrast-grid,.lbn .fw-grid,.lbn .inc-grid{grid-template-columns:1fr;}
          .lbn .tri-grid,.lbn .possibility-grid{grid-template-columns:1fr;}
          .lbn .joel-grid{grid-template-columns:1fr;text-align:center;}
          .lbn .joel-photo{margin:0 auto;}
          .lbn .vpanel{min-height:280px;}
          .lbn .hero{padding:36px 0 50px;}
          .lbn .night,.lbn .desire,.lbn .root,.lbn .contrast,.lbn .triangle,.lbn .method,.lbn .joel,.lbn .possible,.lbn .included,.lbn .group,.lbn .forwho,.lbn .apply-section,.lbn .faq,.lbn .final{padding-top:64px;padding-bottom:64px;}
          .lbn .stickybar{display:block;}
        }
        @media(prefers-reduced-motion: reduce){
          .lbn *{animation:none !important;transition:none !important;}
          .lbn [data-rv],.lbn .hero-stage > *,.lbn [data-rv-child].rv-in > *{opacity:1 !important;transform:none !important;}
        }
      `}</style>

      {/* ===== minimal brand row ===== */}
      <div className="topbrand">
        <span className="dot" aria-hidden="true" />
        <b>Joel Polley, RN</b>
        <span>· Life Beyond the Numbers</span>
      </div>

      {/* ===== MASTERCLASS FAST LANE (warm traffic only) =====
          She just spent an hour with Joel; do not restart the sale from zero.
          One line of recognition + an immediate path to the application. The
          full page stays underneath for anyone who wants to keep reading. */}
      {fromMasterclass && (
        <div style={{ background: 'var(--night, #1F3634)', textAlign: 'center', padding: '18px 20px' }}>
          <p style={{ color: '#EFE9DC', fontSize: 16, margin: 0, lineHeight: 1.5 }}>
            You just watched the masterclass, so you already know how Joel works.{' '}
            <button
              type="button"
              onClick={() => handleApply('masterclass_fastlane')}
              style={{ background: 'none', border: 'none', color: '#C9A44C', fontWeight: 700, fontSize: 16, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3, padding: 0, fontFamily: 'inherit' }}
            >
              Skip ahead and apply now
            </button>
            {' '}(about 3 minutes), or keep reading.
          </p>
        </div>
      )}

      {/* ===== HERO ===== */}
      <section className="hero" ref={heroRef}>
        <div className="wrap hero-grid">
          <div className="hero-stage">
            <span className="eyebrow">For Men and Women Ready to Invest in Their Health</span>
            <h1>Are You Tired of Being a Patient?</h1>
          <p className="tagline">
            You took the pills. You cut the salt. You did what they told you.
          </p>
          <p className="sub">
            And somewhere along the way you stopped being a person who has high blood pressure
            and started being a blood pressure patient. It got into your calendar. Your
            grocery cart. The way your family looks at you when you stand up too fast.
          </p>
          <p className="sub">
            Nobody warned you about that part. They handed you a prescription and a pamphlet
            and sent you home to manage it alone, and when the number did not move the way
            you hoped, the only explanation left on the table was you.
          </p>
          <p className="promise" style={{ fontFamily: 'var(--serif)', fontSize: '1.2rem', fontWeight: 600, lineHeight: 1.4, color: 'var(--night)', margin: '0 0 6px' }}>
            We help your doctor get you off blood pressure medications safely and permanently.
          </p>
          <p className="promise-fine" style={{ fontSize: '0.78rem', lineHeight: 1.45, color: 'var(--lnk-soft)', margin: '0 0 18px' }}>
            Results vary. Education only, not medical advice. Never stop or change a medicine without your doctor.
          </p>
          <p className="headline2">
            It was never you. Life Beyond the Numbers&trade; is 30 days of live coaching with Joel, a nurse who
            spent twenty years in intensive care and emergency medicine watching what happens
            when people are handed a diagnosis and no plan. Together you find what is actually
            pulling on your number, and you change it in the life you already have. Not the
            one you would need to quit your job to live.
          </p>
          <ApplyButton label="Apply to Work With Joel" position="hero" onApply={handleApply} />
          <div className="trust-bar" data-rv>
            {/* 2026-08-04: was 550,000+, stale. Verified 628,330 by live scan
                (TikTok 197K, FB 390K, IG 39.2K, YT 2.1K). Rounded DOWN to
                600,000+ so the claim stays true between refreshes. Canonical
                source is PLATFORM-STATS.md, refreshed weekly. */}
            <div className="trust-stat"><span className="tnum">600,000+</span><span className="tlbl">following Joel across platforms</span></div>
          </div>
            <p className="disclaimer">
              This is coaching, not medical treatment. Never stop or change a medicine unless your
              doctor tells you to.
            </p>
          </div>
          <div className="vpanel photo hero-card">
            <img
              src="/coaching/hero-seated-card.jpg"
              alt="Joel Polley, RN, seated in an armchair"
              width="396"
              height="315"
              loading="eager"
              fetchPriority="high"
            />
          </div>
        </div>
      </section>

      {/* ===== 3 A.M. ===== */}
      <section className="night">
        <div className="wrap night-grid">
          <div className="vpanel dark" data-rv aria-hidden="true">
            <p className="clock">3:07 a.m.</p>
            <p className="clock-sub">The house is quiet. The cuff is on the nightstand. Again.</p>
          </div>
          <div data-rv>
            <span className="eyebrow">The Thought You Do Not Say Out Loud</span>
            <h2>It Is 3:07 A.M. And You Are Checking It Again.</h2>
            <div className="lines">
              <p>The house is quiet.</p>
              <p>You wrap the cuff around your arm because maybe the first number was wrong.</p>
              <p>You tell yourself not to panic.</p>
              <p>
                Then the number appears, and your mind jumps straight to your mother. Your aunt.
                Your grandmother. The family member who &ldquo;had pressure&rdquo; until something
                happened.
              </p>
              <p>
                Will your kids see that scared look on your face again? Will another bad night
                turn into another rushed trip? Is this slowly becoming the story of your life?
              </p>
            </div>
            <p className="closer">
              &ldquo;I do not want my family living scared that something is about to happen to
              me.&rdquo;
            </p>
          </div>
        </div>
      </section>

      {/* ===== ABOUT THE PILLS =====
           2026-08-04: the section this page was missing. Most women arriving
           here are already medicated and privately want fewer pills, and every
           page that refuses to say the word loses them. This says it out loud
           and then holds the line hard: we never touch the prescription, we
           make her the patient her doctor can actually have the conversation
           with. Do not soften the "we will not" sentences to make the offer
           feel bigger. They are what makes the rest of it trustworthy. */}
      <section className="root">
        <div className="wrap" data-rv style={{ maxWidth: 820 }}>
          <span className="eyebrow">Let Us Say the Quiet Part Out Loud</span>
          <h2>You Want to Take Fewer Pills. We Are Not Going to Pretend You Do Not.</h2>
          <p className="intro">
            Almost everyone who finds this page is already on something. And almost every
            one of them has wondered, usually without telling anybody, whether this is the
            rest of their life now.
          </p>
          <p className="intro">
            So here is exactly where we stand, before you spend a dollar or a minute.
          </p>
          <p className="intro">
            <strong>We help your doctor get you off blood pressure medications safely and permanently.</strong>{' '}
            Your doctor makes every medicine decision. Joel is a nurse, not your prescriber,
            and stopping a blood pressure medicine on your own can cause a stroke. So we
            never ask you to stop, skip, or cut a pill by yourself.
          </p>
          <p className="intro">
            <strong>Here is what we actually do.</strong> Right now, when your doctor asks how
            things are going, you have a feeling and a guess. Thirty days from now you walk in
            with a month of your own readings, taken correctly, and a written record of
            what you changed and what happened when you did.
          </p>
          <p className="intro">
            That is a completely different appointment. Not because we changed the medicine.
            Because for the first time you are in the room as a partner with evidence instead
            of a patient with symptoms. If needing less is on the table for you, it
            gets earned honestly, <strong>with your doctor holding the pen</strong>. That
            conversation happens with them, never behind their back.
          </p>
          <p className="intro">
            And hear this part, because you have probably been carrying the opposite for
            years. <strong>You are not a difficult patient. You are an uninformed one, and
            that is fixable.</strong>
          </p>
          <p className="no-shame">
            Results vary, and we cannot say what your doctor will decide. We can promise you
            will stop walking in empty-handed.
          </p>
        </div>
      </section>

      {/* ===== TURN BAND ===== */}
      <section className="turn-band">
        <div className="wrap" data-rv>
          <p>
            That fear is not the end of your story. It can be the moment you stop waiting for
            the next scare and start taking your life back.
          </p>
        </div>
      </section>

      {/* ===== DESIRE / PAYOFFS ===== */}
      <section className="desire">
        <div className="wrap">
          <span className="eyebrow" data-rv>Is This What You Want?</span>
          <h2 data-rv>You Want the Numbers to Change Because You Want Your Life Back.</h2>
          <p className="sub" data-rv>
            Not a smaller life built around fear. A fuller life built around what still matters
            to you.
          </p>
          <div className="payoff-grid" data-rv data-rv-child>
            {PAYOFFS.map((c) => (
              <div className="payoff-card" key={c.label}>
                <span className="label">{c.label}</span>
                <h3>{c.h}</h3>
                <p>{c.p}</p>
              </div>
            ))}
          </div>
          <p className="quote" data-rv>
            You are not trying to become obsessed with a better number. You are trying to become
            the person who can make plans again.
          </p>
          <div data-rv>
            <ApplyButton label="I Want My Life Back" position="desire" onApply={handleApply} />
          </div>
        </div>
      </section>

      {/* ===== ROOT CAUSE ===== */}
      <section className="root">
        <div className="wrap root-grid">
          <div data-rv>
            <span className="eyebrow">Your Body Is Not Betraying You</span>
            <h2>There Is a Reason You Keep Getting Pulled Backward.</h2>
            <p className="intro">
              You are not lazy. You are not weak. You are not failing. Nobody can live on bland
              food, painful workouts, and a perfect plan while carrying everyone else.
            </p>
            <p className="intro">Your body has simply been answering the load it was asked to carry.</p>
            <ul className="root-list">
              {ROOT_LIST.map((li) => (
                <li key={li}>{li}</li>
              ))}
            </ul>
            <p className="no-shame">
              You do not need more shame. You need changes your real life can hold.
            </p>
          </div>
          <div className="vpanel photo" data-rv>
            <img src="/img/joel/joel-navy-suit-office.webp" alt="Joel Polley, RN, in a navy suit in his office, smiling" width="800" height="1000" loading="lazy" decoding="async" />
          </div>
        </div>
      </section>

      {/* ===== CONTRAST ===== */}
      <section className="contrast">
        <div className="wrap">
          <div className="head" data-rv>
            <span className="eyebrow center" style={{ display: 'block' }}>A Different Kind of Wellness Plan</span>
            <h2>You Do Not Have to Hate Your Life to Change Your Health.</h2>
            <p className="pill-line">
              No hamster-wheel exercise. No joyless plate. No toxic shortcut that leaves you right
              back where you started.
            </p>
          </div>
          <div className="contrast-grid" data-rv>
            <div className="contrast-card contrast-no">
              <h3>This Is Not&hellip;</h3>
              <ul>
                {NOT_LIST.map((li) => (
                  <li key={li}>{li}</li>
                ))}
              </ul>
            </div>
            <div className="contrast-card contrast-yes">
              <h3>This Is&hellip;</h3>
              <ul>
                {IS_LIST.map((li) => (
                  <li key={li}>{li}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <GoldDivider />

      {/* ===== BP TRIANGLE ===== */}
      <section className="triangle">
        <div className="wrap">
          <span className="eyebrow" data-rv>The BP Triangle</span>
          <h2 data-rv>Three Places We Look Before We Blame You.</h2>
          <p className="lede" data-rv>Because a number does not happen in a vacuum. It sits inside a life.</p>
          <div className="tri-grid" data-rv data-rv-child>
            {TRIANGLE_CARDS.map((c) => (
              <div className="tri-card" key={c.h}>
                <h3>{c.h}</h3>
                <p>{c.p}</p>
                <p className="so-that">{c.so}</p>
              </div>
            ))}
          </div>
          <p className="lede" data-rv style={{ margin: '48px auto 0' }}>
            Naming which of these three is loudest for you is the first move we make together.
            It is the R in RESET: we read before we change anything.
          </p>
        </div>
      </section>

      {/* ===== MEET JOEL (moved up 2026-07-20: meet the guide BEFORE his
          method, so the BE THERE plan lands with a face and a reason) ===== */}
      <section className="joel">
        <div className="wrap joel-grid" data-rv>
          <img className="joel-photo" src="/img/joel/joel-seated-nurse-coach-office.webp" alt="Joel Polley, RN, seated in a coaching office, smiling" width="260" height="260" loading="lazy" decoding="async" style={{ objectPosition: 'center 20%' }} />
          <div>
            <span className="eyebrow">Your Guide</span>
            <h2>Joel Has Seen What Happens When People Wait Too Long.</h2>
            <div className="role">20 Years as a Registered Nurse · ICU &amp; Emergency Medicine</div>
            <p>Joel has worked on the crisis side of health.</p>
            <p>
              He has seen the scared family. The rushed choices. The moment everyone wishes
              they had acted sooner.
            </p>
            <p>But he has also seen the quieter problem.</p>
            <p>
              People leave the hospital with a list of orders. But no one helps with the kitchen,
              the schedule, the stress, or the hard week that knocks the whole plan down.
            </p>
            <p className="bold-line">
              Joel helps you work on the life behind the number. That is where the real change
              has to live.
            </p>
            <div style={{ marginTop: 26 }}>
              <ApplyButton label="Apply to Work With Joel" position="joel" onApply={handleApply} />
            </div>
          </div>
        </div>
      </section>

      {/* ===== BE THERE TEASE ===== */}
      <section className="tease">
        <div className="wrap" data-rv>
          <span className="eyebrow">The BE THERE Method</span>
          <h2>Seven steps from &ldquo;I know better&rdquo; to &ldquo;this is how I live now.&rdquo; So you can&hellip;</h2>
          <div className="gap-line" aria-hidden="true" />
          <p className="bethere-big">BE THERE.</p>
          <p className="sub">Here is exactly what each letter means.</p>
        </div>
      </section>

      {/* ===== METHOD BREAKDOWN ===== */}
      <section className="method">
        <div className="wrap">
          <span className="eyebrow" data-rv>The Breakdown</span>
          <h2 data-rv>Rebuilding Trust With Yourself, One Repeatable Shift at a Time.</h2>
          <p className="intro" data-rv>This is not about doing everything overnight.</p>
          <div className="timeline" data-rv data-rv-child>
            {METHOD_STEPS.map((s, i) => (
              <div className="t-step" key={`${s.letter}-${i}`}>
                <div className="t-letter">{s.letter}</div>
                <div>
                  <h3>{s.title}</h3>
                  <p>
                    {s.body}
                    {s.strong ? <> <strong>{s.strong}</strong></> : null}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== THE RESET (the ten-day working unit) ===== */}
      <section className="resetw">
        <div className="wrap">
          <span className="eyebrow" data-rv>The Working Unit</span>
          <h2 data-rv>Inside Those Seven Letters, the Work Runs in One Word.</h2>
          <p className="intro" data-rv>
            Every change we make follows the same ten-day cycle. Two days per letter. Small
            enough to live through a real week.
          </p>
          <p className="reset-big" data-rv>RESET.</p>
          <div className="timeline" data-rv data-rv-child>
            {RESET_CYCLE.map((s, i) => (
              <div className="t-step" key={`${s.letter}-${i}`}>
                <div className="t-letter">{s.letter}</div>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="outro" data-rv>
            Thirty days of live coaching holds three of these cycles, run back to back, with Joel beside you for
            every one. You never work on everything at once. You reset one thing, hold it, and
            move to the next.
          </p>
        </div>
      </section>

      {/* ===== TESTIMONIALS ===== */}
      {/* Renders ONLY real, permission-granted wins from docs/testimonials.md.
          Empty array -> section is skipped, never a "coming soon" placeholder,
          never an invented quote. Grows as Joel confirms consent for more. */}
      {TESTIMONIALS.length > 0 && (
        <section className="wins">
          <div className="wrap">
            <span className="eyebrow" data-rv>In Their Words</span>
            <h2 data-rv>People Who Stopped Letting the Number Run the Room.</h2>
            <div className="wins-grid" data-rv data-rv-child>
              {TESTIMONIALS.map((t, i) => (
                <figure className="win-card" key={i}>
                  <div className="win-mark" aria-hidden="true">&ldquo;</div>
                  <blockquote>{t.quote}</blockquote>
                  <figcaption>
                    <span className="win-name">{t.name}</span>
                    <span className="win-note">{t.note}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Video removed 2026-07-17 per Joel (landing page AND the /apply
          thank-you screen). No welcome video anywhere in the coaching funnel. */}

      {/* ===== WHAT STARTS TO FEEL POSSIBLE ===== */}
      <section className="possible">
        <div className="wrap">
          <div className="center-head" data-rv>
            <span className="eyebrow center" style={{ display: 'block' }}>What Starts to Feel Possible</span>
            <h2>A Life Where Health Does Not Take Over Every Room.</h2>
            <p>You are still living. Still building. Still becoming. Your plan should make room for that.</p>
          </div>
          <div className="possibility-grid" data-rv data-rv-child>
            {POSSIBILITIES.map((c) => (
              <div className="possibility-card" key={c.h}>
                <h3>{c.h}</h3>
                <p>{c.p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Offer stack section removed 2026-07-17 per Joel. The program is
          revealed on the fit call, not itemized on the page. */}

      {/* ===== WHY GROUP ===== */}
      <section className="group">
        <div className="wrap group-grid">
          <div data-rv>
            <span className="eyebrow">Why Group Coaching Is Better</span>
            <h2>Someone Will Ask the Question You Did Not Know You Needed Answered.</h2>
            <p>Someone will talk about cooking for a family that does not want to change.</p>
            <p>Someone else will ask what to do when traveling.</p>
            <p>
              Another member will admit they had a hard week and disappeared, and you will hear Joel
              help them stand back up without shame.
            </p>
            <p className="exact">&ldquo;That is exactly what I do.&rdquo;</p>
            <p>
              You gain more real-life questions, more examples, more ways to learn, and more people
              reminding you that you are not doing this alone.
            </p>
            <p className="note">
              Your private health details stay between you and your doctor. The group is for
              support and encouragement, not medical advice.
            </p>
          </div>
          {/* Visual panel: swap for real group photography (sisterhood,
              dignity, forward movement) when supplied. */}
          <div className="vpanel" data-rv aria-hidden="true">
            <svg width="96" height="56" viewBox="0 0 96 56" fill="none">
              <circle cx="24" cy="22" r="11" stroke="#C9A44C" strokeWidth="2" fill="none" />
              <circle cx="48" cy="16" r="11" stroke="#C9A44C" strokeWidth="2" fill="none" />
              <circle cx="72" cy="22" r="11" stroke="#C9A44C" strokeWidth="2" fill="none" />
              <path d="M10 52 C18 38, 30 38, 38 48 M34 46 C42 32, 54 32, 62 46 M58 48 C66 38, 78 38, 86 52" stroke="#C9A44C" strokeWidth="2" strokeLinecap="round" fill="none" />
            </svg>
            <p className="big">You will not be doing this alone.</p>
          </div>
        </div>
      </section>

      {/* Testimonials intentionally omitted until real, attributed quotes
          exist (draft only carried placeholder screenshots). */}

      {/* ===== FOR / NOT FOR ===== */}
      <section className="forwho">
        <div className="wrap">
          <h2 data-rv>This Is for the Person Who Can Still See the Life You Want.</h2>
          <div className="fw-grid" data-rv>
            <div className="fw-card fw-yes">
              <h3>This Is for You If Your Wildest Dream Is&hellip;</h3>
              <ul>
                {FOR_YES.map((li) => (
                  <li key={li}>{li}</li>
                ))}
              </ul>
            </div>
            <div className="fw-card fw-no">
              <h3>This Is Not for You If You Want&hellip;</h3>
              <ul>
                {FOR_NO.map((li) => (
                  <li key={li}>{li}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <GoldDivider />

      {/* ===== THE IGNORANCE TAX =====
           2026-08-04 (Joel): the closing argument, and the sixth Omar move.
           She is not deciding between spending money and not spending money.
           She has been paying in installments for years, in supplements,
           guessing, and time, and getting no education for it. This reframes
           the decision as switching from a bill that never ends to one that
           does.
           ⚠️ NO INVENTED DOLLAR FIGURES. We name the categories and let her
           total it herself, which lands harder anyway and keeps us clear of
           16 CFR 233. Never write "you have spent $4,000 on supplements."
           We do not know that, and the 2026-07-25 audit found fabricated
           figures on this site once already. */}
      <section className="root">
        <div className="wrap" data-rv style={{ maxWidth: 820 }}>
          <span className="eyebrow">Before You Decide This Costs Too Much</span>
          <h2>You Have Been Paying for This Already. You Just Never Got a Receipt.</h2>
          <p className="intro">
            Not knowing has a price. Yours has been on autopay for years.
          </p>
          <ul className="root-list">
            <li>The supplements someone in a comment section swore by, still in the cabinet.</li>
            <li>The machine, the app, the program, the tea. Each one bought in hope.</li>
            <li>Every grocery trip spent guessing which label actually mattered.</li>
            <li>Appointments where you nodded, went home, and looked it up alone that night.</li>
            <li>The events you skipped and quietly told yourself did not matter that much.</li>
            <li>Years. The ones between the first high reading and right now.</li>
          </ul>
          <p className="intro">
            Add it up. We will not put a number on your life, because we do not know your
            number. You do.
          </p>
          <p className="intro">
            Nobody ever hands you an invoice for it. You just keep paying. Another copay.
            Another refill. Another year of the same number and the same fifteen minute
            appointment. And <strong>the worry you carry between readings, that is part of
            the bill too.</strong>
          </p>
          <p className="intro">
            That is the ignorance tax, and the cruelest part is that you paid it in
            installments small enough to never notice, and you got no education for any of it.
            You are not richer for the last five years of guessing. You are just five years in.
          </p>
          <p className="no-shame">
            You are not choosing between spending and not spending. You have been spending the
            whole time. You are choosing between a bill that never ends and one that does.
          </p>
        </div>
      </section>

      {/* ===== APPLY ===== */}
      <section className="apply-section" id="apply">
        <div className="wrap-narrow">
          {/* Brand banner: dark green + gold artwork sits naturally on this
              dark section, right above the application ask. */}
          <img
            className="apply-banner"
            data-rv
            src="/coaching/banner-lbn.jpg"
            alt="Life Beyond the Numbers. Joel Polley, Joel Polley, RN. Get your life back."
            loading="lazy"
          />
          <span className="eyebrow" data-rv>The Next Step</span>
          <h2 data-rv>Apply to Work With Joel.</h2>
          <p className="lede" data-rv>
            You do not need it all figured out. You only need to be ready for real support,
            not one more warning.
          </p>
          <ol className="apply-steps" data-rv data-rv-child>
            {APPLY_STEPS.map((li) => (
              <li key={li}>{li}</li>
            ))}
          </ol>
          <p className="note" data-rv>
            Answer honestly. This is not about impressing Joel. It is about seeing whether the
            program fits the person you are ready to become.
          </p>
          <div data-rv>
            <ApplyButton label="Begin My Application" position="apply_section" dark onApply={handleApply} />
          </div>
        </div>
      </section>

      {/* ===== FAQ ===== */}
      <section className="faq">
        <div className="wrap-narrow">
          <h2 data-rv>What You May Be Wondering</h2>
          <div data-rv>
            {FAQS.map((item, i) => (
              <FaqItem
                key={item.q}
                item={item}
                open={openFaq === i}
                onToggle={() => {
                  setOpenFaq(openFaq === i ? -1 : i);
                  if (openFaq !== i) track('bethere_faq_opened', { question: item.q });
                }}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ===== FINAL ===== */}
      <section className="final">
        <div className="wrap-narrow">
          {/* The closing visual is the point of the whole page: in the
              picture with the family, not watching from the side. */}
          <img
            className="final-banner"
            data-rv
            src="/coaching/family-joel.jpg"
            alt="Joel Polley with his family"
            loading="lazy"
          />
          <span className="eyebrow center" style={{ display: 'block' }} data-rv>
            The Number Matters. But the Life Behind It Matters More.
          </span>
          <h2 data-rv>You Still Have Places to Go, People to Love, Work to Do, and Memories to Make.</h2>
          <p className="sub" data-rv>
            You are not here to spend the rest of your life thinking about blood pressure. You
            are here to stop letting it control your peace, your plans, and your family.
          </p>
          <p className="brand-lines" data-rv>
            Reclaim your health.<br />Reclaim your confidence.<br />Reclaim your life. Fully.
          </p>
          <p className="bethere" data-rv>Be There.</p>
          <div data-rv>
            <ApplyButton label="Apply to Work With Joel" position="final" onApply={handleApply} />
          </div>
          <div className="ps" data-rv>
            <p>
              <b>P.S.</b> You do not need to have this figured out before you apply. You just need
              to be done bracing yourself every time the cuff tightens. If that feels familiar, it
              is time to stop guessing. The application takes about three minutes. What it protects
              is worth so much more.
            </p>
          </div>
          <p className="disclaimer" data-rv>
            Results are different for everyone. This program does not replace your doctor. See our{' '}
            <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.
          </p>
        </div>
      </section>

      {/* ===== FOOTER ===== */}
      <footer className="site-footer">
        <p>
          Life Beyond the Numbers is health education and coaching. It is not medical treatment,
          and it does not replace your doctor. Joining this program does not make Joel Polley or
          Joel Polley, RN your doctor. Keep following your own doctor&rsquo;s advice. Never stop or
          change your medicine unless your doctor tells you to.
        </p>
        <p>
          Results vary. We cannot guarantee a specific blood pressure reading, medical result, or
          change in medicine. Your doctor makes every medicine decision.
        </p>
        <p>
          If you have chest pain, trouble breathing, fainting, sudden weakness, drooping on one
          side of your face, trouble speaking, confusion, or sudden vision changes, call for
          emergency help right away.
        </p>
      </footer>

      {/* ===== STICKY MOBILE CTA ===== */}
      <div className={`stickybar${showBar ? ' show' : ''}`} aria-hidden={!showBar}>
        <button type="button" onClick={() => handleApply('sticky_bar')} tabIndex={showBar ? 0 : -1}>
          Apply to Work With Joel · Free to Apply
        </button>
      </div>
    </main>
  );
}
