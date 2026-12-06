// TriggerQuizPage — the 5 Hidden Triggers quiz (Annie-v2 funnel, 2026-07-16).
// Mounted at /triggers. Three screens in one page: quiz -> email gate ->
// result. The email request sits BETWEEN the last question and the results
// (Joel's spec). The gate enrolls the visitor in the 7-email trigger sequence
// via /api/lead-magnet and the result screen upsells the $17 Reset Kit at
// /pay?tier=corner&corner=<trigger>. Fires the same canonical funnel events
// as the Triangle quiz (quiz_started / quiz_email_submitted / ...) so the
// A/B insights keep reading, each stamped funnel_version: 'annie-v2'.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { track, identify } from '../utils/analytics.js';
import { tagQuizTaken } from '../utils/manychat.js';
import VideoSlot from '../components/VideoSlot.jsx';
import MasterclassNextButton from '../components/MasterclassNextButton.jsx';
import { QUIZ_VIDEO_URLS } from '../data/privateAssessment.js';
import { runQuizTransition } from '../components/wow/quizTransition.js';
import ResultStage from '../components/wow/ResultStage.jsx';
import '../components/wow/quizTransition.css';
import '../components/wow/quizInstrument.css';

// 2026-11-11 (CRO round 05): the kit card states the stack value and the cost
// of saying no above the $17 button. Kit events carry this so PostHog can
// split the window. To undo, revert the round 05 commit.
const KIT_CARD_VERSION = 'value-anchor-2026-11-11';

// 2026-11-11 (CRO round 13): a Midnight Drift or Stillness viewer was told
// "start there" while the checklist named only stress, sugar and sodium. Since
// round 11 the $17 ships her own set first (api/_kit-manifest.js
// modulesForTier), so the card now names it as the first row. These two
// triggers are 604 of 1,139 quiz results and 74 of 148 kit checkout clicks
// (PostHog 10-12 to 11-11). Kit events carry kit_set so PostHog can split the
// window. To undo, revert the round 13 commit.
const EXTRA_TRIGGER_SET = new Set(['sleep', 'stillness']);
const KIT_SET_VERSION = 'trigger-set-row-2026-11-11';

// ---- The 5 triggers -------------------------------------------------------
export const TRIGGERS = {
  stress: {
    name: 'The Stress Spike',
    slug: 'stress',
    copy: 'When your body feels stress, it makes stress chemicals like cortisol. A fight, a deadline, no quiet time: it all counts. Those chemicals should rise and then settle. But when the stress never stops, your blood vessels stay squeezed too long. So your number climbs. This is not in your head. It is your body’s alarm stuck in the on position.',
    herb: 'Ashwagandha. An herb many people use to help their body handle stress.',
    food: 'Cut the caffeine. Swap it for chamomile or hibiscus tea. Add foods rich in magnesium, like pumpkin seeds and leafy greens.',
    lifestyle: 'Build one calm moment into your day. Even 3 slow breaths before you check your phone.',
  },
  sugar: {
    name: 'The Sugar Surge',
    slug: 'sugar',
    copy: 'Every time your blood sugar spikes and crashes, your body sends out stress chemicals to fix it. Those are the same chemicals that push blood pressure up. Do that many times a day, every day, and your body never gets a break. This is not about willpower or “being good.” It is about how often your blood sugar swings without you knowing it.',
    herb: 'Cinnamon. Many people add it to meals to help keep blood sugar steady.',
    food: 'Do not eat carbs alone. Pair them with protein or fiber. It softens the swing.',
    lifestyle: 'Take a short walk after you eat. Even 10 minutes softens a blood sugar spike.',
  },
  sodium: {
    name: 'The Sodium Trap',
    slug: 'sodium',
    copy: 'It is rarely the salt shaker. Most salt hides in bread, sauces, canned food, and “healthy” frozen meals. And most of us do not eat enough fresh food with potassium to balance it out. So your body holds on to extra water. More water means your heart pushes more through the same pipes. The pressure has to go somewhere.',
    herb: 'Hibiscus. An herb tea long used to support healthy water balance and blood flow.',
    food: 'Eat one food rich in potassium most days: a banana, a sweet potato, spinach, or beans.',
    lifestyle: 'For one week, read the salt number on food labels the way you would read sugar. Just notice.',
  },
  sleep: {
    name: 'The Midnight Drift',
    slug: 'sleep',
    copy: 'Your blood pressure is supposed to drop at night. That nightly dip is when your heart and blood vessels get their one real rest. Broken sleep, waking at 2 or 3 a.m., or sleep that never gets deep steals that dip. Your body runs all night like it is still daytime. Your numbers never get their break.',
    herb: 'Chamomile or passionflower. Gentle herbs many people use to wind down before bed.',
    food: 'Skip heavy or sugary meals in the 2 to 3 hours before bed. They work against the nightly dip.',
    lifestyle: 'Wake up at the same time every day, even on weekends. It does more than a strict bedtime.',
  },
  stillness: {
    name: 'The Stillness Trigger',
    slug: 'stillness',
    copy: 'Movement is the signal that keeps your blood vessels soft and springy. It is not about burning calories. Long sitting, at a desk, in the car, or on the couch, means your vessels stop getting that signal. Over time they get stiff and slow. So your number creeps up, even on calm days.',
    herb: 'Hawthorn. An herb long used to support the heart and healthy blood flow.',
    food: 'Add plant omega-3s a few times a week: walnuts, ground flaxseed, or chia seeds.',
    lifestyle: 'Get up and move every 60 to 90 minutes. Even 2 minutes of standing and stretching counts.',
  },
};

