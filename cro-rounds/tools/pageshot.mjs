// Screenshot one preview page the way a phone renders it (CDP device emulation).
// Plain `chrome --headless --window-size=390,844` crops at the right edge and does
// not emulate a phone viewport, so it hides sideways scroll and zoom-out. This does not.
// usage: node pageshot.mjs <preview URL with path> <outPng> <width> <height> [mobile|desktop]
// Refuses any URL that is not a bpquiz-*.vercel.app preview.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [, , url, out, w, h, mob] = process.argv;
if (!/^https:\/\/bpquiz-[a-z0-9]+-joels-projects-48352ae4\.vercel\.app\//.test(url || '')) {
  console.error('refusing: not a bpquiz-*.vercel.app preview URL');
  process.exit(2);
}
const width = Number(w), height = Number(h), mobile = mob === 'mobile';
const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'pageshot-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`, '--no-first-run', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, id = 0; const pending = new Map();
function send(method, params = {}) {
  return new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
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
  await send('Page.navigate', { url });
  await sleep(6000);
  const r = await send('Runtime.evaluate', { expression: 'JSON.stringify({ scrollW: document.documentElement.scrollWidth, innerW: innerWidth, zoom: visualViewport && visualViewport.scale })', returnByValue: true });
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log(JSON.stringify({ out, ...JSON.parse(r.result.value) }));
} finally {
  try { ws && ws.close(); } catch {}
  chrome.kill();
}
