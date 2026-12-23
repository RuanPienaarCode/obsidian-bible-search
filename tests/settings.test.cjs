'use strict';
/* Guard: the settings put reading first, never say someone has what they do not have, add
   and remove Bibles and extras without touching a note or a highlight, and keep what an
   older version saved. The page gets the same through its bridge, and only for names we know. */
const H = require('./helpers/harness.cjs');
const UI = require('./helpers/ui.cjs');
const notices = [], asked = [], held = new Map();
let down = null, served = {}, press = 'yes';
const bytes = (text) => new Uint8Array(new TextEncoder().encode(text));
H.stubObsidian({
  ...UI,
  Notice: class { constructor(m) { notices.push(String(m)); } setMessage() {} hide() {} },
  requestUrl: async ({ url }) => {
    asked.push(url);
    if (down) throw new Error(down);
    const rel = url.replace(/^.*?\/scripture-vault\/[^/]+\//, '');
    if (rel in served) return { status: 200, text: served[rel], json: rel.endsWith('.json') ? JSON.parse(served[rel]) : null, arrayBuffer: bytes(served[rel]).buffer };
    if (url.endsWith('books.json')) return { status: 200, json: { books: T.BOOK_ORDER.map((b, i) => ({ id: T.BOOK_IDS[i], name: b, numberOfChapters: 1 })) } };
    return { status: 200, json: { chapter: { content: [{ type: 'verse', number: 1, content: ['words'] }] } } };
  },
});
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.window = { setTimeout, clearTimeout, localStorage: { getItem: (k) => (held.has(k) ? held.get(k) : null), setItem: (k, v) => held.set(k, String(v)), removeItem: (k) => held.delete(k) } };
globalThis.document = { body: { classList: { contains: () => false } } };
const realTimeout = setTimeout;
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, Math.min(ms || 0, 1), ...a);
const mod = require('../main.js');
const T = mod.__testables, t = H.counter(), cases = [];
const test = (name, fn) => cases.push([name, fn]);

const TPL = 'Bible/bible-search-template.html', PAGE = 'Bible Search.html', MARKS = 'Bible/search-data/marks.json';
const SHELL = '<title>Bible Search — Bible Study</title>__DATA_SCRIPTS__ const STUDY = __STUDY__; const STRUCT = __STRUCT__;';
const OTD = 'data/on-this-day.json', day = (label) => JSON.stringify({ '01-01': { label, entries: [] } });
const chapter = (tr, b, plain, extra = '') => `---\ntags: [bible, bible/${tr.toLowerCase()}, bible/chapter]\naliases: ["${b} 1${plain ? '' : ` (${tr})`}"]\ntranslation: ${tr}\nbook: "${b}"\nchapter: 1\n---\n\n# ${b} 1\n\nPart of [[${b} (${tr})|${b}]] · [[${tr}]] · [[Bible]]\n\n**1** words ^1\n${extra}`;
const book = (tr, b, plain) => `---\ntags: [bible, bible/${tr.toLowerCase()}, bible/book]\naliases: ["${b} (${tr})"]\ntranslation: ${tr}\nbook: "${b}"\n---\n\n# ${b} (${tr})\n\nPart of [[${tr}]] · [[Bible]]\n\n## Chapters\n\n[[${b} 1${plain ? '' : ` (${tr})`}|1]]\n`;
const bible = (tr, plain) => Object.fromEntries(T.BOOK_ORDER.flatMap((b) => [[`Bible/${tr}/${b}/${b} 1${plain ? '' : ` (${tr})`}.md`, chapter(tr, b, plain)], [`Bible/${tr}/${b}/${b} (${tr}).md`, book(tr, b, plain)]]));
async function start(files = {}, saved = {}) {
  down = null; press = 'yes'; asked.length = 0; notices.length = 0; UI.windows.length = 0; held.clear();
  served = { [TPL]: SHELL, [OTD]: day('new') };
  for (const [rel, text] of Object.entries(served)) T.PINNED_SHA256[rel] = await T.sha256Hex(bytes(text));
  const vault = H.makeVault({ [TPL]: SHELL, [PAGE]: '<title>Bible Search — Bible Study</title>', 'Bible/search-data/bd-KJV.json': '[]', [MARKS]: '{"h":1}', ...bible('KJV', true), ...files });
  vault.trash = async (f) => { vault._trashed.push(f.path); for (const k of [...vault._store.keys()]) if (k === f.path || k.startsWith(f.path + '/')) vault._store.delete(k); vault._external(`.x${vault._trashed.length}`, ''); };   // a new name each time, so the vault lists its files again
  vault._trashed = [];
  const p = new mod();
  p.app = { vault, workspace: { getLeavesOfType: () => [], openLinkText() {} }, metadataCache: { resolvedLinks: { 'My/Diary.md': { 'Bible/BSB/Ruth/Ruth 1 (BSB).md': 2 } } } };
  p.manifest = { id: 'bible-search' };
  p.loadData = async () => ({ htmlPath: PAGE, onboarded: true, templateTag: T.VAULT_TAG, pageTag: T.VAULT_TAG, ...saved }); p.saveData = async (s) => { p.saved = JSON.parse(JSON.stringify(s)); };
  p.refreshViews = () => { p.refreshed = (p.refreshed || 0) + 1; }; p.activateView = async () => {};
  await p.loadSettings();
  const tab = new mod.BibleSearchSettingTab(p.app, p);
  tab.app = p.app; tab.plugin = p; tab.update = undefined;
  const show = () => { tab.display(); return tab.containerEl; };
  // The row is found by its name, afresh each time: an action draws the tab again.
  const row = (name) => tab.containerEl.all.find((e) => /setting-item/.test(e.cls) && !/heading/.test(e.cls) && e.kids[0].kids[0].text === name);
  return { vault, p, tab, show, row, read: (f) => vault._store.get(f) };
}
// Answers the question a window asks: its last button goes ahead, the first keeps things.
const answer = async (yes) => { const m = UI.windows[UI.windows.length - 1], b = m.contentEl.all.filter((e) => e.tag === 'button'); await (yes ? b[b.length - 1] : b[0]).click(); await settle(); return m; };
const settle = async () => { for (let i = 0; i < 400; i++) await new Promise((r) => setImmediate(r)); };