// ---- Questions ------------------------------------------------------------
// 2026-08-27 (Joel): TAP TO ADVANCE on the five `trigger` questions, ported
// from the Economic Masonry assessment. Tapping an answer selects it and moves
// to the next question after a beat. No Next button, no second decision.
//
// ⚠️ THE TRADE-OFF, stated plainly. The trigger questions were multi-select
// (Joel, 2026-07-16) and tap-to-advance makes them single-select. PostHog, last
// 45 days, 24,465 answered questions:
//     1 option picked  80.3%
//     2 options        11.8%
//     3+ options        7.9%
// So four in five people already answered as if it were single-select, but ONE
// IN FIVE ANSWERS loses a pick. Scoring still works (it tallies picks and
// breaks ties on the earliest one), but separation between triggers is thinner,
// so ties resolve to the Q1 answer more often than they used to.
// TO REVERT: set TAP_TO_ADVANCE to false. Everything returns to multi-select
// with the Next button, no other change needed.
//
// The `belief` and `spend` questions stay multi-select with a Next button --
// they are not diagnostic and genuinely take more than one answer.
//
// 2026-07-16 (Joel): ALL questions are multiple-selection now. kind:
//   'trigger' — options map to the 5 triggers and drive scoring
//   'belief'  — where they think BP comes from; drives the results debunk
//   'spend'   — last year's medical spending; drives the savings frame
// Questions live in src/data/triggerQuestions.js so the homepage can import
// them without pulling in this entire page. Re-exported for existing callers.
import { QUESTIONS } from '../data/triggerQuestions';
// Re-exported for anything still importing it from this page.
// NOTE: the plain `import` above is REQUIRED. Writing only
//   export { QUESTIONS } from '../data/triggerQuestions';
// re-exports the name without creating a local binding, so every
// QUESTIONS[current] in this file throws at runtime -- and the build still
// passes clean, so nothing warns you.
export { QUESTIONS };

// 2026-07-17: LIES and SPEND_LABELS (results-page debunk copy + spend-range
// display strings) were removed with the on-page result content they served
// (see the OFFER phase below). beliefs/spend answers are still collected in
// the quiz and still sent to lead-magnet.js as tags for segmentation.

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

// ---- shared styles --------------------------------------------------------
const wrap = {
  minHeight: '100vh',
  background: 'var(--cream, #FBF8F1)',
  color: 'var(--ink, #121110)',
  fontFamily: "'Inter', system-ui, sans-serif",
};

