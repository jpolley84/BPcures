// PrivateAssessmentLanding — bpquiz.com '/' (preview 2026-11-30).
// Joel: "i need bpquiz updated with this", from his design
// ~/Downloads/BPQuiz-Landing-Page-V2.html. Ported to JSX; copy lives in
// src/data/privateAssessment.js. Every "Begin" button opens the existing quiz
// at /quiz, whose result gate still collects the email.
// REVERT = point '/' back at QuizFirstHome in App.jsx (it stays at /quiz-home).
import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { track } from '../utils/analytics.js';
import VideoSlot from '../components/VideoSlot';
import { WELCOME_VIDEO_URL, HERO, FEATURED, POSITION, JOURNEY, RESULTS, ABOUT, CLOSING, FOOTER } from '../data/privateAssessment';

const PHOTO = '/private-assessment-joel.png';

const CSS = `
.pa{--navy:#0b1d35;--blue:#326d89;--gold:#c4a66d;--ice:#f3f7fa;--slate:#526273;--line:#dce5eb;--serif:Georgia,'Times New Roman',serif;--sans:Arial,Helvetica,sans-serif;background:#fff;color:var(--navy);font-family:var(--sans);font-size:16px;line-height:1.65}
.pa *{box-sizing:border-box}
.pa a{color:inherit}
.pa button:focus-visible,.pa a:focus-visible{outline:3px solid var(--blue);outline-offset:5px}
.pa .wrap{width:min(1160px,calc(100% - 96px));margin:auto}
.pa .mast{border-bottom:1px solid #e8edf0}
.pa .mast .wrap{display:flex;align-items:center;justify-content:space-between;padding:22px 0}
.pa .wordmark{font-weight:800;font-size:32px;line-height:1;letter-spacing:-2px;text-decoration:none}
.pa .wordmark .blue{color:var(--blue)}
.pa .wordmark small{font-size:19px;letter-spacing:-.7px}
.pa .byline,.pa .eyebrow{font-size:11px;font-weight:700;letter-spacing:1.6px;line-height:1.5;text-transform:uppercase}
.pa .byline{letter-spacing:1.2px}
.pa .eyebrow{color:var(--blue)}
.pa h1,.pa h2,.pa h3,.pa p{margin:0}
.pa h1,.pa h2,.pa h3{font-family:var(--serif);font-weight:400;line-height:1.13;letter-spacing:-.035em}
.pa h1{font-size:clamp(42px,4.5vw,65px);margin:19px 0 20px}
.pa h1 span{color:var(--blue)}
.pa h2{font-size:clamp(30px,3.2vw,44px)}
.pa h3{font-size:28px}
.pa p{color:var(--slate)}
.pa .hero{padding:65px 0 54px}
.pa .hero .wrap{display:grid;grid-template-columns:1.1fr 1fr;gap:66px;align-items:center}
.pa .audience{font-size:14px;color:var(--slate);margin-top:9px}
.pa .hero .intro{font-size:18px;max-width:510px}
.pa .cta{display:inline-flex;align-items:center;justify-content:center;gap:13px;background:var(--gold);color:var(--navy);border:0;border-radius:3px;text-decoration:none;font-weight:700;font-size:15px;padding:16px 23px;min-height:54px;cursor:pointer;transition:background .15s;font-family:var(--sans)}
.pa .cta:hover{background:#b99a60}
.pa .hero .cta{margin-top:26px}
.pa .micro{font-size:12px;color:#637483;margin-top:11px}
.pa .vidmeta{padding-top:11px;font-size:14px}
.pa .vidmeta small{display:block;color:var(--slate);font-size:12px}
.pa .trust{background:var(--navy);color:#fff;text-align:center;padding:25px 0 29px}
.pa .trust .eyebrow{color:#d6c299;font-size:10px;letter-spacing:2.5px}
.pa .media{display:grid;grid-template-columns:repeat(4,1fr);gap:26px;align-items:center;margin-top:15px}
.pa .media a{text-decoration:none;line-height:1.1;display:block;color:#fff;white-space:nowrap}
.pa .thrive{font:bold 30px Georgia,serif;letter-spacing:-1.4px}
.pa .advisor{font:800 22px Arial,sans-serif;letter-spacing:1.3px}
.pa .advisor small{display:block;font-size:9px;letter-spacing:.8px;font-weight:400;margin-top:5px}
.pa .beyond{font:bold 24px Georgia,serif;letter-spacing:-.6px}
.pa .peale{font:italic 27px Georgia,serif;letter-spacing:-.5px}
.pa .position{padding:60px 0 0}
.pa .position .wrap{max-width:830px;text-align:center}
.pa .position h2{font-size:clamp(30px,3vw,40px);margin-bottom:19px}
.pa .position p{margin:9px auto;max-width:750px}
.pa .journey{padding:44px 0 58px}
.pa .section-head{text-align:center}
.pa .section-head h2{margin:6px 0 10px}
.pa .steps{display:grid;grid-template-columns:repeat(3,1fr);gap:38px;margin-top:30px}
.pa .step{border-top:1px solid var(--gold);padding-top:17px}
.pa .step .eyebrow{color:#8a6c3b}
.pa .step h3{margin:8px 0 10px}
.pa .step p{font-size:15px;max-width:300px}
.pa .results{background:var(--ice);padding:65px 0}
.pa .results .wrap{display:grid;grid-template-columns:.92fr 1.08fr;gap:65px;align-items:center}
.pa .results h2{margin:10px 0 18px}
.pa .results ul{padding:0;list-style:none;margin:20px 0}
.pa .results li{display:flex;align-items:baseline;gap:11px;margin:11px 0;color:#344b5d}
.pa .results li:before{content:'\\2713';color:var(--blue);font-weight:bold}
.pa .results .cta{margin-top:22px}
.pa .report-stack{position:relative;padding:0 0 36px 0;min-height:360px;display:grid;grid-template-columns:1fr 1fr;align-items:start}
.pa .sheet{background:#fff;border:1px solid #dce5eb;border-radius:5px;box-shadow:0 8px 24px #0b1d3512;padding:20px}
.pa .sheet.front{grid-column:1;grid-row:1;width:110%;z-index:2;position:relative}
.pa .sheet.back{grid-column:2;grid-row:1;width:102%;justify-self:end;margin-top:72px;z-index:3;padding:18px;position:relative}
.pa .sheetbrand{font-size:10px;color:var(--blue);letter-spacing:.6px;font-weight:bold}
.pa .sample{font-size:9px;letter-spacing:1px;color:var(--slate);text-transform:uppercase}
.pa .sheet h4{font-family:var(--serif);font-size:20px;font-weight:400;line-height:1.2;margin:10px 0 8px}
.pa .sheet p{font-size:11px;line-height:1.5}
.pa .sheet .rule{height:1px;background:#e3e9ee;margin:12px 0}
.pa .gauge{width:100%;display:block}
.pa .minihead{font-size:11px;font-weight:700;line-height:1.3;margin:8px 0 4px}
.pa .reportitem{display:grid;grid-template-columns:5px 1fr;gap:8px;margin:13px 0}
.pa .reportitem .stripe{border-radius:2px;background:#d3b875}
.pa .reportitem.r2 .stripe{background:#c4776d}
.pa .reportitem.r3 .stripe{background:#80aa96}
.pa .reportitem b{display:block;font-size:11px}
.pa .reportitem p{margin:3px 0 0}
.pa .sample-note{grid-column:1/-1;color:#637483;font-size:11px;align-self:end;text-align:center;margin-top:13px}
.pa .about{padding:61px 0}
.pa .about .wrap{display:grid;grid-template-columns:250px 1fr;gap:62px;align-items:start;max-width:1000px}
.pa .about-photo{padding:22px 17px 18px;background:#eaf1f5;border-radius:4px;text-align:center}
.pa .about-photo img{width:100%;max-width:216px;aspect-ratio:1;display:block;margin:auto;border-radius:50%;object-fit:cover}
.pa .about-photo strong{font-size:15px;display:block;margin-top:12px}
.pa .about-photo small{font-size:12px;color:var(--slate)}
.pa .about h2{margin-bottom:15px}
.pa .about p{margin:11px 0;font-size:15px}
.pa .about p.opener{color:var(--navy);font-weight:bold}
.pa .about p strong{color:var(--navy)}
.pa .closing{background:#eaf1f5}
.pa .closing .wrap{display:grid;grid-template-columns:1.2fr .8fr;align-items:center;gap:30px;padding:36px 0}
.pa .closing h2{margin-bottom:19px}
.pa .cuff{width:min(100%,360px);display:block;justify-self:center}
.pa .foot{padding:24px 0 29px;text-align:center}
.pa .foot p{font-size:11px;max-width:820px;margin:auto;line-height:1.6}
.pa .legal{display:flex;justify-content:center;gap:18px;flex-wrap:wrap;margin-top:12px;font-size:11px;color:var(--slate)}
@media(max-width:900px){.pa .wrap{width:calc(100% - 64px)}.pa .hero .wrap{gap:35px}.pa .hero{padding:48px 0}.pa .thrive{font-size:25px}.pa .advisor{font-size:18px}.pa .beyond{font-size:20px}.pa .peale{font-size:23px}.pa .media{gap:12px}.pa .results .wrap{gap:36px}.pa .about .wrap{grid-template-columns:200px 1fr;gap:35px}.pa .sheet{padding:15px}.pa .sheet.back{padding:13px}}
@media(max-width:680px){.pa .wrap{width:calc(100% - 40px)}.pa .mast .wrap{padding:17px 0}.pa .wordmark{font-size:27px}.pa .wordmark small{font-size:16px}.pa .byline{font-size:10px}.pa .hero{padding:34px 0 29px}.pa .hero .wrap,.pa .results .wrap,.pa .about .wrap,.pa .closing .wrap{grid-template-columns:1fr;gap:27px}.pa .hero h1{font-size:clamp(39px,10vw,52px);margin:16px 0}.pa .hero .intro{font-size:17px}.pa .hero .cta,.pa .results .cta,.pa .closing .cta{width:100%;text-align:center}.pa .hero .micro{text-align:center;font-size:11px}.pa .media{grid-template-columns:repeat(2,1fr);gap:23px 12px}.pa .trust{padding:21px 0 25px}.pa .position{padding:39px 0 0}.pa .position .wrap{text-align:left}.pa .position h2{margin-bottom:12px}.pa .journey{padding:35px 0 42px}.pa .steps{grid-template-columns:1fr;gap:15px;margin-top:23px}.pa .step h3{font-size:22px}.pa .step p{font-size:13px;line-height:1.55;max-width:none}.pa .step .eyebrow{font-size:10px;letter-spacing:1px}.pa .results{padding:38px 0}.pa .report-stack{min-height:0;padding:0;max-width:480px;width:100%;margin:auto;grid-template-columns:1fr}.pa .sheet.front{width:86%;grid-column:1/-1;grid-row:1}.pa .sheet.back{width:86%;grid-column:1/-1;grid-row:2;margin-top:-10px}.pa .sample-note{grid-row:3}.pa .sheet h4{font-size:17px}.pa .sheet p{font-size:10px}.pa .about{padding:40px 0}.pa .about-photo{width:175px;justify-self:center;padding:15px}.pa .about-photo strong{font-size:13px}.pa .about-photo small{font-size:10px}.pa .about .wrap{gap:22px}.pa .closing .wrap{text-align:center;padding:35px 0;gap:15px}.pa .cuff{max-width:240px}.pa .foot{padding:20px 0}}
@media(min-width:681px) and (max-width:820px){.pa .media{grid-template-columns:repeat(2,1fr);gap:20px}.pa .results .wrap{gap:24px}.pa .report-stack .sheet h4{font-size:17px}}
@media(max-width:380px){.pa .wrap{width:calc(100% - 32px)}.pa .hero .cta,.pa .results .cta,.pa .closing .cta{font-size:13px;padding:13px 10px}.pa .steps{gap:10px}.pa .step h3{font-size:19px}.pa .media .thrive{font-size:22px}.pa .media .beyond{font-size:18px}.pa .media .peale{font-size:20px}}
@media(prefers-reduced-motion:reduce){.pa *{transition:none!important}}
`;

