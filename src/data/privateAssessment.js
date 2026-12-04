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
  // 2026-12-03 (Joel): "verbatim the copy she created" = Annie's ~/Downloads/BPQuiz-Landing-Page-V7.1.html.
  blindspots: 'Discover your blood pressure blind spots.',
  intro: 'Answer a few short questions to uncover what you may be overlooking and receive a personalized report showing where to focus your efforts for more stable blood pressure.',
  cta: 'Discover My Blood Pressure Blind Spots',
  // Annie's note in V7.1: "Confirm 12 questions and under 4 minutes against actual quiz before publishing."
  // Quiz has 7 questions (src/data/triggerQuestions.js), so 12 became 7. Joel 12-03 to confirm.
  micro: '7 short questions · Under 4 minutes',
  micro2: 'Complimentary · Personalized report · Nurse-guided',
  videoLabel: 'A personal welcome from Joel',
  name: 'Joel Polley, RN, BSN',
  credential: 'Over two decades of clinical nursing experience',
};

export const FEATURED_HEADING = 'Featured in articles & podcasts';

export const FEATURED = [
  { cls: 'thrive', name: 'Thrive Global', href: 'https://community.thriveglobal.com/your-blood-pressure-number-is-not-the-problem/' },
  { cls: 'advisor', name: 'THE ADVISOR', sub: 'WITH STACEY CHILLEMI', href: 'https://podcasts.apple.com/ph/podcast/blood-pressure-pills-dont-fix-the-cause/id1650329251?i=1000799793562' },
  { cls: 'beyond', name: 'Beyond', span: 'the Draft', label: 'Beyond the Draft', href: 'https://www.iheart.com/podcast/1333-beyond-the-draft-329653257/episode/beyond-the-numbers-what-20-years-347747387/' },
  { cls: 'peale', name: 'The Peale Appeal', href: 'https://lifelovesmovement.wordpress.com/2026/06/19/episode-116-the-3-pressures-in-your-blood-pressure-with-braveworks-rn-founder-joel-polley-rn/' },
  { cls: 'trail', name: 'HEALTH & WELLNESS', sub: 'TRAILBLAZERS', label: 'Health & Wellness Trailblazers', href: 'https://podscan.fm/podcasts/health-and-wellness-trailblazers/episodes/genetics-write-the-recipe-but-lifestyle-bakes-the-cake-with-joel-polley' },
  { cls: 'goout', name: 'Go', span: 'Out', after: 'Living', label: 'GoOutLiving', href: 'https://gooutliving.buzzsprout.com/2628015/episodes/19617870-the-real-cause-of-high-blood-pressure' },
  { cls: 'healthy', name: 'Healthy Mind,', span: 'Healthy Life', label: 'Healthy Mind, Healthy Life', href: 'https://www.ivoox.com/en/hormones-and-blood-pressure-a-simple-triangle-for-audios-mp3_rf_182883432_1.html' },
  { cls: 'wellness', name: 'Wellness ', span: 'Reimagined', label: 'Wellness Reimagined', href: 'https://podcastrepublic.net/podcast/1831347920' },
  { cls: 'healing', name: 'HEALING', sub: 'MINDSET', label: 'Healing Mindset', href: 'https://music.amazon.co.uk/podcasts/c54d4b63-5cf9-4bfb-b635-f7b31b46f543/episodes/175bdce5-42bc-452d-8d55-b4646b26c762/healing-mindset-healing-the-healer%27s-mindset-joel-polley-on-caregiving-without-losing-yourself' },
];

export const POSITION = {
  h2: "You're looking for solutions, not more health information.",
  paras: [
    "This isn't another quiz about eating more vegetables or drinking more water.",
    "It's designed for people who are ready to do something about their high blood pressure, not pile more health information onto an already busy schedule.",
    "We'll take a closer look at where you are today, what may be standing between you and more stable blood pressure, and help you identify a clear path forward.",
  ],
  // Annie's V7.1 monitor photo and caption (2026-12-04).
  photoAlt: 'Illustrative image of a digital upper-arm blood pressure monitor and cuff displaying 118 over 76 mmHg',
  photoNote: 'A clear report. Focused next steps. No information overload.',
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
  // Back report sheet (Annie V7.1). Insight lines render blurred; screen readers get `sr`.
  sheetTitle: 'Your Blood Pressure Blind Spots',
  sheetItems: [
    ['Your overlooked opportunities', 'Your demanding schedule may be interfering with your body’s ability to recover.'],
    ['Where your efforts could be better spent', 'You’re already making healthy choices, but other contributing factors may be worth addressing.'],
    ['Your recommended next steps', 'Discover what to prioritize and what support may be appropriate for you.'],
  ],
  sheetSr: 'Personalized insight revealed in your completed assessment.',
  sheetFoot: 'Your insights are revealed after the assessment.',
};

export const ABOUT = {
  photoName: 'Joel Polley, RN, BSN',
  photoRole: 'Health coach · Speaker · Author',
  credentials: [['20+', 'Years in', 'nursing'], ['10+', 'Years of', 'coaching'], ['500K+', 'Social media', 'followers']],
  h2: 'About Joel Polley, RN',
  opener: 'It happens.',
  paras: [
    "You've spent your life building a business, advancing your career or building wealth for retirement. Then one day, you get the news: your blood pressure is too high.",
    'Joel knows that story personally.',
    "Years of working night shifts in the ER and ICU, navigating intense situations and carrying the responsibility of other people's lives eventually took a toll on his own health. Joel found himself struggling with his weight, his blood pressure and his confidence.",
    'As he fought to get his health back on track so he could continue to be there for his family and create a lasting legacy, he realized something was missing from the care he had been providing his patients for years.',
    'That realization became his mission.',
    'Today, Joel uses his proven four-step process as he works with business owners, executives and professionals ready to enjoy stable blood pressure readings so they can focus on their impact, influence and legacy without fear.',
    'With over two decades of nursing experience and more than 10 years of health coaching, Joel is a sought-after podcast guest, speaker, author and online educator whose simple message has resonated with and attracted over 500,000 followers across social media.',
  ],
  beliefLead: 'At the heart of his message is a simple belief: ',
  belief: 'The body was created to heal.',
  last: "Whether you've been battling unstable numbers for 20 years or you just got the news, this assessment is designed as a first step to guide you toward freedom from high blood pressure.",
};

export const CLOSING = { h2: 'Take back your future. Naturally.', urgency: 'Don’t wait for your numbers to get worse to find out what you could be missing.' };

export const PRIVACY = { lead: 'Your privacy matters.', before: ' Before sharing your answers, review our ', link: 'Privacy Policy', after: ' to understand how your information is collected and used.' };

export const FOOTER = 'This assessment is for educational purposes only and is not intended to diagnose, treat or replace individualized medical care. Always consult your healthcare provider before making changes to prescribed medications.';
