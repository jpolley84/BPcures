// Drive headless Chrome over CDP: take the quiz, reach the kit card, screenshot it.
// usage: node kitshot.mjs <baseUrl> <outPng> <width> <height> [mobile|desktop] [top]
// "top" keeps the card top (headline and first paragraph) in view instead of the in-card button.
// Env KITSHOT_OPT=<n> taps option n on every question (round 13: 3 = Midnight Drift, 4 = Stillness).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [, , base, out, w, h, mob] = process.argv;
const width = Number(w), height = Number(h), mobile = mob === 'mobile';
const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'kitshot-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`, '--no-first-run', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, id = 0; const pending = new Map();
function send(method, params = {}) {
  return new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
}
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}
try {
  let target;
  for (let k = 0; k < 40; k++) {
    try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = l.find((t) => t.type === 'page'); if (target) break; } catch {}
    await sleep(250);
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await send('Page.navigate', { url: `${base}/quiz?sq=0` });
  await sleep(5000);
  // answer 7 questions: tap the first option; if a Next / See My Results button exists, tap it.
  for (let q = 0; q < 12; q++) {
    const state = await ev(`(() => {
      if (document.querySelector('input[type=email]')) return 'gate';
      const btns = [...document.querySelectorAll('button')];
      const next = btns.find(b => /^(Next|See My Results)/.test(b.textContent.trim()));
      const opts = btns.filter(b => b !== next && !/Back/.test(b.textContent));
      const o = opts[${Number(process.env.KITSHOT_OPT || 0)}] || opts[0];
      if (o) o.click();
      return next ? 'multi' : 'tap';
    })()`);
    if (state === 'gate') break;
    await sleep(500);
    await ev(`(() => { const n = [...document.querySelectorAll('button')].find(b => /^(Next|See My Results)/.test(b.textContent.trim())); if (n && !n.disabled) n.click(); })()`);
    await sleep(600);
  }
  await ev(`(() => {
    const set = (el, v) => { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
    set(document.querySelector('input[type=text]'), 'Test Buyer');
    set(document.querySelector('input[type=email]'), 'delivered@resend.dev');
    document.querySelector('button[type=submit]').click();
  })()`);
  await sleep(6000);
  const clicked = await ev(`(() => { const b = [...document.querySelectorAll('button')].find(b => /No thanks, not the tea/.test(b.textContent)); if (b) { b.click(); return true; } return false; })()`);
  await sleep(1500);
  const info = await ev(`(() => {
    const h = [...document.querySelectorAll('h3')].find(x => /Complete BP Reset/.test(x.textContent));
    if (!h) return { found: false, text: document.body.innerText.slice(0, 400) };
    h.closest('div').scrollIntoView({ block: 'start', behavior: 'instant' });
    window.scrollBy(0, -8);
    const btn = [...document.querySelectorAll('button')].find(b => /Get the Complete Kit/.test(b.textContent));
    // Bring the in-card button up to just above the sticky bar, so the shot shows what sits right above the ask.
    const bb = btn.getBoundingClientRect();
    if (!${JSON.stringify(process.argv[7] === 'top')} && bb.bottom > window.innerHeight - 110) window.scrollBy(0, bb.bottom - (window.innerHeight - 110));
    const r = btn ? btn.getBoundingClientRect() : null;
    const items = [...h.closest('div').querySelectorAll('li')].map((li) => li.textContent.trim());
    return { found: true, items, btnTop: r && Math.round(r.top), btnBottom: r && Math.round(r.bottom), scrollW: document.documentElement.scrollWidth };
  })()`);
  await sleep(800);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log(JSON.stringify({ out, clicked, info }));
} catch (e) {
  console.error('ERR', e.message);
  process.exitCode = 1;
} finally {
  try { ws && ws.close(); } catch {}
  chrome.kill();
}
