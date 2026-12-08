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

const WEIGHTS = { cookbook: 40, boomers: 30, tea: 20, call: 10 };
const CALLS_PER_NIGHT = 5;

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

    let prize = pick(WEIGHTS);
    if (prize === 'call') {
      const capKey = `gift:calls:${nightKey()}`;
      const n = await kv.incr(capKey);
      if (n === 1) await kv.expire(capKey, 60 * 60 * 48);
      if (n > CALLS_PER_NIGHT) {
        const { call, ...rest } = WEIGHTS;
        prize = pick(rest);
      }
    }

    // NX: if two spins race for one email, the first write wins and both get it.
    const record = { email, name, prize, spunAt: new Date().toISOString(), source: clean(body.source, 40) || 'gift-wheel' };
    const set = await kv.set(key, record, { nx: true });
    if (!set) {
      const won = await kv.get(key);
      return res.status(200).json({ ok: true, prize: won?.prize || prize, already: true });
    }
    await kv.sadd('gift:spinners', email);
    return res.status(200).json({ ok: true, prize, already: false });
  } catch (err) {
    console.error('gift-spin: storage failed', err.message);
    return res.status(500).json({ ok: false, error: 'Something went wrong. Please try again in a minute.' });
  }
}