const shell = {
  maxWidth: 620,
  margin: '0 auto',
  padding: '1.25rem 1.25rem 3rem',
};

const cardStyle = {
  background: '#fff',
  border: '1px solid var(--line, #D8CFBD)',
  borderRadius: 14,
  padding: '1.75rem 1.5rem',
  boxShadow: '0 10px 30px rgba(18, 17, 16, 0.06)',
};

const serif = { fontFamily: "'Fraunces', Georgia, serif", fontWeight: 550 };

const primaryBtn = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '0.5rem',
  width: '100%',
  padding: '0.95rem 1.4rem',
  background: 'var(--clay, #B85A36)',
  color: '#fff',
  border: 'none',
  borderRadius: 999,
  fontSize: '1.02rem',
  fontWeight: 700,
  cursor: 'pointer',
  fontFamily: 'inherit',
  boxShadow: '0 8px 20px rgba(184, 90, 54, 0.28)',
};

const labelStyle = {
  fontSize: '0.7rem',
  fontWeight: 700,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  color: 'var(--sage-deep, #2E3A30)',
  marginBottom: '0.6rem',
};

const FIT_CALL_URL = 'https://calendly.com/braveworksrn/coaching-fit-call?utm_source=bpquiz&utm_medium=quiz&utm_content=trigger-result';
function CallFirstBlock({ trigger }) {
  const btn = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem',
    width: '100%', boxSizing: 'border-box', borderRadius: 10, fontWeight: 700,
    fontSize: '1rem', padding: '0.95rem 1rem', textDecoration: 'none', fontFamily: 'inherit',
  };
  return (
    <div style={{ margin: '0 0 1.6rem' }}>
      <a
        href={FIT_CALL_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => { track('fit_call_clicked', { source: 'trigger-quiz-result', trigger }); track('quiz_results_book_call_clicked', { trigger }); }}
        className="bq-cta"
        style={{ ...btn, background: 'var(--clay, #B85A36)', color: '#fff' }}
      >
        Book a call with Joel <ArrowRight size={18} />
      </a>
    </div>
  );
}

function MiniHeader() {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0.9rem 0 0.9rem',
        marginBottom: '0.75rem',
      }}
    >
      <Link
        to="/"
        style={{
          ...serif,
          fontSize: '0.95rem',
          color: 'var(--sage-deep, #2E3A30)',
          textDecoration: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--clay, #B85A36)' }} />
        Joel Polley, RN
      </Link>
      <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--muted, #7A7061)' }}>
        The 5 Hidden Triggers Quiz
      </span>
    </div>
  );
}

// Reads the ?p= pre-answer handed over by the hormoneteas.com exit-intent
// modal, which asks THIS quiz's first question inline before sending her here.
// Whitelisted against QUESTIONS[0]'s real option keys so nothing arbitrary can
// be pushed into scoring; anything else means "start normally".
// Q1 is multi-select, so the pick is PRE-SELECTED on question one rather than
// auto-advancing. She can add more or tap Next, which is what the question
// actually asks for.
// Single switch for the whole behaviour (see the header note).
const TAP_TO_ADVANCE = true;
const isTapQuestion = (q) => TAP_TO_ADVANCE && q && q.kind === 'trigger';

function readPrefill() {
  try {
    const p = new URLSearchParams(window.location.search).get('p');
    return ['stress', 'sugar', 'sodium', 'sleep', 'stillness'].includes(p) ? p : null;
  } catch {
    return null;
  }
}



