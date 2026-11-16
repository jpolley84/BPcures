// Unit tests for the unsubscribe signing secrets. No network, no KV writes.
// Run:  node --test tests/unsub-secret.test.mjs
//
// What these lock in (2026-11-15 hardening):
//   1. A minter REFUSES to sign when no real secret is set. It never falls
//      back to a string that is in the source code.
//   2. The unsubscribe verifier accepts the real secret, and accepts the old
//      public fallback only until a fixed end date.
//   3. Nothing except the unsubscribe click accepts a public fallback. A token
//      forged from source code cannot read a quiz result, post a tea review,
//      or open a one-time offer.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REAL = 'unit-test-real-secret-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const CRON = 'unit-test-cron-secret-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const ALT = 'unit-test-laptop-secret-cccccccccccccccccccccccccccccc';
const FALLBACK = 'CHANGE-ME-IN-VERCEL-ENV';
const DEV = 'dev-unsub-secret';
const ADDR = 'first.last.name@mail.example.co.uk'; // dots on purpose

const secrets = await import('../api/_signing-secrets.js');
const unsub = await import('../api/unsubscribe.js');
const cohort = await import('../api/_cohort-broadcast.js');
const triangle = await import('../api/triangle-unsubscribe.js');
const oto = await import('../api/_challenge-oto.js');
const scoreGet = (await import('../api/score-get.js')).default;
const continueHandler = (await import('../api/continue.js')).default;

const SECRET_VARS = ['UNSUB_SECRET', 'UNSUB_SECRET_ALT', 'CRON_SECRET', 'DRIP_OPT_IN_SECRET'];
function restore(saved) {
  for (const k of SECRET_VARS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
}
// Runs fn with ONLY the given secret vars set. Works for sync and async fn.
function withEnv(vars, fn) {
  const saved = Object.fromEntries(SECRET_VARS.map((k) => [k, process.env[k]]));
  for (const k of SECRET_VARS) delete process.env[k];
  Object.assign(process.env, vars);
  let out;
  try {
    out = fn();
  } catch (err) {
    restore(saved);
    throw err;
  }
  if (out && typeof out.then === 'function') return out.finally(() => restore(saved));
  restore(saved);
  return out;
}
const sig16 = (secret, payload) => crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 16);
const sig24 = (secret, payload) => crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 24);
const b64 = (s) => Buffer.from(s).toString('base64url');
const BEFORE_END = secrets.LEGACY_ACCEPT_UNTIL_MS - 86_400_000;
const AFTER_END = secrets.LEGACY_ACCEPT_UNTIL_MS + 86_400_000;
const SENT_NOV_2026 = Date.parse('2026-11-14T15:00:00Z');

function mockRes() {
  const res = { statusCode: 200, body: undefined, headers: {} };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  res.send = (b) => { res.body = b; return res; };
  res.end = () => res;
  res.setHeader = (k, v) => { res.headers[k] = v; };
  return res;
}

// ── /api/unsubscribe minting ───────────────────────────────────────────────
test('unsubscribe mint: refuses when UNSUB_SECRET is not set', () => {
  withEnv({}, () => {
    assert.throws(() => unsub.signUnsubToken({ email: ADDR }), /UNSUB_SECRET/);
  });
});

test('unsubscribe mint: refuses when UNSUB_SECRET is one of the public fallback strings', () => {
  for (const pub of [FALLBACK, DEV]) {
    withEnv({ UNSUB_SECRET: pub }, () => {
      assert.throws(() => unsub.signUnsubToken({ email: ADDR }), /UNSUB_SECRET/);
    });
  }
});

test('unsubscribe mint: reads the secret at call time, not at import time', () => {
  // The modules above were imported with no secret set. A sender that loads
  // its .env after its imports must still sign with the real secret.
  withEnv({ UNSUB_SECRET: REAL }, () => {
    const v = unsub.verifyUnsubToken(unsub.signUnsubToken({ email: ADDR }));
    assert.equal(v?.email, ADDR);
    assert.equal(v.legacy, false);
  });
});

test('cohort-broadcast mint: refuses with no secret, and with one mints a token the endpoint accepts as current', () => {
  withEnv({}, () => {
    assert.throws(() => cohort.signUnsubToken(ADDR), /UNSUB_SECRET/);
    assert.throws(() => cohort.unsubUrl(ADDR), /UNSUB_SECRET/);
  });
  withEnv({ UNSUB_SECRET: REAL }, () => {
    const v = unsub.verifyUnsubToken(cohort.signUnsubToken(ADDR));
    assert.equal(v?.email, ADDR);
    assert.equal(v.legacy, false);
    assert.match(cohort.unsubUrl(ADDR), /\/api\/unsubscribe\?token=/);
  });
});

