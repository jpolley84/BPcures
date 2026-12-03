// Dark instrument panel that holds the result gauge. The needle sweeps and a ring
// pings where it lands. Children (the "Your
// Result" label) sit on top. Decorative parts are aria-hidden, no text.
import ResultGauge from './ResultGauge.jsx';
import './resultGauge.css';

export default function ResultStage({ trigger, children }) {
  return (
    <div className="wow-stage">
      <div className="wow-stage-label">{children}</div>
      <ResultGauge trigger={trigger} />
    </div>
  );
}
