'use strict';
/* Guard: a rebuild replaces its own files, shows the result, and leaves files it
   did not make alone. Each case names the fault it was written for. */
const H = require('./helpers/harness.cjs');
const notices = [];
H.stubObsidian({ Notice: class { constructor(m) { notices.push(String(m)); } setMessage() {} hide() {} } });
const mod = require('../main.js');
const T = mod.__testables;
const t = H.counter();

const PAGE = 'Bible Search.html';
const DATA = 'Bible/search-data/bd-KJV.json';
const TEMPLATE = '<title>Bible Search — Bible Study</title>\n__DATA_SCRIPTS__\n<script>const STRUCT = __STRUCT__;window.setBibleSearchTheme = t => t;</script>';
const files = (extra) => ({
  'Bible/bible-search-template.html': TEMPLATE,
  'Bible/KJV/Ruth/Ruth 1.md': '**1** Now it came to pass ^1\n',
  ...extra,
});
const cases = [];
const test = (name, fn) => cases.push([name, fn]);
const rejects = async (p) => { try { await p; return null; } catch (e) { return String(e.message || e); } };
const build = (vault, path = PAGE) => T.buildSearchIndex({ vault }, path);

function pluginOn(vault) {
  const p = new mod();
  p.app = { vault, workspace: { getLeavesOfType: () => [] } };
  p.settings = { htmlPath: PAGE, templateTag: T.VAULT_TAG, templateFingerprint: 'x', layers: {} };
  p.saveData = async () => {};
  p.refreshed = 0;
  p.refreshViews = () => { p.refreshed++; };
  return p;
}

test('open-view-refreshes-when-only-verse-data-changed', async () => {
  const vault = H.makeVault(files());
  const p = pluginOn(vault);
  await p.rebuildIndex();
  p.refreshed = 0;
  vault._store.set('Bible/KJV/Ruth/Ruth 1.md', '**1** Now it came to pass, corrected ^1\n');
  const pageBefore = vault._store.get(PAGE);
  await p.rebuildIndex();
  t.eq(vault._store.get(PAGE), pageBefore, 'the page text itself did not change');
  t.ok(/corrected/.test(vault._store.get(DATA)), 'the corrected verse is in the data');
  t.ok(p.refreshed > 0, 'open views are refreshed');
});

for (const [what, path] of [['verse data', DATA], ['the page', PAGE], ['article text', 'Bible/search-data/ab.json']]) {
  test('unreadable-file-is-replaced: ' + what, async () => {
    const vault = H.makeVault(files({ 'Teaching/A.md': '# A\n\nSome words.\n' }));
    await build(vault);
    vault._store.set('Bible/KJV/Ruth/Ruth 1.md', '**1** Second ^1\n');
    vault._store.set('Teaching/A.md', '# A\n\nOther words.\n');
    vault._unreadable.add(path);
    t.eq(await rejects(build(vault)), null, 'the rebuild succeeds');
    t.ok(/Second/.test(vault._store.get(DATA)), 'with the new text');
  });
}

test('unreadable-pack-is-replaced', async () => {
  const vault = H.makeVault({ 'Bible/on-this-day.json': 'old' });
  vault._unreadable.add('Bible/on-this-day.json');
  t.eq(await rejects(T.writeVaultText({ vault }, 'Bible/on-this-day.json', 'new')), null, 'the write succeeds');
  t.eq(vault._store.get('Bible/on-this-day.json'), 'new', 'the pack is the new one');
});

test('pack-on-disk-but-not-listed-is-written', async () => {
  const vault = H.makeVault({ 'Bible/on-this-day.json': 'old' });
  vault._hideFromIndex('Bible/on-this-day.json');
  t.eq(await rejects(T.writeVaultText({ vault }, 'Bible/on-this-day.json', 'new')), null, 'no "File already exists."');
  t.eq(vault._store.get('Bible/on-this-day.json'), 'new', 'the pack is the new one');
});

test('a-failed-create-still-fails', async () => {
  const vault = H.makeVault({});
  vault.create = async () => { throw new Error('ENOSPC'); };
  t.eq(await rejects(T.writeVaultText({ vault }, 'Bible/x.json', 'new')), 'ENOSPC', 'the reason is passed on');
});

test('a-note-is-never-replaced-by-the-page', async () => {
  const vault = H.makeVault(files({ 'Diary.md': 'my words' }));
  t.ok(/Diary\.md/.test(await rejects(build(vault, 'Diary.md'))), 'refused, naming the file');
  t.eq(vault._store.get('Diary.md'), 'my words', 'the note is untouched');
  t.eq(vault._writes, [], 'refused before anything was written');
});

