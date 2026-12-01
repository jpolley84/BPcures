// ChallengeConfirmedPage (route: /challenge-confirmed)
//
// The return_url of the Three Pressures Challenge embedded checkout
// (api/create-embedded-checkout.js sets
//  /challenge-confirmed?session_id={CHECKOUT_SESSION_ID}&tier=challenge-ga|challenge-vip).
//
// 2026-07-26: this page was MISSING when the challenge shipped, which meant a
// buyer completed payment and landed on the SPA's catch-all with no
// confirmation, no Zoom details, and no evidence anything had happened. That is
// the worst moment in any funnel to show someone nothing.
//
// It POSTs { intent:'register', sessionId } to /api/challenge-signup on mount.
// That endpoint is the single source of truth: it retrieves the Checkout
// Session server-side and requires status complete + payment_status paid +
// metadata.offer === 'challenge' before it will email the Zoom link, and it
// takes the buyer's address from the SESSION, never from anything this page
// sends. So this page cannot be used to mail a stranger the join details.
//
// Registration is ALSO triggered independently by api/triangle-webhook.js on
// checkout.session.completed. Both paths are idempotent per session id, so a
// buyer who closes the tab before this page loads still gets their seat. This
// page is the fast path and the receipt, not the only path.
//
// ZERO em dashes in visible copy.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { track, trackPixels } from '../utils/analytics.js';

import MasterclassNextButton from '../components/MasterclassNextButton.jsx';
import BookCallButton from '../components/BookCallButton.jsx';
const CLAY = 'var(--clay, #B85A36)';
const INK = 'var(--ink, #1E2B2A)';
const CREAM = 'var(--cream, #FAF6EF)';

const SUPPORT_EMAIL = 'braveworksrn@gmail.com';

// Kept in sync with the CHALLENGE config block in src/pages/ChallengePage.jsx.
const NIGHTS = [
  // 2026-09-22 cohort. Mirrors CHALLENGE.nights in api/challenge-signup.js.
  ['Day 1', 'Tuesday, September 22', 'Lower Your Numbers Naturally'],
  ['Day 2', 'Wednesday, September 23', 'Your Body Is Talking'],
  ['Day 3', 'Thursday, September 24', 'Restore Your Body From the Inside Out'],
];

function readParams() {
  try {
    const p = new URLSearchParams(window.location.search);
    const sid = p.get('session_id') || '';
    const tier = p.get('tier') || '';
    return {
      sessionId: /^cs_[A-Za-z0-9_]+$/.test(sid) ? sid : '',
      tier: tier === 'challenge-vip' || tier === 'challenge-ga' ? tier : '',
    };
  } catch {
    return { sessionId: '', tier: '' };
  }
}

