const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { chromium } = require('playwright');

const key = 'ctrb_v5_campaigns';
const html = readFileSync(join(__dirname, 'ctrb_web_editor_v5.html'));
let browser;
let origin;
let server;

before(async () => {
  server = createServer((request, response) => {
    if (request.url !== '/') {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
});

after(async () => {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

async function readStartup(storage) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.route('**/*', (route) => {
      return route.request().url().startsWith(origin + '/') ? route.continue() : route.abort();
    });
    await page.addInitScript(({ key, storage }) => localStorage.setItem(key, storage), { key, storage });
    await page.goto(origin);
    const status = await page.locator('#status-left').textContent();
    const toast = await page.locator('.toast-error .toast-content').allTextContents();
    const saved = await page.evaluate((key) => localStorage.getItem(key), key);
    const row = await page.locator('input[value="Saved sample"]').count();
    return { errors, status, toast, saved, row };
  } finally {
    await page.close();
  }
}

for (const [description, storage] of [
  ['null storage', 'null'],
  ['a non-array object', '{"unexpected":[]}'],
  ['a null row', '[null]'],
  ['a row with an invalid type', '[{"id":"sample","Type":7}]'],
  ['malformed JSON', '['],
]) {
  test('V5 starts safely with ' + description, async () => {
    const result = await readStartup(storage);
    assert.deepEqual(result.errors, []);
    assert.equal(result.status, 'Campaigns: 0 | Showing: 0');
    assert.deepEqual(result.toast, ['Failed to load saved campaigns']);
    assert.equal(result.saved, storage);
  });
}

test('V5 restores a valid stored campaign', async () => {
  const storage = '[{"id":"sample","Type":"GMap","ProjectName":"Saved sample"}]';
  const result = await readStartup(storage);
  assert.deepEqual(result.errors, []);
  assert.equal(result.status, 'Campaigns: 1 | Showing: 1');
  assert.equal(result.row, 1);
  assert.equal(result.saved, storage);
});
