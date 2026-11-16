// Resend webhook handler — auto-suppress on bounce + alert on complaint.
//
// Setup (one-time, manual): in the Resend dashboard → Webhooks → Add endpoint:
//   URL:    https://bpquiz.com/api/resend-bounce
//   Events: email.bounced, email.complained, email.delivered (delivered for telemetry only)
//   Save the signing secret to Vercel env as RESEND_WEBHOOK_SECRET (optional but recommended).
//
// Behavior:
//   - email.bounced       → mark contact unsubscribed in the Practice Launcher Prospects audience
//   - email.complained    → mark unsubscribed AND email Joel an alert (complaints damage sender reputation fast)
//   - email.delivered     → telemetry only (logged, no action)
//   - email.opened / email.clicked (2026-08-23) → per-campaign KV counters
//     (no suppression). Dashboard: Webhooks → endpoint → add events
//     email.opened, email.clicked, email.sent if they are not subscribed.
//
// Per-campaign stats (2026-08-23). Every event whose payload carries a
// `campaign` tag (api/_resend.js injects one on every send) bumps:
//   email:stats:<campaign>:delivered|opened|clicked|bounced|complained  INCR
//   email:stats:<campaign>:opened_by / clicked_by                       SADD (unique)
//   email:stats:campaigns                                               SADD index
// Untagged events land under campaign "untagged". Read with
// scripts/email-stats.mjs. KV writes are best-effort; the response to
// Resend is 200 either way.
//
// Failure mode is graceful: any individual API failure logs and returns 200 so Resend stops retrying.
// Worst case: a bounced contact stays in the audience and gets one more cold send before the next bounce.
//
// 2026-05-10 hardened: when RESEND_WEBHOOK_SECRET is set we verify the Svix
// signature before doing anything. Resend's secret format is `whsec_<base64>`;
// the signature header is `svix-signature: v1,<b64sig> [v1,<b64sig>...]`.
// Until Joel sets the secret in Vercel env we accept unsigned (with a warning
// log) so the existing webhook keeps flowing — no silent failure on the day
// of activation.

import crypto from 'node:crypto';

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const RESEND_WEBHOOK_SECRET = process.env.RESEND_WEBHOOK_SECRET || '';
const AUDIENCE_ID = process.env.RESEND_LAUNCHER_AUDIENCE_ID || 'ad46af78-a3b5-467f-8006-f56eeee26841';
const ALERT_EMAIL = process.env.LAUNCHER_NOTIFY_EMAIL || 'braveworksrn@gmail.com';

const SUPPRESS_EVENTS = new Set(['email.bounced', 'email.complained']);

// event type → stats counter name
const STAT_EVENTS = {
  'email.sent': 'sent_events',
  'email.delivered': 'delivered',
  'email.opened': 'opened',
  'email.clicked': 'clicked',
  'email.bounced': 'bounced',
  'email.complained': 'complained',
  'email.delivery_delayed': 'delayed',
};
const UNIQUE_SETS = { 'email.opened': 'opened_by', 'email.clicked': 'clicked_by' };
const STATS_PREFIX = 'email:stats:';

function slug(v) {
  return String(v ?? '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '').slice(0, 120) || 'untagged';
}

// Resend sends tags either as [{name,value}] or as {name: value}.
function campaignFromPayload(data) {
  const tags = data?.tags;
  if (Array.isArray(tags)) {
    const t = tags.find((x) => x && (x.name === 'campaign'));
    if (t && t.value) return slug(t.value);
  } else if (tags && typeof tags === 'object' && tags.campaign) {
    return slug(tags.campaign);
  }
  return 'untagged';
}

async function recordStat({ type, data, email }) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  const counter = STAT_EVENTS[type];
  if (!url || !token || !counter) return null;
  const campaign = campaignFromPayload(data);
  const cmds = [
    ['INCR', `${STATS_PREFIX}${campaign}:${counter}`],
    ['SADD', 'email:stats:campaigns', campaign],
    ['SET', `${STATS_PREFIX}${campaign}:last_${counter}_at`, new Date().toISOString()],
  ];
  const setName = UNIQUE_SETS[type];
  if (setName && email) cmds.push(['SADD', `${STATS_PREFIX}${campaign}:${setName}`, String(email).toLowerCase()]);
  if (type === 'email.clicked' && data?.click?.link) {
    cmds.push(['HINCRBY', `${STATS_PREFIX}${campaign}:links`, String(data.click.link).slice(0, 300), 1]);
  }
  try {
    const r = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cmds),
    });
    if (!r.ok) console.warn(`[resend-bounce] stats kv ${r.status}`);
    return campaign;
  } catch (err) {
    console.warn(`[resend-bounce] stats kv error: ${err.message}`);
    return campaign;
  }
}

// Disable Vercel's automatic body parsing so we can read the raw body for
// signature verification. The Svix signature is computed over the exact bytes
// the sender transmitted; re-serialized JSON won't match.
export const config = {
  api: { bodyParser: false },
};

