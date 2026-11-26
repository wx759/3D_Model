import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVoiceCommand } from '../src/voiceCommand.ts';
import { createCarState } from '../src/carState.ts';
import { createApp } from '../server/index.js';

const objects = [
  ['车窗', 'window'], ['驾驶位车窗', 'window'],
  ['车门', 'door'], ['驾驶位车门', 'door'],
  ['后备箱', 'trunk'], ['尾箱', 'trunk'],
];

test('P3-02: all 40 allowed command combinations map to the intended part and target state', () => {
  let count = 0;
  for (const [name, part] of objects) {
    for (const action of ['开', '打开', '开启']) {
      assert.deepEqual(parseVoiceCommand(action + name), { part, open: true });
      count++;
    }
    for (const action of ['关', '关闭', '关上']) {
      assert.deepEqual(parseVoiceCommand(action + name), { part, open: false });
      count++;
    }
  }
  for (const name of ['车窗', '驾驶位车窗']) {
    assert.deepEqual(parseVoiceCommand('降下' + name), { part: 'window', open: true });
    assert.deepEqual(parseVoiceCommand('升起' + name), { part: 'window', open: false });
    count += 2;
  }
  assert.equal(count, 40);
});

test('P3-03: spaces and ending punctuation do not change command meaning', () => {
  assert.deepEqual(parseVoiceCommand('打开 车窗'), { part: 'window', open: true });
  assert.deepEqual(parseVoiceCommand('关闭驾驶位 车门。'), { part: 'door', open: false });
  assert.deepEqual(parseVoiceCommand('开 尾箱！'), { part: 'trunk', open: true });
  assert.deepEqual(parseVoiceCommand(' 升起 驾驶位车窗。 '), { part: 'window', open: false });
});

test('P3-04: unsupported text cannot produce a car intent', () => {
  for (const text of ['打开车灯', '打开副驾驶车门', '播放音乐', '', '车门打开', '降下车门']) {
    assert.equal(parseVoiceCommand(text), null, text);
  }
});

test('P3-08: parsing an intent does not mutate the P2 car state', () => {
  const car = createCarState();
  car.toggle('door');
  const before = car.getState();
  assert.deepEqual(parseVoiceCommand('打开车窗'), { part: 'window', open: true });
  assert.deepEqual(parseVoiceCommand('关闭后备箱'), { part: 'trunk', open: false });
  assert.deepEqual(car.getState(), before);
});

function wav() {
  const buffer = Buffer.alloc(46);
  buffer.write('RIFF', 0); buffer.writeUInt32LE(38, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(16000, 24); buffer.writeUInt32LE(32000, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36); buffer.writeUInt32LE(2, 40);
  return buffer;
}

async function withServer(app, run) {
  const server = app.listen(0, '127.0.0.1');
  try { await new Promise(resolve => server.once('listening', resolve)); await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test('P3-06: upstream failures are classified and never returned as executable text', async () => {
  for (const status of [429, 503, 504]) {
    await withServer(createApp({ apiKey: 'test-secret', fetcher: async () => new Response('', { status }) }), async base => {
      const response = await fetch(`${base}/api/transcribe`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav() });
      assert.equal(response.status, 502);
      const result = await response.json();
      assert.match(result.error, new RegExp(String(status)));
      assert.equal(result.text, undefined);
      assert.ok(!JSON.stringify(result).includes('test-secret'));
    });
  }
  await withServer(createApp({ apiKey: 'test-secret', fetcher: async () => { throw new Error('network'); } }), async base => {
    const response = await fetch(`${base}/api/transcribe`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav() });
    assert.equal(response.status, 502);
    const result = await response.json();
    assert.ok(result.error);
    assert.equal(result.text, undefined);
  });
});
