import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import puppeteer from 'puppeteer-core';

const url = 'http://127.0.0.1:5189/';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let vite;
let browser;
let page;
const pageErrors = [];

async function ready() {
  for (let attempt = 0; attempt < 50; attempt++) {
    try { if ((await fetch(url)).ok) return; } catch { /* server is starting */ }
    await pause(100);
  }
  throw new Error('Vite did not start');
}

async function canvas() { return page.$('#car-view canvas'); }
async function imageHash() {
  await pause(100);
  return createHash('sha256').update(await (await canvas()).screenshot()).digest('hex');
}
async function center() {
  const bounds = await (await canvas()).boundingBox();
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, bounds };
}
async function reset() { await page.click('#reset-view'); await pause(100); }
async function drag(dx, dy) {
  const p = await center();
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + dx, p.y + dy, { steps: 8 });
  await page.mouse.up();
}

before(async () => {
  vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5189', '--strictPort'], { stdio: 'ignore' });
  await ready();
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#car-view canvas');
});
after(async () => { await browser?.close(); vite?.kill(); });

test('P1-01: the 3D canvas renders without a page error', async () => {
  const element = await canvas();
  const data = await element.evaluate(node => ({ width: node.width, height: node.height }));
  assert.ok(data.width > 0 && data.height > 0);
  assert.ok((await element.screenshot()).length > 10000);
  assert.deepEqual(pageErrors, []);
});

test('P1-02: drag rotates; moving after release does not', async () => {
  await reset();
  const initial = await imageHash();
  await drag(140, 45);
  const rotated = await imageHash();
  assert.notEqual(rotated, initial);
  await page.mouse.move(30, 30);
  assert.equal(await imageHash(), rotated);
});

test('P1-03: wheel zooms in both directions', async () => {
  await reset();
  const p = await center();
  await page.mouse.move(p.x, p.y);
  const initial = await imageHash();
  await page.mouse.wheel({ deltaY: -400 });
  const closer = await imageHash();
  await page.mouse.wheel({ deltaY: 800 });
  const farther = await imageHash();
  assert.notEqual(initial, closer);
  assert.notEqual(closer, farther);
});

test('P1-04: zoom stops at near and far limits', async () => {
  await reset();
  const p = await center();
  await page.mouse.move(p.x, p.y);
  for (let i = 0; i < 20; i++) await page.mouse.wheel({ deltaY: -1000 });
  const nearest = await imageHash();
  for (let i = 0; i < 5; i++) await page.mouse.wheel({ deltaY: -1000 });
  assert.equal(await imageHash(), nearest);
  for (let i = 0; i < 35; i++) await page.mouse.wheel({ deltaY: 1000 });
  const farthest = await imageHash();
  for (let i = 0; i < 5; i++) await page.mouse.wheel({ deltaY: 1000 });
  assert.equal(await imageHash(), farthest);
  assert.notEqual(nearest, farthest);
});

test('P1-05: reset restores the initial camera image', async () => {
  await reset();
  const initial = await imageHash();
  await drag(-160, 50);
  const p = await center();
  await page.mouse.move(p.x, p.y);
  await page.mouse.wheel({ deltaY: -400 });
  assert.notEqual(await imageHash(), initial);
  await reset();
  assert.equal(await imageHash(), initial);
});

test('P1-06: repeated rotations and resets remain stable', async () => {
  await reset();
  const initial = await imageHash();
  for (let i = 0; i < 3; i++) { await drag(190, -60); await reset(); assert.equal(await imageHash(), initial); }
  await reset();
  assert.equal(await imageHash(), initial);
});

test('P1-07: releasing outside the canvas ends the drag', async () => {
  await reset();
  const p = await center();
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.bounds.x + p.bounds.width + 20, p.y, { steps: 8 });
  await page.mouse.up();
  const released = await imageHash();
  await page.mouse.move(p.x, p.y);
  assert.equal(await imageHash(), released);
});

test('P1-08: resizing updates the canvas dimensions', async () => {
  for (const [width, height] of [[1100, 800], [900, 700], [1280, 900]]) {
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await pause(150);
    const sizes = await (await canvas()).evaluate(node => ({ canvasW: node.width, canvasH: node.height, cssW: node.clientWidth, cssH: node.clientHeight }));
    assert.ok(sizes.canvasW > 0 && sizes.canvasH > 0);
    assert.equal(sizes.canvasW, sizes.cssW);
    assert.equal(sizes.canvasH, sizes.cssH);
    assert.deepEqual(pageErrors, []);
  }
});
