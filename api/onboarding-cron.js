// api/onboarding-cron.js — daily: Claudette's scheduled buyer follow-ups, the
// unsigned-agreement reminders (days 2, 5, 10) and the day-14 escalation to
// Joel. Reads onboard:index, writes back each record it touched.
//
// GET /api/onboarding-cron            Vercel cron (Authorization: Bearer CRON_SECRET)
// GET /api/onboarding-cron?dry=1      plan only, sends nothing
//
// Schedule (vercel.json): 14:00 UTC daily = 8 AM Central, after reconcile-purchases.

import { isAuthorizedCron } from './_cron-auth.js';
import { runOnboardingCron } from './_buyer-onboarding.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!isAuthorizedCron(req)) return res.status(401).json({ error: 'Unauthorized' });
  const dryRun = String(req.query?.dry || '') === '1';
  try {
    const report = await runOnboardingCron({ dryRun });
    return res.status(200).json({ ok: true, dryRun, ...report });
  } catch (err) {
    console.error('onboarding-cron failed', err.message);
    return res.status(500).json({ error: err.message });
  }
}
