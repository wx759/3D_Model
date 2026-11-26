import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/index.js';

function wav() {
  const b = Buffer.alloc(46);
  b.write('RIFF', 0); b.writeUInt32LE(38, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(2, 40);
  return b;
}

async function withServer(app, run) {
  const server = app.listen(0, '127.0.0.1');
  try { await new Promise(resolve => server.once('listening', resolve)); await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test('health responds without a key', async () => {
  await withServer(createApp({ apiKey: '' }), async base => {
    const response = await fetch(`${base}/api/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
  });
});

test('valid PCM WAV is forwarded and only transcript returns', async () => {
  let called = 0;
  const app = createApp({ apiKey: 'test-secret', fetcher: async (_url, options) => {
    called++;
    assert.equal(options.headers.Authorization, 'Bearer test-secret');
    assert.ok(options.body.get('file'));
    return new Response(JSON.stringify({ text: '打开车窗', request_id: 'hidden' }), { status: 200 });
  } });
  await withServer(app, async base => {
    const response = await fetch(`${base}/api/transcribe`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav() });
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.deepEqual(JSON.parse(body), { text: '打开车窗' });
    assert.ok(!body.includes('test-secret'));
  });
  assert.equal(called, 1);
});

test('invalid and missing audio are rejected', async () => {
  await withServer(createApp({ apiKey: 'test-secret' }), async base => {
    for (const body of [Buffer.alloc(0), Buffer.from('not wav')]) {
      const response = await fetch(`${base}/api/transcribe`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body });
      assert.equal(response.status, 400);
    }
  });
});

test('unsupported sample rate and excessive size are rejected', async () => {
  await withServer(createApp({ apiKey: 'test-secret' }), async base => {
    const wrongRate = wav(); wrongRate.writeUInt32LE(12345, 24);
    const bad = await fetch(`${base}/api/transcribe`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wrongRate });
    assert.equal(bad.status, 400);
    const huge = await fetch(`${base}/api/transcribe`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: Buffer.alloc(8 * 1024 * 1024 + 1) });
    assert.equal(huge.status, 413);
  });
});

test('upstream errors never become transcripts', async () => {
  const app = createApp({ apiKey: 'test-secret', fetcher: async () => new Response('', { status: 503 }) });
  await withServer(app, async base => {
    const response = await fetch(`${base}/api/transcribe`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav() });
    assert.equal(response.status, 502);
    const result = await response.json();
    assert.ok(result.error);
    assert.equal(result.text, undefined);
  });
});
