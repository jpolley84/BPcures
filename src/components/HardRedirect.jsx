import { useEffect } from 'react';

// Full-page redirect for retired event pages (2026-11-23, BP-only cleanup).
// A client-side <Navigate to="/"> would re-render the SPA root, and on
// changemylifechallenge.com the SPA root is not the page visitors should see:
// middleware.js serves the static challenge page for a real load of "/".
// So this does a real browser navigation instead.
export default function HardRedirect({ to = '/' }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return <div style={{ minHeight: '60vh', background: 'var(--paper, #FBF8F1)' }} />;
}
