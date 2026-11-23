// /apply: the coaching application (the page /coaching sends people to).
//
// Reached at changemylifechallenge.com/apply (the SPA serves every path on that
// host except "/", which middleware.js rewrites to the static challenge page)
// and at bpquiz.com/apply.
//
// 2026-11-23 REBUILD (Joel): "i need my bpquiz.com/coaching application to match
// more like my calendly booking pre qual questions." The questions now mirror
// the Calendly "Coaching Fit Call" pre-qual, made BP only (BraveWorks is BP
// only, for men and women ready to invest in their health):
//   1. Main health problem          (one tap, with a "Something else" box)
//   2. What have you already tried  (check all that apply)
//   3. Hardest part on your own     (check up to 2)
//   4. Next 90 days, in one sentence (text)
//   5. Ready to invest financially  (one tap; "Not ready yet" does not submit)
// plus first name, last name, email, phone (phone is required, as in Calendly)
// and ONE safety question about working alongside the doctor.
//
// Dropped on purpose to match Calendly: the start-timeline question and the
// "who else decides" question. The API still understands both for cached
// clients, but this form no longer sends them.
//
// Two-screen wizard shape KEPT (2026-07-27: PostHog showed 61 starts and 12
// finishes on the 5-step version; every extra Continue tap leaks people):
//   screen 1 = contact + Q1 + Q4        screen 2 = Q2, Q3, Q5, safety question
//
// Wire contract with api/coaching-apply.js (do not break):
//   - posts source 'bethere-apply' on submit and 'bethere-partial' after screen 1
//   - Q1 posts as `bpNow`, Q4 posts as `winning` (the API needs >= 10 chars),
//     Q5 posts as `cashFlow` using the API's exact strings (CASH_YES, CASH_MAYBE),
//     the safety answer posts as `medsAlignment`
//   - NEW: `tried` (array) and `hardest` (array, max 2)
//   - "Not ready yet" never submits: the person gets the free YouTube pointer,
//     the same behavior as the older "not willing to invest" answer (2026-11-12)
//
// ⚠️ The INTERNAL identifiers are deliberately NOT renamed: source
// 'bethere-apply' / 'bethere-partial', tier 'be-there', the bethere_apply_*
// analytics events and the file name itself. api/coaching-apply.js branches on
// the source string, KV keys are built from it, and renaming the events would
// sever every historical funnel report. Rename the label, not the wire.
//
// The doctor-alignment question stays. It guards the promise "We help your
// doctor get you off blood pressure medications safely and permanently" and is
// a liability screen for an RN. It flags the application for Joel; it never
// screens anyone out (Joel, 2026-07-22: push everyone through to a call).
//
// HARD RULES honored: no pricing or dollar amounts in visible copy, no em or en
// dashes, no exclamation marks, plain warm RN voice at grade 5 to 6, education
// alongside the doctor, mobile-first at 375px.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { track } from '../utils/analytics';

const SERIF = "'Fraunces', 'Times New Roman', serif";

// ---- Question 1: main health problem (BP only) ----
const PROBLEM_OTHER = 'Something else';
const PROBLEM_OPTIONS = [
  'High blood pressure',
  'High blood pressure plus blood sugar or weight',
  'High blood pressure plus stress, poor sleep, or low energy',
  PROBLEM_OTHER,
];

// ---- Question 2: what they have tried (check all) ----
const TRIED_NOTHING = 'Nothing yet';
const TRIED_OPTIONS = [
  'Prescription medicine',
  'Changing what I eat',
  'Exercise',
  'Supplements or herbs',
  'Another program or coach',
  TRIED_NOTHING,
];

// ---- Question 3: hardest part (check up to 2) ----
const HARDEST_MAX = 2;
const HARDEST_OPTIONS = [
  'I do not know what to eat or do',
  'I start strong, then fall off',
  'Too much conflicting advice',
  'Medicine alone has not fixed it',
  'No support at home',
  'No time',
];