async function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Verify the Svix signature on a Resend webhook delivery. Returns true if the
// signature is valid, false otherwise. Reject window is 5 minutes — older
// timestamps are treated as replay attempts even if the HMAC matches.
function verifySvixSignature({ rawBody, headers, secret }) {
  if (!secret) return null; // no secret configured — caller decides
  const id = headers['svix-id'];
  const ts = headers['svix-timestamp'];
  const sigHeader = headers['svix-signature'];
  if (!id || !ts || !sigHeader) return false;

  // Replay window: reject if the timestamp is more than 5 minutes off.
  const tsMs = Number(ts) * 1000;
  if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) {
    return false;
  }

  // Secret format: `whsec_<base64>`. Strip the prefix and decode.
  const secretBytes = Buffer.from(
    secret.startsWith('whsec_') ? secret.slice(6) : secret,
    'base64'
  );

  const signedPayload = `${id}.${ts}.${rawBody.toString('utf8')}`;
  const expected = crypto
    .createHmac('sha256', secretBytes)
    .update(signedPayload)
    .digest('base64');

  // Header may contain multiple signatures, space-separated, each prefixed
  // with version. Check for any match.
  const candidates = sigHeader
    .split(' ')
    .map((s) => s.trim())
    .filter((s) => s.startsWith('v1,'))
    .map((s) => s.slice(3));

  for (const c of candidates) {
    // Constant-time compare — both buffers must be the same length or the
    // comparison throws, so guard against length mismatch first.
    if (c.length === expected.length) {
      try {
        if (crypto.timingSafeEqual(Buffer.from(c), Buffer.from(expected))) {
          return true;
        }
      } catch { /* length mismatch — already guarded but be safe */ }
    }
  }
  return false;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Read raw body (we disabled the auto-parser).
  let rawBody;
  try {
    rawBody = await readRawBody(req);
  } catch (err) {
    console.error('[resend-bounce] body read error:', err.message);
    return res.status(400).json({ error: 'Could not read body' });
  }

  // Verify signature when secret is configured. If verification returns null
  // (no secret), warn but continue — keeps the webhook flowing through the
  // setup window. Returns false (signature mismatch / replay) → reject.
  const verified = verifySvixSignature({
    rawBody,
    headers: req.headers,
    secret: RESEND_WEBHOOK_SECRET,
  });
  if (verified === false) {
    console.warn('[resend-bounce] signature verification FAILED — rejecting');
    return res.status(401).json({ error: 'Invalid signature' });
  }
  if (verified === null) {
    console.warn('[resend-bounce] RESEND_WEBHOOK_SECRET not set — accepting unsigned (set the secret in Vercel env to harden)');
  }

  // Parse the now-verified body.
  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Invalid JSON' });
  }

  if (!event || !event.type) {
    return res.status(400).json({ error: 'Invalid event payload' });
  }

  const { type, data } = event;

  // Resend webhook payload shape varies by event; check common fields
  const email =
    data?.to?.[0] ||
    data?.email ||
    data?.recipient ||
    data?.bounce?.email ||
    data?.complaint?.email;

  // Per-campaign counters for every known event (opens/clicks included).
  const campaign = await recordStat({ type, data, email });

  if (!email) {
    console.log(`[resend-bounce] ${type} (no email field) campaign=${campaign}`);
    return res.status(200).json({ ok: true, note: 'no email in event', campaign });
  }

  console.log(`[resend-bounce] ${type} ${email} campaign=${campaign}`);

  if (!SUPPRESS_EVENTS.has(type)) {
    // Telemetry only — counted above, no suppression
    return res.status(200).json({ ok: true, campaign });
  }

  // 2026-11-16, Joel: a spam complaint is an opt-out, and an opt-out is
  // deleted everywhere at once. Before today a complaint only emailed Joel an
  // alert, and the person stayed on every list. api/_purge.js is the one
  // place that knows how to remove someone; it never throws.
  if (type === 'email.complained') {
    try {
      const { kv } = await import('@vercel/kv');
      const { purgeEmail } = await import('./_purge.js');
      const p = await purgeEmail(kv, email, { reason: 'spam-complaint' });
      console.log(`[resend-bounce] purged ${email} customer=${p.customer} deleted=${p.deleted} cancelled=${p.cancelled}`);
    } catch (err) {
      console.error(`[resend-bounce] purge error: ${email} | ${err.message}`);
    }
  }

  // Suppress in the audience
  let suppressed = false;
  if (RESEND_API_KEY && AUDIENCE_ID) {
    try {
      const r = await fetch(
        `https://api.resend.com/audiences/${AUDIENCE_ID}/contacts/${encodeURIComponent(email)}`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ unsubscribed: true }),
        }
      );
      suppressed = r.ok;
      if (!r.ok) {
        const body = await r.text().catch(() => '');
        console.error(`[resend-bounce] suppress ${r.status}: ${email} | ${body.slice(0, 200)}`);
      }
    } catch (err) {
      console.error(`[resend-bounce] suppress error: ${email} | ${err.message}`);
    }
  }

  // Alert Joel on complaints — these are sender-reputation killers, not just bounces
  if (type === 'email.complained' && RESEND_API_KEY) {
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Resend Webhook <noreply@bpquiz.com>',
          to: [ALERT_EMAIL],
          // 2026-07-06: subject was hardcoded "Practice Launcher outreach", which
          // mislabeled complaints from ANY send (a list-blast complaint read as
          // cold-outreach spam). Neutral subject + the complained email's subject
          // in the body so the source is obvious at a glance.
          subject: `[ALERT] Spam complaint from a recipient (${email || 'unknown'})`,
          text: [
            `Recipient: ${email}`,
            `Complained-about email subject: ${data?.subject || data?.email?.subject || 'unknown'}`,
            `Event type: ${type}`,
            `Received: ${new Date().toISOString()}`,
            ``,
            `Auto-suppressed in audience: ${suppressed ? 'yes' : 'NO (manual cleanup needed)'}`,
            ``,
            `Why this matters: complaint rate >0.1% damages sender reputation for the sending`,
            `domain. One complaint is noise; three in a week needs investigation.`,
            ``,
            `Action: check which send this was (subject above) and whether a pattern is forming.`,
          ].join('\n'),
        }),
      });
    } catch (err) {
      console.error(`[resend-bounce] alert email error: ${err.message}`);
    }
  }

  return res.status(200).json({ ok: true, suppressed, type });
}
