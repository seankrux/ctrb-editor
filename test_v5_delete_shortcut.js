const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { chromium } = require('playwright');

const html = readFileSync(join(__dirname, 'ctrb_web_editor_v5.html'));
const server = createServer((request, response) => {
    if (request.url !== '/editor') {
        response.writeHead(404).end();
        return;
    }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
});
let browser;
let editorUrl;

before(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    editorUrl = 'http://127.0.0.1:' + server.address().port + '/editor';
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
});

after(async () => {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
});

async function openSelectedCampaign(t, acceptConfirmation) {
    const page = await browser.newPage();
    t.after(() => page.close());
    await page.route('**/*', route => (
        route.request().url() === editorUrl ? route.continue() : route.abort()
    ));
    const confirmations = [];
    page.on('dialog', async dialog => {
        confirmations.push(dialog.message());
        if (acceptConfirmation) await dialog.accept();
        else await dialog.dismiss();
    });
    await page.goto(editorUrl);
    await page.evaluate(() => {
        const campaign = app.generateCampaign();
        Object.assign(campaign, { id: 'fixture-campaign', ProjectName: 'Fixture Campaign', Keywords: ['alpha', 'beta'] });
        app.campaigns = [campaign];
        app.filteredCampaigns = [campaign];
        app.selectedIds.add(campaign.id);
        app.renderData();
        app.updateBulkIndicator();
    });
    return { page, confirmations };
}

for (const [name, selector, value] of [
    ['Search', '#search-input', 'Fixture'],
    ['a spreadsheet textarea', '#table-body textarea', 'alpha\nbeta'],
]) {
    test('Delete edits ' + name + ' without opening a campaign confirmation', async t => {
        const { page, confirmations } = await openSelectedCampaign(t, false);
        const field = page.locator(selector).first();
        await field.fill(value);
        await field.evaluate(element => element.setSelectionRange(0, 1));
        await page.keyboard.press('Delete');
        assert.deepEqual(confirmations, []);
        assert.equal(await field.inputValue(), value.slice(1));
        assert.equal(await page.locator('#table-body .selected').count(), 1);
        assert.equal(await page.evaluate(() => app.campaigns.length), 1);
    });
}

test('Delete on the page confirms and removes the selected campaign', async t => {
    const { page, confirmations } = await openSelectedCampaign(t, true);
    await page.locator('body').evaluate(element => {
        element.tabIndex = -1;
        element.focus();
    });
    await page.keyboard.press('Delete');
    assert.deepEqual(confirmations, ['Delete 1 campaign(s)?']);
    assert.equal(await page.locator('#table-body tr').count(), 0);
});

test('the toolbar Delete button confirms and removes the selected campaign', async t => {
    const { page, confirmations } = await openSelectedCampaign(t, true);
    await page.locator('button[onclick="app.deleteSelected()"]').click();
    assert.deepEqual(confirmations, ['Delete 1 campaign(s)?']);
    assert.equal(await page.locator('#table-body tr').count(), 0);
});
