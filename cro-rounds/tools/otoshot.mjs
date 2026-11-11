// Drive headless Chrome over CDP to screenshot /oto on a PREVIEW in the state production buyers see.
// usage: node otoshot.mjs <previewBaseUrl> <outPng> <width> <height> [mobile|desktop] [mock|live] [tap]
//   mock (default): answers /api/get-checkout-session with what production returns today
//         (saved card, 0 pouches left), because preview APIs have no keys and return 500.
//   live: lets the preview API answer (500), to see the lookup-failed state.
//   tap:  after the first shot, clicks the tea button and writes <outPng minus .png>-tapped.png.
//         The button's href is swapped to about:blank just before the click, so Shopify never loads;
//         the React click handler still runs. The real href is reported as "tapped".
// Never point this at production: it refuses any base URL that is not *.vercel.app.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [, , base, out, w, h, mob, mode = 'mock', tap] = process.argv;
if (!/^https:\/\/bpquiz-[a-z0-9-]+\.vercel\.app$/.test(base)) { console.error('preview URLs only'); process.exit(2); }
const width = Number(w), height = Number(h), mobile = mob === 'mobile';
const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'otoshot-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`, '--no-first-run', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MOCK = { ok: true, customer_id: 'cus_preview', email: 'delivered@resend.dev', first_name: 'Test', payment_method_id: 'pm_preview', has_saved_card: true, amount_paid: 1700, session_status: 'complete', legacy_tea_left: 0 };

let ws, id = 0; const pending = new Map();
const opened = [];
function send(method, params = {}, sessionId) {
  return new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })); });
}
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}
const dump = `(() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  return {
    h1: (document.querySelector('h1') || {}).textContent,
    text: document.body.innerText.slice(0, 1600),
    links: [...document.querySelectorAll('a')].filter(vis).map(a => ({ t: a.textContent.trim(), href: a.href, target: a.target, h: Math.round(a.getBoundingClientRect().height), top: Math.round(a.getBoundingClientRect().top) })),
    buttons: [...document.querySelectorAll('button')].filter(vis).map(b => ({ t: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height), top: Math.round(b.getBoundingClientRect().top) })),
    scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
  };
})()`;
try {
  let target;
  for (let k = 0; k < 40; k++) {
    try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = l.find((t) => t.type === 'page'); if (target) break; } catch {}
    await sleep(250);
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', async (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); return; }
    if (d.method === 'Fetch.requestPaused') {
      const u = d.params.request.url;
      if (u.includes('/api/get-checkout-session')) {
        send('Fetch.fulfillRequest', { requestId: d.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(MOCK)).toString('base64') });
      } else if (!u.startsWith(base)) {
        // Anything off the preview (Shopify, Stripe) is never fetched.
        opened.push(u);
        send('Fetch.failRequest', { requestId: d.params.requestId, errorReason: 'BlockedByClient' });
      } else {
        send('Fetch.continueRequest', { requestId: d.params.requestId });
      }
    }
  });
  await send('Page.enable'); await send('Runtime.enable');
  // Pattern catches every document and XHR so off-preview requests are blocked in this tab.
  const patterns = [{ urlPattern: '*hormoneteas.com*' }, { urlPattern: '*stripe.com*' }];
  if (mode === 'mock') patterns.push({ urlPattern: '*/api/get-checkout-session*' });
  await send('Fetch.enable', { patterns });
  await send('Target.setDiscoverTargets', { discover: true });
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await send('Page.navigate', { url: `${base}/oto?session_id=cs_test_preview_round08&corner=stress` });
  await sleep(6000);
  const before = await ev(dump);
  let shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));
  let after = null;
  if (tap === 'tap') {
    const tapped = await ev(`(() => { const a = [...document.querySelectorAll('a')].find(a => /hormoneteas\\.com/.test(a.href) && /Steady/.test(a.textContent)); if (!a) return null; const href = a.href; a.setAttribute('href', 'about:blank'); a.click(); return href; })()`);
    await sleep(1500);
    // Close any tab the click opened (Shopify), before it loads anything.
    const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    for (const t of l) if (t.type === 'page' && t.id !== target.id) { opened.push(`tab:${t.url}`); await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`); }
    after = await ev(dump);
    after.tapped = tapped;
    shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(out.replace(/\.png$/, '-tapped.png'), Buffer.from(shot.data, 'base64'));
  }
  console.log(JSON.stringify({ out, mode, before, after, offPreview: opened }, null, 1));
} catch (e) {
  console.error('ERR', e.message);
  process.exitCode = 1;
} finally {
  try { ws && ws.close(); } catch {}
  chrome.kill();
}
