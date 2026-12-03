// ChallengeOfferCard: the Change My Life Challenge offer under every bpquiz
// thank-you / confirmation page (Joel 2026-12-03: "on bpquiz.com i want the thank
// you page to offer the changemylife challenge.com site"; scope = all of them).
// Mounted from App.jsx after each thank-you page. Facts only from the challenge
// page: Sun Dec 13 to Thu Dec 17, 7:00 PM Eastern, live on Zoom with Joel.
// Hides itself after the last night ends. For the next round, update ROUND.
import { track } from '../utils/analytics.js';

const ROUND = {
  dates: 'Sunday, December 13 to Thursday, December 17',
  time: '7:00 PM Eastern (6:00 PM Central)',
  endsAt: Date.parse('2026-12-18T02:00:00Z'), // Thu Dec 17, 9:00 PM Eastern
};
const URL = 'https://changemylifechallenge.com/?utm_source=bpquiz&utm_medium=thank-you&utm_campaign=cmlc-dec-2026';

export default function ChallengeOfferCard({ where }) {
  if (Date.now() > ROUND.endsAt) return null;
  return (
    <aside
      aria-label="The 5-Day Change My Life Challenge"
      style={{
        maxWidth: 680, margin: '32px auto 48px', padding: '28px 26px', boxSizing: 'border-box',
        width: 'calc(100% - 32px)', background: '#0b1d35', color: '#fbfcfd', borderRadius: 18,
        border: '1px solid #c4a66d8c', boxShadow: '0 24px 40px -24px #0b1d3580', fontFamily: 'Arial, Helvetica, sans-serif',
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.6, textTransform: 'uppercase', color: '#e6c88b' }}>
        Your next step
      </div>
      <h2 style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontWeight: 400, fontSize: 'clamp(26px, 4vw, 34px)', lineHeight: 1.15, margin: '10px 0 12px', color: '#fbfcfd' }}>
        The 5-Day Change My Life Challenge
      </h2>
      <p style={{ margin: '0 auto 6px', maxWidth: 520, fontSize: 16, lineHeight: 1.6, color: '#dce5eb' }}>
        Five live nights on Zoom with Joel Polley, RN.
      </p>
      <p style={{ margin: '0 auto 20px', maxWidth: 520, fontSize: 15, lineHeight: 1.6, color: '#dce5eb' }}>
        {ROUND.dates}, at {ROUND.time}.
      </p>
      <a
        href={URL}
        onClick={() => track('thankyou_challenge_offer_clicked', { where })}
        style={{
          display: 'inline-block', background: '#c4a66d', color: '#0b1d35', fontWeight: 700, fontSize: 16,
          padding: '14px 26px', borderRadius: 999, textDecoration: 'none',
        }}
      >
        See the challenge <span aria-hidden="true">&rarr;</span>
      </a>
    </aside>
  );
}
