// HeroBPDial: a large, text-free blood-pressure dial that frames Joel's portrait.
// On load the needle surges to the red end, trembles, then settles into the calm
// zone while the dial cools from ember to blue. Pure CSS motion, no JS, so the
// portrait and headline are never gated. At rest (reduced motion, or no
// animation support) it is the finished calm composition. Decorative only.
const START = -120; // degrees from 12 o'clock, clockwise
const SPAN = 240;
const R_TICK = 298;
const R_ARC = 268;

const polar = (r, deg) => {
  const a = (deg * Math.PI) / 180;
  return [300 + r * Math.sin(a), 300 - r * Math.cos(a)];
};

const TICKS = Array.from({ length: 61 }, (_, i) => {
  const deg = START + i * 4;
  const major = i % 10 === 0;
  const [x1, y1] = polar(R_TICK, deg);
  const [x2, y2] = polar(major ? R_TICK - 18 : R_TICK - 9, deg);
  return { i, major, hz: i >= 45, x1: x1.toFixed(1), y1: y1.toFixed(1), x2: x2.toFixed(1), y2: y2.toFixed(1) };
});

const [sx, sy] = polar(R_ARC, START);
const [ex, ey] = polar(R_ARC, START + SPAN);
const ARC = `M${sx.toFixed(1)} ${sy.toFixed(1)}A${R_ARC} ${R_ARC} 0 1 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`;

export default function HeroBPDial() {
  return (
    <svg className="hbp" viewBox="0 0 600 600" aria-hidden="true" focusable="false">
      <circle className="hbp-bezel" cx="300" cy="300" r="299.5" fill="none" />
      <g className="hbp-ticks">
        {TICKS.map((t) => (
          <line
            key={t.i}
            className={`${t.major ? 'maj' : ''}${t.hz ? ' hz' : ''}`.trim() || undefined}
            style={{ '--i': t.i }}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            strokeLinecap="round"
          />
        ))}
      </g>
      <path className="hbp-track" d={ARC} pathLength="240" fill="none" />
      <path className="hbp-arc" d={ARC} pathLength="240" fill="none" />
      <g className="hbp-needle">
        <line x1="300" y1="68" x2="300" y2="30" />
        <circle className="hbp-halo" cx="300" cy="32" r="15" />
        <circle className="hbp-bead" cx="300" cy="32" r="7" />
      </g>
    </svg>
  );
}
