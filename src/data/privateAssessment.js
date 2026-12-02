// Copy for the Private Blood Pressure Assessment landing page ('/').
// 2026-11-30 (Joel): "i need bpquiz updated with this", source design
// ~/Downloads/BPQuiz-Landing-Page-V2.html. Words are his design's, verbatim.

// Videos. Put a video URL here and the slot plays it; leave it '' and nothing
// renders (placeholders removed 2026-11-30).
export const WELCOME_VIDEO_URL = '';

// One clip per quiz question, in question order (src/data/triggerQuestions.js
// has 7). '' = nothing renders.
export const QUIZ_VIDEO_URLS = ['', '', '', '', '', '', ''];

export const HERO = {
  eyebrow: 'The Private Blood Pressure Assessment',
  audience: 'For professionals, business owners and executives.',
  h1: "You've worked hard for your future.",
  h1Accent: 'Protect the health that carries it.',
  intro: 'Explore what may be influencing your blood pressure and discover where to focus your next steps.',
  cta: 'Begin Your Complimentary Assessment',
  micro: 'Personalized results · Nurse-guided · Just a few minutes',
  videoLabel: 'A personal welcome from Joel',
  name: 'Joel Polley, RN, BSN',
  credential: 'Over two decades of clinical nursing experience',
};

export const FEATURED = [
  { cls: 'thrive', name: 'Thrive Global', href: 'https://community.thriveglobal.com/your-blood-pressure-number-is-not-the-problem/' },
  { cls: 'advisor', name: 'THE ADVISOR', sub: 'WITH STACEY CHILLEMI', href: 'https://podcasts.apple.com/ph/podcast/blood-pressure-pills-dont-fix-the-cause/id1650329251?i=1000799793562' },
  { cls: 'beyond', name: 'Beyond the Draft', href: 'https://www.iheart.com/podcast/1333-beyond-the-draft-329653257/episode/beyond-the-numbers-what-20-years-347747387/' },
  { cls: 'peale', name: 'The Peale Appeal', href: 'https://lifelovesmovement.wordpress.com/2026/06/19/episode-116-the-3-pressures-in-your-blood-pressure-with-braveworks-rn-founder-joel-polley-rn/' },
];

export const POSITION = {
  h2: "You're looking for solutions, not more health information.",
  paras: [
    "This isn't another quiz about eating more vegetables or drinking more water.",
    "It's designed for people who are ready to do something about their high blood pressure, not pile more health information onto an already busy schedule.",
    "We'll take a closer look at where you are today, what may be standing between you and more stable blood pressure, and help you identify a clear path forward.",
  ],
};

// Stat band after the POSITION section (2026-12-01, Joel). Use only these
// figures and keep the source line on each card.
const NCHS_511 = 'CDC, NCHS Data Brief 511 (Aug 2021 to Aug 2023)';
export const STATS = {
  eyebrow: 'Why this matters',
  heading: 'High blood pressure is common, often unknown and often uncontrolled.',
  cards: [
    { to: 47.7, dec: 1, unit: '%', spoken: '47.7 percent', label: 'of U.S. adults have high blood pressure', meter: 47.7, source: NCHS_511 },
    { text: '1 in 5', spoken: '1 in 5', label: 'adults with high blood pressure have it under control (20.7%)', people: [1, 5], source: NCHS_511 },
    { to: 59.2, dec: 1, unit: '%', spoken: '59.2 percent', label: 'of adults with high blood pressure know they have it', meter: 59.2, source: NCHS_511 },
  ],
};

export const STICKY_CTA = 'Begin Your Free Assessment';

export const JOURNEY = {
  h2: 'Your guided journey',
  sub: "I'll personally walk you through three simple steps.",
  steps: [
    ['Step 01', 'Discover.', 'A set of short questions to help you discover where you are today.'],
    ['Step 02', 'Decode.', 'Take a deeper look at what may be influencing your blood pressure.'],
    ['Step 03', 'Decide.', 'Discover where to focus your efforts and what your next steps could be.'],
  ],
};

export const RESULTS = {
  eyebrow: 'Personalized insights',
  h2a: 'Know where you stand.',
  h2b: 'Know where to go next.',
  lead: "Upon completion, you'll receive your complimentary, personalized blood pressure assessment report, revealing:",
  bullets: [
    'Your personal assessment score',
    'What your answers reveal about your current situation',
    'Areas that deserve your immediate attention',
    'Recommended next steps tailored to you',
  ],
  close: 'No guesswork. No information overload. Just clarity on where to go from here.',
  sampleNote: 'Illustrative results only; not a validated clinical risk score.',
};

export const ABOUT = {
  photoName: 'Joel Polley, RN, BSN',
  photoRole: 'Health coach · Speaker · Author',
  h2: 'About Joel Polley, RN',
  opener: 'It happens.',
  paras: [
    "You've spent your life building a business, advancing your career or building wealth for retirement. Then one day, you get the news: your blood pressure is too high.",
    "Joel Polley works with business owners, executives and professionals ready to enjoy stable blood pressure readings so they can focus on their teams, influence and legacy without fear. Using his proven four-step process, Joel works with you toward your personal health goals — helping you stabilize your blood pressure naturally so you can reduce or even eliminate your need for medications, with your doctor's approval, and take back your future.",
    'With over two decades of nursing experience and more than 10 years of health coaching, Joel is a sought-after podcast guest, speaker, author and online educator whose simple message has resonated with and attracted over 500,000 followers across social media.',
  ],
  beliefLead: 'At the heart of his message is a simple belief: ',
  belief: 'The body was created to heal.',
  last: "Whether you've been battling unstable numbers for 20 years or you just got the news, this assessment is designed as a first step to guide you to freedom from high blood pressure.",
};

export const CLOSING = { h2: 'Take back your future. Naturally.' };

export const FOOTER = 'This assessment is for educational purposes only and is not intended to diagnose, treat or replace individualized medical care. Always consult your healthcare provider before making changes to prescribed medications.';