test('reading-first-and-advanced-last-and-closed', async () => {
  const { tab, show } = await start();
  const defs = tab.getSettingDefinitions();
  t.ok(!defs[0].heading, 'no heading above the first rows');
  t.eq(defs[0].items.map((i) => i.name), ['Text size', 'Translation to start with', 'Colours', 'Open notes in a new tab'], 'reading first');
  t.eq(defs.slice(1).map((d) => d.heading || d.name), ['Bibles', 'Extras', 'Your own notes', 'Help', 'Advanced'], 'then the rest in the agreed order');
  const c = show();
  t.ok(!/Page file|terminal|layer|index|wizard/i.test(c.seen), 'nothing for builders until Advanced is opened: ' + c.seen);
  t.ok(/Page file/.test(c.text) && /Refresh the Bible page/.test(c.text), 'where both are');
});
test('what-is-not-there-is-offered-not-listed-as-there', async () => {
  const { show, row } = await start({ [T.ONTHISDAY_PACK_PATH]: day('new') });
  show();
  t.ok(/In your vault/.test(row('On this day').text) && row('On this day').button(/^Remove$/), row('On this day').text);
  for (const [name, size] of [['Dictionary', '3.1'], ['Maps', '1.7'], ['Period maps', '5.7'], ['Prayers', '0.1'], ['Church history', '0.2'], ['World English Bible', '9']]) {
    t.ok(!/In your vault/.test(row(name).text), name + ' is not claimed');
    t.ok(row(name).button(new RegExp(`^Download, ${size} MB$`)), row(name).text);
  }
  t.eq(asked.length, 0, 'and looking downloads nothing');
});
test('an-extra-is-added-and-is-on-the-page', async () => {
  const { show, row, read, p } = await start();
  show();
  await row('On this day').button(/Download/).click();
  t.ok(/"01-01"/.test(read(PAGE)), 'one press downloads it and puts it on the page');
  t.ok(/In your vault/.test(row('On this day').text), 'and the row says so');
  t.ok(p.refreshed && p.settings.extrasWaiting === false, 'open pages show it');
});
test('a-failed-download-says-so-in-plain-words', async () => {
  const { show, row, read } = await start();
  show(); down = 'net::ERR_INTERNET_DISCONNECTED';
  await row('On this day').button(/Download/).click();
  t.ok(notices.some((m) => /No internet connection/.test(m)) && !notices.some((m) => /net::|https?:/.test(m)), notices.join('|'));
  t.ok(row('On this day').button(/^Download, 0\.1 MB$/) && !read(T.ONTHISDAY_PACK_PATH), 'and the button is still there');
});
test('removing-an-extra-asks-first-and-leaves-notes-and-highlights', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { show, row, read, vault } = await start({ [at]: day('new'), 'My/Diary.md': 'mine' });
  show();
  row('On this day').button(/^Remove$/).click(); await settle();
  t.ok(read(at), 'nothing goes before the answer');
  let m = await answer(false);
  t.ok(/notes and highlights/i.test(m.contentEl.text), m.contentEl.text);
  t.ok(read(at), 'and "keep" keeps it');
  row('On this day').button(/^Remove$/).click(); await settle(); m = await answer(true);
  t.eq(vault._trashed, [at], 'only its own file goes, and to the bin');
  t.eq([read(MARKS), read('My/Diary.md')], ['{"h":1}', 'mine'], 'highlights and notes are as they were');
  t.ok(!/01-01/.test(read(PAGE)), 'it is off the page');
  t.ok(row('On this day').button(/^Download/), 'and can be had again');
});
test('removing-prayers-keeps-the-notes', async () => {
  const { show, row, read, vault, p } = await start({ 'Prayers/A.md': '# A\n\nLord, hear us, I wrote this.' });
  show();
  row('Prayers').button(/^Remove$/).click(); await settle(); const m = await answer(true);
  t.ok(/stay in your vault/.test(m.contentEl.text), m.contentEl.text);
  t.eq([vault._trashed.length, !!read('Prayers/A.md'), p.settings.layers.prayers], [0, true, false], 'they are only taken off the page');
  t.ok(!/hear us/.test(read(PAGE)), 'where they no longer are');
  t.ok(/not shown/i.test(row('Prayers').text), row('Prayers').text);
  await row('Prayers').button(/^Show$/).click();
  t.eq([p.settings.layers.prayers, asked.length], [true, 0], 'and shown again without a download');
});
test('files-the-reader-changed-are-not-removed', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { show, row, read, vault } = await start({ [at]: day('mine') });
  show();
  row('On this day').button(/^Remove$/).click(); await settle(); await answer(true);
  t.eq([read(at), vault._trashed.length], [day('mine'), 0], 'kept');
  t.ok(notices.some((m) => /changed/.test(m)), notices.join('|'));
  t.ok(!/01-01/.test(read(PAGE)), 'but off the page');
});
test('removing-a-bible-keeps-chapters-the-reader-wrote-in', async () => {
  const mine = 'Bible/BSB/Ruth/Ruth 1 (BSB).md';
  const { show, row, read, vault } = await start({ ...bible('BSB'), [mine]: chapter('BSB', 'Ruth', false, '\nMy own thought.\n'), 'Bible/search-data/bd-BSB.json': '[]' }, {});
  held.set('bs-trans', 'KJV');
  show();
  t.ok(!row('King James Version').button(/Remove/) && /The one you are reading/.test(row('King James Version').text), 'the one being read has no Remove');
  row('Berean Standard Bible').button(/^Remove$/).click(); await settle(); const m = await answer(true);
  t.ok(/1 of your own notes links/.test(m.contentEl.text), 'links into it are mentioned: ' + m.contentEl.text);
  t.ok(/My own thought/.test(read(mine)), 'the chapter with the reader’s words stays');
  t.ok(!read('Bible/BSB/John/John 1 (BSB).md') && vault._trashed.includes('Bible/search-data/bd-BSB.json'), 'the rest goes');
  t.eq(JSON.parse(read('Bible/search-data/bd-BSB.json')).length, 1, 'and the page has only the chapter that stayed');
  t.ok(read('Bible/KJV/John/John 1.md') && read(MARKS) === '{"h":1}', 'the other Bible and the highlights stay');
  t.ok(vault._trashed.every((f) => /^Bible\/(BSB|search-data\/bd-BSB)/.test(f)), 'and nothing else was touched');
});
/* Removing a Bible. File dates prove nothing, so what was downloaded is remembered by a
   fingerprint of each file, and only files that still match go to the bin. */
