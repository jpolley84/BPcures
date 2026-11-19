// api/mp-episode-notify.js — Minority Possible "a new episode is out" email (2026-11-19).
// The rules, the copy, and the tests live in api/_mp-episodes.js and
// tests/mp-episode-notify.test.mjs. This file only wires in KV, the feed, the never-send
// guard, the signed unsubscribe link, and Resend.
//
// Sends ONLY when MP_EPISODE_NOTIFY_ARMED=1 is set in production (Joel's go). Without it,
// every call, the cron included, is a dry run that reports what would go out.
//
// Dry run:  GET (cron auth)                                        -> counts + 2 samples
// Manual:   GET ?mode=send + header x-confirm: SEND-MP-EPISODE     (still needs ARMED)
// Cron:     GET ?cron=1   (vercel.json: Mondays 00:10 and 03:10 UTC = Sundays 6:10 and
//                          9:10 PM Central Standard Time, after the 6:00 PM release)

import { kv } from '@vercel/kv';
import { Resend } from './_resend.js';
import { isAuthorizedCron } from './_cron-auth.js';
import { neverSendGuard } from './_never_send.js';
import { unsubUrl, REPLY } from './_cohort-broadcast.js';
import { FEED_URL, runEpisodeNotify } from './_mp-episodes.js';

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  if (!isAuthorizedCron(req)) return res.status(401).json({ error: 'unauthorized' });

  const armed = process.env.MP_EPISODE_NOTIFY_ARMED === '1';
  const cronMode = req.query?.cron === '1';
  const manualSend = req.query?.mode === 'send' && req.headers['x-confirm'] === 'SEND-MP-EPISODE';
  const sending = armed && (cronMode || manualSend);

  let feedXml;
  try {
    const r = await fetch(FEED_URL, { headers: { 'User-Agent': 'bpquiz-mp-episode-notify' } });
    if (!r.ok) throw new Error(`feed HTTP ${r.status}`);
    feedXml = await r.text();
  } catch (err) {
    return res.status(502).json({ error: 'podcast feed unavailable; nothing sent', detail: err.message });
  }

  let guard;
  try { guard = await neverSendGuard(); }
  catch (err) { return res.status(500).json({ error: 'never-send list unavailable; refusing to send', detail: err.message }); }

  let resend = null;
  if (sending) {
    if (!process.env.RESEND_API_KEY) return res.status(500).json({ error: 'RESEND_API_KEY missing' });
    resend = new Resend(process.env.RESEND_API_KEY);
  }

  try {
    const out = await runEpisodeNotify({
      kvc: kv,
      feedXml,
      guard,
      unsubUrl,
      nowMs: Date.now(),
      sending,
      send: async (payload) => {
        const { error } = await resend.emails.send({ ...payload, replyTo: REPLY });
        if (error) throw new Error(error.message || String(error));
      },
    });
    return res.status(200).json({ ...out, armed, trigger: cronMode ? 'cron' : manualSend ? 'manual' : 'dry' });
  } catch (err) {
    return res.status(500).json({ error: 'run failed', detail: err.message });
  }
}
