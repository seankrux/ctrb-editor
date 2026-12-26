const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { chromium } = require('playwright');

const editor = readFileSync(join(__dirname, 'ctrb_web_editor_v5.html'), 'utf8');
const editorUrl = 'http://127.0.0.1:4179/ctrb_web_editor_v5.html';
let browser;

before(async () => {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH });
});

after(async () => {
    await browser?.close();
});

async function openEditor(t) {
    const page = await browser.newPage();
    t.after(() => page.close());
    await page.route('**/*', route => route.request().url() === editorUrl
        ? route.fulfill({ contentType: 'text/html', body: editor })
        : route.abort());
    await page.addInitScript(() => {
        localStorage.setItem('ctrb_v5_campaigns', JSON.stringify([
            { id: 'alpha', ProjectName: 'Alpha', Type: 'DirectVisit' },
            { id: 'bravo', ProjectName: 'Bravo', Type: 'DirectVisit' },
            { id: 'charlie', ProjectName: 'Charlie', Type: 'DirectVisit' },
            { id: 'delta', ProjectName: 'Delta', Type: 'DirectVisit' },
        ]));
    });
    await page.goto(editorUrl);
    return page;
}

function clickRow(page, id, shift = false) {
    return page.locator(`#table-body tr[data-id="${id}"] td[onclick]`).first()
        .dispatchEvent('click', { shiftKey: shift });
}

function selectedRows(page) {
    return page.locator('#table-body tr.selected').evaluateAll(rows => rows.map(row => row.dataset.id));
}

test('Shift-click preserves both endpoints and existing selections in a forward range', async t => {
    const page = await openEditor(t);
    await clickRow(page, 'delta');
    await clickRow(page, 'alpha');
    await clickRow(page, 'charlie', true);
    assert.deepEqual(await selectedRows(page), ['alpha', 'bravo', 'charlie', 'delta']);
    assert.equal(await page.locator('#selected-count').textContent(), '4');
});

test('Shift-click selects the inclusive range in reverse order', async t => {
    const page = await openEditor(t);
    await clickRow(page, 'charlie');
    await clickRow(page, 'alpha', true);
    assert.deepEqual(await selectedRows(page), ['alpha', 'bravo', 'charlie']);
});

test('Shift-click toggles normally when filtering hides the anchor', async t => {
    const page = await openEditor(t);
    await clickRow(page, 'alpha');
    await page.locator('#search-input').fill('delta');
    await clickRow(page, 'delta', true);
    assert.deepEqual(await selectedRows(page), ['delta']);
    assert.equal(await page.locator('#selected-count').textContent(), '2');

    await clickRow(page, 'delta');
    await page.locator('#search-input').fill('');
    assert.deepEqual(await selectedRows(page), ['alpha']);
    assert.equal(await page.locator('#selected-count').textContent(), '1');
});