// ---- Question 5: ready to invest ----
// The labels are Calendly's wording. They post as the API's exact cashFlow
// strings (BETHERE_CASH_YES / BETHERE_CASH_MAYBE in api/coaching-apply.js).
const READY_NOW = 'Ready now. I just need the right plan';
const READY_FUNDING = 'Ready, but I need to work out the funding';
const NOT_READY = 'Not ready yet';
const READY_OPTIONS = [READY_NOW, READY_FUNDING, NOT_READY];
const CASH_YES = 'Yes, I have the cash flow to invest in my health right now';
const CASH_MAYBE = 'I may or may not, but I am resourceful and have access to what I need';
const CASH_FOR = { [READY_NOW]: CASH_YES, [READY_FUNDING]: CASH_MAYBE };
const FREE_YOUTUBE = 'https://www.youtube.com/@braveworksrn';

// ---- Safety question (kept) ----
// ⚠️ OFF_MEDS is EXACT-SYNCED with BETHERE_OFF_MEDS in api/coaching-apply.js,
// where it raises the "off-meds seeker" flag.
const OFF_MEDS = 'I was hoping to come off my medications without my doctor';
const ALIGN_OPTIONS = ['Yes, that is exactly what I want', OFF_MEDS, 'I am not sure'];

const STEP_TITLES = ['About you', 'Your plan'];
const TOTAL_STEPS = STEP_TITLES.length;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CLAY = 'var(--clay, #B85A36)';
const LINE = 'var(--line, #D8CFBD)';

// Shared look for one option row (radio and checkbox).
function optionStyle(selected, disabled) {
  return {
    display: 'flex', alignItems: 'center', gap: '0.7rem',
    padding: '13px 15px', borderRadius: 10,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
    background: '#FFFFFF',
    border: `1px solid ${selected ? CLAY : LINE}`,
    boxShadow: selected ? `0 0 0 1px ${CLAY}` : 'none',
  };
}

const hiddenInput = { position: 'absolute', opacity: 0, width: 1, height: 1 };

function optionText(selected) {
  return { color: 'var(--ink, #121110)', fontSize: '1rem', lineHeight: 1.45, fontWeight: selected ? 600 : 400 };
}

// Radio-style option list (big touch targets for phones).
function OptionList({ name, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={name} style={{ display: 'grid', gap: '0.5rem' }}>
      {options.map((o) => {
        const selected = value === o;
        return (
          <label key={o} className="bt-opt" style={optionStyle(selected, false)}>
            <input
              type="radio"
              name={name}
              value={o}
              checked={selected}
              onChange={() => onChange(o)}
              style={hiddenInput}
            />
            <span
              aria-hidden="true"
              style={{
                flexShrink: 0, width: 19, height: 19, borderRadius: '50%',
                border: `2px solid ${selected ? CLAY : LINE}`,
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: '#FFFFFF',
              }}
            >
              {selected && <span style={{ width: 9, height: 9, borderRadius: '50%', background: CLAY }} />}
            </span>
            <span style={optionText(selected)}>{o}</span>
          </label>
        );
      })}
    </div>
  );
}

// Checkbox-style option list. `max` caps how many can be checked (the rest are
// disabled once the cap is reached). `exclusive` is one option that clears all
// others when picked, and is cleared when any other is picked ("Nothing yet").
function CheckList({ name, options, values, onChange, max, exclusive }) {
  const atMax = max != null && values.length >= max;
  function toggle(o) {
    if (values.includes(o)) return onChange(values.filter((v) => v !== o));
    if (exclusive && o === exclusive) return onChange([o]);
    const base = exclusive ? values.filter((v) => v !== exclusive) : values;
    if (max != null && base.length >= max) return;
    onChange([...base, o]);
  }
  return (
    <div role="group" aria-label={name} style={{ display: 'grid', gap: '0.5rem' }}>
      {options.map((o) => {
        const selected = values.includes(o);
        const disabled = !selected && atMax && o !== exclusive;
        return (
          <label key={o} className="bt-opt" style={optionStyle(selected, disabled)}>
            <input
              type="checkbox"
              name={name}
              value={o}
              checked={selected}
              disabled={disabled}
              onChange={() => toggle(o)}
              style={hiddenInput}
            />
            <span
              aria-hidden="true"
              style={{
                flexShrink: 0, width: 19, height: 19, borderRadius: 5,
                border: `2px solid ${selected ? CLAY : LINE}`,
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                background: selected ? CLAY : '#FFFFFF',
                color: '#FFFFFF', fontSize: 13, fontWeight: 800, lineHeight: 1,
              }}
            >
              {selected ? '✓' : ''}
            </span>
            <span style={optionText(selected)}>{o}</span>
          </label>
        );
      })}
    </div>
  );
}

