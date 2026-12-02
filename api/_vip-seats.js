// VIP seat cap for the Dec 13-17, 2026 challenge (Joel 12-02: "limited spots, 30").
// Seats sold = paid Stripe checkouts on a VIP tier since this round opened
// (Nov 30, 2026 00:00 CST). Counted from Stripe itself, so every purchase
// moves the bar whether or not the buyer comes back to the page.
import Stripe from 'stripe';
import { kv } from '@vercel/kv';

export const VIP_CAP = 30;
export const ROUND_START = 1796018400; // 2026-11-30T00:00:00-06:00
export const VIP_TIERS = new Set(['cmlc-vip-97-tonight', 'cmlc-oct-vip']);
const CACHE_KEY = 'cmlc:2026-12-13:vip-seats';

export async function countVipSold(stripe = new Stripe(process.env.STRIPE_SECRET_KEY)) {
  let sold = 0;
  for await (const s of stripe.checkout.sessions.list({ created: { gte: ROUND_START }, status: 'complete', limit: 100 })) {
    const tier = (s.metadata && s.metadata.tier) || '';
    if (VIP_TIERS.has(tier) && s.payment_status === 'paid') sold += 1;
  }
  return sold;
}

// fresh=true skips the 60-second cache (used by the checkout guard).
export async function vipSeats({ fresh = false } = {}) {
  if (!fresh) {
    try { const hit = await kv.get(CACHE_KEY); if (hit && typeof hit.sold === 'number') return hit; } catch { /* cache down: count live */ }
  }
  const sold = await countVipSold();
  const out = { cap: VIP_CAP, sold, left: Math.max(0, VIP_CAP - sold) };
  try { await kv.set(CACHE_KEY, out, { ex: 60 }); } catch { /* noop */ }
  return out;
}
