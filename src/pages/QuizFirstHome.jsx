// QuizFirstHome — bpquiz.com '/'.
//
// 2026-08-27 (Joel, "ship it"): the homepage IS the quiz now. Question one is
// rendered in the hero, and tapping an answer carries it straight into
// /quiz at question two. Ported from the Economic Masonry assessment, where the
// landing page asks Q1 inline instead of asking someone to decide to start.
//
// WHY THIS REPLACED THE A/B SPLIT, from PostHog:
//   The old 50/50 (CheckoutPage vs FoodsGuideLanding) was already dead --
//   arm B took zero traffic from 2026-08-03 onward, so everyone had been
//   getting the sales letter for a month.
//   While both arms were live (Jul 20-31):
//     sales letter   1,747 visitors,  7.8% gave an email, $0.38/visitor
//     email squeeze  1,069 visitors, 22.0% gave an email, $0.31/visitor
//   The email gap was real (z~10). The revenue gap was NOT (z~0.43, p~0.67).
//   But squeeze-page emails earned $0.71 each, while QUIZ emails earn $4.18
//   (2,902 emails -> 158 buyers -> $12,128 since Jul 1).
//   Quiz-first breaks even at 9.1% email capture. The old quiz-first landing
//   got 45.5% of viewers to START, and ~68% of starters give an email, so the
//   expected capture is ~28%. That is the margin this bet rests on.
//
// KILL CRITERION (Joel, agreed before launch): watch revenue per visitor
// against the $0.38 baseline. If it is under $0.30 after three weeks, revert.
// Reverting = point '/' back at HomeSplit in App.jsx. Nothing else changed.
//
// The hero deliberately carries no price, no nav and no second CTA. The only
// thing to do is answer.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { track } from '../utils/analytics.js';
import { QUESTIONS } from '../data/triggerQuestions';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

// 2026-10-22 (Joel): "add a squeeze page for those interested in taking the
// quiz ... name and email to start the quiz. lets see if this increases our
// email list building." Run as a 50/50 test against the quiz-first hero, not a
// replacement: quiz-first already captures ~68% of starters at the result
// gate, so an up-front gate could shrink starts. Sticky per browser via
// localStorage; ?sq=1 / ?sq=0 forces an arm. Compare in PostHog on the
// `home_arm` property: home_variant_viewed -> squeeze_email_submitted /
// quiz_email_submitted, plus revenue per visitor (kill line $0.30).
//
// 2026-11-11 (CRO round 01): TEST ENDED, the squeeze arm ships to 100%.
// PostHog 2026-10-23 to 11-11, person-level on home_arm:
//   squeeze     1,099 visitors, 185 emails (16.8%), 4 kit buyers
//   quiz-first  1,152 visitors, 152 emails (13.2%), 3 kit buyers
// Emails per visitor z ~ 2.4; no revenue difference visible at this size.
// Every visitor now gets the squeeze, including anyone whose browser had saved
// 'quizfirst'. ?sq=0 still shows the quiz-first hero for testing, and it is no
// longer saved, so one test visit cannot stick a browser on the old arm.
// To restart the test, restore the 50/50 pickArm from git (commit before
// "CRO round 01").
const HOME_TEST_VERSION = 'squeeze-100-2026-11-11';
// 2026-11-11 (CRO round 04): the squeeze asks for the email only. 83% of
// squeeze visitors left without giving one (914 of 1,099, PostHog 10-23 to
// 11-11), and the first-name box was a second field before the one thing we
// need. Nothing breaks without it: /api/capture-lead stores firstName '' and
// later fills it from the result gate, which still offers "First name
// (optional)"; every email greets "Hey there," / "Friend," when it is empty.
// `squeeze_fields` splits the email-only window in PostHog. To undo, restore
// the name input from the commit before "CRO round 04".
const SQUEEZE_FIELDS = 'email-only-2026-11-11';
function pickArm() {
  try {
    if (new URLSearchParams(window.location.search).get('sq') === '0') return 'quizfirst';
  } catch { /* no window.location: fall through */ }
  return 'squeeze';
}