export default function PrivateAssessmentLanding() {
  const navigate = useNavigate();

  useEffect(() => {
    track('home_variant_viewed', { variant: 'private-assessment', page: 'private-assessment-home', home_test: 'private-assessment-2026-11-30' });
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

  return (
    <div className="pa">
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
              <p className="intro">{HERO.intro}</p>
              <Cta where="hero" />
              <p className="micro">{HERO.micro}</p>
            </div>
            <div>
              <VideoSlot
                src={WELCOME_VIDEO_URL}
                label={HERO.videoLabel}
                poster={PHOTO}
                aspect="16 / 10"
                onPlay={() => track('private_assessment_welcome_played')}
              />
              <div className="vidmeta"><strong>{HERO.name}</strong><small>{HERO.credential}</small></div>
            </div>
          </div>
        </section>

        <section className="trust" aria-label="Featured in">
          <div className="wrap">
            <div className="eyebrow">Featured in</div>
            <div className="media">
              {FEATURED.map((f) => (
                <a key={f.cls} className={f.cls} href={f.href} target="_blank" rel="noopener noreferrer">
                  {f.name}{f.sub && <small>{f.sub}</small>}
                </a>
              ))}
            </div>
          </div>
        </section>

        <section className="position">
          <div className="wrap">
            <h2>{POSITION.h2}</h2>
            {POSITION.paras.map((p) => <p key={p}>{p}</p>)}
          </div>
        </section>

        <section className="journey">
          <div className="wrap">
            <div className="section-head"><h2>{JOURNEY.h2}</h2><p>{JOURNEY.sub}</p></div>
            <div className="steps">
              {JOURNEY.steps.map(([n, h, p]) => (
                <article className="step" key={n}><div className="eyebrow">{n}</div><h3>{h}</h3><p>{p}</p></article>
              ))}
            </div>
          </div>
        </section>

        <section className="results">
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
                  <circle cx="182.58" cy="25.52" r="7" fill="#0b1d35" stroke="white" strokeWidth="2.5" />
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
                <h4>Insights &amp; next steps</h4>
                <div className="sample">Illustrative sample</div>
                <div className="reportitem"><div className="stripe" /><div><b>Where you stand</b><p>A closer look at your assessment responses.</p></div></div>
                <div className="reportitem r2"><div className="stripe" /><div><b>What deserves attention</b><p>Explore the areas you may want to prioritize.</p></div></div>
                <div className="reportitem r3"><div className="stripe" /><div><b>Your recommended next steps</b><p>Find the next step suited to your goals.</p></div></div>
                <div className="rule" />
                <div className="minihead" style={{ color: '#326d89' }}>Your path forward &rarr;</div>
              </article>
              <p className="sample-note">{RESULTS.sampleNote}</p>
            </div>
          </div>
        </section>

        <section className="about">
          <div className="wrap">
            <div className="about-photo">
              <img src={PHOTO} alt="Joel Polley in nursing scrubs" width="216" height="216" />
              <strong>{ABOUT.photoName}</strong>
              <small>{ABOUT.photoRole}</small>
            </div>
            <div>
              <h2>{ABOUT.h2}</h2>
              <p className="opener">{ABOUT.opener}</p>
              {ABOUT.paras.map((p) => <p key={p.slice(0, 30)}>{p}</p>)}
              <p>{ABOUT.beliefLead}<strong>{ABOUT.belief}</strong></p>
              <p>{ABOUT.last}</p>
            </div>
          </div>
        </section>

        <section className="closing">
          <div className="wrap">
            <div><h2>{CLOSING.h2}</h2><Cta where="closing" /></div>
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
                <g fill="#344b43" fontFamily="Arial,sans-serif">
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

      <footer className="foot">
        <div className="wrap">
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
