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
      {Array.from({ length: 31 }, (_, i) => {
        const a = (Math.PI * (180 + (i * 180) / 30)) / 180;
        const long = i % 5 === 0;
        const r1 = long ? 91 : 93.5;
        return (
          <line
            key={`t${i}`}
            className="wow-gauge-tick"
            x1={(CX + r1 * Math.cos(a)).toFixed(2)}
            y1={(CY + r1 * Math.sin(a)).toFixed(2)}
            x2={(CX + 97 * Math.cos(a)).toFixed(2)}
            y2={(CY + 97 * Math.sin(a)).toFixed(2)}
          />
        );
      })}
      {ORDER.map((k, i) => {
        const [x1, y1] = pt(i * seg + gap / 2);
        const [x2, y2] = pt((i + 1) * seg - gap / 2);
        return (
          <path
            key={k}
            className={`wow-gauge-arc${i === idx ? ' is-win' : ''}`}
            style={{ '--d': `${0.25 + i * 0.12}s` }}
            d={`M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${R} ${R} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`}
          />
        );
      })}
      <circle className="wow-gauge-ping" cx={pt(mid)[0].toFixed(2)} cy={pt(mid)[1].toFixed(2)} r="7" />
      <g className="wow-gauge-needle">
        <line x1={CX} y1={CY} x2={CX} y2={CY - R + 14} />
        <circle cx={CX} cy={CY} r="6" />
      </g>
    </svg>
  );
}