export default function TriggerQuizPage() {
  const [phase, setPhase] = useState('quiz'); // quiz | gate | offer
  // Pending tap-to-advance timer, so unmount/rapid taps cannot fire it twice.
  const advanceRef = useRef(null);
  // 2026-08-27: with tap-to-advance, a ?p= prefill is a REAL answer to Q1 (she
  // tapped it on the homepage), so it is recorded and the quiz opens on Q2.
  // Before tap-to-advance it only pre-selected, because Q1 was multi-select and
  // auto-advancing would have stolen her remaining picks.
  const prefill = useRef(readPrefill()).current;
  const prefillConsumed = TAP_TO_ADVANCE && Boolean(prefill);
  const [current, setCurrent] = useState(prefillConsumed ? 1 : 0);
  // Multi-select: answers[i] = array of selected option keys for question i.
  const [answers, setAnswers] = useState(prefillConsumed ? [[prefill]] : []);
  const [selected, setSelected] = useState(() =>
    (prefillConsumed ? [] : prefill ? [prefill] : []),
  ); // current question's picks, seeded from ?p= when present
  const [winner, setWinner] = useState(null);
  const [beliefs, setBeliefs] = useState([]); // belief-question picks
  const [spend, setSpend] = useState([]); // spend-question picks
  // 2026-10-22 squeeze test: a name + email given on the homepage carries into
  // the result gate, so she confirms instead of retyping.
  const squeeze = (() => {
    try { return JSON.parse(localStorage.getItem('bwbp_squeeze') || 'null') || {}; } catch { return {}; }
  })();
  const [email, setEmail] = useState(squeeze.email || '');
  const [name, setName] = useState(squeeze.name || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // true when the email capture POST failed after retry: the results page
  // must NOT promise "it is on the way to your email" that will never come.
  const [captureFailed, setCaptureFailed] = useState(false);
  const startedRef = useRef(false);

  useEffect(() => {
    const p = readPrefill();
    track('quiz_started_view', {
      quiz: 'triggers',
      funnel_version: 'annie-v2',
      ...(p ? { prefilled: p } : {}),
    });
    // Arriving with a consumed prefill means she already answered Q1 (on the
    // homepage hero, or the tea exit-intent). The quiz HAS started, so fire
    // quiz_started here or the funnel would show a completion with no start.
    if (prefillConsumed && !startedRef.current) {
      startedRef.current = true;
      track('quiz_started', { quiz: 'triggers', funnel_version: 'annie-v2', entry: 'prefill' });
      track('quiz_question_answered', {
        quiz: 'triggers', step: 1, answer: prefill, funnel_version: 'annie-v2', entry: 'prefill',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [phase, current]);

  function toggle(key) {
    if (!startedRef.current) {
      startedRef.current = true;
      track('quiz_started', { quiz: 'triggers', funnel_version: 'annie-v2' });
    }
    // Tap-to-advance: the tap IS the answer. Show the selected state for a beat
    // so the choice registers visually, then move on. 180ms is long enough to
    // see and short enough that a decisive tapper never feels held up.
    if (isTapQuestion(QUESTIONS[current])) {
      setSelected([key]);
      if (advanceRef.current) clearTimeout(advanceRef.current);
      advanceRef.current = setTimeout(() => advanceWith([key]), 180);
      return;
    }
    setSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  function next() {
    advanceWith(selected);
  }

  // Extracted from next() so tap-to-advance can pass its pick directly rather
  // than racing React's state update.
  function advanceWith(picks) {
    if (!picks || !picks.length) return;
    const q = QUESTIONS[current];
    const nextAnswers = [...answers, picks];
    track('quiz_question_answered', {
      quiz: 'triggers',
      step: current + 1,
      answer: picks.join(','),
      funnel_version: 'annie-v2',
    });
    // Presentation only: every state change that swaps the screen runs inside
    // one view transition (instant swap where unsupported).
    const pickKey = picks[0];
    const apply = (fn) => runQuizTransition(() => {
      setAnswers(nextAnswers);
      if (q.kind === 'belief') setBeliefs(picks);
      if (q.kind === 'spend') setSpend(picks);
      setSelected([]);
      fn();
    }, {
      pickKey,
      target: () => document.querySelector('[data-seg="' + (current + 1) + '"]')
        || document.querySelector('[data-gate-icon]'),
    });
    if (current + 1 < QUESTIONS.length) {
      apply(() => setCurrent(current + 1));
      return;
    }
    // Score ONLY the trigger questions. Selection order breaks ties in favor
    // of the earliest gut pick.
    const scores = { stress: 0, sugar: 0, sodium: 0, sleep: 0, stillness: 0 };
    const flat = [];
    QUESTIONS.forEach((qq, i) => {
      if (qq.kind !== 'trigger') return;
      (nextAnswers[i] || []).forEach((k) => {
        if (k in scores) {
          scores[k] += 1;
          flat.push(k);
        }
      });
    });
    let top = 'stress';
    let best = -1;
    flat.forEach((k) => {
      if (scores[k] > best) {
        best = scores[k];
        top = k;
      }
    });
    track('quiz_completed', { quiz: 'triggers', trigger: top, funnel_version: 'annie-v2' });
    apply(() => {
      setWinner(top);
      setPhase('gate');
    });
  }

  async function submitGate(e) {
    e.preventDefault();
    const cleaned = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError('Please enter a valid email.');
      return;
    }
    setError('');
    setLoading(true);
    const t = TRIGGERS[winner] || TRIGGERS.stress;
    try {
      localStorage.setItem('bwbp_lead_email', cleaned);
    } catch { /* private mode */ }
    try {
      sessionStorage.setItem('bp_quiz', JSON.stringify({ corner: t.slug }));
    } catch { /* private mode */ }
    identify(cleaned, name.trim() ? { name: name.trim() } : undefined);
    track('quiz_email_submitted', {
      quiz: 'triggers',
      trigger: t.slug,
      funnel_version: 'annie-v2',
    });
    let tags = ['triggers-quiz'];
    tags = tags.concat(beliefs.filter((b) => b !== 'none').map((b) => `belief-${b}`));
    tags = tags.concat(spend);
    try {
      const utm = new URLSearchParams(window.location.search);
      tags = tags.concat(
        ['utm_source', 'utm_medium', 'utm_campaign']
          .map((k) => (utm.get(k) ? `${k.replace('utm_', '')}-${utm.get(k)}` : null))
          .filter(Boolean),
      );
    } catch { /* noop */ }
    const payload = JSON.stringify({
      email: cleaned,
      name: name.trim(),
      quiz: 'triggers',
      trigger: t.slug,
      triggerName: t.name,
      // Flat list of every selected key (server stores it opaquely).
      answers: answers.flat(),
      tags,
    });
    const post = () =>
      fetch('/api/lead-magnet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });
    // ManyChat rebuild 2026-08-14: she finished the quiz. If she arrived from
    // a DM link (?mcp=<contact id>), tag her "took-quiz" so the morning triage
    // can skip rung 4 and open at rung 5. No-ops for everyone else, never
    // throws, never blocks the offer screen below.
    tagQuizTaken();
    try {
      let res = await post().catch(() => null);
      if (!res || !res.ok) {
        res = await post().catch(() => null);
        if (!res || !res.ok) {
          console.error('lead-magnet capture failed after retry');
          setCaptureFailed(true);
          track('quiz_email_capture_failed', { funnel_version: 'annie-v2' });
        }
      }
    } finally {
      setLoading(false);
      // 2026-07-17: the full result breakdown (trigger narrative, Lies,
      // money-math) no longer renders on-page. lead-magnet.js already emails
      // the named trigger + full Blueprint the moment this POST lands, so
      // she gets her actual results by email while the page goes straight to
      // the $17 offer, before any of that content, per Joel's direction.
      runQuizTransition(() => setPhase('offer'));
      track('quiz_offer_viewed', { quiz: 'triggers', trigger: t.slug, funnel_version: 'annie-v2' });
    }
  }

  const t = winner ? TRIGGERS[winner] : null;

  return (
    <div style={wrap} className="bq">
      <div style={shell}>
        <MiniHeader />

        {/* ─── QUIZ ─────────────────────────────────────────────── */}
        {phase === 'quiz' && (
          <div style={cardStyle} className="wow-quiz-card">
            <div
              className="bq-eyebrow"
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'var(--clay, #B85A36)',
                marginBottom: '0.8rem',
              }}
            >
              Question {current + 1} of {QUESTIONS.length}
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: '0.7rem' }} aria-hidden="true">
              {QUESTIONS.map((_, i) => (
                <div
                  key={i}
                  data-seg={i}
                  className="wow-seg"
                  style={{
                    flex: 1,
                    height: 6,
                    borderRadius: 999,
                    background: i <= current ? 'var(--clay, #B85A36)' : 'var(--sage-soft, #C5CDBF)',
                    transition: 'background 0.3s ease',
                  }}
                />
              ))}
            </div>
            <p
              style={{
                fontSize: '0.82rem',
                fontStyle: 'italic',
                color: 'var(--muted, #7A7061)',
                margin: '0 0 1.3rem',
              }}
            >
              {isTapQuestion(QUESTIONS[current])
                ? 'Be honest, not perfect. Tap the closest one.'
                : 'Be honest, not perfect. Pick ALL that fit you, then tap Next.'}
            </p>
            {/* 2026-11-30 (Joel): one short clip from Joel per question. Set the
                URL in src/data/privateAssessment.js QUIZ_VIDEO_URLS; empty shows
                nothing, with no leftover gap (2026-12-01). */}
            {QUIZ_VIDEO_URLS[current] && (
              <div style={{ margin: '0 0 1.1rem' }}>
                <VideoSlot
                  key={current}
                  src={QUIZ_VIDEO_URLS[current]}
                  label={`Joel explains question ${current + 1}`}
                  onPlay={() => track('quiz_question_video_played', { question: current + 1 })}
                />
              </div>
            )}
            <h2 style={{ ...serif, fontSize: 'clamp(1.25rem, 4.5vw, 1.5rem)', lineHeight: 1.35, margin: '0 0 1.3rem' }}>
              {QUESTIONS[current].title}
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {QUESTIONS[current].options.map((opt, i) => {
                const on = selected.includes(opt.key);
                return (
                  <button
                    key={opt.key}
                    data-opt={opt.key}
                    className="wow-opt"
                    type="button"
                    role={isTapQuestion(QUESTIONS[current]) ? 'radio' : 'checkbox'}
                    aria-checked={on}
                    onClick={() => toggle(opt.key)}
                  >
                    <span aria-hidden="true" className="wow-opt-badge">
                      {on ? '✓' : LETTERS[i]}
                    </span>
                    <span>{opt.text}</span>
                  </button>
                );
              })}
            </div>
            {/* Tap-to-advance questions have no Next: the tap is the answer. */}
            {!isTapQuestion(QUESTIONS[current]) && (
              <button
                type="button"
                className="bq-cta"
                onClick={next}
                disabled={!selected.length}
                style={{
                  ...primaryBtn,
                  marginTop: '1.1rem',
                  opacity: selected.length ? 1 : 0.5,
                  cursor: selected.length ? 'pointer' : 'not-allowed',
                }}
              >
                {current + 1 < QUESTIONS.length ? 'Next' : 'See My Results'} <ArrowRight size={18} />
              </button>
            )}
          </div>
        )}

        {/* ─── EMAIL GATE (between quiz and results) ────────────── */}
        {phase === 'gate' && (
          <div style={cardStyle} className="wow-quiz-card">
            <div
              data-gate-icon
              aria-hidden="true"
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: 'var(--sage-deep, #2E3A30)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '0.9rem',
              }}
            >
              <svg width="28" height="28" viewBox="0 0 28 28" fill="none" focusable="false" aria-hidden="true">
                <path d="M4 20a10 10 0 0 1 20 0" stroke="#c4a66d" strokeWidth="2" strokeLinecap="round" />
                <path d="M14 20l5-7" stroke="#faf6ee" strokeWidth="2" strokeLinecap="round" />
                <circle cx="14" cy="20" r="2" fill="#c4a66d" />
              </svg>
            </div>
            <h2 style={{ ...serif, fontSize: '1.55rem', margin: '0 0 0.6rem' }}>
              Your results are ready.
            </h2>
            <p style={{ fontSize: '0.95rem', lineHeight: 1.6, color: 'var(--ink-soft, #2B2824)', margin: '0 0 1rem' }}>
              Your answers point to one loudest cause. Put in your email and we will show it
              to you right now, plus:
            </p>
            <ul
              style={{
                listStyle: 'none',
                margin: '0 0 1.2rem',
                padding: '1rem 1.1rem',
                background: 'var(--paper-warm, #EFE8DB)',
                borderRadius: 12,
              }}
            >
              {[
                'Your #1 hidden cause, named in plain words',
                '3 things to start today: an herb, a food swap, and one habit',
                'The free Blueprint guide: all 5 triggers, sent to your email',
              ].map((item) => (
                <li
                  key={item}
                  style={{
                    display: 'flex',
                    gap: '0.6rem',
                    fontSize: '0.9rem',
                    lineHeight: 1.55,
                    color: 'var(--ink-soft, #2B2824)',
                    marginBottom: '0.5rem',
                  }}
                >
                  <span style={{ color: 'var(--sage, #4A5D4E)', fontWeight: 700 }}>✓</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <form onSubmit={submitGate}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 8 }}>
                <input
                  className="bq-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="First name (optional)"
                  autoComplete="given-name"
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: 999,
                    border: '1.5px solid var(--line, #D8CFBD)',
                    fontFamily: 'inherit',
                    // 16px minimum: under 16px iOS Safari zooms the viewport on
                    // focus and never zooms back out.
                    fontSize: '1rem',
                    background: '#fff',
                  }}
                />
                <input
                  className="bq-input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Your best email"
                  autoComplete="email"
                  required
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: 999,
                    border: '1.5px solid var(--line, #D8CFBD)',
                    fontFamily: 'inherit',
                    // 16px minimum (iOS Safari focus-zoom), see above.
                    fontSize: '1rem',
                    background: '#fff',
                  }}
                />
                <button type="submit" className="bq-cta" style={{ ...primaryBtn, opacity: loading ? 0.7 : 1 }} disabled={loading}>
                  {loading ? 'Unlocking…' : 'Reveal My Results'} <ArrowRight size={18} />
                </button>
              </div>
              {error && (
                <p className="bq-err" style={{ color: 'var(--clay, #B85A36)', fontSize: '0.85rem', margin: '0.4rem 0 0' }}>{error}</p>
              )}
              <p style={{ fontSize: '0.8rem', color: 'var(--muted, #7A7061)', margin: '0.6rem 0 0' }}>
                No spam. Helpful notes from Joel. You can stop them anytime with one click.
              </p>
            </form>
          </div>
        )}

        {/* ─── OFFER ────────────────────────────────────────────── */}
        {/* 2026-07-17 (Joel): the quiz used to spend the whole page walking
            her through her result before ever asking for the sale, and only
            8% of people ever scrolled far enough to see the $17 button. Now
            the offer comes FIRST, right when the quiz ends, before any of
            that result content. Her actual results (named trigger + full
            5-trigger Blueprint) go out by email via lead-magnet.js the
            moment the gate form posts, so she still gets them, just not
            on-page and not before the offer. */}
        {phase === 'offer' && t && (
          <div style={cardStyle} className="wow-quiz-card wow-reveal">
            <ResultStage trigger={t.slug}>
            <div
              style={{
                display: 'inline-block',
                fontSize: '0.72rem',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'var(--cream, #FBF8F1)',
                background: 'transparent',
                border: '1px solid rgba(251, 248, 241, 0.45)',
                padding: '0.3rem 0.7rem',
                borderRadius: 999,
                marginBottom: 0,
              }}
            >
              Your Result
            </div>
            </ResultStage>
            {/* 2026-07-21 (A/B fix): B was showing "check your email" and then
                asking for $17 with nothing delivered on-page. Offer-viewers
                converted to checkout at 25% vs A's 56%. She now gets her named
                trigger, the why, and one concrete move she can make today
                BEFORE the ask, so the offer lands on earned value. */}
            <h2 className="wow-r-head" style={{ ...serif, fontSize: 'clamp(1.6rem, 5.5vw, 2.1rem)', margin: '0 0 0.7rem' }}>
              Your number one trigger is {t.name}.
            </h2>
            <div className="wow-r-rest">
            <p style={{ fontSize: '0.95rem', lineHeight: 1.65, color: 'var(--ink-soft, #2B2824)', margin: '0 0 1rem' }}>
              {t.copy}
            </p>

            <div
              style={{
                background: 'var(--cream, #FBF8F1)',
                borderLeft: '3px solid var(--sage-deep, #2E3A30)',
                borderRadius: 8,
                padding: '0.9rem 1rem',
                margin: '0 0 1.1rem',
              }}
            >
              <div style={{ ...labelStyle, marginBottom: '0.35rem' }}>Start here today</div>
              <p style={{ fontSize: '0.93rem', lineHeight: 1.6, color: 'var(--ink, #121110)', margin: 0 }}>
                {t.lifestyle}
              </p>
            </div>

            <p style={{ fontSize: '0.9rem', lineHeight: 1.6, color: 'var(--muted, #7A7061)', margin: '0 0 1.5rem' }}>
              Your full write-up on {t.name.replace('The ', 'the ')}, plus the complete 5-trigger Blueprint, is
              landing in your inbox right now.
            </p>

            {/* 2026-12-05 (Joel): the quiz thank-you leads with the free
                masterclass seat. One click (the gate already has her email)
                seats her in the next class and sends her to
                /masterclass/registered, which offers the $17 kit. The call
                stays as a quiet second link. Replaces the 12-01 call-only view. */}
            <MasterclassNextButton page="trigger-quiz-result" dated id="mc-seat" style={{ margin: '0 auto 1rem' }} />
            <p style={{ textAlign: 'center', fontSize: '0.9rem', margin: '0 0 1.4rem' }}>
              <a
                href={FIT_CALL_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => { track('fit_call_clicked', { source: 'trigger-quiz-result', trigger: t.slug, placement: 'secondary' }); track('quiz_results_book_call_clicked', { trigger: t.slug, placement: 'secondary' }); }}
                style={{ color: 'var(--ink-soft, #2B2824)' }}
              >
                Rather talk first? Book a call with Joel
              </a>
            </p>

            <p style={{ textAlign: 'center', fontSize: '0.74rem', color: 'var(--muted, #7A7061)', margin: '1.2rem 0 0' }}>
              *Results vary from person to person. This is education, not medical or
              financial advice. Your doctor makes every medication call.
            </p>
            </div>
          </div>
        )}

        {/* ─── Compliance footer ────────────────────────────────── */}
        <p
          style={{
            textAlign: 'center',
            color: 'var(--muted, #7A7061)',
            fontSize: '0.78rem',
            maxWidth: '58ch',
            margin: '1.6rem auto 0',
          }}
        >
          This is education and lifestyle support, not medical advice, diagnosis, or treatment.
          See our <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.
        </p>
      </div>

      {/* Sticky bar for the offer phase: the one next step is the masterclass
          seat (2026-12-05). It scrolls to the seat box; the box does the save. */}
      {phase === 'offer' && t && (
        <div
          style={{
            position: 'sticky',
            bottom: 0,
            left: 0,
            right: 0,
            background: '#fff',
            borderTop: '1px solid var(--line, #D8CFBD)',
            boxShadow: '0 -8px 24px rgba(18, 17, 16, 0.08)',
            padding: '0.7rem 1.25rem calc(0.7rem + env(safe-area-inset-bottom))',
            zIndex: 20,
          }}
        >
          <a
            href="#mc-seat"
            onClick={(ev) => {
              ev.preventDefault();
              track('masterclass_sticky_clicked', { source: 'trigger-quiz-result', trigger: t.slug });
              document.getElementById('mc-seat')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
            className="bq-cta"
            style={{ ...primaryBtn, maxWidth: 620, margin: '0 auto', textDecoration: 'none', boxSizing: 'border-box' }}
          >
            Save my free masterclass seat <ArrowRight size={18} />
          </a>
        </div>
      )}
    </div>
  );
}
