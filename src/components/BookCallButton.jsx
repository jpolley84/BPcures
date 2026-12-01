// BookCallButton: the "book a call with Joel" step on every thank-you page.
// Joel, 2026-12-01: "all thank you pages point to masterclass and book a call."
// Pairs with MasterclassNextButton (the masterclass step). Opens in a new tab.
import { track } from '../utils/analytics';

export const BOOK_CALL_URL = 'https://calendly.com/braveworksrn/coaching-fit-call';

export default function BookCallButton({ page, style }) {
  return (
    <div style={{ margin: '18px auto', maxWidth: 640, ...style }}>
      <a
        href={BOOK_CALL_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => track('thankyou_book_call_clicked', { page: page || 'thank-you' })}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
          boxSizing: 'border-box', minHeight: 48, background: 'transparent', color: '#102b47',
          border: '2px solid #102b47', borderRadius: 10, fontWeight: 800, fontSize: '1rem',
          textDecoration: 'none', fontFamily: 'inherit', padding: '12px 16px',
        }}
      >
        Book a call with Joel &rarr;
      </a>
    </div>
  );
}
