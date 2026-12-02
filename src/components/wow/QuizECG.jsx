// Decorative progress instrument for the quiz: a monitor-style ECG trace with
// one beat per question. The trace draws up to the current question and a thin
// scan cursor rides its tip. aria-hidden, no text; static under reduced motion.
// Presentation only: it reads `step` and `total`, nothing else.
import { useEffect, useState } from 'react';
import './quizInstrument.css';

const W = 600;
const H = 56;
const MID = 34;

function buildPath(total) {
  const seg = W / total;
  let d = `M 0 ${MID}`;
  for (let i = 0; i < total; i += 1) {
    const x0 = i * seg;
    const c = x0 + seg * 0.5;
    const u = Math.min(seg * 0.06, 9);
    d +=
      ` L ${(c - u * 4).toFixed(1)} ${MID}` +
      ` Q ${(c - u * 3).toFixed(1)} ${MID - 6} ${(c - u * 2).toFixed(1)} ${MID}` +
      ` L ${(c - u * 1.1).toFixed(1)} ${MID + 3}` +
      ` L ${c.toFixed(1)} 6` +
      ` L ${(c + u * 1.1).toFixed(1)} ${MID + 12}` +
      ` L ${(c + u * 2).toFixed(1)} ${MID}` +
      ` L ${(x0 + seg).toFixed(1)} ${MID}`;
  }
  return d;
}

export default function QuizECG({ step, total }) {
  const target = (step + 1) / total;
  const [p, setP] = useState(0);
  useEffect(() => {
    let reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* noop */ }
    if (reduce) { setP(target); return undefined; }
    const id = setTimeout(() => setP(target), 260);
    return () => clearTimeout(id);
  }, [target]);
  const d = buildPath(total);
  return (
    <div className="wow-ecg" aria-hidden="true" style={{ '--p': p }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" focusable="false">
        <path className="wow-ecg-track" d={d} pathLength="1" vectorEffect="non-scaling-stroke" />
        <path className="wow-ecg-trace" d={d} pathLength="1" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="wow-ecg-cursor" />
    </div>
  );
}