const RUTH = 'Bible/WEB/Ruth/Ruth 1 (WEB).md', HUB = 'Bible/WEB/Ruth/Ruth (WEB).md', PRINTS = 'Bible/search-data/prints-WEB.json';
const inVerse = (s) => s.replace('words', 'words (I prayed this for Mom on 3 May)');
const PROMISE = /Chapters you wrote in are kept/, WARNING = /Anything you typed inside the verses goes to the bin as well/;
async function fetched(files) {
  const s = await start(files);
  await s.p.addBible('WEB'); await settle(); notices.length = 0;
  t.ok(s.read(RUTH) && s.read(HUB), 'World English Bible was downloaded');
  s.edit = (f, how) => { const was = s.read(f), now = how(was); t.ok(was !== now, 'the sample edit changes ' + f); s.vault._external(f, now); };
  s.date = (f, ms) => { s.vault.getAbstractFileByPath(f).stat.mtime = ms; };
  s.remove = async (key = 'WEB') => { const w = s.p.askToRemove(key); w.catch(() => {}); await settle(); const m = await answer(true); await w; return m.contentEl.text; };
  return s;
}
const DAY = 864e5, NOW = 1e12;
for (const [name, file, how, dates] of [
  ['words-in-a-verse-five-minutes-after-the-download', RUTH, inVerse, [NOW + 3e5, NOW]],
  ['words-in-a-verse-when-all-dates-are-equal', RUTH, inVerse, [NOW, NOW]],
  ['words-in-a-verse-when-the-book-note-was-saved-later', RUTH, inVerse, [NOW, NOW + DAY]],
  ['words-in-a-verse-a-day-later', RUTH, inVerse, [NOW + DAY, NOW]],
  ['words-in-the-chapter-title', RUTH, (s) => s.replace('# Ruth 1', '# Ruth 1 preached at camp in June'), [NOW, NOW]],
  ['a-link-on-the-part-of-line', RUTH, (s) => s.replace(/(Part of .*)/, '$1 · [[My sermon on Ruth]]'), [NOW, NOW]],
  ['a-web-link-in-a-verse', RUTH, (s) => s.replace('words', 'words [sermon](http://a.b)'), [NOW, NOW]],
  ['a-line-below-the-verses', RUTH, (s) => s + '\n[[My sermon]]\n', [NOW, NOW]],
  ['one-letter-less', RUTH, (s) => s.replace('words', 'word'), [NOW, NOW]],
  ['words-in-the-book-note', HUB, (s) => s.replace('## Chapters', '## Chapters I love'), [NOW, NOW]],
]) test('kept-when-a-bible-is-removed-' + name, async () => {
  const s = await fetched();
  s.edit(file, how); s.date(RUTH, dates[0]); s.date(HUB, dates[1]);
  const mine = s.read(file), said = await s.remove();
  t.ok(PROMISE.test(said) && !WARNING.test(said), said);
  t.eq(s.read(file), mine, 'the reader’s words are still there');
  t.eq(Object.keys(Object.fromEntries(s.vault._store)).filter((f) => f.startsWith('Bible/WEB/') && f.endsWith('.md')), [file], 'and everything else went');
  t.ok(!s.read(PRINTS) && s.vault._trashed.includes('Bible/search-data/bd-WEB.json'), 'with the data that came with it');
  t.ok(notices.some((m) => /^1 note in Bible\/WEB was kept/.test(m)), notices.join('|'));
});
test('a-chapter-that-cannot-be-read-is-kept', async () => {
  const s = await fetched(); s.vault._unreadable.add(RUTH);
  await s.remove().catch(() => {});          // the page cannot be made again until it can be read
  t.ok(s.vault._store.has(RUTH) && !s.read(HUB), 'only what was seen to be untouched goes');
});
test('an-untouched-downloaded-bible-goes-completely', async () => {
  const s = await fetched(); s.date(RUTH, NOW + DAY); s.date(HUB, NOW);
  t.ok(PROMISE.test(await s.remove()), 'with the promise');
  t.eq(s.vault._trashed, ['Bible/WEB', 'Bible/search-data/bd-WEB.json', PRINTS], 'in one piece, whatever the dates are');
  t.eq(notices, [], 'and there is nothing to say');
  await s.p.addBible('WEB'); await settle();
  t.ok(s.read(RUTH) && s.read(PRINTS), 'and it can be added again');
});
/* Bibles from before the fingerprints, or whose record is gone or damaged. */
for (const [name, spoil] of [
  ['from-an-older-version', null],
  ['whose-record-is-missing', (s) => { s.vault._store.delete(PRINTS); s.vault._external('.x', ''); }],
  ['whose-record-is-cut-short', (s) => s.vault._external(PRINTS, s.read(PRINTS).slice(0, 200))],
  ['whose-record-is-a-list', (s) => s.vault._external(PRINTS, '[]')],
  ['whose-record-cannot-be-read', (s) => s.vault._unreadable.add(PRINTS)],
]) {
  const old = async () => { if (spoil) { const s = await fetched(); spoil(s); return s; } const s = await fetched(bible('BSB')); return s; };
  const [key, at] = spoil ? ['WEB', RUTH] : ['BSB', 'Bible/BSB/Ruth/Ruth 1 (BSB).md'], book = at.replace(' 1 (', ' (');
  test(`a-bible-${name}-is-removed-with-a-plain-warning`, async () => {
    const s = await old(); s.edit(at, inVerse);
    const w = s.p.askToRemove(key); await settle();
    const said = UI.windows[UI.windows.length - 1].contentEl.text;
    t.ok(WARNING.test(said) && !PROMISE.test(said) && !/Your own notes and highlights are not touched/.test(said), 'before the button: ' + said);
    t.ok(s.read(at), 'nothing went yet');
    await answer(false); await w;
    t.ok(s.read(at) && !s.vault._trashed.length, 'and Keep keeps it all');
    t.ok(WARNING.test(await s.remove(key)) && !s.read(at) && !s.read(book), 'Remove does what the window said');
  });
  test(`a-bible-${name}-still-keeps-what-can-be-seen`, async () => {
    for (const how of [(x) => x.replace('# Ruth 1', '# Ruth 1 preached at camp'), (x) => x.replace(/(Part of .*)/, '$1 · [[My sermon]]'), (x) => x + '\nMy own thought.\n',
      (x) => x.replace('words', 'words [sermon](http://a.b)'), (x) => x.replace('words', 'words [[My sermon]]'), (x) => x.replace('chapter: 1', 'chapter: 1\nmood: glad'), (x) => x + '\n**1** a second one ^1\n']) {
      const s = await old(); s.edit(at, how); const mine = s.read(at);
      await s.remove(key);
      t.eq(s.read(at), mine, 'kept'); t.ok(!s.read(book), 'the rest goes');
    }
    const s = await old(); s.edit(book, (x) => x + '[[My reading plan]]\n'); await s.remove(key);
    t.ok(s.read(book) && !s.read(at), 'a book note too');
  });
}
test('a-chapter-found-there-is-ours-only-if-it-is-what-the-download-writes', async () => {
  const text = (b) => chapter('WEB', b, false), mine = inVerse(text('Ruth')), JOHN = 'Bible/WEB/John/John 1 (WEB).md';
  const s = await fetched({ [RUTH]: mine, [JOHN]: text('John') });
  const prints = JSON.parse(s.read(PRINTS));
  t.eq([!!prints['Ruth/Ruth 1 (WEB).md'], !!prints['John/John 1 (WEB).md'], !!prints['Jude/Jude 1 (WEB).md']], [false, true, true], 'the one written in has no fingerprint');
  t.eq(s.read(RUTH), mine, 'and was not written over');
  await s.remove();
  t.eq(s.read(RUTH), mine, 'so it stays'); t.ok(!s.read(JOHN), 'and the untouched one goes');
});
test('a-stopped-download-leaves-a-record-that-the-next-one-goes-on-with', async () => {
  const s = await start(), at = (b) => `Bible/WEB/${b}/${b} 1 (WEB).md`;
  const run = s.p.addBible('WEB').catch((e) => e);
  while (!s.read(at('Joshua'))) await new Promise((r) => setImmediate(r));
  s.p.stopSetup(); await run; await settle();
  const first = JSON.parse(s.read(PRINTS) || '{}'), here = T.BOOK_ORDER.filter((b) => s.read(at(b)));
  t.ok(here.length < 66 && here.slice(0, -1).every((b) => first[`${b}/${b} 1 (WEB).md`]), 'each book that is whole has its fingerprints');
  s.vault._external(at('Genesis'), inVerse(s.read(at('Genesis'))));
  asked.length = 0; await s.p.addBible('WEB'); await settle();
  t.ok(!asked.some((u) => /GEN\/1\.json/.test(u)), 'what has one is not fetched again');
  const now = JSON.parse(s.read(PRINTS));
  t.eq([now['Genesis/Genesis 1 (WEB).md'], Object.keys(now).length], [first['Genesis/Genesis 1 (WEB).md'], 132], 'the record is of the download, for every chapter and book');
  const w = s.p.askToRemove('WEB'); await settle(); await answer(true); await w;
  t.ok(/prayed/.test(s.read(at('Genesis'))) && !s.read(at('Exodus')), 'so the chapter written in stays');
});
test('an-older-version-saving-its-settings-loses-no-record', async () => {
  const s = await fetched(), was = s.read(PRINTS);
  const saved = { htmlPath: PAGE, onboarded: true, packs: {}, packTags: {} };       // all that 1.6.1 knows
  s.p.loadData = async () => saved; await s.p.loadSettings(); await s.p.saveSettings();
  t.eq(s.read(PRINTS), was, 'it is not in the settings');
  s.edit(RUTH, inVerse); t.ok(PROMISE.test(await s.remove()) && s.read(RUTH), 'and still protects');
});
test('the-record-is-small-and-is-not-read-at-the-start', async () => {
  const s = await fetched(), read = [];
  t.ok(s.read(PRINTS).length < 132 * 60, 'about fifty letters for each file: ' + s.read(PRINTS).length);
  for (const k of ['read', 'cachedRead']) { const own = s.vault[k]; s.vault[k] = (f) => { read.push(f.path); return own(f); }; }
  await s.p.loadSettings(); s.show(); await settle();
  t.ok(!read.includes(PRINTS), read.join());
  t.ok(!T.PAYLOAD_ID || !T.PAYLOAD_ID.test('prints-WEB'), 'and the page cannot ask for it');
});
test('an-untouched-bible-goes-in-one-piece', async () => {
  const { show, row, vault } = await start({ ...bible('BSB') });
  held.set('bs-trans', 'KJV'); show();
  row('Berean Standard Bible').button(/^Remove$/).click(); await settle(); await answer(true);
  t.eq(vault._trashed, ['Bible/BSB'], 'one thing to put back');
});
test('a-bible-of-ones-own-is-listed-and-cannot-be-removed-here', async () => {
  const { show, row } = await start({ 'Bible/MINE/Ruth/Ruth 1 (MINE).md': '**1** my words ^1\n' });
  show();
  t.ok(/In your vault/.test(row('MINE').text) && !row('MINE').button(/Remove/), row('MINE').text);
});
test('another-bible-is-added-from-settings', async () => {
  const { show, row, read, p } = await start();
  show();
  await row('World English Bible').button(/^Download, 9 MB$/).click(); if (p.job) await p.job.run; await settle();
  t.ok(read('Bible/WEB/Ruth/Ruth 1 (WEB).md') && /"plain":"KJV"/.test(read(PAGE)), 'downloaded and on the page');
  t.ok(/In your vault/.test(row('World English Bible').text), row('World English Bible').text);
});
/* What 1.6.1 and a much older version wrote, as they wrote it. */
for (const [name, saved] of [
  ['1.6.1', { htmlPath: PAGE, openNotesInNewTab: false, onboarded: true, layers: { words: true, topics: false, faq: false, commentary: true, history: false, churchhistory: true, onthisday: false, places: true, prayers: true, articles: false }, setupDownloads: null, templateTag: 'v1.5.1', templateFingerprint: 'abc', pageTag: 'v1.5.1', extrasWaiting: false, packs: {}, packTags: {}, prayerNotes: { 'Prayers/A.md': 'x' } }],
  ['1.1', { htmlPath: PAGE, openNotesInNewTab: false, onboarded: true, layers: { topics: false, faq: false, history: false, articles: false, onthisday: false } }],
]) test(`settings-from-${name}-carry-over`, async () => {
  const { show, row, p, tab } = await start({ [T.ONTHISDAY_PACK_PATH]: day('new') }, saved);
  show();
  t.eq([p.settings.htmlPath, p.settings.openNotesInNewTab, tab.getControlValue('ownNotes')], [PAGE, false, false], 'path, tab and notes');
  t.ok(/not shown/i.test(row('On this day').text) && row('On this day').button(/^Show$/), 'an extra that was switched off stays off, and is not called missing: ' + row('On this day').text);
  t.ok(row('Dictionary').button(/^Download/), 'one that was "on" but never fetched is offered');
  await p.saveSettings();
  for (const [k, v] of Object.entries(saved)) if (k !== 'templateFingerprint') t.eq(p.saved[k], v, k + ' is saved as it was');
});
test('some-of-the-own-notes-off-stays-that-way-until-the-switch-is-used', async () => {
  const { p, tab } = await start({}, { layers: { topics: false } });
  t.eq(tab.getControlValue('ownNotes'), true, 'the switch is on while any are shown');
  await p.saveSettings();
  t.eq(p.saved.layers.topics, false, 'and changes nothing by being looked at');
  await tab.setControlValue('ownNotes', false);
  t.eq(['topics', 'faq', 'history', 'articles'].map((k) => p.settings.layers[k]), [false, false, false, false], 'off is off for all four');
  t.eq([p.settings.layers.prayers !== false, p.settings.layers.places !== false], [true, true], 'and for nothing else');
});
test('reading-choices-are-the-page’s-own', async () => {
  const { show, row, p } = await start({ ...bible('BSB') });
  let told = 0;
  p.app.workspace.getLeavesOfType = () => [{ view: Object.assign(Object.create(mod.BibleSearchView.prototype), { frame: { contentWindow: { bibleSearchReadingChanged: () => told++ } } }) }];
  show();
  await row('Text size').button(/^A/).click();
  t.eq(held.get('bs-size'), '18', 'smaller, from the 20 the page starts with');
  await row('Colours').button(/^Dark$/).click();
  await row('Translation to start with').button(/^KJV$/).click();
  t.eq([held.get('bs-theme'), held.get('bs-trans'), told], ['dark', 'KJV', 3], 'kept where the page keeps them, and an open page is told');
  await row('Colours').button(/^Follow Obsidian$/).click();
  t.ok(!held.has('bs-theme'), 'following Obsidian is the absence of a choice');
});
test('commands-have-new-names-and-old-ids', async () => {
  const D = require('./helpers/device.cjs'), had = [];
  const p = new mod(); Object.assign(p, new D.obsidianStubs.Plugin(), { app: { vault: H.makeVault({}), workspace: { on() {}, onLayoutReady() {}, getLeavesOfType: () => [] } }, addCommand: (c) => had.push([c.id, c.name]) });
  for (const k of ['registerView', 'addRibbonIcon', 'addSettingTab', 'registerObsidianProtocolHandler', 'registerEvent']) p[k] = () => {};
  p.loadData = async () => null; p.saveData = async () => {};
  await p.onload();
  t.eq(had, [['open', 'Open Bible'], ['setup', 'Set up or add Bibles and extras'], ['rebuild', 'Refresh the Bible page']], 'so hotkeys go on working');
});

