// Forge Ledger as the second destination: what postToForge sends, when it skips, and that a
// failure to reach Forge never fails the submission. Node's own test runner; fictional data only.
const { afterEach, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { postToForge } = require('../submission-utils');

const SECRET = 'forge-destination-test-secret-0123456789';
const PAYLOAD = { submissionType: 'online_form', source: 'collette-intake-form-netlify', clientName: 'Test Fictional' };
let server;
let origin;
let received;
let answer;
const saved = {};

beforeEach(async () => {
  received = [];
  answer = { status: 202, delay: 0 };
  server = http.createServer((request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      received.push({ method: request.method, url: request.url, headers: request.headers, body: Buffer.concat(chunks).toString('utf8') });
      setTimeout(() => {
        response.writeHead(answer.status, { 'content-type': 'application/json' });
        response.end('{}');
      }, answer.delay);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  for (const name of ['FORGE_INTAKE_WEBHOOK_URL', 'FORGE_INTAKE_WEBHOOK_SECRET', 'FORGE_INTAKE_TIMEOUT_MS']) {
    saved[name] = process.env[name];
    delete process.env[name];
  }
});

afterEach(() => {
  server.closeAllConnections();
  server.close();
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

test('posts the payload as JSON with the secret as a bearer header', async () => {
  process.env.FORGE_INTAKE_WEBHOOK_URL = `${origin}/api/v1/crm/intake-submissions`;
  process.env.FORGE_INTAKE_WEBHOOK_SECRET = SECRET;
  const result = await postToForge(PAYLOAD);
  assert.deepEqual(result, { status: 202, skipped: false });
  assert.equal(received.length, 1);
  assert.equal(received[0].method, 'POST');
  assert.equal(received[0].url, '/api/v1/crm/intake-submissions');
  assert.equal(received[0].headers['content-type'], 'application/json');
  assert.equal(received[0].headers.authorization, `Bearer ${SECRET}`);
  assert.deepEqual(JSON.parse(received[0].body), PAYLOAD);
});

test('skips, sending nothing, until both values are set', async () => {
  assert.deepEqual(await postToForge(PAYLOAD), { status: null, skipped: true });
  process.env.FORGE_INTAKE_WEBHOOK_URL = `${origin}/api/v1/crm/intake-submissions`;
  assert.deepEqual(await postToForge(PAYLOAD), { status: null, skipped: true });
  assert.equal(received.length, 0);
});

test('a refusal from Forge is reported, not thrown', async () => {
  process.env.FORGE_INTAKE_WEBHOOK_URL = `${origin}/api/v1/crm/intake-submissions`;
  process.env.FORGE_INTAKE_WEBHOOK_SECRET = SECRET;
  answer.status = 401;
  assert.deepEqual(await postToForge(PAYLOAD), { status: 401, skipped: false });
});

test('an unreachable or slow Forge never fails the submission', async () => {
  process.env.FORGE_INTAKE_WEBHOOK_SECRET = SECRET;
  process.env.FORGE_INTAKE_WEBHOOK_URL = 'http://127.0.0.1:9/api/v1/crm/intake-submissions';
  assert.deepEqual(await postToForge(PAYLOAD), { status: null, skipped: false });
  process.env.FORGE_INTAKE_WEBHOOK_URL = `${origin}/api/v1/crm/intake-submissions`;
  process.env.FORGE_INTAKE_TIMEOUT_MS = '50';
  answer.delay = 500;
  assert.deepEqual(await postToForge(PAYLOAD), { status: null, skipped: false });
});

test('a redirect is never followed, so the payload goes nowhere else', async () => {
  const elsewhere = [];
  const other = http.createServer((request, response) => {
    elsewhere.push(request.method);
    request.resume();
    response.writeHead(202);
    response.end('{}');
  });
  await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));
  try {
    server.removeAllListeners('request');
    server.on('request', (request, response) => {
      request.resume();
      response.writeHead(307, { location: `http://127.0.0.1:${other.address().port}/taken` });
      response.end();
    });
    process.env.FORGE_INTAKE_WEBHOOK_URL = `${origin}/api/v1/crm/intake-submissions`;
    process.env.FORGE_INTAKE_WEBHOOK_SECRET = SECRET;
    assert.deepEqual(await postToForge(PAYLOAD), { status: null, skipped: false });
    assert.equal(elsewhere.length, 0);
  } finally {
    other.closeAllConnections();
    other.close();
  }
});

test('a failure is logged without the secret, the address or the payload', async () => {
  const lines = [];
  const original = { error: console.error, warn: console.warn };
  console.error = (...parts) => lines.push(parts.join(' '));
  console.warn = (...parts) => lines.push(parts.join(' '));
  try {
    // A secret the runtime refuses as a header value: its error message repeats the value.
    process.env.FORGE_INTAKE_WEBHOOK_SECRET = `${SECRET}\nsecond-line`;
    process.env.FORGE_INTAKE_WEBHOOK_URL = `${origin}/api/v1/crm/intake-submissions`;
    assert.deepEqual(await postToForge(PAYLOAD), { status: null, skipped: false });
    // An address the runtime refuses: its error message repeats the address.
    process.env.FORGE_INTAKE_WEBHOOK_SECRET = SECRET;
    process.env.FORGE_INTAKE_WEBHOOK_URL = 'http://user:address-password@127.0.0.1:9/private-path';
    assert.deepEqual(await postToForge(PAYLOAD), { status: null, skipped: false });
  } finally {
    console.error = original.error;
    console.warn = original.warn;
  }
  assert.equal(lines.length, 2);
  for (const line of lines) {
    for (const hidden of [SECRET, 'second-line', 'address-password', 'private-path', 'Test Fictional']) {
      assert.equal(line.includes(hidden), false, `a log line repeats "${hidden}"`);
    }
  }
});

test('a timeout that is not a positive number falls back to the default and still sends', async () => {
  process.env.FORGE_INTAKE_WEBHOOK_URL = `${origin}/api/v1/crm/intake-submissions`;
  process.env.FORGE_INTAKE_WEBHOOK_SECRET = SECRET;
  for (const value of ['abc', '0', '-5', '']) {
    process.env.FORGE_INTAKE_TIMEOUT_MS = value;
    assert.deepEqual(await postToForge(PAYLOAD), { status: 202, skipped: false }, `FORGE_INTAKE_TIMEOUT_MS=${value}`);
  }
  assert.equal(received.length, 4);
});

test('the send gets only what is left of the request, and is skipped when nothing is left', async () => {
  process.env.FORGE_INTAKE_WEBHOOK_URL = `${origin}/api/v1/crm/intake-submissions`;
  process.env.FORGE_INTAKE_WEBHOOK_SECRET = SECRET;
  process.env.FORGE_INTAKE_BUDGET_MS = '9000';
  // 8.9 s of a 9 s allowance already used: nothing is sent.
  assert.deepEqual(await postToForge(PAYLOAD, { startedAt: 0, now: () => 8900 }), { status: null, skipped: true });
  assert.equal(received.length, 0);
  // 8.1 s used: 400 ms are left after the margin, less than the answer takes, so it stops there.
  answer.delay = 1500;
  const before = Date.now();
  assert.deepEqual(await postToForge(PAYLOAD, { startedAt: 0, now: () => 8100 }), { status: null, skipped: false });
  assert.ok(Date.now() - before < 1200, 'the send ran past what was left');
  // Plenty left: sent and answered.
  answer.delay = 0;
  assert.deepEqual(await postToForge(PAYLOAD, { startedAt: 0, now: () => 1000 }), { status: 202, skipped: false });
});
