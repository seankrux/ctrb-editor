const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const editorPath = path.join(__dirname, 'ctrb_web_editor_v5.html');
const html = fs.readFileSync(editorPath, 'utf8');
const script = html.match(/<script>([\s\S]+)<\/script>/)[1];
assert.match(script, /app\.init\(\);\s*$/);
const editorScript = script.replace(/app\.init\(\);\s*$/, '');

function openBulkEditor() {
    const controls = new Map();
    const panelClasses = new Set(['hidden']);
    const panel = {
        classList: {
            contains: name => panelClasses.has(name),
            add: name => panelClasses.add(name),
            remove: name => panelClasses.delete(name),
        },
    };
    const fields = {
        set innerHTML(markup) {
            controls.clear();
            for (const match of markup.matchAll(/<(input|textarea|select)\b[^>]*\bid="(bulk-[^"]+)"[^>]*>/g)) {
                const [openingTag, tag, id] = match;
                const textStart = match.index + openingTag.length;
                const textEnd = markup.indexOf('</textarea>', textStart);
                const value = tag === 'textarea' ? markup.slice(textStart, textEnd) : '';
                controls.set(id, { tag, type: tag === 'select' ? 'select-one' : tag, value });
            }
        },
    };
    const document = {
        getElementById(id) {
            if (id === 'bulk-edit-panel') return panel;
            if (id === 'bulk-edit-fields') return fields;
            return controls.get(id);
        },
        querySelectorAll(selector) {
            const tags = selector.split(',').map(part => part.trim().split(' ').at(-1));
            return [...controls.values()].filter(control => tags.includes(control.tag));
        },
        createElement() {
            return {
                set textContent(value) {
                    this.innerHTML = value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
                },
            };
        },
    };
    const app = vm.runInNewContext(editorScript + '\napp;', { document });
    app.saveToStorage = () => {};
    app.renderData = () => {};
    app.showToast = () => {};
    app.campaigns = ['sample', 'selected-a', 'selected-b'].map(id => ({
        ...app.generateCampaign('RefDVisit'),
        id,
        ProjectName: id,
        Keywords: [id + ' action'],
        lstKeywords: [id + ' search'],
        lstSites: ['https://' + id + '.invalid/'],
    }));
    app.selectedIds = new Set(['selected-a', 'selected-b']);
    app.toggleBulkEdit();
    return { app, controls };
}

function campaigns(app) {
    return JSON.parse(JSON.stringify(app.campaigns));
}

test('applying untouched Bulk Edit leaves every campaign unchanged', () => {
    const { app } = openBulkEditor();
    const expected = campaigns(app);
    app.applyBulkEdit();
    assert.deepEqual(campaigns(app), expected);
});

test('editing only Daily Limit preserves each campaign’s array fields', () => {
    const { app, controls } = openBulkEditor();
    const expected = campaigns(app);
    expected[1].DailyLimit = '7';
    expected[2].DailyLimit = '7';
    controls.get('bulk-DailyLimit').value = '7';
    app.applyBulkEdit();
    assert.deepEqual(campaigns(app), expected);
});

test('Clear clears array controls before Apply', () => {
    const { app, controls } = openBulkEditor();
    const expected = campaigns(app);
    controls.get('bulk-Keywords').value = 'unwanted pending edit';
    app.clearBulkEdit();
    assert.equal(controls.get('bulk-Keywords').value, '');
    app.applyBulkEdit();
    assert.deepEqual(campaigns(app), expected);
});

test('an explicit multiline array edit updates only that array for the selected campaigns', () => {
    const { app, controls } = openBulkEditor();
    const expected = campaigns(app);
    expected[1].Keywords = ['first edit', 'second edit'];
    expected[2].Keywords = ['first edit', 'second edit'];
    controls.get('bulk-Keywords').value = ' first edit \n\n second edit ';
    app.applyBulkEdit();
    assert.deepEqual(campaigns(app), expected);
});
