// api/_purge.js — the ONE place that knows how to remove a person.
//
// 2026-11-16, Joel: "I don't want them on a separate list I want them deleted
// everywhere immediately." Before this file an opt-out was a flag on one or
// two records, and every other store (cleanse list, masterclass sign-ups,
// waitlists, PREP list, queued emails) kept the address. Different senders
// read different stores, so opted-out people kept getting mail.
//
// What an opt-out does now:
//   NOT a customer  -> every record with their address is DELETED. No flag,
//                      no tombstone, no list. If they sign up again later
//                      they are a new subscriber (Joel's ruling, no lock).
//   A customer      -> order and coaching records must stay, and those
//                      records feed "past buyers" audiences. So their
//                      customer record is kept, marked unsubscribed, and the
//                      address stays in bwbp:neversend. They are deleted from
//                      every pure-marketing store like everyone else.
//   When in doubt   -> treat as a customer. Keeping a marked record is safe;
//                      deleting a customer's record is not reversible.
//
// Used by: api/unsubscribe.js, api/triangle-unsubscribe.js,
// api/resend-bounce.js (spam complaints), scripts/purge-everywhere.mjs.
// Add a new store that holds addresses? Add it HERE, nowhere else.

/** The lists minoritypossible-site/api/waitlist.js accepts (its LISTS object).
 *  Keys: set waitlist:<list>, record waitlist:<list>:<email>, first-seen
 *  waitlist:<list>:first:<email>. A new list there goes here the same day. */
export const MP_WAITLISTS = ['coach', 'money-in-message', 'cmlc', 'cuff', 'cuff-lead'];

/** 2026-12-07 (Joel: an opt-out is deleted everywhere): the 5-Day Challenge
 *  waitlist that api/challenge-signup.js writes (NEXT_COHORT.waitlistKey).
 *  Set challenge:waitlist:<key>, record challenge:waitlist:<key>:<email>.
 *  The lead-up emails read it, and before this an opt-out stayed on it.
 *  A new waitlistKey there goes here the same day (tests/purge-waitlists.test.mjs checks). */
export const CHALLENGE_WAITLISTS = ['sept-2026'];

/** Saved segments (sets of addresses) the challenge lead-up and birthday emails read. */
export const CMLC_SEGMENTS = ['waitlist', 'friday', 'masterclass', 'paused'];

/** Dated masterclass sign-ups (api/_masterclass-enroll.js): set
 *  masterclass:event:<YYYY-MM-DD>:members and record
 *  masterclass:event:<YYYY-MM-DD>:reg:<email>. The class emails read the set.
 *  The ids are dates, so a purge clears every date from 60 days back to 120
 *  days ahead in one pipelined request instead of scanning the whole store. */
export function masterclassEventIds(now = new Date(), back = 60, ahead = 120) {
  const day = 24 * 60 * 60 * 1000;
  const out = [];
  for (let i = -back; i <= ahead; i += 1) out.push(new Date(now.getTime() + i * day).toISOString().slice(0, 10));
  return out;
}
export const eventSets = (ids = masterclassEventIds()) => ids.map((d) => `masterclass:event:${d}:members`);
export const eventKeys = (e, ids = masterclassEventIds()) => ids.map((d) => `masterclass:event:${d}:reg:${e}`);

/** SREM one address from many sets. One request when the client pipelines
 *  (@vercel/kv does); one call per set otherwise (the test fakes). */
export async function sremAll(kv, sets, e) {
  if (typeof kv.pipeline === 'function') {
    const p = kv.pipeline();
    for (const s of sets) p.srem(s, e);
    await p.exec();
    return;
  }
  await Promise.all(sets.map((s) => kv.srem(s, e)));
}

/** Sets whose members are bare email addresses. */
export const MARKETING_SETS = [
  'cleanse:leads',
  'masterclass:members',
  'waitlist:masterclass',
  'prep:leads',
  'waitlist:app:members',
  // 2026-11-19: minoritypossible.com "email me when a new episode comes out" list
  // (written by minoritypossible-site/api/episodes.js, mailed by api/mp-episode-notify.js).
  'mp:episodes:subs',
  // 2026-11-19 (Joel: "Yes, same deploy"): the closed-offer waitlists written by
  // minoritypossible-site/api/waitlist.js were never in here, so an opt-out left
  // the person on them.
  ...MP_WAITLISTS.map((l) => `waitlist:${l}`),
  ...CHALLENGE_WAITLISTS.map((k) => `challenge:waitlist:${k}`),
  ...CMLC_SEGMENTS.map((s) => `cmlc921:seg:${s}`),
];

/** Per-person keys that exist only to market to someone. */
export const marketingKeys = (e) => [
  `cleanse:lead:${e}`,
  `cleanse:sent:${e}`,
  `masterclass:reg:${e}`,
  `waitlist:masterclass:rec:${e}`,
  `prep:lead:${e}`,
  `prep:sent:${e}`,
  `waitlist:app:${e}`,
  `tea:reviewask:${e}`,
  `mp:episodes:sub:${e}`,
  ...MP_WAITLISTS.flatMap((l) => [`waitlist:${l}:${e}`, `waitlist:${l}:first:${e}`]),
  ...CHALLENGE_WAITLISTS.map((k) => `challenge:waitlist:${k}:${e}`),
];

