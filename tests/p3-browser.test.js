import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const url = 'http://127.0.0.1:5191/';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let vite;
let browser;
let page;
let queued = [];
let pending = null;
let requests = 0;

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(url)).ok) return; } catch { /* starting */ }
    await pause(100);
  }
  throw new Error('Vite did not start');
}

async function startRecording() {
  await page.click('#record');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent?.includes('正在聆听'));
  await pause(250);
}
async function stopRecording() {
  await page.click('#record');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent?.includes('识别中'));
}
async function completeRecording(response) {
  queued.push(response);
  await startRecording();
  await stopRecording();
  await page.waitForFunction(() => !document.querySelector('#record')?.hasAttribute('disabled'));
  return page.evaluate(() => ({
    status: document.querySelector('#status')?.textContent,
    transcript: document.querySelector('#transcript')?.textContent,
    intent: document.querySelector('#intent-result')?.textContent,
    car: [...document.querySelectorAll('[data-car-part]')].map(element => element.textContent),
  }));
}

before(async () => {
  vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5191', '--strictPort'], { stdio: 'ignore' });
  await waitForServer();
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  });
  page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1000 });
  await page.setRequestInterception(true);
  page.on('request', request => {
    if (!request.url().endsWith('/api/transcribe')) { void request.continue(); return; }
    requests++;
    const response = queued.shift();
    if (response === 'deferred') { pending = request; return; }
    const status = response?.status || 200;
    const body = response?.body || { text: '打开车窗。' };
    setTimeout(() => { void request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }); }, 150);
  });
});
beforeEach(async () => {
  queued = [];
  pending = null;
  requests = 0;
  await page.goto(url, { waitUntil: 'networkidle0' });
});
after(async () => { await browser?.close(); vite?.kill(); });

test('P3-01: two clicks move from listening to recognizing and then show the parsed result', async () => {
  assert.equal(await page.$eval('#status', element => element.textContent), '待机');
  queued.push('deferred');
  await startRecording();
  assert.equal(await page.$eval('#record', element => element.textContent), '点击结束并识别');
  await stopRecording();
  await page.waitForFunction(() => document.querySelector('#status')?.textContent?.includes('识别中'));
  await page.waitForFunction(() => document.querySelector('#record')?.hasAttribute('disabled'));
  await page.waitForFunction(() => document.querySelector('#status')?.textContent?.includes('识别中'));
  for (let i = 0; i < 30 && !pending; i++) await pause(50);
  assert.ok(pending);
  await pending.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ text: '打开车窗。' }) });
  await page.waitForFunction(() => document.querySelector('#status')?.textContent === '识别完成');
  assert.match(await page.$eval('#transcript', element => element.textContent), /打开车窗。/);
  assert.match(await page.$eval('#intent-result', element => element.textContent), /驾驶位车窗 → 打开/);
  assert.equal(requests, 1);
});

test('P3-05: valid, empty, unsupported, and service-error responses have distinct feedback', async () => {
  const valid = await completeRecording({ body: { text: '关闭尾箱。' } });
  assert.match(valid.intent, /后备箱 → 关闭/);
  assert.deepEqual(valid.car, ['关闭', '关闭', '关闭']);
  const empty = await completeRecording({ body: { text: '' } });
  assert.match(empty.status, /未识别到语音/);
  assert.equal(empty.intent, '');
  const unsupported = await completeRecording({ body: { text: '打开副驾驶车门' } });
  assert.match(unsupported.transcript, /打开副驾驶车门/);
  assert.equal(unsupported.intent, '不支持此指令');
  const failed = await completeRecording({ status: 502, body: { error: '语音服务暂不可用' } });
  assert.match(failed.status, /语音服务暂不可用/);
  assert.equal(failed.intent, '');
  assert.deepEqual(failed.car, ['关闭', '关闭', '关闭']);
  assert.equal(requests, 4);
});

test('P3-07: clicks while recognizing do not start a second recording or request', async () => {
  queued.push('deferred');
  await startRecording();
  await stopRecording();
  for (let i = 0; i < 30 && !pending; i++) await pause(50);
  assert.ok(pending);
  await page.$eval('#record', button => button.click());
  assert.equal(requests, 1);
  assert.equal(await page.$eval('#record', element => element.hasAttribute('disabled')), true);
  await pending.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ text: '打开车窗' }) });
  await page.waitForFunction(() => document.querySelector('#record')?.textContent === '点击开始录音');
  queued.push({ body: { text: '关闭车窗' } });
  await startRecording();
  await stopRecording();
  await page.waitForFunction(() => document.querySelector('#intent-result')?.textContent?.includes('驾驶位车窗 → 关闭'));
  assert.equal(requests, 2);
});
