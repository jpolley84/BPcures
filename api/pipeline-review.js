// api/pipeline-review.js — saves the partner review for the Pipeline pitch
// walkthrough at bpquiz.com/pipeline (public/pipeline/index.html).
//
// 2026-11-22 (Joel): "make sure his responses get saved. I don't need his
// name, it's just two of us." So there is ONE shared review, no name, no
// account. The page loads it on open and saves it after every change.
//
// Contract:
//   GET   200 { ok: true, review: { v, updatedAt } | null }
//   POST  { v: { <slideId>: { v?: 'accept'|'change'|'reject'|'', note?: string } } }
//         200 { ok: true, updatedAt }
//
// KV shapes:
//   pipeline:review:v1          → { v, updatedAt }   (the current review)
//   pipeline:review:v1:history  → list of the last 50 saves, newest first,
//                                 so a bad save can be recovered by hand.
//
// The page is unlisted (noindex, robots.txt) but public: anyone with the URL
// can read and write this one record. It holds opinions about an internal
// tool, no personal data. Input is whitelisted and size-capped below.

import { kv } from '@vercel/kv';

const KEY = 'pipeline:review:v1';
const HISTORY_KEY = 'pipeline:review:v1:history';
const HISTORY_MAX = 50;
const NOTE_MAX = 3000;

const SLIDE_IDS = new Set([
  'flow', 'main', 'capture', 'interview', 'prd', 'score', 'validation',
  'scope', 'design', 'build', 'test', 'launch', 'live', 'phone', 'plan',
  'done',
]);
const VERDICTS = new Set(['', 'accept', 'change', 'reject']);

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) return req.body;
  if (req.body && typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 100_000) return null;
      chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks).toString('utf-8');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Keep only known slide ids, known verdicts, and capped plain-text notes.
export function cleanReview(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const id of Object.keys(input)) {
    if (!SLIDE_IDS.has(id)) continue;
    const row = input[id];
    if (!row || typeof row !== 'object') continue;
    const v = typeof row.v === 'string' && VERDICTS.has(row.v) ? row.v : '';
    const note = typeof row.note === 'string' ? row.note.slice(0, NOTE_MAX) : '';
    if (v || note) out[id] = { v, note };
  }
  return out;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  if (req.method === 'GET') {
    try {
      const review = await kv.get(KEY);
      return res.status(200).json({ ok: true, review: review || null });
    } catch (err) {
      console.error('[pipeline-review] read failed', err);
      return res.status(500).json({ error: 'Could not load the review' });
    }
  }

  if (req.method === 'POST') {
    const body = await readJsonBody(req);
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'Send JSON with a "v" object' });
    }
    const record = { v: cleanReview(body.v), updatedAt: new Date().toISOString() };
    try {
      await kv.set(KEY, record);
      await kv.lpush(HISTORY_KEY, JSON.stringify(record));
      await kv.ltrim(HISTORY_KEY, 0, HISTORY_MAX - 1);
      return res.status(200).json({ ok: true, updatedAt: record.updatedAt });
    } catch (err) {
      console.error('[pipeline-review] save failed', err);
      return res.status(500).json({ error: 'Could not save the review' });
    }
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
