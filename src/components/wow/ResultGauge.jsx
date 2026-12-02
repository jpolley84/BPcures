// Decorative result gauge: five arcs, one per trigger, and a needle that
// sweeps once to the visitor's trigger. No text, aria-hidden, static under
// reduced motion. Presentation only.
import './resultGauge.css';

const ORDER = ['stress', 'sugar', 'sodium', 'sleep', 'stillness'];
const CX = 100;
const CY = 100;
const R = 82;

function pt(deg) {
  const a = (Math.PI * (180 + deg)) / 180;
  return [CX + R * Math.cos(a), CY + R * Math.sin(a)];
}

export default function ResultGauge({ trigger }) {
  const idx = Math.max(0, ORDER.indexOf(trigger));
  const seg = 180 / ORDER.length;
  const gap = 4;
  const mid = idx * seg + seg / 2;
  return (
    <svg
      className="wow-gauge"
      viewBox="0 0 200 112"
      aria-hidden="true"
      focusable="false"
      style={{ '--needle-end': `${mid - 90}deg` }}
    >
      {ORDER.map((k, i) => {
        const [x1, y1] = pt(i * seg + gap / 2);
        const [x2, y2] = pt((i + 1) * seg - gap / 2);
        return (
          <path
            key={k}
            className={`wow-gauge-arc${i === idx ? ' is-win' : ''}`}
            style={{ '--d': `${0.35 + i * 0.2}s` }}
            d={`M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${R} ${R} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`}
          />
        );
      })}
      <g className="wow-gauge-needle">
        <line x1={CX} y1={CY} x2={CX} y2={CY - R + 14} />
        <circle cx={CX} cy={CY} r="6" />
      </g>
    </svg>
  );
}
