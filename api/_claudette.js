// api/_claudette.js — the ONE sender for Claudette Michaels, Joel's assistant.
//
// 2026-11-11 (Joel): every buyer onboarding email comes from Claudette, not
// from Joel. She handles the administrative half of client contact: what you
// own, where it lives, your agreement, your plus one, your links. She never
// teaches and never answers a clinical question; every clinical line is
// attributed to Joel or Annie ("Joel asked me to...").
//
// Persona rulings (memory feedback_assistant_claudette_michaels_2026-10-25):
//   name        Claudette Michaels
//   role line   Personal Assistant to Joel Polley, RN   (she carries the offer)
//   sends from  care@bpquiz.com, replies to braveworksrn@gmail.com
//   voice       short, warm, practical; names herself; closes by taking the
//               task off the client's hands. No apologies, no hype, no pitch.
//
// renderClaudette() is PURE (no network) so every email can be rendered to a
// file and read before it ever ships. sendClaudette() is the only sender.

import { Resend } from './_resend.js';

export const CLAUDETTE_FROM = 'Claudette Michaels <care@bpquiz.com>';
export const CLAUDETTE_REPLY_TO = 'braveworksrn@gmail.com';
export const CLAUDETTE_NAME = 'Claudette Michaels';
export const CLAUDETTE_SIGNATURE = [
  'Claudette Michaels',
  'Personal Assistant to Joel Polley, RN',
  'BraveWorks RN',
  'braveworksrn@gmail.com',
];

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Every URL sits on its own line in the copy, never next to a period: a
// trailing period once ate a route and sent people to the homepage
// (memory feedback_email_linkify_eats_trailing_period_2026-11-03).
const URL_RE = /^(https?:\/\/[^\s]+)$/;

// paragraphs: array of strings. '' = paragraph break inside a block, a string
// in ALL CAPS ending without a period renders as a heading. Lines that are a
// bare URL render as a bold link. Returns { text, html }.
export function renderClaudette({ first = '', paragraphs = [], signature = CLAUDETTE_SIGNATURE } = {}) {
  const greeting = `${(first || '').trim() || 'Hello'},`;
  const lines = [greeting, '', ...paragraphs, '', ...signature];
  const text = lines.join('\n');

  // Paragraphs are split on blank lines. Inside a paragraph, single newlines
  // become <br>. Bare-URL lines become anchors.
  const blocks = text.split('\n\n');
  const htmlBlocks = blocks.map((block) => {
    const rows = block.split('\n').map((row) => {
      const m = row.trim().match(URL_RE);
      if (m) return `<a href="${esc(m[1])}" style="color:#112d4d;font-weight:700;word-break:break-all">${esc(m[1])}</a>`;
      return esc(row);
    });
    const isHeading = rows.length === 1 && /^[A-Z0-9][A-Z0-9 ,'’:&+-]+$/.test(block.trim()) && block.trim().length < 60;
    if (isHeading) {
      return `<p style="margin:22px 0 8px;font-size:13px;letter-spacing:0.08em;font-weight:700;color:#5a6b55">${rows[0]}</p>`;
    }
    return `<p style="margin:0 0 15px;font-size:16px;line-height:1.65;color:#1b2430">${rows.join('<br>')}</p>`;
  });
  const html = '<!doctype html><html><body style="margin:0;background:#f6f7f4">'
    + '<div style="max-width:580px;margin:0 auto;padding:30px 22px;font-family:-apple-system,Segoe UI,Arial,sans-serif">'
    + htmlBlocks.join('')
    + '</div></body></html>';
  return { text, html };
}

let _resend = null;
function getResend() {
  if (!_resend) {
    if (!process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
    _resend = new Resend(process.env.RESEND_API_KEY);
  }
  return _resend;
}

// attachments: [{ filename, content: Buffer }]
export async function sendClaudette({ to, subject, text, html, campaign, attachments = [], cc = [] }) {
  const payload = {
    from: CLAUDETTE_FROM,
    to: [String(to).trim()],
    ...(cc.length ? { cc } : {}),
    replyTo: CLAUDETTE_REPLY_TO,
    campaign: campaign || 'claudette',
    subject,
    text,
    html,
    ...(attachments.length
      ? { attachments: attachments.map((a) => ({ filename: a.filename, content: Buffer.isBuffer(a.content) ? a.content.toString('base64') : a.content })) }
      : {}),
  };
  const out = await getResend().emails.send(payload);
  if (out && out.error) throw new Error(`Resend: ${out.error.message || JSON.stringify(out.error)}`);
  return out && out.data ? out.data.id : null;
}