test('another-html-file-is-never-replaced', async () => {
  const vault = H.makeVault(files({ 'Holiday.html': '<title>Holiday</title><p>Bible Search</p>' }));
  t.ok(/Holiday\.html/.test(await rejects(build(vault, 'Holiday.html'))), 'refused, naming the file');
  t.eq(vault._store.get('Holiday.html'), '<title>Holiday</title><p>Bible Search</p>', 'untouched');
});

test('an-unlisted-file-is-never-replaced', async () => {
  const vault = H.makeVault(files({ 'Holiday.html': 'mine' }));
  vault._hideFromIndex('Holiday.html');
  t.ok(await rejects(build(vault, 'Holiday.html')), 'refused');
  t.eq(vault._store.get('Holiday.html'), 'mine', 'untouched');
});

test('an-unreadable-file-at-a-chosen-path-is-not-replaced', async () => {
  const vault = H.makeVault(files({ 'Holiday.html': 'mine' }));
  vault._unreadable.add('Holiday.html');
  t.ok(/could not be read/.test(await rejects(build(vault, 'Holiday.html'))), 'refused, saying why');
  t.eq(vault._store.get('Holiday.html'), 'mine', 'untouched');
});

test('the-template-is-never-replaced', async () => {
  const vault = H.makeVault(files());
  t.ok(await rejects(build(vault, 'Bible/bible-search-template.html')), 'refused');
  t.eq(vault._store.get('Bible/bible-search-template.html'), TEMPLATE, 'untouched');
});

test('a-new-page-needs-an-html-name', async () => {
  const vault = H.makeVault(files());
  t.ok(/\.html/.test(await rejects(build(vault, 'Search page.md'))), 'refused, saying what is needed');
  t.eq(vault._writes, [], 'nothing written');
});

test('existing-pages-still-rebuild', async () => {
  const old = {
    'an older page': '<title>Bible Search — Bible Study</title><script>window.setBibleSearchTheme = 1</script>',
    'a page with its own title': '<title>Our Bible</title><script>window.setBibleSearchTheme = t => t;</script>',
    'a page cut short': '<!DOCTYPE html><title>Bible Search — Bible Study</title><sty',
    'an empty page': '',
  };
  for (const [what, text] of Object.entries(old)) {
    const vault = H.makeVault(files({ 'Books/Search.html': text }));
    t.eq(await rejects(build(vault, 'Books/Search.html')), null, what + ' rebuilds');
    t.ok(/id="|const STRUCT = \[/.test(vault._store.get('Books/Search.html')), what + ' is the new page');
  }
});

test('a-page-from-a-rewritten-template-still-rebuilds', async () => {
  const own = '<html><h1>Ours</h1>__DATA_SCRIPTS__<p>__BOOKS__</p>__STRUCT__</html>';
  const vault = H.makeVault(files({ 'Bible/bible-search-template.html': own }));
  await build(vault);
  t.eq(await rejects(build(vault)), null, 'its own page is recognised');
  vault._store.set('Other.html', '<html><h1>Other</h1></html>');
  const other = H.makeVault(Object.fromEntries(vault._store));
  t.ok(await rejects(build(other, 'Other.html')), 'another file is still refused');
  t.ok(await rejects(build(other, 'Bible/bible-search-template.html')), 'and so is the template');
});

test('setup-refuses-a-bad-path-before-downloading', async () => {
  const vault = H.makeVault(files({ 'Diary.md': 'my words' }));
  const said = [];
  t.ok(await rejects(T.runSetupPipeline({ vault }, 'Diary.md', [], (m) => said.push(m), {}, { templateTag: T.VAULT_TAG })), 'refused');
  t.eq(said, [], 'before any step ran');
});

test('wizard-refuses-a-file-that-is-not-a-page', async () => {
  const vault = H.makeVault(files({ 'Holiday.html': 'mine', 'Ours.html': '<title>Bible Search — Bible Study</title>' }));
  const w = new mod.OnboardingWizard({ vault }, { settings: { htmlPath: PAGE, layers: {} } });
  w.app = { vault };
  w.renderStep = () => {};
  w.stepIdx = w.steps().indexOf('locate');
  w.data.htmlPath = 'Holiday.html';
  notices.length = 0;
  await w.next();
  t.eq(w.steps()[w.stepIdx], 'locate', 'stays on the step');
  t.ok(/Holiday\.html/.test(notices.join()), 'and says why');
  w.data.htmlPath = 'Ours.html';
  await w.next();
  t.eq([w.mode, w.steps()[w.stepIdx]], ['connect', 'existing'], 'a real page connects');
});

H.runCases(cases).then(() => t.done('A rebuild replaces only its own files and shows the result'));
