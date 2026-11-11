// api/_affiliates.js — tea affiliates (Joel, 2026-11-10).
//
// Each affiliate gets a cloned tea page (public/tea/<page>/) whose embedded
// Stripe checkout stamps metadata.affiliate = <slug>. The sale is a normal
// Steady sale (funnel:'svutu-tea', so every webhook skip list already knows
// it). recordTeaSale in triangle-webhook.js also files it in
// KV affiliate:<slug>:orders, which api/affiliate-stats.js reads for the
// affiliate's own sales page. The stats page key lives in KV
// affiliate:<slug>:key (never in git).
//
// To add an affiliate: add a row here, clone public/tea/david/ to a new
// folder with its AFF slug, and set the KV key.

export const AFFILIATES = {
  'david-chitate': { name: 'David Chitate', pct: 25, page: '/tea/david/' },
};

// Same 150 g Steady bag and prices as hormoneteas.com/products/steady.
// Charged as inline price_data, so no Stripe price object exists for these.
// The item names state the grams on purpose: _pouch-size.js reads them so the
// packing list says 150 g and the 100 g stock counter is never touched.
export const AFFILIATE_TEA_TIERS = {
  one: { cents: 6000, qty: 1, name: 'SVUTU Steady, 1-Month Supply (150g pouch)', shopifyVariant: 50610437751007 },
  three: { cents: 15000, qty: 3, name: 'SVUTU Steady, 90-Day Ritual (3 pouches, 150g each)', shopifyVariant: 50610437783775 },
};

export function commissionCents(amountCents, slug) {
  const a = AFFILIATES[slug];
  return a ? Math.round((amountCents || 0) * a.pct / 100) : 0;
}
