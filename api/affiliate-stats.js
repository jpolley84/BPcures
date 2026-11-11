// api/affiliate-stats.js — an affiliate's own sales (Joel, 2026-11-10).
//
//   GET ?a=<slug>&key=<key>  ->  { name, pct, orders[], totals }
//
// The key is KV affiliate:<slug>:key (set by hand, never in git). Orders come
// from KV affiliate:<slug>:orders (written by recordTeaSale in
// triangle-webhook.js). Each order is checked against Stripe so a refunded
// sale shows as refunded and earns no commission. No buyer email or address
// is returned: first name and state only.

import Stripe from 'stripe';
import { kv } from '@vercel/kv';
import { AFFILIATES } from './_affiliates.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const slug = String(req.query.a || '');
  const key = String(req.query.key || '');
  const aff = AFFILIATES[slug];
  if (!aff || !key) return res.status(404).json({ error: 'not_found' });

  let want;
  try {
    want = await kv.get(`affiliate:${slug}:key`);
  } catch (err) {
    return res.status(503).json({ error: 'unavailable' });
  }
  if (!want || String(want) !== key) return res.status(404).json({ error: 'not_found' });

  let rows = [];
  try {
    rows = (await kv.lrange(`affiliate:${slug}:orders`, 0, 499)) || [];
  } catch (err) {
    return res.status(503).json({ error: 'unavailable' });
  }
  const orders = rows.map((r) => (typeof r === 'string' ? JSON.parse(r) : r));

  // Refund check, 8 at a time.
  for (let i = 0; i < orders.length; i += 8) {
    await Promise.all(orders.slice(i, i + 8).map(async (o) => {
      try {
        const s = await stripe.checkout.sessions.retrieve(o.sessionId, { expand: ['payment_intent.latest_charge'] });
        const ch = s.payment_intent && s.payment_intent.latest_charge;
        const refunded = ch && typeof ch === 'object' ? ch.amount_refunded || 0 : 0;
        o.refundedCents = refunded;
        const paid = o.paidCents || o.amountCents;
        o.status = refunded >= paid ? 'refunded' : refunded > 0 ? 'part refunded' : 'paid';
      } catch {
        o.status = 'paid';
        o.refundedCents = 0;
      }
      // amountCents is the tea only (no shipping). A refund comes off the
      // whole payment, so take the same share off the tea.
      const paidAll = o.paidCents || o.amountCents;
      const keep = paidAll > 0 ? Math.max(0, 1 - (o.refundedCents || 0) / paidAll) : 0;
      const net = Math.round(o.amountCents * keep);
      o.netCents = net;
      o.commissionCents = Math.round(net * (o.pct || aff.pct) / 100);
      delete o.sessionId;
    }));
  }
  orders.sort((x, y) => (x.at < y.at ? 1 : -1));

  const totals = orders.reduce((t, o) => {
    if (o.status !== 'refunded') t.orders += 1;
    t.salesCents += o.netCents;
    t.commissionCents += o.commissionCents;
    return t;
  }, { orders: 0, salesCents: 0, commissionCents: 0 });

  return res.status(200).json({ name: aff.name, pct: aff.pct, page: `https://bpquiz.com${aff.page}`, orders, totals });
}
