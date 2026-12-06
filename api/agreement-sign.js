// api/agreement-sign.js — the coaching agreement sign page.
//
// GET  /api/agreement-sign?t=<token>   the page: who, what, the typed-name
//                                      signature, and (plus-one tiers) the
//                                      plus one's name, email and phone.
// POST /api/agreement-sign             { token, signedName, agree: true,
//                                        plusOneName, plusOneEmail, plusOnePhone }
//                                      records the signature, emails the signed
//                                      copy (Claudette) and notifies Joel.
// POST with Authorization: Bearer CRON_SECRET and mode: 'manual' marks a paper
// signature (photo of page 6) without the buyer visiting the page.
//
// The token is an HMAC of email|tier (see _buyer-onboarding.js), so a link
// only ever signs for the person it was mailed to. Signing twice is a no-op.
// The PDF the buyer received is the agreement; this page is the signature
// record (name, time, IP, user agent) and the plus-one intake.

import { isAuthorizedCron } from './_cron-auth.js';
import { verifyToken, getRecord, markSigned, buildAgreementPdf, TIERS } from './_buyer-onboarding.js';
import { TIER_PRICES } from './_coaching-agreement.js';

const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function page({ title, body }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
  body{margin:0;background:#f6f7f4;color:#1b2430;font-family:-apple-system,Segoe UI,Arial,sans-serif;line-height:1.6}
  main{max-width:640px;margin:0 auto;padding:36px 20px 60px}
  h1{font-size:26px;margin:0 0 6px;color:#112d4d}
  .k{font-size:12px;letter-spacing:.08em;font-weight:700;color:#5a6b55;text-transform:uppercase;margin:26px 0 8px}
  .card{background:#fff;border:1px solid #e1e4dc;border-radius:12px;padding:20px 22px;margin:14px 0}
  label{display:block;font-weight:700;margin:14px 0 6px;font-size:15px}
  input{width:100%;box-sizing:border-box;padding:12px 14px;font-size:17px;border:1px solid #b9c0b4;border-radius:8px}
  .chk{display:flex;gap:12px;align-items:flex-start;margin:18px 0}
  .chk input{width:22px;height:22px;margin-top:3px}
  button{background:#112d4d;color:#fff;border:0;border-radius:10px;padding:16px 22px;font-size:18px;font-weight:700;width:100%;cursor:pointer}
  .muted{color:#5a6b55;font-size:14px}
  .ok{background:#eef5ea;border-color:#b7cfae}
</style></head><body><main>${body}</main></body></html>`;
}

export function fillLine(rec, T) {
  // Seeded legacy records (scripts/seed-legacy-sign-records.mjs) carry the
  // exact lines printed on that person's PDF.
  if (rec.plusOneOf) return `Your seat is included as ${rec.plusOneOf}'s plus one. You pay nothing.`;
  if (rec.paidText) return `${rec.paidText.replace(/\s*\(paid in full\)$/, '')}, paid in full. No balance.`;
  if (rec.paidInFull) return `${T.price}, paid in full. No balance.`;
  const P = TIER_PRICES[T.agreementTier];
  if (Number.isFinite(rec.amountCents) && rec.amountCents > 0 && P) {
    const paid = rec.amountCents / 100;
    return `$${paid.toLocaleString('en-US')} paid so far toward ${T.price}; the remaining $${(P.fee - paid).toLocaleString('en-US')} is due on the plan you chose.`;
  }
  return `${T.price}, on the payment plan you chose at enrollment.`;
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const v = verifyToken(req.query?.t);
    if (!v) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(400).send(page({ title: 'Link not recognized', body: '<h1>This link is not recognized.</h1><p>Reply to Claudette\'s email and she sends you a fresh one.</p>' }));
    }
    const T = TIERS[v.tier];
    const rec = (await getRecord(v.email)) || { email: v.email, tier: v.tier };
    const first = rec.first || '';
    if (req.query?.pdf === '1') {
      // The person's own agreement, the same PDF the email carries, to read before signing.
      const buf = await buildAgreementPdf({ name: [rec.first, rec.last].filter(Boolean).join(' '), email: v.email, tier: v.tier, paidInFull: rec.paidInFull, amountCents: rec.amountCents, paidText: rec.paidText, balanceText: rec.balanceText });
      if (!buf) return res.status(404).send('No agreement for this program.');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="Coaching-Agreement.pdf"');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(buf);
    }
    // No plus-one card for a plus one, or for a buyer whose plus one is already known.
    const plusOne = !rec.plusOneOf && !rec.plusOneNamed && (T.plusOneAlways || (T.plusOneOnFull && rec.paidInFull));
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (rec.agreementSignedAt) {
      return res.status(200).send(page({
        title: 'Already signed',
        body: `<h1>Already signed, ${esc(first) || 'thank you'}.</h1><div class="card ok"><p>Your ${esc(T.short)} agreement was signed on ${esc(new Date(rec.agreementSignedAt).toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'long', timeStyle: 'short' }))} Central as <strong>${esc(rec.signedName || '')}</strong>. Your signed copy is in your email.</p>${rec.plusOne && rec.plusOne.name ? `<p>Your plus one on file: <strong>${esc(rec.plusOne.name)}</strong>.</p>` : ''}<p class="muted">Anything to change? Reply to Claudette\'s email.</p></div>`,
      }));
    }
    const body = `
<h1>Sign your ${esc(T.short)} agreement</h1>
<p class="muted">${esc(first ? `${first}, ` : '')}this takes about one minute. The full agreement is the PDF attached to Claudette's email; this page records your signature.</p>
<div class="card">
  <div class="k">What you are signing</div>
  <p><strong>${esc(T.name)}</strong> with BraveWorks RN (Joel Polley, RN).<br>${esc(fillLine(rec, T))}</p>
  ${rec.plusOneNamed ? `<p>Your plus one, <strong>${esc(rec.plusOneNamed)}</strong>, gets their own copy to sign.</p>` : ''}
  <p><a href="/api/agreement-sign?t=${esc(encodeURIComponent(req.query.t))}&amp;pdf=1" target="_blank" rel="noopener" style="color:#112d4d;font-weight:700">Read the full agreement (PDF)</a></p>
  <p class="muted">The agreement covers the program, payment, the refund terms, and the Important Health Notice: this is education and lifestyle support alongside your doctor, never instead of them. Your doctor makes every decision about your medication.</p>
</div>
<form method="POST" action="/api/agreement-sign" id="f">
  <input type="hidden" name="token" value="${esc(req.query.t)}">
  <div class="card">
    <div class="k">Your signature</div>
    <label for="signedName">Type your full legal name</label>
    <input id="signedName" name="signedName" required maxlength="120" autocomplete="name" placeholder="${esc(first ? `${first} ...` : 'First Last')}">
    <div class="chk"><input type="checkbox" id="agree" name="agree" value="1" required><label for="agree" style="margin:0;font-weight:500">I have read the agreement attached to my email, including the Important Health Notice, and I agree to it. Typing my name here is my signature.</label></div>
  </div>
  ${plusOne ? `
  <div class="card">
    <div class="k">Your plus one</div>
    <p class="muted">${T.plusOneAlways ? 'Your Healcation includes a plus one.' : 'Paying in full gave you a free seat for someone you choose.'} Name them now, or leave this blank and reply to Claudette later.</p>
    <label for="plusOneName">Their full name</label>
    <input id="plusOneName" name="plusOneName" maxlength="120">
    <label for="plusOneEmail">Their email</label>
    <input id="plusOneEmail" name="plusOneEmail" type="email" maxlength="160">
    <label for="plusOnePhone">Their mobile number</label>
    <input id="plusOnePhone" name="plusOnePhone" maxlength="40" inputmode="tel">
  </div>` : ''}
  <button type="submit">Sign the agreement</button>
  <p class="muted">You get a signed copy by email right away. Questions first? Reply to Claudette's email and Joel answers them himself.</p>
</form>`;
    return res.status(200).send(page({ title: `Sign: ${T.name}`, body }));
  }

  if (req.method === 'POST') {
    // Vercel parses JSON and urlencoded bodies into req.body.
    const b = req.body || {};
    const manual = b.mode === 'manual';
    if (manual && !isAuthorizedCron(req)) return res.status(401).json({ error: 'Unauthorized' });
    const v = verifyToken(b.token);
    if (!v) return res.status(400).json({ error: 'Link not recognized' });
    if (!manual && String(b.agree) !== '1' && b.agree !== true && b.agree !== 'on') return res.status(400).json({ error: 'Please tick the box to agree' });
    const signedName = String(b.signedName || '').trim();
    if (signedName.length < 3) return res.status(400).json({ error: 'Please type your full name' });
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    const ua = String(req.headers['user-agent'] || '');
    try {
      const out = await markSigned({
        email: v.email, tier: v.tier, signedName: manual ? `${signedName} (paper, recorded by staff)` : signedName,
        plusOne: { name: b.plusOneName, email: b.plusOneEmail, phone: b.plusOnePhone },
        ip, ua,
      });
      if (manual || (req.headers['content-type'] || '').includes('application/json')) return res.status(200).json({ ok: true, already: !!out.already });
      const T = TIERS[v.tier];
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(page({
        title: 'Signed',
        body: `<h1>Signed. Thank you, ${esc(out.rec.first || signedName.split(' ')[0])}.</h1><div class="card ok"><p>Your ${esc(T.short)} agreement is on file as of today, and your signed copy is on its way to your inbox.</p>${out.rec.plusOne && out.rec.plusOne.name ? `<p>Your plus one, <strong>${esc(out.rec.plusOne.name)}</strong>, is noted. Claudette sends them their own welcome.</p>` : ''}<p class="muted">You can close this page.</p></div>`,
      }));
    } catch (err) {
      console.error('agreement-sign failed', err.message);
      return res.status(500).json({ error: 'Could not record the signature. Reply to Claudette\'s email and she records it by hand.' });
    }
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
