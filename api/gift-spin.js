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
// wheel." grand = cookbook + book + 20% tea + FREE 1:1 consult. Rare and capped.
const WEIGHTS = { cookbook: 38, boomers: 30, tea: 20, call: 10, grand: 2 };
// Per-night caps (Central). grand holds a call too, so it counts against calls.
const CAPS = { call: 5, grand: 1 };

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

    // Draw; if the prize is over tonight's cap, drop it from the pool and draw again.
    const pool = { ...WEIGHTS };
    const night = nightKey();
    let prize;
    for (;;) {
      prize = pick(pool);
      if (!CAPS[prize]) break;
      const capKey = `gift:${prize === 'call' ? 'calls' : prize}:${night}`;
      const n = await kv.incr(capKey);
      if (n === 1) await kv.expire(capKey, 60 * 60 * 48);
      let ok = n <= CAPS[prize];
      if (ok && prize === 'grand') {
        // The grand prize includes a call, so it also needs a call slot.
        const c = await kv.incr(`gift:calls:${night}`);
        if (c === 1) await kv.expire(`gift:calls:${night}`, 60 * 60 * 48);
        ok = c <= CAPS.call;
      }
      if (ok) break;
      delete pool[prize];
      if (prize === 'call') delete pool.grand;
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
