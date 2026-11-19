// api/_mp-episodes.js — the logic behind the Minority Possible "a new episode is out" email.
// Pure: no KV, no network, no Resend here, so node can test every rule
// (tests/mp-episode-notify.test.mjs). api/mp-episode-notify.js wires in the real things.
//
// Joel (2026-11-19): "have a sign up option so they are notified by email every time a new
// episode airs". People sign up at minoritypossible.com (minoritypossible-site/api/episodes.js),
// which writes to the KV store this site shares:
//   mp:episodes:subs           set of addresses
//   mp:episodes:sub:<email>    { email, source, consent, createdAt, updatedAt }
// Both keys are listed in _purge.js, so an opt-out anywhere deletes the person from this list.
//
// "Aired" means: an item in the RedCircle feed (the podcast's only audio host) whose pubDate has
// passed and is less than FRESH_HOURS old. RedCircle publishes at the same 6:00 PM Central
// moment as YouTube and the minoritypossible.com player. The email is built from the item's own
// description (the text Joel approved for YouTube and RedCircle), so a new episode needs no code.

export const FEED_URL = 'https://feeds.redcircle.com/799ebd27-7702-4fac-a88a-62a7295aa566';
export const SUBS_SET = 'mp:episodes:subs';
export const subKey = (e) => `mp:episodes:sub:${e}`;
export const sentSet = (guid) => `mp:episodes:sent:${guid}`;
export const SENT_TTL_SECONDS = 21 * 24 * 3600;
export const FRESH_HOURS = 48;

export const FROM_MP = 'Minority Possible <podcast@bpquiz.com>';
export const LINKS = {
  listen: 'https://minoritypossible.com/#listen',
  quiz: 'https://minoritypossible.com/quiz',
  apple: 'https://podcasts.apple.com/us/podcast/minority-possible/id6835679232',
  spotify: 'https://open.spotify.com/show/3mpzQOwBNuH5UCtdKJ6xFD',
  amazon: 'https://music.amazon.com/podcasts/d52061a9-7ef6-4d1e-b660-971e6376e49d',
  youtube: 'https://www.youtube.com/playlist?list=PLImQwLlBBzQE',
  site: 'https://minoritypossible.com',
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const norm = (e) => String(e || '').trim().toLowerCase();

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decodeEntities(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return Object.prototype.hasOwnProperty.call(ENTITIES, code.toLowerCase()) ? ENTITIES[code.toLowerCase()] : m;
  });
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const unCdata = (s) => String(s || '').replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1');

/** HTML from the feed -> plain paragraphs. <br> is a line break; </p> ends a paragraph. */
export function htmlToParas(html) {
  const text = decodeEntities(
    unCdata(html)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<\/li>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  );
  return text.split(/\n\s*\n/).map((p) => p.split('\n').map((l) => l.trim()).filter(Boolean).join('\n')).filter(Boolean);
}