export default function QuizFirstHome() {
  const navigate = useNavigate();
  const q1 = QUESTIONS[0];
  const [arm] = useState(pickArm);
  const [sqEmail, setSqEmail] = useState('');
  const [sqError, setSqError] = useState('');
  const [sqBusy, setSqBusy] = useState(false);

  useEffect(() => {
    track('quizfirst_landing_viewed', { page: 'home', version: 'quizfirst-home-2026-08-27', home_arm: arm });
    track('home_variant_viewed', { variant: arm, page: 'quizfirst-home', home_arm: arm, home_test: HOME_TEST_VERSION, squeeze_fields: SQUEEZE_FIELDS });
  }, [arm]);

  async function submitSqueeze(e) {
    e.preventDefault();
    const email = sqEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setSqError('Please enter a valid email.'); return; }
    setSqError('');
    setSqBusy(true);
    try { localStorage.setItem('bwbp_squeeze', JSON.stringify({ name: '', email })); } catch { /* private mode */ }
    try { localStorage.setItem('bwbp_lead_email', email); } catch { /* private mode */ }
    let tags = ['quiz-squeeze'];
    try {
      const utm = new URLSearchParams(window.location.search);
      tags = tags.concat(['utm_source', 'utm_medium', 'utm_campaign']
        .map((k) => (utm.get(k) ? `${k.replace('utm_', '')}-${utm.get(k)}` : null)).filter(Boolean));
    } catch { /* noop */ }
    // Saves the lead at once (bwbp:drip:<email>, state 'lead') so the email is
    // kept even if she quits mid-quiz. Sends nothing; the results email still
    // goes out from the quiz gate exactly as before.
    await fetch('/api/capture-lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firstName: '', email, source: 'quiz-squeeze', tags }),
    }).catch(() => null);
    track('squeeze_email_submitted', { page: 'home', home_arm: 'squeeze', squeeze_fields: SQUEEZE_FIELDS });
    navigate('/quiz?sq=1');
  }

  function answer(key) {
    track('quizfirst_start_clicked', { page: 'home', answer: key });
    // The pick rides across as ?p=; TriggerQuizPage records it as Q1 and opens
    // on Q2, so she never answers the same question twice.
    navigate(`/quiz?p=${encodeURIComponent(key)}`);
  }

  return (
    <main className="qfh">
      <style>{`
        /* 2026-09-07 (Joel: "everything above the fold, desktop and mobile").
           Was inline styles; moved to a scoped block because fitting a fold
           needs HEIGHT media queries, which inline styles cannot express.
           Measured before: 951px tall on 1440x800 and 1175px on 375x812, so
           the disclaimer and part of the answer list sat below the fold on
           both. Nothing was removed to make it fit -- every element, including
           the legal line, is still here, just on a tighter type and spacing
           scale that steps down as the viewport gets shorter.

           One knob drives it: --u, the spacing unit. The three height
           breakpoints shrink --u and the type together, so the block keeps its
           proportions instead of collapsing unevenly. */
        .qfh{
          --u:1rem; --h1:clamp(1.5rem,5.2vw,2.15rem); --q:clamp(1.05rem,4vw,1.25rem);
          --opt:0.92rem; --sub:0.92rem; --fine:0.72rem; --dot:26px;
          min-height:100vh; min-height:100svh;
          background:var(--cream,#FBF8F1); color:var(--ink,#121110);
          font-family:'Inter',system-ui,sans-serif;
          /* Centred rather than top-aligned: once the block fits the fold, a
             top-aligned hero leaves all its slack in one lump at the bottom. */
          display:flex; align-items:center;
        }
        .qfh-wrap{width:100%;max-width:680px;margin:0 auto;padding:calc(var(--u)*1.4) 1.25rem calc(var(--u)*1.2);}
        /* Tall screens have room to spare, so spend it on presence instead of
           leaving the block looking shrunken on a big monitor. */
        @media (min-height:900px){
          .qfh{--u:1.15rem;--h1:clamp(1.9rem,5.6vw,2.5rem);--q:clamp(1.15rem,4vw,1.4rem);
               --opt:0.98rem;--sub:1rem;--photo:56px;--dot:28px;}
        }
        .qfh-eyebrow{
          display:inline-block;font-size:var(--fine);font-weight:700;letter-spacing:0.14em;
          text-transform:uppercase;color:var(--clay,#B85A36);margin-bottom:calc(var(--u)*0.55);
        }
        .qfh h1{
          font-family:'Fraunces',Georgia,serif;font-weight:550;font-size:var(--h1);
          line-height:1.13;letter-spacing:-0.01em;margin:0 0 calc(var(--u)*0.5);
        }
        .qfh-sub{font-size:var(--sub);line-height:1.5;color:var(--ink-soft,#2B2824);margin:0 0 calc(var(--u)*0.85);}
        .qfh-card{
          background:#fff;border:1px solid var(--line,#D8CFBD);border-radius:14px;
          padding:calc(var(--u)*0.8) calc(var(--u)*0.75);margin-bottom:calc(var(--u)*0.85);
        }
        .qfh-kicker{
          font-size:var(--fine);font-weight:700;letter-spacing:0.08em;text-transform:uppercase;
          color:var(--sage-deep,#2E3A30);margin-bottom:calc(var(--u)*0.35);
        }
        .qfh-card h2{
          font-family:'Fraunces',Georgia,serif;font-weight:550;font-size:var(--q);
          line-height:1.3;margin:0 0 calc(var(--u)*0.6);
        }
        .qfh-options{display:flex;flex-direction:column;gap:calc(var(--u)*0.45);}
        .qfh-option{
          display:flex;align-items:center;gap:0.7rem;text-align:left;width:100%;
          background:#fff;border:1.5px solid var(--line,#D8CFBD);border-radius:11px;
          padding:calc(var(--u)*0.5) calc(var(--u)*0.6);
          font-family:inherit;font-size:var(--opt);line-height:1.35;
          color:var(--ink,#121110);cursor:pointer;
          transition:border-color .15s ease,background .15s ease;
        }
        .qfh-option:hover{border-color:var(--sage-deep,#2E3A30);background:var(--cream,#FBF8F1);}
        .qfh-option:focus-visible{outline:2px solid var(--sage-deep,#2E3A30);outline-offset:2px;}
        .qfh-letter{
          flex-shrink:0;width:var(--dot);height:var(--dot);border-radius:50%;
          border:1.5px solid var(--line,#D8CFBD);display:inline-flex;align-items:center;
          justify-content:center;font-size:0.72rem;font-weight:700;color:var(--sage-deep,#2E3A30);
        }
        .qfh-bio{display:flex;align-items:center;gap:0.75rem;margin-bottom:calc(var(--u)*0.7);}
        .qfh-bio img{
          width:var(--photo,48px);height:var(--photo,48px);border-radius:50%;object-fit:cover;
          border:2px solid var(--line,#D8CFBD);flex-shrink:0;
        }
        .qfh-bio picture{flex:0 0 auto; display:block; line-height:0;}
        .qfh-bio p{font-size:calc(var(--fine)*1.08);line-height:1.45;color:var(--ink-soft,#2B2824);margin:0;}
        .qfh-fine{
          font-size:var(--fine);line-height:1.45;color:var(--muted,#7A7061);margin:0;
          border-top:1px solid var(--line-soft,#E8E1D1);padding-top:calc(var(--u)*0.6);
        }
        .qfh-fine a{color:var(--muted,#7A7061);}

        /* Short viewports: laptops at 800 and under, and phones once the
           browser chrome is counted. Each step tightens the same knob. */
        @media (max-height:860px){
          .qfh{--u:0.82rem;--h1:clamp(1.35rem,4.6vw,1.85rem);--sub:0.86rem;--opt:0.88rem;--photo:42px;--dot:24px;}
        }
        @media (max-height:740px){
          .qfh{--u:0.62rem;--h1:clamp(1.2rem,4.2vw,1.6rem);--q:clamp(0.98rem,3.6vw,1.12rem);
               --sub:0.8rem;--opt:0.84rem;--fine:0.68rem;--photo:36px;--dot:22px;}
        }
        /* The axis is vertical so .qfh-body (photo + quiz) fills the full
           height at full width, and margin:auto keeps the quiz block centred
           in it. The top bar that once sat above it was removed in CRO round
           03 (2026-11-11). */
        .qfh{flex-direction:column; align-items:stretch;}
        .qfh-wrap{margin:auto;}

        /* Body row under the banner: photo column + quiz. The photo shows
           only when the screen is wide enough to hold both side by side. */
        .qfh-body{flex:1 1 auto; display:flex; align-items:stretch; width:100%; position:relative;}
        .qfh-photo{display:none;}
        @media (min-width:900px){
          .qfh-photo{display:block; flex:0 0 42%; max-width:620px; position:relative; overflow:hidden;
                     background:#E9ECF2;}
          .qfh-photo picture, .qfh-photo img{position:absolute; inset:0; width:100%; height:100%;}
          .qfh-photo img{object-fit:cover; object-position:50% 18%; display:block;}
          .qfh-body .qfh-wrap{padding-left:clamp(1.5rem,4vw,3.5rem); padding-right:clamp(1.5rem,4vw,3.5rem);}
          /* The big photo already shows his face; the bio avatar would repeat it. */
          .qfh-bio picture{display:none;}
        }

        /* Touch targets stay tappable no matter how short the screen is. */
        @media (pointer:coarse){ .qfh-option{min-height:44px;} }
        .qfh-input{width:100%;box-sizing:border-box;border:1.5px solid var(--line,#D8CFBD);border-radius:11px;
          padding:calc(var(--u)*0.6) calc(var(--u)*0.7);font:inherit;font-size:1rem;background:#fff;color:var(--ink,#121110);min-height:46px;}
        .qfh-input:focus{outline:2px solid var(--sage-deep,#2E3A30);outline-offset:1px;}
        .qfh-go{width:100%;border:0;border-radius:11px;padding:calc(var(--u)*0.75);font:inherit;font-weight:800;
          font-size:1rem;background:var(--clay,#B85A36);color:#fff;cursor:pointer;min-height:46px;}
        .qfh-go:disabled{opacity:.7;cursor:default;}
        /* 2026-11-23 (Joel, BP-only overhaul): the core promise sits right
           under the headline, with its disclaimer small underneath. */
        .qfh-promise{font-size:var(--sub);line-height:1.45;font-weight:700;color:var(--sage-deep,#2E3A30);margin:0 0 calc(var(--u)*0.2);}
        .qfh-promise-fine{font-size:var(--fine);line-height:1.4;color:var(--muted,#7A7061);margin:0 0 calc(var(--u)*0.8);}
        /* Two next steps, below the bio. Kept under the quiz so the fold
           still holds one action: the email box. */
        .qfh-next{margin:calc(var(--u)*0.9) 0 calc(var(--u)*0.9);}
        .qfh-next h3{font-family:'Fraunces',Georgia,serif;font-weight:550;font-size:var(--q);line-height:1.3;margin:0 0 calc(var(--u)*0.5);}
        .qfh-next-grid{display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--u)*0.6);}
        @media (max-width:560px){ .qfh-next-grid{grid-template-columns:1fr;} }
        .qfh-next-card{display:flex;flex-direction:column;gap:0.35rem;background:#fff;border:1.5px solid var(--line,#D8CFBD);
          border-radius:12px;padding:calc(var(--u)*0.7) calc(var(--u)*0.75);text-decoration:none;color:var(--ink,#121110);}
        .qfh-next-card:hover{border-color:var(--sage-deep,#2E3A30);}
        .qfh-next-card:focus-visible{outline:2px solid var(--sage-deep,#2E3A30);outline-offset:2px;}
        .qfh-next-card b{font-size:var(--opt);}
        .qfh-next-card span{font-size:var(--fine);line-height:1.4;color:var(--ink-soft,#2B2824);}
        .qfh-next-card em{font-style:normal;font-weight:800;font-size:var(--opt);color:var(--clay,#B85A36);margin-top:auto;}
      `}</style>

      {/* 2026-11-11 (CRO round 03): the top bar is gone. Since 2026-10-27 it
          sent every visitor to /masterclass, which still sells "Monday,
          November 9, 7 PM ET", a class that has passed. It was also a second
          action above the squeeze form (8 people clicked it on 11-10 to
          11-11, per cro-rounds/BACKLOG.md). The free class still reaches every
          quiz finisher as the last results step. To bring the bar back once
          a new date is set, restore it from git (the commit before "CRO round
          03"); it was a plain <a href="/masterclass">, not a <Link>, because
          /masterclass is a static page outside this SPA. */}
      <div className="qfh-body">
      {/* 2026-10-27 (Joel): his newer photo, large, down one side. Desktop
          only; on a phone it would push the quiz below the fold, so phones
          get the same photo as the small avatar in the bio line instead. */}
      <aside className="qfh-photo" aria-hidden="true">
        <picture>
          <source srcSet="/joel-2026-10.webp" type="image/webp" />
          <img src="/joel-2026-10.jpg" alt="" width="960" height="1200" />
        </picture>
      </aside>

      <section className="qfh-wrap">
        <div className="qfh-eyebrow">
          {arm === 'squeeze'
            ? <>Free &middot; 2 minutes &middot; Results sent to your inbox</>
            : <>Free &middot; 2 minutes &middot; No email to start</>}
        </div>

        <h1>More pills. Same high numbers. Find the cause.</h1>

        {/* 2026-11-23 (Joel): core promise, his exact words, with the
            disclaimer directly under it. */}
        <p className="qfh-promise">We help your doctor get you off blood pressure medications safely and permanently.</p>
        <p className="qfh-promise-fine">Results vary. Education only, not medical advice. Never stop or change a medicine without your doctor.</p>

        <p className="qfh-sub">
          Stop chasing your blood pressure one prescription at a time. This free quiz shows
          you what is really driving it up.{' '}
          {arm === 'squeeze' ? 'Tell us where to send your results, then start.' : 'Start with the first question, right here.'}
        </p>

        {arm === 'squeeze' ? (
          <form className="qfh-card" onSubmit={submitSqueeze} noValidate>
            <div className="qfh-kicker">Start the free quiz</div>
            <h2>Where should we send your results?</h2>
            <div className="qfh-options">
              <input className="qfh-input" type="email" name="email" inputMode="email" autoComplete="email" placeholder="Your best email" aria-label="Email address" maxLength={120} value={sqEmail} onChange={(e) => setSqEmail(e.target.value)} />
              {sqError && <p role="alert" style={{ margin: 0, color: '#A3262A', fontSize: '0.85rem' }}>{sqError}</p>}
              <button type="submit" className="qfh-go" disabled={sqBusy}>{sqBusy ? 'Starting…' : 'Start my free quiz →'}</button>
              <p style={{ margin: 0, fontSize: 'var(--fine)', color: 'var(--muted,#7A7061)', textAlign: 'center' }}>We never share your email. Unsubscribe anytime.</p>
            </div>
          </form>
        ) : (
        <div className="qfh-card">
          <div className="qfh-kicker">Question 1</div>
          <h2>{q1.title}</h2>
          <div className="qfh-options">
            {q1.options.map((opt, i) => (
              <button key={opt.key} type="button" className="qfh-option" onClick={() => answer(opt.key)}>
                <span aria-hidden="true" className="qfh-letter">{LETTERS[i]}</span>
                <span>{opt.text}</span>
              </button>
            ))}
          </div>
        </div>
        )}

        {/* ── Who is asking ─────────────────────────────────────── */}
        <div className="qfh-bio">
          <picture>
            <source srcSet="/joel-2026-10-avatar.webp" type="image/webp" />
            <img src="/joel-2026-10-avatar.jpg" alt="Joel Polley, RN" width="48" height="48" />
          </picture>
          <p>
            <strong style={{ color: 'var(--ink, #121110)' }}>Joel Polley, RN.</strong> Twenty years
            in the ICU and ER, where he watched the same preventable emergency come through the
            doors again and again.
          </p>
        </div>

        {/* 2026-11-23 (Joel): after the quiz, two clear next steps. The quiz
            flow above is untouched. The call link is the same Calendly page
            /allin already uses. /masterclass is a static page, so a plain
            <a>, not a <Link>. */}
        <div className="qfh-next" id="next-steps">
          <h3>Two ways to go further</h3>
          <div className="qfh-next-grid">
            <a
              className="qfh-next-card"
              href="https://calendly.com/braveworksrn/coaching-fit-call?utm_source=bpquiz&utm_medium=home&utm_content=next-steps"
              target="_blank"
              rel="noopener"
              onClick={() => track('home_next_step_clicked', { step: 'book_call', home_arm: arm })}
            >
              <b>Book a call with Joel</b>
              <span>Talk about your case. If it fits, he shows you how to work together.</span>
              <em>Book a call &rarr;</em>
            </a>
            <a
              className="qfh-next-card"
              href="/masterclass"
              onClick={() => track('home_next_step_clicked', { step: 'masterclass', home_arm: arm })}
            >
              <b>Join the free masterclass</b>
              <span>Learn the plan Joel uses, live, at no cost.</span>
              <em>Save my seat &rarr;</em>
            </a>
          </div>
        </div>

        <p className="qfh-fine">
          This is education and lifestyle support, not medical advice, diagnosis, or treatment.
          Never start, stop, or change a medication without your doctor.{' '}
          <Link to="/privacy">Privacy</Link>
          {' · '}
          <Link to="/terms">Terms</Link>
        </p>
      </section>
      </div>
    </main>
  );
}
