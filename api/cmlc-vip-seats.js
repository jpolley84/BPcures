// GET /api/cmlc-vip-seats -> { cap, sold, left } for the VIP seat bar.
import { vipSeats } from './_vip-seats.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
  try {
    return res.status(200).json(await vipSeats());
  } catch (err) {
    console.error('cmlc-vip-seats', err.message);
    return res.status(503).json({ error: 'unavailable' });
  }
}
