// api/tea-affiliate-checkout.js — embedded Stripe checkout for an affiliate's
// cloned tea page (Joel, 2026-11-10: David Chitate, 25%).
//
//   POST { affiliate, tier: 'one'|'three', ph_did?, utm? }
//   200  { clientSecret }
//   400  unknown affiliate or tier
//   410  { error:'sold_out' }      Shopify shows that bag sold out
//   503  { error:'stock_unavailable' } could not read Shopify stock (fail closed)
//
// Price is chosen server-side from `tier`, never from the client. Stock: the
// affiliate page sells the same shelf as hormoneteas.com, so it asks the
// Shopify storefront whether the variant is available and refuses when it is
// not. Note: these orders do NOT lower the Shopify inventory count.

import Stripe from 'stripe';
import { AFFILIATES, AFFILIATE_TEA_TIERS } from './_affiliates.js';
import { quoteShipping } from './_shipping-quote.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const PM_CONFIG_CARD_NO_LINK = process.env.STRIPE_PM_CONFIG_CARD_ONLY || 'pmc_1U4LDUHseZnO3rRZx9nEqowD';
const SHOPIFY_PRODUCT_JS = 'https://hormoneteas.com/products/steady.js';

// 2026-12-01 (Joel): "The challenge buyers can be offered the tea OTO 20% off."
// A promo is a buyer discount, not an affiliate: no commission, no ledger row.
// The price is still decided here, never by the page. /tea/challenge/ sends it.
const PROMOS = {
  cmlc20: { pct: 20, page: '/tea/challenge/' },
};

function clean(v, max) {
  return typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, max) : '';
}

async function variantAvailable(variantId) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 4000);
  try {
    const r = await fetch(SHOPIFY_PRODUCT_JS, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`shopify ${r.status}`);
    const p = await r.json();
    const v = (p.variants || []).find((x) => x.id === variantId);
    if (!v) throw new Error('variant missing');
    return Boolean(v.available);
  } finally {
    clearTimeout(t);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = req.body || {};
  const slug = clean(body.affiliate, 60);
  const promoKey = clean(body.promo, 20);
  const promo = PROMOS[promoKey];
  const aff = AFFILIATES[slug] || promo;
  const tier = AFFILIATE_TEA_TIERS[body.tier];
  const cents = promo ? Math.round(tier ? tier.cents * (100 - promo.pct) / 100 : 0) : tier?.cents;
  if (!aff || !tier) return res.status(400).json({ error: 'bad_request', message: 'Please refresh the page and try again.' });

  // 2026-11-11: shipping priced from the buyer's country (and ZIP in the US)
  // BEFORE the checkout opens. Stripe retired server-side shipping updates for
  // embedded Checkout, so the checkout is created with this one exact rate and
  // locked to that one country.
  const ship = quoteShipping({ tier: body.tier, country: body.country, zip: body.zip });
  if (body.quote_only) {
    return ship.error ? res.status(422).json({ error: 'no_quote', message: ship.error }) : res.status(200).json(ship);
  }
  if (ship.error) return res.status(422).json({ error: 'no_quote', message: ship.error });

  try {
    if (!(await variantAvailable(tier.shopifyVariant))) {
      return res.status(410).json({ error: 'sold_out', message: 'This bag is sold out right now. Please check back soon.' });
    }
  } catch (err) {
    console.error('tea-affiliate-checkout: stock read failed, refusing', err.message);
    return res.status(503).json({ error: 'stock_unavailable', message: 'Checkout is not available right now. Please try again in a minute.' });
  }

  const utmMeta = {};
  if (body.utm && typeof body.utm === 'object' && !Array.isArray(body.utm)) {
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
      const v = clean(body.utm[k], 120);
      if (v) utmMeta[k] = v;
    }
  }
  const phDid = clean(body.ph_did, 200);
  const siteUrl = process.env.VITE_SITE_URL || 'https://bpquiz.com';

  const metadata = {
    funnel: 'svutu-tea',
    offer: `tea-150-${body.tier}${promo ? `-${promoKey}` : ''}`,
    ...(promo ? { promo: promoKey, promo_pct: String(promo.pct) } : { affiliate: slug, affiliate_pct: String(aff.pct) }),
    ship_country: ship.country,
    ship_cents: String(ship.cents),
    ...(ship.country === 'US' ? { ship_zip3: String(body.zip).trim().slice(0, 3) } : {}),
    ...(phDid ? { ph_distinct_id: phDid } : {}),
    ...utmMeta,
  };

  try {
    const session = await stripe.checkout.sessions.create({
      ui_mode: 'embedded',
      payment_method_configuration: PM_CONFIG_CARD_NO_LINK,
      mode: 'payment',
      line_items: [{
        price_data: { currency: 'usd', unit_amount: cents, product_data: { name: promo ? `${tier.name}, challenge buyer 20% off` : tier.name } },
        quantity: 1,
      }],
      metadata,
      payment_intent_data: { metadata },
      shipping_address_collection: { allowed_countries: [ship.country] },
      shipping_options: [{
        shipping_rate_data: {
          type: 'fixed_amount',
          fixed_amount: { amount: ship.cents, currency: 'usd' },
          display_name: ship.service,
          delivery_estimate: { minimum: { unit: 'business_day', value: ship.days[0] }, maximum: { unit: 'business_day', value: ship.days[1] } },
        },
      }],
      customer_creation: 'always',
      return_url: `${siteUrl}${aff.page}?paid=1&session_id={CHECKOUT_SESSION_ID}`,
    });
    return res.status(200).json({ clientSecret: session.client_secret });
  } catch (err) {
    console.error('tea-affiliate-checkout: session create failed', err.message);
    return res.status(500).json({ error: 'checkout_failed', message: 'Checkout is not available right now. Please try again in a minute.' });
  }
}
