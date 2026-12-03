// StatBand: navy band of stat cards (2026-12-01, Joel). Gold numbers count up
// and bar meters fill when a card scrolls into view. The markup always holds
// the final numbers, so reduced motion, no JS, and prerender all show them.
// Styles live in src/pages/privateAssessmentStyles.js under `.pa .stats`.
import { useLayoutEffect, useRef } from 'react';

const fmt = (v, dec) => (dec ? v.toFixed(dec) : Math.round(v).toLocaleString('en-US'));

export default function StatBand({ eyebrow, heading, stats }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const cards = Array.from(el.querySelectorAll('.stat'));
    const nums = Array.from(el.querySelectorAll('[data-to]'));
    const final = (n) => fmt(parseFloat(n.dataset.to), parseInt(n.dataset.dec || '0', 10));
    const timers = [];
    const rafs = new Set();

    cards.forEach((c) => c.classList.add('pre'));
    nums.forEach((n) => { n.textContent = fmt(0, parseInt(n.dataset.dec || '0', 10)); });

    function run(n) {
      const to = parseFloat(n.dataset.to);
      const dec = parseInt(n.dataset.dec || '0', 10);
      let t0 = 0;
      const step = (ts) => {
        if (!t0) t0 = ts;
        const p = Math.min(1, (ts - t0) / 1400);
        n.textContent = fmt(to * (1 - Math.pow(1 - p, 3)), dec);
        if (p < 1) { const id = requestAnimationFrame(step); rafs.add(id); }
      };
      rafs.add(requestAnimationFrame(step));
    }

    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        const card = en.target;
        io.unobserve(card);
        timers.push(setTimeout(() => {
          card.classList.remove('pre');
          card.querySelectorAll('[data-to]').forEach(run);
        }, cards.indexOf(card) * 140));
      });
    }, { threshold: 0.35 });
    cards.forEach((c) => io.observe(c));

    return () => {
      io.disconnect();
      timers.forEach(clearTimeout);
      rafs.forEach((id) => cancelAnimationFrame(id));
      cards.forEach((c) => c.classList.remove('pre'));
      nums.forEach((n) => { n.textContent = final(n); });
    };
  }, []);

  return (
    <section className="stats" ref={ref} aria-label="High blood pressure in the United States">
      <div className="wrap">
        <div className="eyebrow">{eyebrow}</div>
        <h2>{heading}</h2>
        <div className="statgrid">
          {stats.map((s) => (
            <article className="stat" key={s.label}>
              <div className="num" aria-label={s.spoken}>
                <span aria-hidden="true">
                  {s.to != null ? <span data-to={s.to} data-dec={s.dec || 0}>{fmt(s.to, s.dec || 0)}</span> : s.text}
                  {s.unit && <small>{s.unit}</small>}
                </span>
              </div>
              <div className="lbl">{s.label}</div>
              {s.meter != null && <div className="meter" aria-hidden="true"><i style={{ '--w': `${s.meter}%` }} /></div>}
              {s.people && (
                <div className="people" aria-hidden="true">
                  {Array.from({ length: s.people[1] }, (_, i) => <span key={i} className={i < s.people[0] ? 'on' : undefined} />)}
                </div>
              )}
              <div className="src">{s.source}</div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
