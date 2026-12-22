'use strict';
/* Guard: a page built with Node and the page Update builds carry the same Church History
   note links and the same version mark.

     BIBLE_SEARCH_TEMPLATE=<scripture-vault>/Bible/bible-search-template.html \
     node tests/both-builders.test.cjs

   The Node builder is the one beside the template. Without it this test FAILS: a test
   that did not run has not passed. BIBLE_SEARCH_MAIN names another main.js. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const TEMPLATE = process.env.BIBLE_SEARCH_TEMPLATE;
if (!TEMPLATE || !fs.existsSync(TEMPLATE)) {
  console.error(`NOT RUN — BIBLE_SEARCH_TEMPLATE ${TEMPLATE ? 'names no file: ' + TEMPLATE : 'is not set'}. See the top of tests/both-builders.test.cjs.`);
  process.exit(1);
}
const H = require('./helpers/harness.cjs');
const notices = [];
H.stubObsidian({ Notice: class { constructor(m) { notices.push(String(m)); } setMessage() {} hide() {} } });
const MAIN = process.env.BIBLE_SEARCH_MAIN ? path.resolve(process.env.BIBLE_SEARCH_MAIN) : path.join(__dirname, '..', 'main.js');
const mod = require(MAIN), T = mod.__testables;
const t = H.counter(), cases = [];
const test = (name, fn) => cases.push([name, fn]);

const KIT = path.resolve(path.dirname(TEMPLATE), '..');
const TPL = 'Bible/bible-search-template.html', PAGE = 'Bible Search.html', LINKS = 'Bible/search-data/cn.json';
const SOURCE = 'tools/data/denominations.js', PACK = 'data/church-history.json';
const INSTALLED = '.obsidian/plugins/bible-search/';
const kit = (f) => fs.readFileSync(path.join(KIT, f), 'utf8');
const template = fs.readFileSync(TEMPLATE, 'utf8'), main = fs.readFileSync(MAIN, 'utf8');

const branch = (id, note) => ({ id, name: id, year: 100, when: '100', era: 'e', family: 'f', parents: [], ...(note ? { note } : {}), blurb: 'About ' + id });
const tree = (...nodes) => ({ eras: [{ id: 'e' }], families: [{ id: 'f' }], nodes });
const NOTED = tree(branch('oak', 'A Note </script> on "Oak"'), branch('elm'), branch('ash', 'Ash (312)'), branch('constructor'));
const source = (d) => 'module.exports = ' + JSON.stringify(d) + ';';
const pack = (d) => JSON.stringify({ ...d, nodes: d.nodes.map(({ note, ...rest }) => rest) });

const made = [];
process.on('exit', () => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
// A vault on disk. A null leaves out a file the vault has otherwise.
function vaultOf(extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'both-builders-'));
  made.push(dir);
  const v = {
    dir,
    has: (f) => fs.existsSync(path.join(dir, f)),
    read: (f) => fs.readFileSync(path.join(dir, f), 'utf8'),
    write(f, text) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); },
  };
  const files = {
    'Bible/KJV/Ruth/Ruth 1.md': '**1** In the days ^1\n',
    'Bible/build-bible-search.js': kit('Bible/build-bible-search.js'),
    'tools/lib/translations.js': kit('tools/lib/translations.js'),
    [TPL]: template, [INSTALLED + 'main.js']: main, ...extra,
  };
  for (const [f, text] of Object.entries(files)) if (text !== null) v.write(f, text);
  return v;
}
function nodePage(v, ...flags) {
  const r = spawnSync(process.execPath, [path.join(v.dir, 'Bible/build-bible-search.js'), v.dir, path.join(v.dir, TPL), path.join(v.dir, PAGE), ...flags], { encoding: 'utf8' });
  t.eq(r.status, 0, 'the Node build: ' + r.stdout + r.stderr);
  return v.read(PAGE);
}
// What pressing Update builds in that vault. Obsidian does not list the settings folder.
async function plugin(v, settings = {}) {
  const files = {};
  for (const e of fs.readdirSync(v.dir, { recursive: true, withFileTypes: true })) {
    const rel = path.relative(v.dir, path.join(e.parentPath || e.path, e.name)).split(path.sep).join('/');
    if (e.isFile() && !rel.startsWith('.')) files[rel] = v.read(rel);
  }
  const p = new mod(), vault = H.makeVault(files);
  p.app = { vault, workspace: { getLeavesOfType: () => [] } };
  p.loadData = async () => ({ htmlPath: PAGE, onboarded: true, ...settings });
  p.saveData = async () => {}; p.refreshViews = () => {};
  await p.loadSettings();
  const u = { p, vault, async update() {
    const r = await p.updateAll(() => {});
    u.said = r.message;
    t.ok(r.done, 'the update: ' + r.message);
    return vault._store.get(PAGE);
  } };
  return u;
}
const chart = (page) => { const m = /<script type="application\/json" id="cd">(.*?)<\/script>/s.exec(page); return m && JSON.parse(m[1]); };
const links = (page) => Object.fromEntries(chart(page).nodes.filter((n) => n.note).map((n) => [n.id, n.note]));
const mark = (page) => T.markOf(new TextEncoder().encode(page).buffer);
const WANT = { oak: 'A Note </script> on "Oak"', ash: 'Ash (312)' };

test('update-keeps-the-note-links-the-node-build-made', async () => {
  const v = vaultOf({ [SOURCE]: source(NOTED), [PACK]: pack(NOTED) });
  const byNode = nodePage(v);
  t.eq(links(byNode), WANT, 'the Node page has the links');
  const byPlugin = await (await plugin(v)).update();
  t.eq(links(byPlugin), WANT, 'and so has the page after Update');
  t.eq(chart(byPlugin), chart(byNode), 'the whole chart is the same');
});

test('a-downloaded-tree-gets-the-links-too', async () => {
  const v = vaultOf({ [SOURCE]: source(NOTED), [PACK]: pack(NOTED) });
  nodePage(v);
  v.write('Bible/church-history.json', pack(NOTED));
  t.eq(links(await (await plugin(v)).update()), WANT, 'from the downloaded pack');
});

test('without-the-source-node-reads-the-same-links', async () => {
  const v = vaultOf({ [PACK]: pack(NOTED), [LINKS]: JSON.stringify(WANT) });
  t.eq(links(nodePage(v)), WANT, 'Node');
  t.eq(JSON.parse(v.read(LINKS)), WANT, 'which leaves the file alone');
  t.eq(links(await (await plugin(v)).update()), WANT, 'the plugin');
});

test('links-taken-out-of-the-source-go-from-both', async () => {
  const v = vaultOf({ [SOURCE]: source(NOTED), [PACK]: pack(NOTED) });
  nodePage(v);
  v.write(SOURCE, source(tree(branch('oak'), branch('elm', 'Elm'), branch('ash'), branch('constructor'))));
  t.eq(links(nodePage(v)), { elm: 'Elm' }, 'Node, after a change');
  t.eq(links(await (await plugin(v)).update()), { elm: 'Elm' }, 'the plugin, after a change');
  v.write(SOURCE, source(JSON.parse(pack(NOTED))));
  t.eq(links(nodePage(v)), {}, 'Node, with none left');
  t.ok(!v.has(LINKS), 'the file is gone');
  t.eq(links(await (await plugin(v)).update()), {}, 'the plugin, with none left');
});

test('a-build-without-the-layer-keeps-the-links', async () => {
  const v = vaultOf({ [SOURCE]: source(NOTED), [PACK]: pack(NOTED) });
  nodePage(v);
  v.write('tools/data/search-layers.json', '{"churchhistory": false}');
  t.eq(chart(nodePage(v)), null, 'no chart on the page');
  t.eq(JSON.parse(v.read(LINKS)), WANT, 'the links are kept for when it is turned on again');
});

test('a-broken-links-file-costs-only-the-links', async () => {
  for (const bad of ['{"oak": "A', '["x"]', 'null', '{"oak": 3, "ash": "", "gone": "No such branch"}']) {
    const v = vaultOf({ [PACK]: pack(NOTED), [LINKS]: bad });
    t.eq([links(nodePage(v)), chart(v.read(PAGE)).nodes.length], [{}, 4], 'Node with ' + bad);
    const page = await (await plugin(v)).update();
    t.eq([links(page), chart(page).nodes.length], [{}, 4], 'the plugin with ' + bad);
  }
});

test('links-that-cannot-be-read-are-not-lost-in-silence', async () => {
  const v = vaultOf({ [SOURCE]: source(NOTED), [PACK]: pack(NOTED) });
  nodePage(v);
  const u = await plugin(v);
  u.vault._unreadable.add(LINKS);
  t.eq(links(await u.update()), {}, 'the page is built without them');
  t.ok(/note links/.test(u.said), 'and the reader is told: ' + u.said);
  notices.length = 0;
  await u.p.rebuildIndex();
  t.ok(notices.some((m) => /note links/.test(m)), 'a rebuild tells as well: ' + notices.join(' | '));
  const set = await T.runSetupPipeline({ vault: u.vault }, PAGE, [], () => {}, {}, u.p.settings);
  t.ok(set.problems.some((m) => /note links/.test(m)), 'and so does the setup');
  u.vault._unreadable.clear();
  t.eq(links(await u.update()), WANT, 'the next update has them');
  t.ok(!/note links/.test(u.said), 'and says nothing of it: ' + u.said);
});

/* The template beside the builder may be ahead of the pinned one, so these pin what is there. */
const pinnedTo = (tag, text) => main.replace(/const VAULT_TAG = "[^"]+";/, `const VAULT_TAG = "${tag}";`)
  .replace(/("Bible\/bible-search-template\.html": ")[0-9a-f]{64}/, (_, a) => a + require('crypto').createHash('sha256').update(text).digest('hex'));

test('a-current-node-page-is-not-called-older', async () => {
  const v = vaultOf({ [INSTALLED + 'main.js']: pinnedTo(T.VAULT_TAG, template) });
  const byNode = nodePage(v);
  t.eq(mark(byNode), T.VAULT_TAG, 'the page says its version');
  // Settings as an older plugin left them, before Update was ever pressed.
  const { p, update } = await plugin(v, { templateTag: 'v1.2.32', pageTag: 'v1.2.32' });
  t.eq(await p.pendingUpdate(mark(byNode)), null, 'so there is nothing to update');
  p.settings.templateTag = T.VAULT_TAG;
  t.eq(mark(await update()), mark(byNode), 'and Update writes the same mark');
  t.eq(mark(nodePage(v, '--inline')), T.VAULT_TAG, 'a self-contained page says it too');
});

test('an-older-node-page-is-still-called-older', async () => {
  const v = vaultOf({ [INSTALLED + 'main.js']: pinnedTo('v1.2.32', template) });
  t.eq(mark(nodePage(v)), 'v1.2.32', 'marked with the version it was built from');
  const { p } = await plugin(v);
  t.ok(/older version/.test((await p.pendingUpdate('v1.2.32') || []).join()), 'and the bar is shown');
});

test('an-edited-template-gets-the-mark-update-would-give', async () => {
  const own = template + '<!-- mine -->', settings = { templateTag: 'v1.3.0', templateFingerprint: 'x' };
  const v = vaultOf({ [TPL]: own, [INSTALLED + 'data.json']: JSON.stringify(settings) });
  t.eq(mark(nodePage(v)), 'v1.3.0', 'the version in the plugin\'s settings');
});

test('no-mark-is-made-up', async () => {
  const own = { [TPL]: template + '<!-- mine -->' };
  for (const [what, files] of [['no plugin', { [INSTALLED + 'main.js']: null }], ['an unknown template', {}],
    ['broken settings', { [INSTALLED + 'data.json']: '{' }], ['a strange version', { [INSTALLED + 'data.json']: '{"templateTag": "v1 --><b>"}' }]]) {
    const page = nodePage(vaultOf({ ...own, ...files }));
    t.eq([mark(page), /<!-- bible-search-template /.test(page)], [null, false], what);
  }
});

H.runCases(cases).then(() => t.done('both builders make the same links and the same version mark'));