/* ── the page's side ── */
const bridge = (p) => {
  const win = {}, v = Object.create(mod.BibleSearchView.prototype);
  Object.assign(v, { app: p.app, plugin: p, contentEl: new UI.El('div') });
  p.marksFiles = p.marksFiles || { load: async () => null, save: async () => '' };
  v.wireBridge({ contentWindow: win, contentDocument: { addEventListener() {} } });
  return win;
};
test('the-page-can-see-add-and-remove-extras-by-name-only', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p, read, vault } = await start(), win = bridge(p);
  const shelf = () => JSON.parse(win.bibleSearchShelf());
  t.eq(shelf().find((x) => x.key === 'onthisday'), { kind: 'extra', key: 'onthisday', name: 'On this day', what: T.EXTRAS.find((x) => x.key === 'onthisday').what, size: '0.1 MB', has: false, shown: false }, 'what the page is told');
  t.eq(shelf().filter((x) => x.kind === 'bible').map((x) => [x.key, x.has]), [['BSB', false], ['KJV', true], ['WEB', false]], 'Bibles too');
  t.eq(asked.length, 0, 'telling downloads nothing');
  for (const bad of ['nope', '../x', { toString: () => 'onthisday' }, '__proto__', undefined]) t.eq((await win.bibleSearchAdd(bad)).done, false, 'a name we do not know is refused');
  t.eq([asked.length, vault._writes.length], [0, 0], 'and does nothing');
  const said = [];
  t.eq((await win.bibleSearchAdd('onthisday', (m) => said.push(m))).done, true, 'a known one is added');
  t.ok(read(at) && /01-01/.test(read(PAGE)) && said.length, 'and is on the page, with progress on the way');
  const asking = win.bibleSearchRemove('onthisday'); await settle(); t.ok(read(at), 'removing asks in Obsidian’s own window');
  await answer(true); t.eq((await asking).done, true, 'then removes'); t.ok(!read(at), 'the file');
});
test('the-page-hears-why-a-download-failed', async () => {
  const { p } = await start(), win = bridge(p); down = 'net::ERR_INTERNET_DISCONNECTED';
  const r = await win.bibleSearchAdd('onthisday');
  t.ok(!r.done && /No internet connection/.test(r.message) && !/net::/.test(r.message), r.message);
});
test('a-missing-data-file-is-explained-without-its-path', async () => {
  const { p, vault } = await start(), win = bridge(p);
  const say = async (id) => { try { await win.bibleSearchLoadData(id); return null; } catch (e) { return e.message; } };
  t.ok(/King James|KJV/.test(await say('bd-KJVX')) && !/\.json|search-data|index/.test(await say('bd-KJVX')), String(await say('bd-KJVX')));
  vault._unreadable.add('Bible/search-data/bd-KJV.json');
  t.ok(/could not be read/.test(await say('bd-KJV')) && !/EIO/.test(await say('bd-KJV')), String(await say('bd-KJV')));
});