// ── /api/unsubscribe verifying ─────────────────────────────────────────────
// Every payload shape that is sitting in inboxes signed with the old fallback.
const legacyShapes = {
  'email.ts.tag.sig (unsubscribe.js, empty tag)': (ts) => { const p = `${ADDR}.${ts}.`; return b64(`${p}.${sig16(FALLBACK, p)}`); },
  'email.ts.tag.sig (unsubscribe.js, campaign tag)': (ts) => { const p = `${ADDR}.${ts}.freegift-broadcast`; return b64(`${p}.${sig16(FALLBACK, p)}`); },
  'email.ts.sig (_broadcast-helpers.mjs)': (ts) => { const p = `${ADDR}.${ts}`; return b64(`${p}.${sig16(FALLBACK, p)}`); },
  'email.ts.sig signed with trailing dot (old _cohort-broadcast.js)': (ts) => { const p = `${ADDR}.${ts}.`; return b64(`${p}${sig16(FALLBACK, p)}`); },
};

for (const [name, make] of Object.entries(legacyShapes)) {
  test(`unsubscribe verify: legacy fallback token still works before the end date, shape ${name}`, () => {
    withEnv({ UNSUB_SECRET: REAL }, () => {
      const v = unsub.verifyUnsubToken(make(SENT_NOV_2026), { now: BEFORE_END });
      assert.equal(v?.email, ADDR);
      assert.equal(v.legacy, true);
    });
  });

  test(`unsubscribe verify: legacy fallback token is refused after the end date, shape ${name}`, () => {
    withEnv({ UNSUB_SECRET: REAL }, () => {
      assert.equal(unsub.verifyUnsubToken(make(SENT_NOV_2026), { now: AFTER_END }), null);
    });
  });
}

test('unsubscribe verify: a token signed with the real secret works after the legacy end date', () => {
  withEnv({ UNSUB_SECRET: REAL }, () => {
    const v = unsub.verifyUnsubToken(unsub.signUnsubToken({ email: ADDR }), { now: AFTER_END });
    assert.equal(v?.email, ADDR);
    assert.equal(v.legacy, false);
  });
});

test('unsubscribe verify: garbage signature is refused', () => {
  withEnv({ UNSUB_SECRET: REAL }, () => {
    const p = `${ADDR}.${SENT_NOV_2026}.`;
    assert.equal(unsub.verifyUnsubToken(b64(`${p}.0123456789abcdef`), { now: BEFORE_END }), null);
    assert.equal(unsub.verifyUnsubToken('not-a-token', { now: BEFORE_END }), null);
    assert.equal(unsub.verifyUnsubToken('', { now: BEFORE_END }), null);
  });
});

test('unsubscribe verify: a token signed with some other secret is refused', () => {
  withEnv({ UNSUB_SECRET: REAL }, () => {
    const p = `${ADDR}.${SENT_NOV_2026}.`;
    assert.equal(unsub.verifyUnsubToken(b64(`${p}.${sig16('attacker-guess', p)}`), { now: BEFORE_END }), null);
  });
});

test('unsubscribe verify: with no secret configured it does not crash, and only the legacy path is open', () => {
  withEnv({}, () => {
    const p = `${ADDR}.${SENT_NOV_2026}.`;
    assert.equal(unsub.verifyUnsubToken(b64(`${p}.${sig16(FALLBACK, p)}`), { now: BEFORE_END })?.email, ADDR);
    assert.equal(unsub.verifyUnsubToken(b64(`${p}.${sig16(FALLBACK, p)}`), { now: AFTER_END }), null);
    assert.equal(unsub.verifyUnsubToken(b64(`${p}.${sig16(REAL, p)}`), { now: BEFORE_END }), null);
  });
});

// ── the two-key setup: production signs with its own key, the laptop with ALT ─
const triToken = (secret, email = ADDR) => b64(`${email}:${sig24(secret, email)}`);

test('two keys: production (UNSUB_SECRET + UNSUB_SECRET_ALT) accepts a link the laptop signed with its key', () => {
  // The laptop: its .env carries the laptop key under the name UNSUB_SECRET.
  const fromLaptop = withEnv({ UNSUB_SECRET: ALT }, () => ({
    cohort: cohort.signUnsubToken(ADDR),
    unsub: unsub.signUnsubToken({ email: ADDR, tag: 'campaign' }),
    triangle: triangle.signUnsubToken({ email: ADDR }),
  }));
  // Production: its own key, plus the laptop key as UNSUB_SECRET_ALT.
  withEnv({ UNSUB_SECRET: REAL, UNSUB_SECRET_ALT: ALT, CRON_SECRET: CRON }, () => {
    for (const t of [fromLaptop.cohort, fromLaptop.unsub]) {
      const v = unsub.verifyUnsubToken(t, { now: AFTER_END });
      assert.equal(v?.email, ADDR);
      assert.equal(v.legacy, false);
    }
    assert.equal(triangle.verifyUnsubToken(fromLaptop.triangle), ADDR);
    // Production still signs with its OWN key, not the laptop key.
    const prodMinted = unsub.signUnsubToken({ email: ADDR });
    const p = Buffer.from(prodMinted, 'base64url').toString('utf8');
    const payload = p.slice(0, p.lastIndexOf('.'));
    assert.equal(p.slice(p.lastIndexOf('.') + 1), sig16(REAL, payload));
  });
  // Without UNSUB_SECRET_ALT in production, the laptop's link is refused.
  // This is why the Vercel variable must be live BEFORE the laptop key is used.
  withEnv({ UNSUB_SECRET: REAL, CRON_SECRET: CRON }, () => {
    assert.equal(unsub.verifyUnsubToken(fromLaptop.cohort, { now: AFTER_END }), null);
  });
});

