'use strict';
/* Guard: what the map needs of the plugin. Its packs can be asked for, a rebuild tells
   the page which of them the vault holds, and the page can ask whether a note exists. */
const H = require('./helpers/harness.cjs');
const D = require('./helpers/device.cjs');
H.stubObsidian(D.obsidianStubs);
globalThis.window = { setTimeout: () => 0, clearTimeout() {} };
const mod = require('../main.js');
const T = mod.__testables;
const t = H.counter();
const cases = [];
const test = (name, fn) => cases.push([name, fn]);

const PACKS = ['mg', 'rl', 'rw', 'rd', 'rm', 'em', 'me', 'mi'];
const at = (id) => `Bible/search-data/${id}.json`;
const page = async (others) => {
  const d = await D.makeDevice(mod, H, undefined, others), win = {};
  d.open({ contentWindow: win, contentDocument: { addEventListener() {} } });
  return win;
};
const study = async (packs, layers) => {
  const vault = H.makeVault({
    'Bible/bible-search-template.html': '<title>Bible Search — Bible Study</title>\n__DATA_SCRIPTS__\n<script>const STUDY = __STUDY__; const STRUCT = __STRUCT__;window.setBibleSearchTheme = t => t;</script>',
    'Bible/KJV/Ruth/Ruth 1.md': '**1** Now it came to pass ^1\n',
    ...Object.fromEntries(packs.map((id) => [at(id), '{}'])),
  });
  await T.buildSearchIndex({ vault }, 'Bible Search.html', null, layers);
  return JSON.parse(/const STUDY = (\{.*?\});/.exec(vault._store.get('Bible Search.html'))[1]);
};

test('the-page-can-read-every-map-pack', async () => {
  const win = await page(Object.fromEntries(PACKS.map((id) => [at(id), id])));
  for (const id of PACKS) t.eq(await win.bibleSearchLoadData(id), id, id);
});
test('a-map-file-that-is-missing-is-called-by-its-own-name', async () => {
  const win = await page({}), said = new Set();
  for (const id of PACKS) {
    let m = ''; try { await win.bibleSearchLoadData(id); } catch (e) { m = e.message; }
    t.ok(/map/i.test(m) && !/Commentary/.test(m), `${id}: ${m}`); said.add(m.split(' could not ')[0]);
  }
  t.eq(said.size, PACKS.length, [...said].join());
});
test('a-rebuild-tells-the-page-which-map-packs-are-there', async () => {
  const all = await study(PACKS), none = await study([]), some = await study(['rm']), off = await study(PACKS, { places: false });
  for (const id of PACKS) t.eq([all[id], none[id], some[id], off[id]], [true, false, id === 'rm', false], id);
});
test('the-page-can-ask-whether-a-note-exists', async () => {
  const win = await page({ 'Bible History/Places/Hebron.md': 'x', 'Bible History/plan.html': 'x' });
  t.eq(win.bibleSearchHasNote('Bible History/Places/Hebron'), true, 'a note that is there');
  t.eq(win.bibleSearchHasNote('Bible History/Places/Nowhere'), false, 'one that is not');
  t.eq(win.bibleSearchHasNote('Bible History/Places'), false, 'a folder is not a note');
  t.eq(win.bibleSearchHasNote('Bible History/plan.html'), false, 'nor is another kind of file');
  for (const odd of [undefined, null, 5, '', {}, 'x'.repeat(5000)]) t.eq(win.bibleSearchHasNote(odd), false, 'nor ' + String(odd).slice(0, 20));
});

H.runCases(cases).then(() => t.done('The map gets its packs and its note links from the plugin'));
