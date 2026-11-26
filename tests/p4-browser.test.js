import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const url = 'http://127.0.0.1:5192/';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let vite;
let browser;
let page;
let responses = [];

async function car() {
  return page.evaluate(() => Object.fromEntries(
    [...document.querySelectorAll('[data-car-part]')].map(element => [element.getAttribute('data-car-part'), element.textContent]),
  ));
}

async function say(text, status = 200) {
  responses.push({ text, status });
  await page.click('#record');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent?.includes('正在聆听'));
  await pause(250);
  await page.click('#record');
  await page.waitForFunction(() => document.querySelector('#record')?.textContent === '点击开始录音');
  return page.evaluate(() => ({ transcript: document.querySelector('#transcript')?.textContent, status: document.querySelector('#status')?.textContent }));
}

before(async () => {
  vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5192', '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(url)).ok) break; } catch { /* starting */ }
    if (i === 49) throw new Error('Vite did not start');
    await pause(100);
  }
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
    const response = responses.shift() || { text: '打开车窗', status: 200 };
    void request.respond({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.status === 200 ? { text: response.text } : { error: '语音服务暂不可用' }) });
  });
});
beforeEach(async () => { responses = []; await page.goto(url, { waitUntil: 'networkidle0' }); });
after(async () => { await browser?.close(); vite?.kill(); });

test('P4-01: voice sets all three car parts open and closed independently', async () => {
  for (const [name, part] of [['车窗', 'window'], ['车门', 'door'], ['后备箱', 'trunk']]) {
    assert.match((await say(`打开${name}`)).transcript, new RegExp(`打开${name}`));
    assert.equal((await car())[part], '打开');
  }
  for (const [name, part] of [['车窗', 'window'], ['车门', 'door'], ['后备箱', 'trunk']]) {
    assert.match((await say(`关闭${name}`)).transcript, new RegExp(`关闭${name}`));
    assert.equal((await car())[part], '关闭');
  }
});

test('P4-03/04: unsupported commands preserve state and repeated commands are idempotent', async () => {
  assert.match((await say('打开 车窗。')).transcript, /打开 车窗/);
  assert.match((await say('打开车窗')).transcript, /打开车窗/);
  assert.equal((await car()).window, '打开');
  assert.equal((await say('打开副驾驶车门')).status, '不支持此指令');
  assert.deepEqual(await car(), { window: '打开', door: '关闭', trunk: '关闭' });
});

test('P4-02: all 40 allowed phrases set the corresponding car state', async () => {
  const names = [['车窗', 'window'], ['驾驶位车窗', 'window'], ['车门', 'door'], ['驾驶位车门', 'door'], ['后备箱', 'trunk'], ['尾箱', 'trunk']];
  for (const [word, open] of [['开', true], ['打开', true], ['开启', true], ['关', false], ['关闭', false], ['关上', false]]) {
    for (const [name, part] of names) {
      await say(word + name);
      assert.equal((await car())[part], open ? '打开' : '关闭', word + name);
    }
  }
  for (const [word, open] of [['降下', true], ['升起', false]]) {
    for (const name of ['车窗', '驾驶位车窗']) {
      await say(word + name);
      assert.equal((await car()).window, open ? '打开' : '关闭', word + name);
    }
  }
});

test('P4-06/07: mouse and voice share state, including after voice failure', async () => {
  await say('打开车门');
  assert.equal((await car()).door, '打开');
  await page.mouse.click(660, 480);
  assert.equal((await car()).door, '关闭');
  assert.match((await say('关上车门')).transcript, /关上车门/);
  await say('打开车门', 502);
  await page.mouse.click(660, 480);
  assert.equal((await car()).door, '打开');
});

test('P4-05: successive opposite voice commands leave the latest target', async () => {
  await say('打开车窗');
  await say('关闭车窗');
  assert.equal((await car()).window, '关闭');
});

test('P4-07/08: failed voice request preserves state and refresh resets car', async () => {
  await say('打开后备箱');
  await say('关闭后备箱', 502);
  assert.equal((await car()).trunk, '打开');
  await page.reload({ waitUntil: 'networkidle0' });
  assert.deepEqual(await car(), { window: '关闭', door: '关闭', trunk: '关闭' });
});