function Field({ label, helper, optional, error, children }) {
  return (
    <div style={{ marginBottom: '1.6rem' }}>
      <div style={{ marginBottom: '0.5rem' }}>
        <span className="text-sm font-bold" style={{ color: 'var(--ink, #121110)', lineHeight: 1.4 }}>
          {label}
          {optional && <span style={{ color: 'var(--muted, #7A7061)', fontWeight: 500 }}> (optional)</span>}
        </span>
      </div>
      {helper && <p style={{ color: 'var(--muted, #7A7061)', fontSize: '0.88rem', lineHeight: 1.55, margin: '0 0 0.55rem' }}>{helper}</p>}
      {children}
      {error && <p style={{ color: 'var(--clay-hover, #A44B28)', fontSize: '0.85rem', margin: '0.4rem 0 0', fontWeight: 600 }}>{error}</p>}
    </div>
  );
}

export default function BeThereApplyPage() {
  const [searchParams] = useSearchParams();
  const tier = useMemo(() => searchParams.get('tier') || 'be-there', [searchParams]);
  // 2026-08-12: warm-traffic source tag (?src=masterclass from /coaching or a
  // direct masterclass link). Recorded on the application for attribution.
  const src = useMemo(() => (searchParams.get('src') || '').slice(0, 40), [searchParams]);

  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [result, setResult] = useState(null); // { fitTier } after submit
  const topRef = useRef(null);

  const [form, setForm] = useState({
    // Screen 1: contact, main problem, the 90-day sentence
    firstName: '', lastName: '', email: '', phone: '',
    problem: '', problemOther: '', winning: '',
    // Screen 2: tried, hardest, ready to invest, doctor question
    tried: [], hardest: [], ready: '', medsAlignment: '',
  });

  useEffect(() => {
    track('bethere_apply_started');
    // The SPA shell ships BPQuiz's title, which is the wrong brand on
    // changemylifechallenge.com/apply. Set it per-route and restore on exit.
    const prev = document.title;
    document.title = 'Coaching Application | BraveWorks RN';
    return () => { document.title = prev; };
  }, []);

  const set = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => (prev[field] ? { ...prev, [field]: '' } : prev));
  };

  // What posts as `bpNow`: the choice, plus the typed words for "Something else".
  const problemText = () => (
    form.problem === PROBLEM_OTHER && form.problemOther.trim()
      ? `${PROBLEM_OTHER}: ${form.problemOther.trim().slice(0, 160)}`
      : form.problem
  );

  function validateStep(s) {
    const e = {};
    if (s === 1) {
      if (!form.firstName.trim()) e.firstName = 'Your first name helps Joel greet you.';
      if (!form.lastName.trim()) e.lastName = 'Last name too, please.';
      if (!EMAIL_RE.test(form.email.trim())) e.email = 'Enter a valid email so Joel can write back.';
      if (form.phone.replace(/\D/g, '').length < 10) e.phone = 'A real phone number, in case your application moves forward.';
      if (!form.problem) e.problem = 'Pick the closest one.';
      if (form.winning.trim().length < 10) e.winning = 'One sentence is plenty. Joel reads this first.';
    }
    if (s === 2) {
      if (form.tried.length === 0) e.tried = 'Pick at least one. Pick "Nothing yet" if that is true.';
      if (form.hardest.length === 0) e.hardest = 'Pick the one or two that fit best.';
      if (!form.ready) e.ready = 'Pick the honest one. It only decides the next step.';
      if (!form.medsAlignment) e.medsAlignment = 'Pick one.';
    }
    return e;
  }

  function goBack() {
    if (step > 1) {
      setStep(step - 1);
      if (topRef.current) topRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function goNext() {
    const e = validateStep(step);
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    // 2026-08-12: partial capture. By the end of the first screen we hold name,
    // email and phone; an abandon on the last screen used to lose all of it.
    // Fire-and-forget so Joel can follow up abandons (KV only, no emails
    // server-side).
    if (step === 1) {
      try {
        fetch('/api/coaching-apply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: 'bethere-partial',
            src,
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            email: form.email.trim(),
            phone: form.phone.trim(),
            bpNow: problemText(),
          }),
        }).catch(() => {});
      } catch { /* never block the wizard */ }
    }
    const next = step + 1;
    setStep(next);
    track('bethere_apply_step', { step: next });
    if (topRef.current) topRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Local mirror of the server scoring; fallback only if the response has no
  // fitTier. Kept in sync with scoreBeThere in api/coaching-apply.js:
  // HOT = "Ready now" AND not an off-meds seeker. Everyone else is WARM.
  function localFit() {
    if (form.ready === READY_NOW && form.medsAlignment !== OFF_MEDS) return 'HOT';
    return 'WARM';
  }

  async function handleSubmit() {
    const e = validateStep(TOTAL_STEPS);
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await fetch('/api/coaching-apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'bethere-apply',
          tier,
          src,
          name: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          bpNow: problemText(),
          tried: form.tried,
          hardest: form.hardest.slice(0, HARDEST_MAX),
          // Posts as `winning` on purpose: the API hard-requires this field.
          winning: form.winning.trim(),
          medsAlignment: form.medsAlignment,
          cashFlow: CASH_FOR[form.ready],
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || out.ok === false) {
        setSubmitError(out.error || 'Something went wrong sending your application. Your answers are still here. Try again, or email concierge@bpquiz.com directly.');
        setSubmitting(false);
        return;
      }
      const fitTier = out.fitTier || localFit();
      track('bethere_apply_submitted', { fit: fitTier });
      setResult({ fitTier });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setSubmitError('Network error. Your answers are still here. Try again, or email concierge@bpquiz.com directly.');
      setSubmitting(false);
    }
  }

  // ---- Thank-you screens ----
  if (result) {
    const cold = result.fitTier === 'COLD';
    return (
      <main className="min-h-screen" style={{ background: 'var(--cream, #FBF8F1)', color: 'var(--ink, #121110)' }}>
        <section style={{ maxWidth: 620, margin: '0 auto', padding: '3.5rem 1.25rem 4rem', textAlign: 'center' }}>
          <div className="text-xs font-bold uppercase" style={{ color: CLAY, letterSpacing: '0.14em', marginBottom: '1rem' }}>
            {cold ? 'THANK YOU' : 'APPLICATION RECEIVED'}
          </div>
          {cold ? (
            <>
              <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 'clamp(1.7rem, 5vw, 2.4rem)', lineHeight: 1.2, margin: '0 0 1rem' }}>
                Thank you for being honest.
              </h1>
              <p style={{ color: 'var(--ink-soft, #2B2824)', fontSize: '1.02rem', lineHeight: 1.7, maxWidth: '50ch', margin: '0 auto 2rem' }}>
                Coaching is not the right next step for you today, and that is
                completely okay. The best place to start is the free community and the free quiz.
                Joel is active in both, and everything you learn there still moves your
                numbers.
              </p>
              <div style={{ display: 'grid', gap: '0.75rem', maxWidth: 380, margin: '0 auto' }}>
                <a
                  href="https://www.skool.com/braveworksrn/about"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: 'block', background: CLAY, color: '#FFFFFF', fontWeight: 700, textDecoration: 'none', padding: '0.95rem 1.3rem', borderRadius: 10 }}
                >
                  Join the free community
                </a>
                <a
                  href="https://bpquiz.com"
                  style={{ display: 'block', background: '#FFFFFF', color: 'var(--sage-deep, #2E3A30)', fontWeight: 700, textDecoration: 'none', padding: '0.95rem 1.3rem', borderRadius: 10, border: `1px solid ${LINE}` }}
                >
                  Take the free quiz
                </a>
              </div>
            </>
          ) : (
            <>
              <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 'clamp(1.7rem, 5vw, 2.4rem)', lineHeight: 1.2, margin: '0 0 1rem' }}>
                Your application is in.
              </h1>
              {/* 2026-07-22 (Joel): the booking link is gone. Five of the first
                  six applicants were sent at a calendar and never booked, so the
                  next step is an email from Joel, not a page they have to act on. */}
              <p style={{ color: 'var(--ink-soft, #2B2824)', fontSize: '1.02rem', lineHeight: 1.7, maxWidth: '50ch', margin: '0 auto 1.5rem' }}>
                <strong>Check your email in the next few minutes.</strong> Your first note from Joel
                is already on its way with your next step.
              </p>
              <p style={{ color: 'var(--ink-soft, #2B2824)', fontSize: '1.02rem', lineHeight: 1.7, maxWidth: '50ch', margin: '0 auto 1.5rem' }}>
                When it lands, <strong>just reply to it.</strong> That reply is how we find a time to
                talk. One small thing you can do tonight: write down the three symptoms that bother
                you most, and when each one is at its worst. Bring that to the call.
              </p>
              <p style={{ color: 'var(--muted, #7A7061)', fontSize: '0.9rem', lineHeight: 1.6, maxWidth: '46ch', margin: '0 auto' }}>
                Add joel@bpquiz.com to your contacts so it does not slip into spam. That is the only
                thing you need to do right now.
              </p>
            </>
          )}
          <p style={{ color: 'var(--muted, #7A7061)', fontSize: '0.8rem', lineHeight: 1.6, maxWidth: '58ch', margin: '3rem auto 0' }}>
            This is education and lifestyle support, not medical advice, diagnosis, or treatment. See our{' '}
            <Link to="/terms" style={{ color: 'var(--muted, #7A7061)' }}>Terms</Link> and{' '}
            <Link to="/privacy" style={{ color: 'var(--muted, #7A7061)' }}>Privacy Policy</Link>.
          </p>
        </section>
      </main>
    );
  }

  // ---- The wizard ----
  return (
    <main className="min-h-screen" style={{ background: 'var(--cream, #FBF8F1)', color: 'var(--ink, #121110)' }}>
      <style>{`
        .bt-input {
          width: 100%; padding: 14px 16px; font-size: 1rem; line-height: 1.5;
          border: 1px solid var(--line, #D8CFBD); border-radius: 10px;
          background: #FFFFFF; color: var(--ink, #121110);
          font-family: inherit; box-sizing: border-box; outline: none;
        }
        .bt-input::placeholder { color: var(--muted, #7A7061); opacity: 1; }
        .bt-input:focus { border-color: var(--clay, #B85A36); box-shadow: 0 0 0 3px rgba(184, 90, 54, 0.15); }
        .bt-opt:focus-within { box-shadow: 0 0 0 3px rgba(184, 90, 54, 0.25); }
        .bt-next {
          display: inline-flex; align-items: center; justify-content: center;
          width: 100%; background: var(--clay, #B85A36); color: #FFFFFF;
          border: none; border-radius: 10px; cursor: pointer;
          font-weight: 700; font-size: 1.05rem; padding: 1rem 1.4rem; font-family: inherit;
          transition: background 0.25s ease;
        }
        .bt-next:hover:not(:disabled) { background: var(--clay-hover, #A44B28); }
        .bt-next:disabled { opacity: 0.65; cursor: wait; }
        .bt-back {
          background: none; border: none; cursor: pointer; font-family: inherit;
          color: var(--muted, #7A7061); font-size: 0.9rem; font-weight: 600;
          padding: 0.5rem 0; text-decoration: underline; text-underline-offset: 3px;
        }
      `}</style>

      <section ref={topRef} style={{ maxWidth: 620, margin: '0 auto', padding: '2.5rem 1.25rem 4rem' }}>
        {/* Progress indicator */}
        <div aria-label={`Step ${step} of ${TOTAL_STEPS}`} style={{ marginBottom: '1.75rem' }}>
          <div className="text-xs font-bold uppercase" style={{ color: CLAY, letterSpacing: '0.14em', marginBottom: '0.6rem' }}>
            STEP {step} OF {TOTAL_STEPS}
          </div>
          <div style={{ display: 'flex', gap: 5 }}>
            {STEP_TITLES.map((t, i) => (
              <div
                key={t}
                aria-hidden="true"
                style={{
                  flex: 1, height: 4, borderRadius: 999,
                  background: i < step ? 'var(--sage, #4A5D4E)' : 'var(--line-soft, #E8E1D1)',
                }}
              />
            ))}
          </div>
        </div>

        <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 'clamp(1.5rem, 5vw, 2.1rem)', lineHeight: 1.2, margin: '0 0 1.5rem' }}>
          {STEP_TITLES[step - 1]}
        </h1>

        {/* SCREEN 1: contact, main problem, the 90-day sentence */}
        {step === 1 && (
          <>
            <Field label="First name" error={errors.firstName}>
              <input className="bt-input" type="text" autoComplete="given-name" value={form.firstName} onChange={(e) => set('firstName', e.target.value)} placeholder="First name" />
            </Field>
            <Field label="Last name" error={errors.lastName}>
              <input className="bt-input" type="text" autoComplete="family-name" value={form.lastName} onChange={(e) => set('lastName', e.target.value)} placeholder="Last name" />
            </Field>
            <Field label="Email" error={errors.email}>
              <input className="bt-input" type="email" autoComplete="email" inputMode="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="you@email.com" />
            </Field>
            <Field label="Phone" helper="For a text if your application moves forward." error={errors.phone}>
              <input className="bt-input" type="tel" autoComplete="tel" inputMode="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="555 555 5555" />
            </Field>
            <Field label="What's the main health problem you want help with?" error={errors.problem}>
              <OptionList name="Main health problem" options={PROBLEM_OPTIONS} value={form.problem} onChange={(v) => set('problem', v)} />
              {form.problem === PROBLEM_OTHER && (
                <input
                  className="bt-input"
                  type="text"
                  maxLength={160}
                  aria-label="Tell Joel what else"
                  style={{ marginTop: '0.6rem' }}
                  value={form.problemOther}
                  onChange={(e) => set('problemOther', e.target.value)}
                  placeholder="Tell Joel in a few words"
                />
              )}
            </Field>
            <Field
              label="In one sentence: what do you most want to change about your health in the next 90 days, and why does it matter to you?"
              helper="Example: Get my blood pressure down so I can keep up with my grandkids."
              error={errors.winning}
            >
              <textarea className="bt-input" rows={3} style={{ resize: 'vertical', minHeight: 90 }} value={form.winning} onChange={(e) => set('winning', e.target.value)} placeholder="Your answer" />
            </Field>
          </>
        )}

        {/* SCREEN 2: tried, hardest, ready to invest, doctor question */}
        {step === 2 && (
          <>
            <Field label="What have you already tried for it?" helper="Check all that apply." error={errors.tried}>
              <CheckList name="Already tried" options={TRIED_OPTIONS} values={form.tried} onChange={(v) => set('tried', v)} exclusive={TRIED_NOTHING} />
            </Field>
            <Field label="What's been the hardest part of fixing it on your own?" helper="Check up to 2." error={errors.hardest}>
              <CheckList name="Hardest part" options={HARDEST_OPTIONS} values={form.hardest} onChange={(v) => set('hardest', v)} max={HARDEST_MAX} />
            </Field>
            <Field label="If we're a good fit, how ready are you to invest financially in your health right now?" error={errors.ready}>
              <OptionList name="Ready to invest" options={READY_OPTIONS} value={form.ready} onChange={(v) => set('ready', v)} />
            </Field>
            {form.ready === NOT_READY && (
              <div role="status" style={{ padding: '16px 18px', background: '#F4EFE4', border: `1px solid ${LINE}`, borderRadius: 10, color: 'var(--ink-soft, #2B2824)', lineHeight: 1.65, margin: '-0.6rem 0 1.5rem' }}>
                <p style={{ margin: '0 0 0.6rem', fontWeight: 700 }}>Thank you for being honest.</p>
                <p style={{ margin: '0 0 0.6rem' }}>
                  Our coaching call is for people who are ready to invest in their health right now,
                  so please do not apply yet. That is okay.
                </p>
                <p style={{ margin: 0 }}>
                  You can start today for free. Joel teaches every week on YouTube. When you are
                  ready to invest in getting help, come back and apply.
                </p>
              </div>
            )}
            <p style={{ color: 'var(--ink-soft, #2B2824)', fontSize: '1rem', lineHeight: 1.7, margin: '0 0 1.5rem', padding: '1rem 1.1rem', background: '#FFFFFF', border: '1px solid var(--sage-soft, #C5CDBF)', borderRadius: 12 }}>
              Joel coaches alongside your doctor, never instead of them. Nobody here will
              ever tell you to change a medication. Only your doctor does that.
            </p>
            <Field label="Does that sit right with you?" error={errors.medsAlignment}>
              <OptionList name="Alongside your doctor" options={ALIGN_OPTIONS} value={form.medsAlignment} onChange={(v) => set('medsAlignment', v)} />
            </Field>
          </>
        )}

        {/* Errors on submit */}
        {submitError && (
          <div role="alert" style={{ padding: '13px 16px', background: '#FBEAE2', border: `1px solid ${CLAY}`, borderRadius: 10, color: 'var(--clay-hover, #A44B28)', lineHeight: 1.55, fontWeight: 600, fontSize: '0.9rem', marginBottom: '1rem' }}>
            {submitError}
          </div>
        )}

        {/* Nav buttons */}
        <div style={{ marginTop: '0.5rem' }}>
          {step < TOTAL_STEPS ? (
            <button type="button" className="bt-next" onClick={goNext}>Continue</button>
          ) : form.ready === NOT_READY ? (
            <a
              className="bt-next"
              href={FREE_YOUTUBE}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track('bethere_apply_not_willing', {})}
              style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}
            >
              Watch the free videos on YouTube
            </a>
          ) : (
            <button type="button" className="bt-next" onClick={handleSubmit} disabled={submitting}>
              {submitting ? 'Sending your application...' : 'Send my application to Joel'}
            </button>
          )}
          {step > 1 && (
            <div style={{ textAlign: 'center', marginTop: '0.75rem' }}>
              <button type="button" className="bt-back" onClick={goBack}>Go back a step</button>
            </div>
          )}
        </div>

        <p style={{ color: 'var(--muted, #7A7061)', fontSize: '0.8rem', lineHeight: 1.6, maxWidth: '58ch', margin: '2.5rem auto 0', textAlign: 'center' }}>
          Nothing is bought here. Joel reviews first, then you talk. This is education and
          lifestyle support, not medical advice, diagnosis, or treatment. See our{' '}
          <Link to="/terms" style={{ color: 'var(--muted, #7A7061)' }}>Terms</Link> and{' '}
          <Link to="/privacy" style={{ color: 'var(--muted, #7A7061)' }}>Privacy Policy</Link>.
        </p>
      </section>
    </main>
  );
}