/** Every <item> in the feed: guid, title, publish time (ms), and description paragraphs. */
export function parseFeed(xml) {
  const items = [];
  const re = /<item\b[^>]*>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(String(xml || '')))) {
    const it = m[1];
    const tag = (name) => {
      const x = it.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`));
      return x ? unCdata(x[1]).trim() : '';
    };
    const title = decodeEntities(tag('title').replace(/<[^>]+>/g, '')).trim();
    const guid = decodeEntities(tag('guid').replace(/<[^>]+>/g, '')).trim();
    const pubMs = Date.parse(decodeEntities(tag('pubDate')));
    const desc = tag('description') || tag('content:encoded');
    if (!guid || !title || !Number.isFinite(pubMs)) continue;
    items.push({ guid, title, pubMs, paras: htmlToParas(desc) });
  }
  return items;
}

/** Items that have aired and are still fresh, oldest first. */
export function freshItems(items, nowMs, freshHours = FRESH_HOURS) {
  return items
    .filter((i) => i.pubMs <= nowMs && nowMs - i.pubMs <= freshHours * 3600 * 1000)
    .sort((a, b) => a.pubMs - b.pubMs);
}

/**
 * The part of the approved description that goes in the email: the "Episode N of Minority
 * Possible, with ..." line, the hook, and, when the hook ends with a colon, the numbered list
 * that follows it. The chapters, disclaimers, and links further down stay out.
 */
export function summaryParas(paras) {
  const out = [];
  if (paras[0]) out.push(paras[0]);
  if (paras[1]) out.push(paras[1]);
  if (paras[1] && /:\s*$/.test(paras[1])) {
    for (let i = 2; i < paras.length && out.length < 8; i++) {
      if (/^\d+\.\s/.test(paras[i])) out.push(paras[i]);
      else break;
    }
  }
  return out;
}

const firstSentence = (s) => {
  const m = String(s || '').match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : String(s || '')).trim();
};

/**
 * One person's email for one episode. `unsub` is that person's signed unsubscribe link.
 * Copy approved by Joel: PENDING (shown to him 2026-11-19). Every visible word is here.
 */
export function buildEpisodeEmail(item, unsub) {
  const parts = summaryParas(item.paras);
  const [withLine, hook, ...list] = parts;
  const subject = `New episode: ${item.title}`;
  const preheader = firstSentence(hook || withLine || item.title);
  const listLines = list.flatMap((p) => p.split('\n'));

  const text = [
    'A new episode of Minority Possible is out.',
    '',
    item.title,
    withLine ? `(${withLine})` : null,
    '',
    hook || null,
    ...listLines,
    '',
    `Listen now: ${LINKS.listen}`,
    `Or listen on Apple Podcasts (${LINKS.apple}), Spotify (${LINKS.spotify}), or Amazon Music (${LINKS.amazon}), or watch on YouTube (${LINKS.youtube}).`,
    '',
    'Joel and Annie',
    '',
    `P.S. Is your health a liability or an asset? Take our free 3-minute quiz and see where you land on the meter: ${LINKS.quiz}`,
    '',
    '---',
    "You're getting this because you asked for an email when a new Minority Possible episode comes out. Educational content only, not medical advice. Never start, stop, or adjust medication without your doctor.",
    'Minority Possible · Joel Polley, RN, and Annie Chitate, RN · minoritypossible.com',
    `Unsubscribe: ${unsub}`,
  ].filter((l) => l !== null).join('\n');

  const a = (href, label) => `<a href="${escapeHtml(href)}" style="color:#101A2A;">${escapeHtml(label)}</a>`;
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#FBF8F1;">
<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF8F1;"><tr><td align="center" style="padding:28px 14px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-top:4px solid #C99A44;"><tr><td style="padding:30px 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:16px;line-height:1.65;color:#203048;">
<p style="margin:0 0 6px;font-size:12px;letter-spacing:.18em;text-transform:uppercase;font-weight:800;color:#C99A44;">A new episode of Minority Possible is out</p>
<h1 style="margin:0 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.2;color:#101A2A;">${escapeHtml(item.title)}</h1>
${withLine ? `<p style="margin:0 0 18px;font-size:14px;color:#637084;">${escapeHtml(withLine)}</p>` : ''}
${hook ? `<p style="margin:0 0 12px;">${escapeHtml(hook)}</p>` : ''}
${listLines.map((l) => `<p style="margin:0 0 8px;padding-left:4px;">${escapeHtml(l)}</p>`).join('\n')}
<p style="margin:24px 0 10px;"><a href="${escapeHtml(LINKS.listen)}" style="display:inline-block;background:#101A2A;color:#FFFFFF;text-decoration:none;font-weight:800;padding:14px 26px;border-radius:999px;">Listen now &rarr;</a></p>
<p style="margin:0 0 22px;font-size:14px;color:#637084;">Or listen on ${a(LINKS.apple, 'Apple Podcasts')}, ${a(LINKS.spotify, 'Spotify')}, or ${a(LINKS.amazon, 'Amazon Music')}, or ${a(LINKS.youtube, 'watch on YouTube')}.</p>
<p style="margin:0 0 18px;">Joel and Annie</p>
<p style="margin:0;padding:14px 16px;background:#FCF6EA;border-radius:10px;font-size:15px;">P.S. Is your health a liability or an asset? ${a(LINKS.quiz, 'Take our free 3-minute quiz')} and see where you land on the meter.</p>
<p style="font-size:11px;color:#8a99a8;line-height:1.55;margin:26px 0 0;border-top:1px solid #ECE7DE;padding-top:14px;">You're getting this because you asked for an email when a new Minority Possible episode comes out. Educational content only, not medical advice. Never start, stop, or adjust medication without your doctor.<br />Minority Possible &middot; Joel Polley, RN, and Annie Chitate, RN &middot; <a href="${escapeHtml(LINKS.site)}" style="color:#8a99a8;">minoritypossible.com</a> &middot; <a href="${escapeHtml(unsub)}" style="color:#8a99a8;">Unsubscribe</a></p>
</td></tr></table>
</td></tr></table>
</body></html>`;

  return { subject, preheader, text, html };
}

/**
 * The whole run. Dependencies come in, so the same code runs in the cron and in tests.
 *   kvc       { smembers, mget, sadd, expire }
 *   feedXml   the RedCircle feed, as text
 *   guard     the never-send guard: { blocks(email), report() }
 *   unsubUrl  email -> signed unsubscribe link
 *   send      payload -> Promise (throws on failure); only called when sending
 *   nowMs     the clock
 *   sending   true only for an armed cron or an armed manual send
 */
export async function runEpisodeNotify({ kvc, feedXml, guard, unsubUrl, send, nowMs, sending, rateMs = 220, maxRunMs = 250000, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const startedAt = Date.now();
  const items = freshItems(parseFeed(feedXml), nowMs);
  const report = { ok: true, mode: sending ? 'SEND' : 'DRY-RUN', feedItemsFresh: items.length, episodes: [], samples: [] };
  if (!items.length) return { ...report, note: `no episode aired in the last ${FRESH_HOURS} hours` };

  const members = [...new Set(((await kvc.smembers(SUBS_SET)) || []).map(norm))].filter(Boolean);
  // A member with no record was half-removed somewhere; the record is the consent, so skip it.
  const recs = [];
  for (let i = 0; i < members.length; i += 300) {
    const slice = members.slice(i, i + 300);
    const got = slice.length ? await kvc.mget(...slice.map(subKey)) : [];
    slice.forEach((e, j) => recs.push({ email: e, rec: got[j] }));
  }

  for (const item of items) {
    const key = sentSet(item.guid);
    const already = new Set(((await kvc.smembers(key)) || []).map(norm));
    const ep = { guid: item.guid, title: item.title, aired: new Date(item.pubMs).toISOString(), listed: members.length, noRecord: 0, invalid: 0, neverSend: 0, alreadySent: 0, eligible: 0, sent: 0, failed: 0, errors: [], stoppedForTime: false };
    for (const { email, rec } of recs) {
      if (sending && Date.now() - startedAt > maxRunMs) { ep.stoppedForTime = true; break; }
      if (!rec) { ep.noRecord++; continue; }
      if (!EMAIL_RE.test(email)) { ep.invalid++; continue; }
      if (guard.blocks(email)) { ep.neverSend++; continue; }
      if (already.has(email)) { ep.alreadySent++; continue; }
      ep.eligible++;
      const unsub = unsubUrl(email);
      const built = buildEpisodeEmail(item, unsub);
      if (!sending) {
        if (report.samples.length < 2) report.samples.push({ to: email, subject: built.subject, text: built.text });
        continue;
      }
      try {
        await send({
          from: FROM_MP,
          to: email,
          subject: built.subject,
          html: built.html,
          text: built.text,
          headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
          campaign: 'mp-episode',
        });
        ep.sent++;
        try { await kvc.sadd(key, email); await kvc.expire(key, SENT_TTL_SECONDS); } catch (err) { ep.errors.push({ email, error: `sent, but not marked: ${err.message}` }); }
      } catch (err) {
        ep.failed++;
        if (ep.errors.length < 10) ep.errors.push({ email, error: err.message });
      }
      await wait(rateMs);
    }
    report.episodes.push(ep);
  }
  return { ...report, ...(guard.report ? guard.report() : {}) };
}
