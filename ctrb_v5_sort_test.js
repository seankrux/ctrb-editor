const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(require('node:path').join(__dirname, 'ctrb_web_editor_v5.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.match(script, /\bapp\.init\(\);\s*$/);

function makeSpreadsheet() {
    const elements = new Map();
    for (const name of ['table-body', 'status-left', 'status-right', 'search-input', 'type-filter']) {
        elements.set(name, { innerHTML: '', textContent: '', value: '' });
    }
    const document = {
        getElementById: (id) => elements.get(id),
        createElement: () => ({
            textContent: '',
            get innerHTML() { return this.textContent; },
        }),
    };
    const app = vm.runInNewContext(script.replace(/\bapp\.init\(\);\s*$/, 'app;'), { document });
    app.visibleColumns = ['ProjectName', 'DailyLimit'];
    app.campaigns = [
        { id: 'middle', ProjectName: 'Beta middle', Type: 'GSearch', DailyLimit: 5 },
        { id: 'high', ProjectName: 'Alpha high', Type: 'DirectVisit', DailyLimit: 12 },
        { id: 'low', ProjectName: 'Alpha low', Type: 'DirectVisit', DailyLimit: 2 },
        { id: 'top', ProjectName: 'Beta top', Type: 'DirectVisit', DailyLimit: 20 },
    ];
    app.filteredCampaigns = [...app.campaigns];
    const displayed = () => Array.from(elements.get('table-body').innerHTML.matchAll(/data-id="([^"]+)"/g), (row) => row[1]);
    const filter = ({ search = '', type = '' } = {}) => {
        elements.get('search-input').value = search;
        elements.get('type-filter').value = type;
        app.filterSpreadsheet();
    };
    return { app, displayed, filter };
}

test('applying and clearing a search preserves ascending order', () => {
    const { app, displayed, filter } = makeSpreadsheet();
    app.sortByColumn('DailyLimit');
    assert.deepEqual(displayed(), ['low', 'middle', 'high', 'top']);
    filter({ search: 'alpha' });
    assert.deepEqual(displayed(), ['low', 'high']);
    filter();
    assert.deepEqual(displayed(), ['low', 'middle', 'high', 'top']);
    assert.deepEqual(app.campaigns.map((campaign) => campaign.id), ['middle', 'high', 'low', 'top']);
});

test('applying a campaign-type filter preserves descending order', () => {
    const { app, displayed, filter } = makeSpreadsheet();
    app.sortByColumn('DailyLimit');
    app.sortByColumn('DailyLimit');
    assert.deepEqual(displayed(), ['top', 'high', 'middle', 'low']);
    filter({ type: 'DirectVisit' });
    assert.deepEqual(displayed(), ['top', 'high', 'low']);
});

test('filters preserve the existing order before a column is selected', () => {
    const { displayed, filter } = makeSpreadsheet();
    filter({ search: 'alpha' });
    assert.deepEqual(displayed(), ['high', 'low']);
});
