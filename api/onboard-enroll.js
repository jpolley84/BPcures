// api/onboard-enroll.js — enroll a buyer by hand (the $21,000 Healcation has
// no checkout; Activated is hand-sold since 2026-11-10; plus ones never pay).
//
// POST /api/onboard-enroll
//   Authorization: Bearer <CRON_SECRET>
//   { email, first, last, phone, tier, paidInFull, amountCents, source,
//     sourceId, paidText, balanceText, dryRun }
//
// tier: kit17 | cuff297 | sprint1997 | activated2000 | accelerator7500 | healcation21000
// dryRun: true renders Claudette's Day 0 and returns it without sending or
// writing anything. Run dryRun first, read the text, then send.
//
// To mark a paper signature by hand (she sent a photo of page 6):
// POST /api/agreement-sign  { token, mode: 'manual', signedName } with the
// same Authorization header. The token comes back from this endpoint.

import { isAuthorizedCron } from './_cron-auth.js';
import { enrollBuyer, TIERS, signToken } from './_buyer-onboarding.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!isAuthorizedCron(req)) return res.status(401).json({ error: 'Unauthorized' });
  const b = req.body || {};
  if (!TIERS[b.tier]) return res.status(400).json({ error: `tier must be one of ${Object.keys(TIERS).join(', ')}` });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(b.email || ''))) return res.status(400).json({ error: 'email required' });
  try {
    const out = await enrollBuyer({
      email: b.email,
      first: b.first || '',
      last: b.last || '',
      phone: b.phone || '',
      tier: b.tier,
      paidInFull: !!b.paidInFull,
      amountCents: Number.isFinite(Number(b.amountCents)) ? Number(b.amountCents) : null,
      source: b.source || 'manual',
      sourceId: b.sourceId || `manual:${new Date().toISOString().slice(0, 10)}`,
      paidText: b.paidText,
      balanceText: b.balanceText,
      dryRun: !!b.dryRun,
    });
    const token = TIERS[b.tier].agreementTier ? signToken(b.email, b.tier) : null;
    return res.status(200).json({ ...out, token });
  } catch (err) {
    console.error('onboard-enroll failed', err.message);
    return res.status(500).json({ error: err.message });
  }
}
