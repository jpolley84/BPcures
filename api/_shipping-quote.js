// api/_shipping-quote.js — USPS shipping price for one tea order (Joel, 2026-11-11:
// "international shipping based on the address... shipping calculated accurately").
//
// US: USPS Ground Advantage Commercial, priced by zone from Fordsville, KY (423).
// Everywhere else: First-Class Package International Service Commercial, priced
// by the country's USPS price group. Rates live in _usps-rates.js (generated
// from USPS Notice 123, effective 2026-10-04).
//
// ⚠️ SHIP_OZ is the PACKED weight (tea + pouch + mailer). These are estimates
// until Joel weighs a packed order: 150 g of tea is 5.3 oz on its own. If a
// real packed weight crosses a tier, change it here; nothing else moves.

import { GA, FC, FC_TIERS, COUNTRY_GROUP, ZONES, ZONES5 } from './_usps-rates.js';

export const SHIP_OZ = { one: 10, three: 26 };

// Countries Stripe or US sanctions will not let us ship to, even though USPS lists them.
const BLOCKED = new Set(['CU', 'IR', 'KP', 'SY', 'RU', 'BY']);

export function shippableCountries() {
  return ['US', ...Object.keys(COUNTRY_GROUP).filter((c) => c !== 'US' && !BLOCKED.has(c))];
}

function zoneFor(zip) {
  const z5 = parseInt(String(zip).slice(0, 5), 10);
  for (const [a, b, zone] of ZONES5) if (z5 >= a && z5 <= b) return zone;
  const z3 = Math.floor(z5 / 100);
  for (const [a, b, zone] of ZONES) if (z3 >= a && z3 <= b) return zone;
  return null;
}

// -> { cents, service, days, country } or { error }
export function quoteShipping({ tier, country, zip }) {
  const oz = SHIP_OZ[tier];
  const cc = String(country || '').toUpperCase();
  if (!oz) return { error: 'Choose a bag size first.' };
  if (cc === 'US') {
    if (!/^\d{5}/.test(String(zip || '').trim())) return { error: 'Enter your 5-digit ZIP code to see shipping.' };
    const zone = zoneFor(String(zip).trim());
    if (!zone) return { error: 'We could not find that ZIP code. Please check it.' };
    const row = GA.find((r) => oz <= r[0]);
    const cents = row[1][Math.min(zone, 9) - 1];
    return { cents, service: 'USPS Ground Advantage', days: [2, 5], country: 'US', zone };
  }
  if (BLOCKED.has(cc)) return { error: 'Sorry, we cannot ship to that country.' };
  const group = COUNTRY_GROUP[cc];
  if (!group) return { error: 'Sorry, we cannot ship to that country yet.' };
  const col = FC_TIERS.findIndex((max) => oz <= max);
  if (col < 0) return { error: 'This order is too heavy to ship to that country.' };
  return { cents: FC[group][col], service: 'USPS First-Class Package International', days: [7, 21], country: cc, group };
}
