// HeroGaugeRing: decorative gauge hairline + needle for the bpquiz.com hero.
// No text. aria-hidden. It also arms the "sweep" intro on its parent stage:
// the portrait is revealed by a conic mask whose angle (--sweep) is animated,
// like a gauge needle painting the image in. Needs @property (CSS.registerProperty
// is the proxy check); without it, or with reduced motion, nothing is armed and
// the plain portrait shows. Headline, text and buttons are never gated.
import { useLayoutEffect, useRef } from 'react';

export default function HeroGaugeRing() {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const stage = ref.current && ref.current.parentElement;
    if (!stage || typeof window === 'undefined') return undefined;
    if (!window.CSS || typeof window.CSS.registerProperty !== 'function') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    stage.classList.add('sweep');
    const done = (e) => {
      if (e.target === stage && e.animationName === 'paSweep') stage.classList.add('swept');
    };
    stage.addEventListener('animationend', done);
    return () => {
      stage.removeEventListener('animationend', done);
      stage.classList.remove('sweep', 'swept');
    };
  }, []);

  return (
    <svg ref={ref} className="gring" viewBox="0 0 600 600" aria-hidden="true" focusable="false">
      <circle className="gring-ring" cx="300" cy="300" r="299" fill="none" />
      <g className="gring-needle">
        <line x1="300" y1="44" x2="300" y2="3" strokeLinecap="round" />
        <circle cx="300" cy="3" r="4.5" />
      </g>
    </svg>
  );
}