/** The subscriber records, plus the cut-off twins an old token bug created
 *  ("name@gmail" beside "name@gmail.com"). */
export const recordKeys = (e) => {
  const stem = e.slice(0, e.lastIndexOf('.'));
  return [`drip:${e}`, `bwbp:drip:${e}`, `drip:${stem}`, `bwbp:drip:${stem}`];
};

export const norm = (e) => String(e || '').trim().toLowerCase();

/** A subscriber record that shows money changed hands. */
export function looksPaid(rec) {
  if (!rec || typeof rec !== 'object') return false;
  return Boolean(rec.isPaidCustomer || rec.paidTier || rec.purchasedAt || rec.lastPurchaseAt
    || rec.lastPurchaseAmount || rec.isAllIn || rec.allInPurchasedAt || rec.upgradedAt
    || rec.buyerDay1Sent || rec.isCoachingApplicant || rec.skoolLtv);
}

/** KV-only customer check, cheap enough to run on an unsubscribe click. */
export async function isCustomer(kv, email, recs) {
  const e = norm(email);
  try {
    const records = recs || await kv.mget(`drip:${e}`, `bwbp:drip:${e}`);
    if (records.some(looksPaid)) return true;
    const [allin, cuff, intake] = await Promise.all([
      kv.exists(`bwbp:allin:${e}`),
      kv.sismember('cuff:buyers', e),
      kv.exists(`bwbp:assessment:${e}`),
    ]);
    if (allin || cuff || intake) return true;
    const [, upgrades] = await kv.scan('0', { match: `bwbp:upgrade:${e}:*`, count: 1000 });
    return upgrades.length > 0;
  } catch (err) {
    console.error('purge: customer check failed, treating as customer', err.message);
    return true;
  }
}

/**
 * Cancel anything already queued inside Resend for this person. A scheduled
 * send is frozen at the moment it is queued, so deleting the person from KV
 * does not stop it. Every bulk send writes `sched:<email>` = [message ids]
 * (see scripts/_send-bulk.mjs); this reads it, cancels each, and deletes it.
 * 422 and 404 mean "already sent or already cancelled", which is done.
 */
export async function cancelQueued(kv, email) {
  const e = norm(email);
  try {
    const ids = await kv.get(`sched:${e}`);
    if (!Array.isArray(ids) || !ids.length) return 0;
    const key = process.env.RESEND_API_KEY;
    let n = 0;
    if (key) {
      await Promise.all(ids.slice(0, 60).map(async (id) => {
        try {
          const r = await fetch(`https://api.resend.com/emails/${id}/cancel`, { method: 'POST', headers: { Authorization: `Bearer ${key}` } });
          if (r.ok || r.status === 422 || r.status === 404) n += 1;
        } catch { /* best effort */ }
      }));
    }
    if (n === ids.length || !key) await kv.del(`sched:${e}`);
    return n;
  } catch (err) {
    console.error('purge: queue cancel failed', err.message);
    return 0;
  }
}

/**
 * Remove one person. Never throws: an unsubscribe page must always confirm.
 * @returns {{ ok: boolean, customer: boolean, deleted: number, reason?: string }}
 */
export async function purgeEmail(kv, email, { reason = 'unsubscribe', customer } = {}) {
  const e = norm(email);
  if (!e || !e.includes('@')) return { ok: false, customer: false, deleted: 0, reason: 'bad_email' };
  try {
    const recs = await kv.mget(`drip:${e}`, `bwbp:drip:${e}`);
    const isCust = typeof customer === 'boolean' ? customer : await isCustomer(kv, e, recs);
    const now = new Date().toISOString();
    let deleted = 0;

    // Stop anything already on its way, before the address disappears.
    const cancelled = await cancelQueued(kv, e);

    // Pure-marketing stores go for everyone.
    await Promise.all(MARKETING_SETS.map((s) => kv.srem(s, e)));
    deleted += await kv.del(...marketingKeys(e));
    // Dated masterclass lists: one pipelined SREM, one DEL.
    await sremAll(kv, eventSets(), e);
    deleted += await kv.del(...eventKeys(e));

    if (isCust) {
      // Keep the customer record, marked. Create one if none exists so the
      // mark has somewhere to live.
      const [legacy, tri] = recs;
      const mark = { unsubscribed: true, optedIn: false, unsubscribedAt: now, unsubscribeReason: reason };
      await kv.set(`bwbp:drip:${e}`, { ...(tri || { email: e, source: 'customer-optout' }), ...mark });
      if (legacy) await kv.set(`drip:${e}`, { ...legacy, ...mark });
      const stem = e.slice(0, e.lastIndexOf('.'));
      deleted += await kv.del(`drip:${stem}`, `bwbp:drip:${stem}`);
      await kv.sadd('bwbp:neversend', e);
    } else {
      deleted += await kv.del(...recordKeys(e));
      await kv.srem('bwbp:neversend', e);
    }
    return { ok: true, customer: isCust, deleted, cancelled };
  } catch (err) {
    console.error('purge: failed', err.message);
    return { ok: false, customer: false, deleted: 0, reason: err.message };
  }
}