/* ── the view when there is no page ── */
const view = async (p) => { const v = new mod.BibleSearchView({}, p); v.app = p.app; v.plugin = p; v.renderGen = 0; v._pageWaiters = []; v.contentEl = new UI.El('div'); v.containerEl = new UI.El('div'); v.releaseBlob = () => {}; await v.render(); return v; };
test('a-missing-page-can-be-put-back', async () => {
  const { p, vault, read } = await start(); vault._store.delete(PAGE); vault._external('.x', '');
  const v = await view(p), c = v.contentEl;
  t.ok(/The Bible page file is missing/.test(c.text) && /highlights and notes are safe/.test(c.text), c.text);
  await c.button(/^Put it back$/).click(); await settle();
  t.ok(/STUDY/.test(read(PAGE)), 'one press makes it again');
});
test('a-page-someone-moved-can-be-pointed-at', async () => {
  const { p, vault } = await start({ 'Elsewhere/My Bible.html': '<title>Bible Search — Bible Study</title>', 'Holiday.html': 'x' }); vault._store.delete(PAGE); vault._external('.x', '');
  const v = await view(p);
  await v.contentEl.button(/^I moved it myself$/).click(); await settle();
  const m = UI.windows[UI.windows.length - 1].contentEl;
  t.ok(/Elsewhere\/My Bible\.html/.test(m.text) && !/Holiday/.test(m.text), 'only Bible pages are offered: ' + m.text);
  await m.button(/^Use this file$/).click(); await settle();
  t.eq([p.settings.htmlPath, p.saved.htmlPath], ['Elsewhere/My Bible.html', 'Elsewhere/My Bible.html'], 'and it is remembered');
});
test('with-no-bible-at-all-the-next-step-is-setup', async () => {
  const { p, vault } = await start(); for (const k of [...vault._store.keys()]) if (k !== MARKS) vault._store.delete(k); vault._external('.x', '');
  const c = (await view(p)).contentEl;
  t.ok(/No Bible here yet/.test(c.text), c.text);
  await c.button(/^Set up$/).click();
  t.ok(UI.windows[UI.windows.length - 1] instanceof mod.OnboardingWizard, 'which opens');
});
test('with-no-whole-bible-the-next-step-is-to-carry-on-with-setup', async () => {
  const s = await start(); for (const k of [...s.vault._store.keys()]) if (k !== MARKS) s.vault._store.delete(k); s.vault._external('.x', '');
  const run = s.p.addBible('BSB').catch((e) => e);
  while (!s.read('Bible/BSB/Joshua/Joshua (BSB).md')) await new Promise((r) => setImmediate(r));
  s.p.stopSetup(); s.p.settings.setupDownloads = null; await run; await settle();
  t.ok(!s.read(PAGE) && !s.read('Bible/BSB/John/John 1 (BSB).md'), 'stopped before the first Bible was whole');
  const c = (await view(s.p)).contentEl;
  t.ok(!/missing|moved|deleted/.test(c.text) && !c.button(/Put it back/), 'the page was never made: ' + c.text);
  t.ok(/Your Bible is not finished yet/.test(c.text), c.text);
  await c.button(/^Carry on with setup$/).click();
  const w = UI.windows[UI.windows.length - 1];
  t.ok(w instanceof mod.OnboardingWizard && w.data.downloads.BSB, 'setup opens with that Bible ticked');
});
test('a-bible-of-ones-own-is-whole-enough-to-put-the-page-back', async () => {
  const { p, vault } = await start({ 'Bible/MINE/Ruth/Ruth 1 (MINE).md': '**1** my words ^1\n' });
  for (const k of [...vault._store.keys()]) if (k === PAGE || k.startsWith('Bible/KJV/')) vault._store.delete(k); vault._external('.x', '');
  t.ok((await view(p)).contentEl.button(/^Put it back$/), 'nothing more is needed');
});
test('a-page-that-cannot-be-read-can-be-tried-again', async () => {
  const { p, vault } = await start(); vault._unreadable.add(PAGE);
  p.cachedHtmlBlobUrl = () => null;
  const c = (await view(p)).contentEl;
  t.ok(/can’t be opened yet/.test(c.text) && !/EIO/.test(c.seen) && c.button(/^Try again$/), c.text);
});
H.runCases(cases).then(() => t.done('Settings say what is there, and add and remove it safely'));
