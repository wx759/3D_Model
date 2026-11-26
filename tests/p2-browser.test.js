import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import puppeteer from 'puppeteer-core';

const url = 'http://127.0.0.1:5190/';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let vite;
let browser;
let page;
const errors = [];

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(url)).ok) return; } catch { /* starting */ }
    await pause(100);
  }
  throw new Error('Vite did not start');
}
async function status() {
  return page.$$eval('[data-car-part]', elements => elements.map(element => element.textContent));
}
async function image() {
  await pause(80);
  return createHash('sha256').update(await (await page.$('#car-view canvas')).screenshot()).digest('hex');
}
async function click(x, y, delay = 650) { await page.mouse.click(x, y); await pause(delay); }
async function resetView() { await page.click('#reset-view'); await pause(150); }
async function rearView() {
  await page.mouse.move(640, 430);
  await page.mouse.down();
  await page.mouse.move(460, 430, { steps: 12 });
  await page.mouse.up();
  await pause(100);
}

before(async () => {
  vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5190', '--strictPort'], { stdio: 'ignore' });
  await waitForServer();
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1000, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
});
beforeEach(async () => { await page.goto(url, { waitUntil: 'networkidle0' }); await page.waitForSelector('#car-view canvas'); });
after(async () => { await browser?.close(); vite?.kill(); });

test('P2-01: initial status is closed for all three parts', async () => {
  assert.deepEqual(await status(), ['关闭', '关闭', '关闭']);
  assert.deepEqual(errors, []);
});

test('P2-02: window, door, and trunk each open and close by clicking', async () => {
  await click(660, 400);
  assert.deepEqual(await status(), ['打开', '关闭', '关闭']);
  await click(660, 400);
  assert.deepEqual(await status(), ['关闭', '关闭', '关闭']);
  await click(660, 480);
  assert.deepEqual(await status(), ['关闭', '打开', '关闭']);
  await click(660, 480);
  assert.deepEqual(await status(), ['关闭', '关闭', '关闭']);
  await rearView();
  await click(730, 454);
  assert.deepEqual(await status(), ['关闭', '关闭', '打开']);
  await click(700, 390);
  assert.deepEqual(await status(), ['关闭', '关闭', '关闭']);
});

test('P2-03: opened parts keep a clickable close target', async () => {
  await click(660, 400);
  assert.equal((await status())[0], '打开');
  await click(660, 400);
  assert.equal((await status())[0], '关闭');
  await click(660, 480);
  assert.equal((await status())[1], '打开');
  await click(660, 480);
  assert.equal((await status())[1], '关闭');
  await rearView();
  await click(730, 454);
  assert.equal((await status())[2], '打开');
  await click(700, 390);
  assert.equal((await status())[2], '关闭');
});

test('P2-04: clicking noninteractive body areas does not change status', async () => {
  for (const [x, y] of [[470, 435], [620, 350], [580, 535]]) await click(x, y, 100);
  assert.deepEqual(await status(), ['关闭', '关闭', '关闭']);
});

test('P2-05: dragging from the door rotates without toggling it', async () => {
  await page.mouse.move(660, 480);
  await page.mouse.down();
  await page.mouse.move(530, 480, { steps: 10 });
  await page.mouse.up();
  assert.deepEqual(await status(), ['关闭', '关闭', '关闭']);
  await resetView();
  await click(660, 480);
  assert.equal((await status())[1], '打开');
});

test('P2-06: second click during an animation wins', async () => {
  await click(660, 480, 80);
  await click(660, 480);
  assert.deepEqual(await status(), ['关闭', '关闭', '关闭']);
});

test('P2-07: component state remains independent', async () => {
  await click(660, 400);
  await click(660, 480);
  assert.deepEqual(await status(), ['打开', '打开', '关闭']);
  await rearView();
  await click(730, 454);
  assert.deepEqual(await status(), ['打开', '打开', '打开']);
  await resetView();
  await click(660, 480);
  assert.deepEqual(await status(), ['打开', '关闭', '打开']);
});

test('P2-08: different parts can animate at the same time', async () => {
  await rearView();
  await click(550, 455, 70);
  await click(730, 454);
  assert.deepEqual(await status(), ['关闭', '打开', '打开']);
});

test('P2-09: camera controls do not change car state', async () => {
  await click(660, 400);
  const original = await status();
  await rearView();
  await page.mouse.move(650, 430);
  await page.mouse.wheel({ deltaY: -400 });
  await resetView();
  await resetView();
  assert.deepEqual(await status(), original);
});

test('P2-10: reload restores closed status and initial camera view', async () => {
  const initial = await image();
  await click(660, 400);
  await rearView();
  assert.notEqual(await image(), initial);
  await page.reload({ waitUntil: 'networkidle0' });
  assert.deepEqual(await status(), ['关闭', '关闭', '关闭']);
  assert.equal(await image(), initial);
});
