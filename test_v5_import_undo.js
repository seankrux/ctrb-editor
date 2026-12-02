const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { chromium } = require('playwright');

const editor = readFileSync(join(__dirname, 'ctrb_web_editor_v5.html'));
const server = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(editor);
});
const campaign = { id: 'fixture-import', Type: 'DirectVisit', ProjectName: 'Imported campaign' };
const secondCampaign = { id: 'fixture-import-two', Type: 'DirectVisit', ProjectName: 'Second imported campaign' };
const existing = { id: 'fixture-existing', Type: 'DirectVisit', ProjectName: 'Existing campaign' };
const storageKey = 'ctrb_v5_campaigns';
let browser;

before(async () => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH });
});

after(async () => {
    try {
        await browser?.close();
    } finally {
        if (server.listening) await new Promise(resolve => server.close(resolve));
    }
});

async function openEditor(t, initialCampaigns) {
    const page = await browser.newPage();
    t.after(() => page.close());
    if (initialCampaigns) {
        await page.addInitScript(({ key, records }) => {
            if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(records));
        }, { key: storageKey, records: initialCampaigns });
    }
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    return page;
}

async function upload(page, json, expectedToast) {
    await page.getByRole('button', { name: /Import\/Export/ }).click();
    await page.locator('#file-input').setInputFiles({
        name: 'synthetic-backup.json',
        mimeType: 'application/json',
        buffer: Buffer.from(json),
    });
    await page.getByText(expectedToast, { exact: true }).waitFor();
    await page.getByRole('button', { name: /Spreadsheet/ }).click();
}

async function rowIds(page) {
    return page.locator('#table-body tr').evaluateAll(rows => rows.map(row => row.dataset.id));
}

function projectName(page, id) {
    return page.locator(`#table-body tr[data-id="${id}"] input[onchange*="ProjectName"]`);
}

test('Undo removes the first import in a fresh editor and persists the empty result', async t => {
    const page = await openEditor(t);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), null);
    await upload(page, JSON.stringify([campaign, secondCampaign]), 'Imported 2 campaign(s)');
    assert.deepEqual(await rowIds(page), [campaign.id, secondCampaign.id]);

    await page.getByTitle('Undo (Ctrl+Z)').click();
    assert.deepEqual(await rowIds(page), []);
    await page.waitForFunction(key => localStorage.getItem(key) === '[]', storageKey);
    await page.reload();
    assert.deepEqual(await rowIds(page), []);
});

test('Undo first restores an edited import and then restores the pre-import campaigns', async t => {
    const page = await openEditor(t, [existing]);
    await upload(page, JSON.stringify([campaign]), 'Imported 1 campaign(s)');
    assert.deepEqual(await rowIds(page), [existing.id, campaign.id]);
    await projectName(page, campaign.id).fill('Edited campaign');
    await projectName(page, campaign.id).press('Tab');
    const storedCampaigns = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
    assert.equal(storedCampaigns.find(record => record.id === campaign.id).ProjectName, 'Edited campaign');

    await page.keyboard.press('Control+z');
    assert.deepEqual(await rowIds(page), [existing.id, campaign.id]);
    assert.equal(await projectName(page, campaign.id).inputValue(), campaign.ProjectName);

    await page.getByTitle('Undo (Ctrl+Z)').click();
    assert.deepEqual(await rowIds(page), [existing.id]);
    assert.equal(await projectName(page, existing.id).inputValue(), existing.ProjectName);
});

test('a rejected import leaves the previous cell edit as the next Undo', async t => {
    const page = await openEditor(t, [existing]);
    await projectName(page, existing.id).fill('Edited campaign');
    await projectName(page, existing.id).press('Tab');
    await upload(page, '{}', 'Invalid format: expected array');
    assert.deepEqual(await rowIds(page), [existing.id]);
    assert.equal(await projectName(page, existing.id).inputValue(), 'Edited campaign');

    await page.getByTitle('Undo (Ctrl+Z)').click();
    assert.equal(await projectName(page, existing.id).inputValue(), existing.ProjectName);
});
