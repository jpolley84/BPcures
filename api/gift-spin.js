// api/gift-spin.js — the end-of-masterclass gift wheel at bpquiz.com/gift.
//
// 2026-12-07 (Joel): "everyone that stays to the end of my presentation ...
// a wheel that spins, they get one spin for sticking around to the end."
//
//   POST { name?, email }
//   200  { ok:true, prize, already }   prize is one of PRIZE_KEYS
//   400  { ok:false, error }           bad email
//   405 / 500
//
// The prize is picked HERE, never by the page. One spin per email: a second
// spin from the same email returns the first prize (already:true). The 1:1 call
// is capped per night (Central time) so Joel's calendar cannot be flooded.
// Sends NO email. Stores gift:spin:<email> and adds the email to gift:spinners.

import { kv } from '@vercel/kv';
import { looksLikeValidEmail } from './_email-validation.js';

// 2026-12-08 (Joel): "a grand prize on there that includes everything on the
// wheel" ... "I want everyone to win the grand prize but make it a nail biter."
// grand = cookbook + book + 20% tea + FREE 1:1 consult. Every spin wins it; the
// page does the near-miss landing. No caps (Joel 12-08: take the caps line off).
const PRIZE = 'grand';

// The gift email (Claudette) stays OFF until Joel approves its exact text and
// GIFT_EMAIL_ON=1 is set in Vercel. Sent once, on the first spin only.
import { renderClaudette, sendClaudette } from './_claudette.js';
const CALL_URL = 'https://calendly.com/braveworksrn/coaching-fit-call?utm_source=bpquiz&utm_medium=gift-email';
export function giftEmail(first) {
  const { text, html } = renderClaudette({
    first,
    paragraphs: [
      "You stayed to the end of Joel's class and won the grand prize. Here is everything in one place so you don't lose it.",
      '',
      'YOUR FREE 1:1 CONSULT WITH JOEL',
      '',
      'A $500 value. Pick a time that works for you:',
      CALL_URL,
      '',
      'YOUR COOKBOOK',
      '',
      'Cook for Life, plant-based meals that help your blood pressure:',
      'https://bpquiz.com/downloads/bonuses/cook-for-life-cookbook.pdf',
      '',
      'YOUR BOOK, OVERMEDICATED BOOMERS',
      '',
      'https://bpquiz.com/downloads/overmedicated-boomers.pdf',
      '',
      'YOUR TEA DISCOUNT',
      '',
      'Your 20% off SVUTU Steady is already applied on this page. No code needed:',
      'https://bpquiz.com/tea/challenge/?from=gift',
      '',
      'Know someone who needs this? Send them to Joel\'s next free class so they can spin too:',
      'https://bpquiz.com/masterclass/?ref=gift',
    ],
  });
  return { subject: 'Your grand prize from Joel\'s class', text, html };
}

function clean(v, max) {
  return typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, max) : '';
}

function pick(weights) {
  const entries = Object.entries(weights);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [k, w] of entries) { if ((r -= w) < 0) return k; }
  return entries[0][0];
}

function nightKey(now = new Date()) {
  // YYYY-MM-DD in Central time, so one class night is one bucket.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });
  const body = req.body || {};
  const email = clean(body.email, 200).toLowerCase();
  const name = clean(body.name, 80);
  if (!looksLikeValidEmail(email)) return res.status(400).json({ ok: false, error: 'Please enter a valid email.' });

  try {
    const key = `gift:spin:${email}`;
    const prior = await kv.get(key);
    if (prior && prior.prize) return res.status(200).json({ ok: true, prize: prior.prize, already: true });

    const prize = PRIZE;

    // NX: if two spins race for one email, the first write wins and both get it.
    const record = { email, name, prize, spunAt: new Date().toISOString(), source: clean(body.source, 40) || 'gift-wheel' };
    const set = await kv.set(key, record, { nx: true });
    if (!set) {
      const won = await kv.get(key);
      return res.status(200).json({ ok: true, prize: won?.prize || prize, already: true });
    }
    await kv.sadd('gift:spinners', email);
    if (process.env.GIFT_EMAIL_ON === '1') {
      try {
        const mail = giftEmail(name);
        await sendClaudette({ to: email, subject: mail.subject, text: mail.text, html: mail.html, campaign: 'gift-wheel-grand' });
      } catch (err) {
        console.warn('gift-spin: gift email failed (non-fatal)', err.message);
      }
    }
    return res.status(200).json({ ok: true, prize, already: false });
  } catch (err) {
    console.error('gift-spin: storage failed', err.message);
    return res.status(500).json({ ok: false, error: 'Something went wrong. Please try again in a minute.' });
  }
}
