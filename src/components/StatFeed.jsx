// StatFeed: the 33-card auto-scrolling stat feed from changemylifechallenge.com
// (Joel 2026-12-04: "put this on bpquiz.com site as well as joelpolley.com").
// The cards, graphics, sources, and motion live in public/stat-feed.js, the
// same file joelpolley.com loads, so both sites show identical, sourced stats.
// This component loads that script once and mounts the feed into its div.
import { useEffect, useRef } from 'react';

const SRC = '/stat-feed.js';

export default function StatFeed() {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const mount = () => window.BWStatFeed && window.BWStatFeed.mount(el);
    if (window.BWStatFeed) { mount(); return undefined; }
    let s = document.querySelector(`script[src="${SRC}"]`);
    if (!s) {
      s = document.createElement('script');
      s.src = SRC;
      s.async = true;
      document.body.appendChild(s);
    }
    s.addEventListener('load', mount);
    return () => s.removeEventListener('load', mount);
  }, []);

  return <div ref={ref} className="bwsf-mount" />;
}
