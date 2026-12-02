// Dark instrument panel that holds the result gauge. The needle sweeps, a ring
// pings where it lands, and a trace draws behind it. Children (the "Your
// Result" label) sit on top. Decorative parts are aria-hidden, no text.
import ResultGauge from './ResultGauge.jsx';
import './resultGauge.css';

export default function ResultStage({ trigger, children }) {
  return (
    <div className="wow-stage">
      <svg className="wow-stage-ecg" viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path
          pathLength="1"
          vectorEffect="non-scaling-stroke"
          d="M0 22 L120 22 Q128 14 136 22 L146 25 L154 4 L162 34 L170 22 L400 22"
        />
      </svg>
      <div className="wow-stage-label">{children}</div>
      <ResultGauge trigger={trigger} />
    </div>
  );
}
