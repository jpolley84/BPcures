// PrivateAssessmentLanding: bpquiz.com '/' (test copy, scroll-craft build 2026-11-30).
// Joel: "i need bpquiz updated with this" (design ~/Downloads/BPQuiz-Landing-Page-V2.html),
// then "use the new tools we have installed for ui to upgrade bpquiz with motion
// graphics scrollcraft ... Keep the copy. Remove video placeholders for now."
// Copy lives in src/data/privateAssessment.js and is unchanged. Every "Begin"
// button opens the existing quiz at /quiz, whose result gate still collects the email.
// Grammar: chaptered editorial. Signature move: the gauge marker rides the arc
// and settles on 64 as the report chapter scrolls. See scrollcraft/builds/bpquiz-home/BRIEF.md.
// REVERT = point '/' back at QuizFirstHome in App.jsx (it stays at /quiz-home).
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { track } from '../utils/analytics.js';
import { HERO, FEATURED_HEADING, FEATURED, POSITION, STATS, STICKY_CTA, JOURNEY, RESULTS, ABOUT, CLOSING, PRIVACY, FOOTER } from '../data/privateAssessment';
import { CSS } from './privateAssessmentStyles.js';
import HeroBPDial from '../components/wow/HeroBPDial.jsx';
import StatFeed from '../components/StatFeed.jsx';

