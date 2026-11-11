// scripts/render-onboarding.mjs — render every Claudette onboarding email
// (every tier, deposit and paid-in-full, every follow-up, every nudge, the
// signed confirmation) to disk, plus one agreement PDF per tier, so Joel reads
// the exact text before anything ships. Sends nothing, writes no KV.
//
//   node scripts/render-onboarding.mjs [outDir]
//
// Default outDir: ~/Downloads/Claudette-Onboarding-Emails-<today>/

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import 'dotenv/config';

process.env.AGREEMENT_SIGN_SECRET ||= 'render-only-secret';
process.env.KV_REST_API_URL ||= 'http://localhost';
process.env.KV_REST_API_TOKEN ||= 'x';

const mod = await import('../api/_buyer-onboarding.js');
const { TIERS, buildDay0, buildStep, buildAgreementNudge, buildSignedConfirmation, buildAgreementPdf, signUrl, cuffClassroomLink } = mod;

const today = new Date().toISOString().slice(0, 10);
const out = process.argv[2] || path.join(os.homedir(), 'Downloads', `Claudette-Onboarding-Emails-${today}`);
fs.mkdirSync(out, { recursive: true });

const SAMPLE = { first: 'Marlene', last: 'Sample', email: 'marlene.sample@example.com' };
let n = 0;
const write = (name, m) => {
  fs.writeFileSync(path.join(out, `${name}.txt`), `SUBJECT: ${m.subject}\n\n${m.text}\n`);
  fs.writeFileSync(path.join(out, `${name}.html`), m.html);
  n += 1;
  console.log(`${name.padEnd(44)} ${m.subject}`);
};

const index = [];
for (const [tier, T] of Object.entries(TIERS)) {
  const variants = T.agreementTier ? [false, true] : [false];
  for (const paidInFull of variants) {
    const ctx = {
      ...SAMPLE, tier, paidInFull,
      classroomUrl: tier === 'cuff297' ? (cuffClassroomLink(SAMPLE.email) || 'https://bloodpressurerepair.com/classroom/?e=...&t=...') : null,
      signUrl: T.agreementTier ? signUrl(SAMPLE.email, tier) : null,
      agreementAttached: !!T.agreementTier,
    };
    const tag = T.agreementTier ? (paidInFull ? 'paid-in-full' : 'deposit-or-plan') : 'buyer';
    if (!T.skipDay0) write(`${tier}__day0__${tag}`, buildDay0(ctx));
    for (const s of T.schedule) write(`${tier}__${s.key}`, buildStep(ctx, s.key));
    if (T.agreementTier && paidInFull) {
      for (const k of [1, 2, 3]) write(`${tier}__nudge${k}`, buildAgreementNudge(ctx, k));
      write(`${tier}__signed-confirmation`, buildSignedConfirmation(ctx, {
        signedName: 'Marlene Sample', signedAt: new Date().toISOString(),
        plusOne: T.plusOneOnFull ? { name: 'Ruth Sample' } : null,
      }));
      const pdf = await buildAgreementPdf({ name: 'Marlene Sample', email: SAMPLE.email, tier, paidInFull: true });
      fs.writeFileSync(path.join(out, `${tier}__agreement-paid-in-full.pdf`), pdf);
      console.log(`${(tier + '__agreement-paid-in-full.pdf').padEnd(44)} ${pdf.length} bytes`);
    }
    index.push({ tier, paidInFull, tag });
  }
}
console.log(`\n${n} emails written to ${out}`);