export default function ChallengeConfirmedPage() {
  const [{ sessionId, tier }] = useState(readParams);
  // 'working' | 'confirmed' | 'already' | 'nosession' | 'failed'
  const [state, setState] = useState(sessionId ? 'working' : 'nosession');
  const [email, setEmail] = useState('');
  // 2026-09-24: a GA buyer emailed asking why she was shown a total of $197
  // after paying $97. This page confirmed a seat without ever stating what was
  // charged. amountCents comes from the Stripe session by way of
  // /api/challenge-signup, so the line below is the charge, not a guess.
  const [amountCents, setAmountCents] = useState(null);
  const [paidTier, setPaidTier] = useState('');
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current) return;
    fired.current = true;

    track('chal_confirmed_view', {
      page: 'challenge-confirmed',
      tier: tier || 'unknown',
      has_session: Boolean(sessionId),
    });

    if (!sessionId) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/challenge-signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ intent: 'register', sessionId }),
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && data.ok) {
          if (data.email) setEmail(String(data.email));
          if (Number.isFinite(data.amountCents)) setAmountCents(data.amountCents);
          if (data.tier) setPaidTier(String(data.tier));
          setState(data.already ? 'already' : 'confirmed');
          track('chal_registered', { tier: tier || data.tier || 'unknown', already: Boolean(data.already) });
          // Ad-pixel conversion (2026-08-24): first-time paid registration only
          // ('already' repeats would double-count). eventId = Stripe session id,
          // same dedupe key pattern as SuccessPage. No clean value here — the
          // tier price lives server-side — so value is omitted.
          if (!data.already) trackPixels('purchase', { contentName: 'challenge', eventId: sessionId });
        } else {
          setState('failed');
          track('chal_register_failed', { tier: tier || 'unknown', status: res.status });
        }
      } catch {
        if (!cancelled) {
          setState('failed');
          track('chal_register_failed', { tier: tier || 'unknown', status: 0 });
        }
      }
    })();
    return () => { cancelled = true; };
  }, [sessionId, tier]);


  // The seat charge, as Stripe recorded it. paidTier comes from the session
  // metadata; the tier in the URL is what the upsell page forwarded.
  const effectiveTier = paidTier || tier;
  const seatLabel = effectiveTier === 'challenge-vip' ? 'VIP' : 'General Admission';
  const seatAmount =
    Number.isFinite(amountCents) && amountCents > 0
      ? `$${(amountCents / 100).toFixed(2).replace(/\.00$/, '')}`
      : effectiveTier === 'challenge-vip'
        ? '$197'
        : '$97';
  // She bought GA, then took the +$100 one-click upgrade on /challenge-vip.
  // Two separate charges, so the receipt names both instead of quoting one.
  const upgraded = tier === 'challenge-vip' && effectiveTier !== 'challenge-vip';

  return (
    <div style={{ background: CREAM, minHeight: '100vh', color: INK, fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div style={{ maxWidth: 640, margin: '0 auto', padding: '1.5rem 1.1rem 3rem' }}>

        <div style={{ fontSize: '0.68rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: CLAY, fontWeight: 800, marginBottom: '0.9rem' }}>
          Change My Life Challenge
        </div>

        {state === 'working' && (
          <>
            <h1 style={{ fontSize: '1.55rem', margin: '0 0 0.5rem', lineHeight: 1.15 }}>Saving your seat.</h1>
            <p style={{ color: '#4A5A58' }}>One moment. Do not close this page.</p>
          </>
        )}

        {(state === 'confirmed' || state === 'already') && (
          <>
            <h1 style={{ fontSize: '1.55rem', margin: '0 0 0.5rem', lineHeight: 1.15 }}>
              You are in.
            </h1>
            <p style={{ fontSize: '1.02rem', color: '#3A4A48' }}>
              {state === 'already'
                ? 'You were already registered, so nothing was charged twice and nothing was sent twice.'
                : 'Your seat for The Change My Life Challenge is confirmed.'}
              {' '}
              {email
                ? <>Your confirmation is on its way to <strong>{email}</strong>.</>
                : 'Your confirmation is on its way to the address you paid with.'}
            </p>
            {/* 2026-11-08 (Joel): every thank-you page gets the one-click "join the next masterclass" button. */}
            <MasterclassNextButton page="challenge-confirmed" email={email || undefined} />
            <BookCallButton page="challenge-confirmed" />

            <div style={{ background: '#EEF4F0', border: '1px solid #C8DCD0', borderRadius: 12, padding: '0.9rem 1.1rem', margin: '1.2rem 0' }}>
              <p style={{ margin: '0 0 0.35rem', fontWeight: 700 }}>Your receipt</p>
              <p style={{ margin: 0, fontSize: '0.95rem', color: '#3A4A48' }}>
                {upgraded
                  ? <>You paid <strong>{seatAmount}</strong> for your seat and <strong>$100</strong> for the VIP upgrade, so
                      your total is <strong>$197</strong>. Two charges, both one time.</>
                  : <>You paid <strong>{seatAmount}</strong> for <strong>{seatLabel}</strong>. One payment.</>}
                {' '}Nothing renews, and nothing else is owed.
              </p>
              {email && (
                <p style={{ margin: '0.5rem 0 0', fontSize: '0.95rem', color: '#3A4A48' }}>
                  Your seat is registered to <strong>{email}</strong>. Every email about these three days, including your
                  Zoom link, goes to that address. If that is the wrong inbox, write to {SUPPORT_EMAIL} and I will move it.
                </p>
              )}
            </div>

            <div style={{ background: '#FFFFFF', border: '1px solid #E4DACE', borderRadius: 12, padding: '1rem 1.1rem', margin: '1.2rem 0' }}>
              <p style={{ margin: '0 0 0.6rem', fontWeight: 700 }}>Your three days</p>
              {NIGHTS.map(([n, date, title]) => (
                <div key={n} style={{ display: 'flex', gap: '0.6rem', padding: '0.32rem 0', fontSize: '0.93rem', borderBottom: '1px solid #F2EAE0' }}>
                  <span style={{ color: CLAY, fontWeight: 700, minWidth: 56 }}>{n}</span>
                  <span style={{ flex: 1 }}>{date}</span>
                  <span style={{ color: '#6A7A78' }}>{title}</span>
                </div>
              ))}
              {tier === 'challenge-vip' && (
                <div style={{ display: 'flex', gap: '0.6rem', padding: '0.32rem 0', fontSize: '0.93rem', borderBottom: '1px solid #F2EAE0' }}>
                  <span style={{ color: CLAY, fontWeight: 700, minWidth: 56 }}>VIP</span>
                  <span style={{ flex: 1 }}>Sept 22, 23 &amp; 24</span>
                  <span style={{ color: '#6A7A78' }}>Q&amp;A hour, 6:00pm ET, before each session</span>
                </div>
              )}
              {tier === 'challenge-vip' && (
                <div style={{ display: 'flex', gap: '0.6rem', padding: '0.32rem 0', fontSize: '0.93rem', borderBottom: '1px solid #F2EAE0' }}>
                  <span style={{ color: CLAY, fontWeight: 700, minWidth: 56 }}>Bonus</span>
                  <span style={{ flex: 1 }}>Sunday, September 27</span>
                  <span style={{ color: '#6A7A78' }}>VIP Bonus Day, 7:00pm ET</span>
                </div>
              )}
              <p style={{ margin: '0.7rem 0 0', fontSize: '0.93rem', color: '#4A5A58' }}>
                Every day starts at 7:00pm ET, which is 6:00pm CT, and runs about an hour.
                {tier === 'challenge-vip'
                  ? ' Your VIP Q&A hour is 6:00pm ET (5:00pm CT) before each session, and your Bonus Day is Sunday, September 27 at 7:00pm ET (6:00pm CT). The VIP Zoom link comes in a separate email, so expect two emails from us.'
                  : ''}
              </p>
            </div>

            <div style={{ background: '#F4E6DE', borderRadius: 12, padding: '0.9rem 1.1rem', margin: '1.2rem 0' }}>
              <p style={{ margin: '0 0 0.35rem', fontWeight: 700 }}>What happens next</p>
              <p style={{ margin: 0, fontSize: '0.95rem', color: '#3A4A48' }}>
                Watch your inbox for the join details. Save that email. It is the same room all three days,
                so you only need the one link. If it has not arrived within about an hour, check your spam
                folder first, then write to {SUPPORT_EMAIL} and I will send it by hand.
              </p>
            </div>

            <p style={{ fontSize: '0.95rem', color: '#4A5A58' }}>
              Your Day 1 action guide arrives by email before the first session. Your only job now is to
              put 7:00pm ET (6:00pm CT) on September 22, 23 and 24 in your calendar.
            </p>
          </>
        )}

        {state === 'nosession' && (
          <>
            <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.5rem', lineHeight: 1.15 }}>Nothing to confirm here.</h1>
            <p style={{ color: '#3A4A48' }}>
              This page confirms a challenge seat right after checkout, and it did not receive a
              checkout to confirm. If you just paid and landed here, nothing is lost: write to{' '}
              {SUPPORT_EMAIL} and I will sort it out personally.
            </p>
            <Link to="/challenge" style={{ color: CLAY, fontWeight: 700 }}>See the challenge</Link>
          </>
        )}

        {state === 'failed' && (
          <>
            <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.5rem', lineHeight: 1.15 }}>
              Your payment went through. The confirmation did not.
            </h1>
            <p style={{ color: '#3A4A48' }}>
              Your seat is safe. Payment and registration are two separate steps on my side, and the
              second one did not answer just now. It usually completes on its own within a few minutes,
              and your confirmation will arrive without you doing anything.
            </p>
            <p style={{ color: '#3A4A48' }}>
              If nothing has arrived in an hour, write to <strong>{SUPPORT_EMAIL}</strong> and mention
              the challenge. I will find your payment and send the join details by hand.
            </p>
          </>
        )}

        {/* Same medication language as every other page that touches blood pressure. */}
        <div style={{ marginTop: '2.2rem', paddingTop: '0.9rem', borderTop: '1px solid #E4DACE', fontSize: '0.76rem', color: '#8A8A8A', lineHeight: 1.5 }}>
          <p style={{ margin: '0 0 0.4rem' }}>
            Educational and lifestyle content only. Not medical advice, diagnosis, or treatment.
            Joel Polley is a Registered Nurse, not a prescribing physician. Never
            start, stop, or adjust medication without your doctor.
          </p>
          <p style={{ margin: 0 }}>
            <Link to="/terms" style={{ color: '#8A8A8A' }}>Terms</Link>{' · '}
            <Link to="/privacy" style={{ color: '#8A8A8A' }}>Privacy Policy</Link>{' · '}
            <Link to="/disclaimer" style={{ color: '#8A8A8A' }}>Disclaimer</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
