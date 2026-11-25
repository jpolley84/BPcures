import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <nav className={`nav-root${scrolled ? ' scrolled' : ''}`}>
      <div className="nav-inner">
        <Link to="/" className="nav-brand">
          <span className="nav-mark" aria-hidden="true">J</span>
          <span className="nav-wordmark">
            <span className="name">Joel Polley, <span style={{ fontStyle: 'italic', color: 'var(--clay)' }}>RN</span></span>
            <span className="sub">BPQuiz.com · Registered Nurse</span>
          </span>
        </Link>

        {/* CRO round 12 (2026-11-11): on a 375 px phone the two buttons below
            ended at 583 px, so every SiteLayout page (/welcome, /case-review,
            /tea-thanks, /score, /blog, /about/joel, legal) laid out 584 px
            wide and the phone zoomed the whole page out to about 64%. Under
            640 px the header now shows the brand and the Skool button only,
            and the Skool label may wrap to two lines (44 px tap height).
            "Take the assessment" used to preventDefault and scroll to the top,
            so it never left the page; it is now a real link to the quiz home.
            Styles live in index.css (.nav-skool, .nav-assess). */}
        <div className="nav-actions">
          {/* 2026-11-25 (Joel 11-24): free Skool group "Blood Pressure Support", BP-only. Was the Lemonade Detox Club 7-day trial. */}
          <a
            href="https://www.skool.com/how-to-be-your-own-doctor-8010"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-clay btn-sm nav-skool"
          >
            <span className="nav-skool-long">Join Blood Pressure Support</span>
            <span className="nav-skool-short">Join BP Support</span>
            <ArrowUpRight size={14} className="arrow" />
          </a>
          <Link to="/" className="btn btn-ink btn-sm nav-assess">
            Take the assessment
            <ArrowUpRight size={14} className="arrow" />
          </Link>
        </div>
      </div>
    </nav>
  );
}