// ── triangle-unsubscribe (token has no timestamp) ──────────────────────────

test('triangle mint: refuses when neither UNSUB_SECRET nor CRON_SECRET is set', () => {
  withEnv({}, () => {
    assert.throws(() => triangle.signUnsubToken({ email: ADDR }), /UNSUB_SECRET/);
  });
});

test('triangle verify: real-secret tokens work, including ones a local sender signed with CRON_SECRET', () => {
  withEnv({ UNSUB_SECRET: REAL, CRON_SECRET: CRON }, () => {
    assert.equal(triangle.verifyUnsubToken(triangle.signUnsubToken({ email: ADDR })), ADDR);
    assert.equal(triangle.verifyUnsubToken(triToken(CRON)), ADDR);
    assert.equal(triangle.verifyUnsubToken(triToken(REAL), { allowLegacy: true, now: AFTER_END }), ADDR);
  });
});

test('triangle verify: a dev-fallback token is refused by default (score, review, anything but unsubscribe)', () => {
  withEnv({ UNSUB_SECRET: REAL, CRON_SECRET: CRON }, () => {
    assert.equal(triangle.verifyUnsubToken(triToken(DEV)), null);
  });
});

test('triangle verify: the unsubscribe click still honors a dev-fallback token until the end date', () => {
  withEnv({ UNSUB_SECRET: REAL, CRON_SECRET: CRON }, () => {
    assert.equal(triangle.verifyUnsubToken(triToken(DEV), { allowLegacy: true, now: BEFORE_END }), ADDR);
    assert.equal(triangle.verifyUnsubToken(triToken(DEV), { allowLegacy: true, now: AFTER_END }), null);
  });
});

// ── score-get: must never accept a token forged from source code ───────────
test('score-get: a token forged with the dev fallback gets 401, in both token forms', async () => {
  await withEnv({ UNSUB_SECRET: REAL, CRON_SECRET: CRON }, async () => {
    for (const t of [triToken(DEV), sig24(DEV, ADDR)]) {
      const res = mockRes();
      await scoreGet({ method: 'GET', query: { e: ADDR, t } }, res);
      assert.equal(res.statusCode, 401, `token ${t.slice(0, 12)}... must be refused`);
    }
  });
});

test('score-get: a real token gets past the token check', async () => {
  await withEnv({ UNSUB_SECRET: REAL, CRON_SECRET: CRON }, async () => {
    for (const t of [triToken(REAL), sig24(REAL, ADDR)]) {
      const res = mockRes();
      await scoreGet({ method: 'GET', query: { e: ADDR, t } }, res);
      // No KV in unit tests, so the lookup itself fails (500) or misses (404).
      // Either one proves the token was accepted.
      assert.notEqual(res.statusCode, 401);
    }
  });
});

// ── one-time-offer tokens ──────────────────────────────────────────────────
test('oto: refuses to mint with no secret, refuses a dev-forged token, accepts a real one', () => {
  withEnv({}, () => {
    assert.throws(() => oto.signOtoToken({ email: ADDR }), /UNSUB_SECRET/);
  });
  withEnv({ UNSUB_SECRET: REAL, CRON_SECRET: CRON }, () => {
    const now = String(Date.now());
    const forged = b64(`${ADDR}:${now}:${sig24(DEV, `${ADDR}:${now}`)}`);
    assert.equal(oto.verifyOtoToken(forged), null);
    assert.equal(oto.verifyOtoToken(oto.signOtoToken({ email: ADDR }))?.email, ADDR);
  });
});

// ── Day 7 opt-in link ──────────────────────────────────────────────────────
test('continue: with no secret configured, a fallback-signed opt-in token is refused', async () => {
  await withEnv({}, async () => {
    const p = `${ADDR}.${SENT_NOV_2026}`;
    const res = mockRes();
    await continueHandler({ query: { t: b64(`${p}.${sig16(FALLBACK, p)}`) } }, res);
    assert.equal(res.statusCode, 400);
  });
});

// ── the fallback strings live in exactly one file ──────────────────────────
test('source: no tracked api or script file carries a public fallback secret, except _signing-secrets.js', () => {
  const tracked = execSync('git ls-files api scripts', { cwd: REPO, encoding: 'utf8' })
    .split('\n')
    .filter((f) => /\.(js|mjs)$/.test(f) && f !== 'api/_signing-secrets.js');
  const offenders = tracked.filter((f) => {
    const src = fs.readFileSync(path.join(REPO, f), 'utf8');
    return src.includes(FALLBACK) || src.includes(DEV);
  });
  assert.deepEqual(offenders, []);
});