const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// A needle that overshoots a little and settles (ease out back).
const settle = (t) => { const c1 = 1.1; const c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

export default function PrivateAssessmentLanding() {
  const navigate = useNavigate();
  const root = useRef(null);

  useEffect(() => {
    track('home_variant_viewed', { variant: 'private-assessment', page: 'private-assessment-home', home_test: 'private-assessment-2026-11-30' });
  }, []);

  // Scroll craft. Runs only when motion is allowed; reduced motion keeps the
  // complete static layout. Cleans up fully so /quiz and back leaks nothing.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    el.classList.add('js');

    const hero = el.querySelector('.hero');
    const results = el.querySelector('.results');
    const stage = el.querySelector('.results .stage');
    const stack = el.querySelector('.report-stack');
    const closing = el.querySelector('.closing');
    const lis = Array.from(el.querySelectorAll('.results li'));
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.1 });
    el.querySelectorAll('[data-r]').forEach((n) => io.observe(n));

    let raf = 0;
    let mx = 0; let my = 0; let pointerDirty = false;
    const set = (node, k, v) => node.style.setProperty(k, String(v));

    function frame() {
      raf = 0;
      const vh = window.innerHeight;

      const h = hero.getBoundingClientRect();
      if (h.bottom > -40) {
        set(hero, '--hp', clamp(-h.top / h.height).toFixed(4));
        if (pointerDirty) { set(hero, '--mx', mx.toFixed(3)); set(hero, '--my', my.toFixed(3)); pointerDirty = false; }
      }

      const r = results.getBoundingClientRect();
      if (r.bottom > -vh && r.top < vh * 2) {
        const pinned = getComputedStyle(stage).position === 'sticky';
        let p;
        if (pinned) p = clamp(-r.top / Math.max(1, r.height - vh));
        else { const s = stack.getBoundingClientRect(); p = clamp((vh * 0.9 - s.top) / (vh * 0.55)); }
        // the sheets rise, then the marker rides the arc and settles on 64
        set(results, '--r1', easeOut(clamp(p / 0.28)).toFixed(4));
        set(results, '--r2', easeOut(clamp((p - 0.07) / 0.28)).toFixed(4));
        set(results, '--na', `${(-115 * (1 - settle(clamp((p - 0.2) / 0.5)))).toFixed(2)}deg`);
        lis.forEach((li, i) => set(li, '--l', p > 0.3 + i * 0.1 ? 1 : 0));
      }

      const c = closing.getBoundingClientRect();
      if (c.top < vh * 1.2 && c.bottom > 0) {
        const cp = clamp((vh * 0.98 - c.top) / (c.height * 0.85));
        set(closing, '--cp', easeOut(cp).toFixed(4));
        set(closing, '--cd', clamp((cp - 0.45) / 0.4).toFixed(3));
      }
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const onMove = (e) => {
      const b = hero.getBoundingClientRect();
      mx = (e.clientX - b.left) / b.width - 0.5; my = (e.clientY - b.top) / b.height - 0.5;
      pointerDirty = true; kick();
    };
    // Set the resting values first, then wire the listeners.
    results.style.setProperty('--r1', '0'); results.style.setProperty('--r2', '0'); results.style.setProperty('--na', '-115deg');
    lis.forEach((li) => set(li, '--l', 0));
    closing.style.setProperty('--cp', '0'); closing.style.setProperty('--cd', '0');
    frame();
    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', kick);
    if (fine) hero.addEventListener('pointermove', onMove, { passive: true });

    return () => {
      window.removeEventListener('scroll', kick);
      window.removeEventListener('resize', kick);
      if (fine) hero.removeEventListener('pointermove', onMove);
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      el.classList.remove('js');
    };
  }, []);

  // Sticky bottom CTA (2026-12-01): slides up once the hero button leaves
  // view and hides when it is back. Class toggles only, so nothing re-renders.
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const heroCta = el.querySelector('.hero .cta');
    const bar = el.querySelector('.stickybar');
    if (!heroCta || !bar) return undefined;
    const io = new IntersectionObserver(([en]) => {
      bar.classList.toggle('hide', en.isIntersecting);
      bar.setAttribute('aria-hidden', en.isIntersecting ? 'true' : 'false');
    }, { threshold: 0 });
    io.observe(heroCta);
    return () => io.disconnect();
  }, []);

  function begin(where) {
    track('private_assessment_cta_clicked', { where });
    navigate('/quiz');
  }

  const Cta = ({ where }) => (
    <button type="button" className="cta" onClick={() => begin(where)}>
      {HERO.cta} <span aria-hidden="true">&rarr;</span>
    </button>
  );
  const d = (n) => ({ '--d': n });

  return (
    <div className="pa" ref={root}>
      <style>{CSS}</style>
      <header className="mast">
        <div className="wrap">
          <Link to="/" className="wordmark" aria-label="BPQuiz.com home">bp<span className="blue">quiz</span><small>.com</small></Link>
          <span className="byline">Joel Polley, RN</span>
        </div>
      </header>

      <main id="top">
        <section className="hero">
          <div className="wrap">
            <div>
              <div className="eyebrow">{HERO.eyebrow}</div>
              <p className="audience">{HERO.audience}</p>
              <h1>{HERO.h1} <span>{HERO.h1Accent}</span></h1>
              <p className="blindspots">{HERO.blindspots}</p>
              <p className="intro">{HERO.intro}</p>
              <Cta where="hero" />
              <p className="micro">{HERO.micro}</p>
              <p className="micro micro-secondary">{HERO.micro2}</p>
            </div>
            <div className="pstage">
              <HeroBPDial />
              <div className="parch-back" aria-hidden="true" />
              <div className="parch-photo">
                <picture>
                  <source
                    type="image/avif"
                    srcSet="/pa-joel-hero-480.avif 480w, /pa-joel-hero-720.avif 720w"
                    sizes="(max-width: 680px) 80vw, 460px"
                  />
                  <img
                    src="/pa-joel-hero.webp"
                    srcSet="/pa-joel-hero-sm.webp 480w, /pa-joel-hero.webp 720w"
                    sizes="(max-width: 680px) 80vw, 460px"
                    alt="Joel Polley in nursing scrubs"
                    width="720"
                    height="900"
                    fetchPriority="high"
                    decoding="sync"
                  />
                </picture>
              </div>
              <div className="parch-line" aria-hidden="true" />
              <div className="vidmeta"><strong>{HERO.name}</strong><small>{HERO.credential}</small></div>
            </div>
          </div>
        </section>

        <section className="trust" aria-label="Featured in articles and podcasts">
          <div className="wrap">
            <div className="eyebrow" data-r>{FEATURED_HEADING}</div>
            <div className="media">
              {FEATURED.map((f, i) => (
                <a key={f.cls} className={f.cls} href={f.href} target="_blank" rel="noopener noreferrer" aria-label={f.label || f.name} data-r style={d(i + 1)}>
                  {f.name}{f.span && <span>{f.span}</span>}{f.after}{f.sub && <small>{f.sub}</small>}
                </a>
              ))}
            </div>
          </div>
        </section>

        <section className="results">
          <div className="stage">
            <div className="wrap">
              <div>
                <div className="eyebrow">{RESULTS.eyebrow}</div>
                <h2>{RESULTS.h2a}<br />{RESULTS.h2b}</h2>
                <p>{RESULTS.lead}</p>
                <ul>{RESULTS.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
                <p>{RESULTS.close}</p>
                <Cta where="results" />
              </div>
              <div className="report-stack" aria-label="Two illustrative sample report pages">
                <article className="sheet front">
                  <div className="sheetbrand">BPQUIZ.COM</div>
                  <h4>Your Assessment Results</h4>
                  <div className="sample">Illustrative sample</div>
                  <svg className="gauge" viewBox="0 0 280 158" role="img" aria-label="Illustrative score of 64 out of 100">
                    <path d="M40 116 A100 100 0 0 1 69.29 45.29" fill="none" stroke="#c4776d" strokeWidth="15" />
                    <path d="M69.29 45.29 A100 100 0 0 1 140 16" fill="none" stroke="#d8a16b" strokeWidth="15" />
                    <path d="M140 16 A100 100 0 0 1 210.71 45.29" fill="none" stroke="#d5c281" strokeWidth="15" />
                    <path d="M210.71 45.29 A100 100 0 0 1 240 116" fill="none" stroke="#80aa96" strokeWidth="15" />
                    <g className="needle"><circle cx="182.58" cy="25.52" r="7" fill="#0b1d35" stroke="white" strokeWidth="2.5" /></g>
                    <text x="140" y="98" textAnchor="middle" fill="#0b1d35" fontSize="44" fontWeight="700">64</text>
                    <text x="140" y="116" textAnchor="middle" fill="#526273" fontSize="10">OUT OF 100</text>
                    <text x="140" y="147" textAnchor="middle" fill="#84692e" fontSize="11" fontWeight="bold">Opportunity for improvement</text>
                  </svg>
                  <div className="rule" />
                  <div className="minihead">Your personalized insights</div>
                  <p>Explore what your responses reveal and where to focus next.</p>
                </article>
                <article className="sheet back">
                  <div className="sheetbrand">YOUR PERSONAL REPORT</div>
                  <h4>{RESULTS.sheetTitle}</h4>
                  <div className="sample">Illustrative sample</div>
                  {RESULTS.sheetItems.map(([t, line], i) => (
                    <div key={t} className={`reportitem${i ? ` r${i + 1}` : ''}`}><div className="stripe" /><div><b>{t}</b><p className="insight-blur" aria-hidden="true">{line}</p><span className="sr">{RESULTS.sheetSr}</span></div></div>
                  ))}
                  <div className="rule" />
                  <div className="minihead" style={{ color: '#326d89' }}>{RESULTS.sheetFoot}</div>
                </article>
                <p className="sample-note">{RESULTS.sampleNote}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="position">
          <div className="wrap">
            <div className="position-copy">
              <h2 data-r>{POSITION.h2}</h2>
              <div className="body">
                {POSITION.paras.map((p, i) => <p key={p} data-r style={d(i + 1)}>{p}</p>)}
              </div>
            </div>
            <figure className="monitor-card" data-r style={d(2)}>
              <img
                className="monitor-photo"
                src="/pa-monitor.webp"
                srcSet="/pa-monitor-sm.webp 560w, /pa-monitor.webp 900w"
                sizes="(max-width: 900px) 90vw, 480px"
                alt={POSITION.photoAlt}
                width="900"
                height="900"
                loading="lazy"
                decoding="async"
              />
              <figcaption className="monitor-note">{POSITION.photoNote}</figcaption>
            </figure>
          </div>
        </section>

        {/* Joel 12-04: the 33-stat feed replaces the 3-card StatBand (STATS kept in data for rollback). */}
        <StatFeed />

        <section className="journey">
          <div className="wrap">
            <div className="section-head" data-r><h2>{JOURNEY.h2}</h2><p>{JOURNEY.sub}</p></div>
            <div className="steps">
              <svg className="route" viewBox="0 0 2 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <path className="track" d="M1 0V100" pathLength="1" />
                <path className="draw" d="M1 0V100" pathLength="1" />
              </svg>
              {JOURNEY.steps.map(([n, h, p], i) => (
                <article className="step" key={n} data-r style={d(i * 2)}><div className="eyebrow">{n}</div><h3>{h}</h3><p>{p}</p></article>
              ))}
            </div>
            <div className="journey-action" data-r><Cta where="journey" /></div>
          </div>
        </section>

        <section className="about">
          <div className="wrap">
            <div className="about-photo" data-r>
              <div className="outline" aria-hidden="true" />
              <div className="frame">
                <img src="/pa-joel-about.webp" alt="Joel Polley in nursing scrubs" width="420" height="525" loading="lazy" decoding="async" />
              </div>
              <strong>{ABOUT.photoName}</strong>
              <small>{ABOUT.photoRole}</small>
              <div className="credentials" aria-label="Joel's experience and reach">
                {ABOUT.credentials.map(([n, a, b]) => <div key={n}><strong>{n}</strong><span>{a}<br />{b}</span></div>)}
              </div>
            </div>
            <div>
              <h2 data-r>{ABOUT.h2}</h2>
              <p className="opener" data-r style={d(1)}>{ABOUT.opener}</p>
              {ABOUT.paras.map((p, i) => <p key={p.slice(0, 30)} data-r style={d(i + 2)}>{p}</p>)}
              <p data-r>{ABOUT.beliefLead}<strong>{ABOUT.belief}</strong></p>
              <p data-r>{ABOUT.last}</p>
            </div>
          </div>
        </section>

        <section className="closing">
          <div className="wrap">
            <div><h2>{CLOSING.h2}</h2><p className="closing-urgency">{CLOSING.urgency}</p><Cta where="closing" /></div>
            <svg className="cuff" viewBox="0 0 400 230" role="img" aria-label="Illustrative digital blood pressure monitor showing 118 over 76">
              <ellipse cx="209" cy="210" rx="167" ry="11" fill="#d5e1e8" />
              <g transform="translate(12 70) rotate(-9 83 60)">
                <rect x="11" y="15" width="132" height="100" rx="18" fill="#34495e" />
                <rect x="15" y="20" width="118" height="90" rx="15" fill="#21384c" />
                <path d="M26 27h82M26 102h82" stroke="#6c8091" strokeWidth="1" strokeDasharray="3 3" />
                <rect x="99" y="21" width="30" height="87" rx="5" fill="#52677a" />
                <path d="M24 65h49m-6-5 6 5-6 5" stroke="#9bafbd" strokeWidth="1.5" fill="none" />
                <text x="27" y="55" fill="#afc0cc" fontSize="8" letterSpacing="1">ARM CUFF</text>
              </g>
              <path d="M143 146C199 167 117 198 183 203C210 205 207 173 229 163" stroke="#657888" strokeWidth="7" strokeLinecap="round" fill="none" />
              <g transform="translate(190 15) rotate(5 91 95)">
                <rect x="2" y="8" width="184" height="188" rx="25" fill="#cfdae0" />
                <rect width="184" height="188" rx="24" fill="#fff" stroke="#ccd9e1" strokeWidth="1.5" />
                <rect x="18" y="17" width="148" height="116" rx="8" fill="#dce7df" stroke="#a8bab1" />
                <g className="digits" fill="#344b43" fontFamily="Arial,sans-serif">
                  <text x="28" y="34" fontSize="8">SYS mmHg</text>
                  <text x="155" y="67" fontSize="41" fontWeight="600" textAnchor="end" fontFamily="monospace">118</text>
                  <path d="M29 74H155" stroke="#a8bab1" />
                  <text x="28" y="87" fontSize="8">DIA mmHg</text>
                  <text x="155" y="115" fontSize="38" fontWeight="600" textAnchor="end" fontFamily="monospace">76</text>
                  <text x="28" y="125" fontSize="8">PULSE</text>
                  <text x="62" y="125" fontSize="9">68</text>
                </g>
                <rect x="63" y="144" width="58" height="28" rx="14" fill="#326d89" />
                <text x="92" y="156" fill="white" fontSize="6" textAnchor="middle">START</text>
                <text x="92" y="164" fill="white" fontSize="6" textAnchor="middle">STOP</text>
                <circle cx="41" cy="157" r="9" fill="#e6edf0" />
                <circle cx="143" cy="157" r="9" fill="#e6edf0" />
              </g>
            </svg>
          </div>
        </section>
      </main>

      <div className="stickybar hide" aria-hidden="true">
        <button type="button" className="cta" onClick={() => begin('sticky')}>
          {STICKY_CTA} <span aria-hidden="true">&rarr;</span>
        </button>
      </div>

      <footer className="foot">
        <div className="wrap">
          <p className="privacy-reassurance"><strong>{PRIVACY.lead}</strong>{PRIVACY.before}<Link to="/privacy">{PRIVACY.link}</Link>{PRIVACY.after}</p>
          <p>{FOOTER}</p>
          <div className="legal">
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms &amp; Conditions</Link>
            <span>Copyright &copy; {new Date().getFullYear()} BPQuiz.com</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
