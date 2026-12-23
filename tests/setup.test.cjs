'use strict';
/* Guard: the first setup asks a reader only what a reader can answer, downloads nothing
   before a clear yes, shows what it is doing, and says in plain words when it could not.
   An existing page and a reader's own Bible notes are still usable, and never written over. */
const H = require('./helpers/harness.cjs');
const UI = require('./helpers/ui.cjs');
const notices = [], asked = [];
let down = null, served = {};
const bytes = (text) => new Uint8Array(new TextEncoder().encode(text));
H.stubObsidian({
  ...UI,
  Notice: class { constructor(m) { this.m = String(m); notices.push(this); } setMessage(m) { this.m = m; } hide() { this.hidden = true; } },
  requestUrl: async ({ url }) => {
    if (down) { const e = down(url); if (e) throw new Error(e); }
    asked.push(url);
    const rel = url.replace(/^.*?\/scripture-vault\/[^/]+\//, '');
    if (rel in served) return { status: 200, text: served[rel], json: rel.endsWith('.json') ? JSON.parse(served[rel]) : null, arrayBuffer: bytes(served[rel]).buffer };
    if (url.endsWith('books.json')) return { status: 200, json: { books: T.BOOK_ORDER.map((b, i) => ({ id: T.BOOK_IDS[i], name: b, numberOfChapters: 1 })) } };
    if (/helloao/.test(url)) return { status: 200, json: { chapter: { content: [{ type: 'verse', number: 1, content: ['words'] }] } } };
    return { status: 404, text: '', json: null, arrayBuffer: bytes('').buffer };
  },
});
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
const realTimeout = setTimeout;
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, Math.min(ms || 0, 1), ...a);   // the waits between tries
const mod = require('../main.js');
const T = mod.__testables, t = H.counter(), cases = [];
const test = (name, fn) => cases.push([name, fn]);

const TPL = 'Bible/bible-search-template.html', PAGE = 'Bible Search.html';
const SHELL = '<title>Bible Search — Bible Study</title>__DATA_SCRIPTS__ const STUDY = __STUDY__; const STRUCT = __STRUCT__;';
const land = { land: [], lakes: [], rivers: [] }, spot = { n: 'a', lat: 1, lon: 1 };
const PACKS = Object.fromEntries(Object.entries({
  'places-map': { v: {}, p: Array.from({ length: 101 }, () => ['a', 1, 1, 0, 0]) },
  basemap: { w: 1, h: 1, p: [1, 1, 1], ...land }, 'basemap-world': { w: 1, h: 1, p: [1, 1, 1], ...land },
  journeys: { j: [{ name: 'a', stops: [spot, spot] }] }, 'history-map': { ch: [], otd: [] }, allotments: { a: [{ tribe: 'a', ch: 1, points: [spot] }] },
  lexicon: Array.from({ length: 1001 }, (_, i) => ['G' + i, '', '', '', '', '', '', '']),
  'on-this-day': { '01-01': { label: 'x', entries: [] } }, 'church-history': { eras: [], families: [], nodes: [{}] },
  prayers: { notes: [{ path: 'Prayers/A.md', body: '# A\n\nLord, hear us.' }] },
  ...require('./helpers/map-packs.cjs'),
}).map(([n, v]) => [`data/${n}.json`, JSON.stringify(v)]));
async function start(files = {}, saved = null) {
  down = null; asked.length = 0; notices.length = 0; UI.windows.length = 0;
  served = { [TPL]: SHELL, ...PACKS };
  for (const [rel, text] of Object.entries(served)) T.PINNED_SHA256[rel] = await T.sha256Hex(bytes(text));
  const vault = H.makeVault(files), p = new mod();
  p.app = { vault, workspace: { getLeavesOfType: () => [], openLinkText() {} } };
  p.loadData = async () => p.saved || saved; p.saveData = async (s) => { p.saved = JSON.parse(JSON.stringify(s)); };
  p.activateView = async () => { p.opened = true; }; p.refreshViews = () => {};
  await p.loadSettings();
  const w = new mod.OnboardingWizard(p.app, p);
  w.plugin = p; w.open();
  return { vault, p, w, c: w.contentEl, read: (f) => vault._store.get(f) };
}
const ticked = (c) => c.all.filter((e) => e.attr.type === 'checkbox' && e.checked).map((e) => e.value);
const whole = (trans, anchor) => Object.fromEntries(T.BOOK_ORDER.flatMap((b) => [
  [`Bible/${trans}/${b}/${b} 1${anchor ? '' : ` (${trans})`}.md`, '**1** words ^1\n'], [`Bible/${trans}/${b}/${b} (${trans}).md`, 'note']]));

test('two-questions-a-reader-can-answer', async () => {
  const { w, c } = await start();
  t.eq(w.steps(), ['bibles', 'extras'], 'two steps');
  t.ok(/Which Bible would you like\?/.test(c.seen), c.seen);
  t.eq(ticked(c), ['BSB', 'KJV'], 'the two safe Bibles are ticked');
  t.ok(/Berean Standard Bible .*9 MB/.test(c.seen) && /World English Bible .*9 MB/.test(c.seen), 'with their sizes');
  const odd = /✗|⚠|\.html|\bnode\b|\.js\b|anchor|stem|terminal|template|layer|pack\b|pipeline/i;
  t.ok(!odd.test(c.seen), 'no failure marks, paths or builder’s words: ' + (odd.exec(c.seen) || ''));
  await c.button(/^Next$/).click();
  t.ok(/Add anything else\?/.test(c.seen), c.seen);
  t.eq(ticked(c), ['words', 'places', 'prayers'], 'dictionary, maps and prayers are ticked');
  t.ok(/Dictionary .*3\.1 MB/.test(c.seen) && /Period maps .*5\.7 MB/.test(c.seen), 'with their sizes');
  t.ok(!odd.test(c.seen), 'nor here: ' + (odd.exec(c.seen) || ''));
  t.ok(c.button(/^Download 23 MB$/), 'the button says how much');
  t.eq(asked.length, 0, 'and nothing was asked for');
});
test('a-bible-must-be-chosen', async () => {
  const { w, c } = await start();
  for (const e of c.all.filter((x) => x.attr.type === 'checkbox')) if (e.checked) await e.set(false);
  t.ok(c.button(/^Next$/).disabled, 'with none ticked there is no next step');
  await w.next();
  t.eq(w.stepIdx, 0, 'not by keyboard either');
});
test('setup-gets-everything-and-the-first-bible-can-be-read-early', async () => {
  const { p, w, c, read } = await start(), seen = [];
  await w.next();
  const own = w.renderJob.bind(w);
  w.renderJob = (job) => { own(job); seen.push(c.seen); };
  await w.next();
  t.ok(asked[0].includes('/BSB/'), 'the Bible most will read comes first');
  t.ok(read('Bible/KJV/Ruth/Ruth 1.md') && read('Bible/BSB/Ruth/Ruth 1 (BSB).md'), 'and the King James still has the plain names');
  t.ok(read(T.LEXICON_PACK_PATH) && read(T.MAPS_PACK_PATH) && read('Prayers/A.md'), 'the extras are there');
  t.ok(!read(T.ONTHISDAY_PACK_PATH), 'and only those that were ticked');
  t.ok(/"plain":"KJV"/.test(read(PAGE)), 'the page is built with all of it');
  t.ok(seen.some((s) => /Berean Standard Bible Ready/.test(s) && /King James Version Downloading/.test(s) && /Dictionary Waiting/.test(s) && /Start reading/.test(s)), 'the first can be read while the rest is fetched');
  t.ok(/Your Bible is ready/.test(c.seen), c.seen);
  t.eq(p.settings.setupDownloads, null, 'nothing is left to resume');
  t.ok(!p.opened, 'the page opens when the reader asks');
  await c.button(/Start reading/).click();
  t.ok(p.opened && w.closed, 'which the button does');
  t.ok(!read('Bible Search Setup.md'), 'and no note of terminal commands is written');
});
test('no-internet-says-so-and-carries-on-from-there', async () => {
  const { p, w, c, read } = await start();
  await w.next();
  down = (url) => (/KJV|eng_kjv/.test(url) && asked.filter((u) => /eng_kjv/.test(u)).length > 12 ? 'net::ERR_INTERNET_DISCONNECTED at https://bible.helloao.org/api' : null);
  await w.next();
  t.ok(/No internet connection/.test(c.seen), c.seen);
  t.ok(/saved/.test(c.seen) && !/https?:|net::|ERR_/.test(c.seen), 'in plain words: ' + c.seen);
  t.ok(c.button(/Read what I have/), 'the first Bible can be read');
  t.ok(p.settings.setupDownloads, 'and the rest is remembered');
  const had = asked.filter((u) => /eng_kjv\/.+\/1\.json/.test(u));
  down = null; asked.length = 0;
  await c.button(/^Try again$/).click();
  await p.job.run;
  t.ok(!asked.some((u) => had.includes(u) || /\/BSB\//.test(u)), 'trying again fetches only what is missing');
  t.ok(/Your Bible is ready/.test(c.seen) && read('Bible/KJV/Jude/Jude 1.md'), c.seen);
});
test('no-internet-at-the-very-start', async () => {
  const { w, c, p } = await start();
  await w.next();
  down = () => 'net::ERR_NAME_NOT_RESOLVED';
  await w.next();
  t.ok(/No internet connection/.test(c.seen) && !c.button(/Read what I have/), c.seen);
  t.ok(c.button(/^Try again$/) && p.settings.setupDownloads, 'and it can be tried again');
});
test('a-server-in-trouble-is-not-called-no-internet', async () => {
  const { w, c } = await start();
  await w.next();
  served = {};                       // the page's own file is refused
  await w.next();
  t.ok(!/No internet/.test(c.seen) && c.button(/^Try again$/), c.seen);
  t.ok(!/https?:|HTTP|status 404/.test(c.seen), 'still in plain words: ' + c.seen);
});
test('a-failed-extra-does-not-lose-the-bible', async () => {
  const { w, c, p, read } = await start();
  await w.next();
  down = (url) => (/lexicon/.test(url) ? 'net::ERR_CONNECTION_RESET' : null);
  await w.next();
  t.ok(read(PAGE) && c.button(/Read what I have/), c.seen);
  t.ok(p.settings.setupDownloads['extra:words'], 'the dictionary is remembered');
  down = null;
  const again = new mod(); Object.assign(again, { app: p.app, loadData: async () => p.saved, saveData: async (s) => { p.saved = JSON.parse(JSON.stringify(s)); }, refreshViews() {} });
  await again.loadSettings(); await again.resumeSetup();
  t.ok(read(T.LEXICON_PACK_PATH), 'and is fetched at the next start');
  t.eq(again.settings.setupDownloads, null, 'after which setup is over');
});
test('own-bible-notes-are-enough', async () => {
  const { w, c, read, p } = await start({ 'Bible/MINE/Ruth/Ruth 1.md': '**1** my own words ^1\n' });
  t.ok(/MINE/.test(c.seen), 'they are named: ' + c.seen);
  t.eq(ticked(c), [], 'nothing is picked for someone who has a Bible');
  await w.next();
  for (const e of c.all.filter((x) => x.attr.type === 'checkbox')) if (e.checked) await e.set(false);
  t.ok(!c.button(/Download/), 'with nothing to fetch the button does not say Download');
  await w.next();
  t.ok(/my own words/.test(read('Bible/search-data/bd-MINE.json')) && read(PAGE), 'the page is made from them');
  t.eq(asked.filter((u) => /helloao/.test(u)).length, 0, 'and no Bible is downloaded');
  t.eq(p.settings.setupDownloads, null, 'nothing is left over');
  t.eq(read('Bible/MINE/Ruth/Ruth 1.md'), '**1** my own words ^1\n', 'their notes are as they were');
});
test('an-existing-page-is-used-under-an-advanced-choice', async () => {
  const { w, c, read, p } = await start({ 'Holiday.html': 'mine', 'Old/Ours.html': '<title>Bible Search — Bible Study</title>', ...whole('KJV', true), 'Bible/search-data/bd-KJV.json': '[]' });
  const adv = c.all.find((e) => e.tag === 'details');
  t.ok(adv && /already have/i.test(adv.seen) && !/Ours\.html/.test(c.seen), 'closed until asked for');
  const field = adv.all.find((e) => e.tag === 'input' && e.attr.type !== 'checkbox' && 'value' in e);
  await field.set('Holiday.html');
  await w.next();
  t.eq(w.stepIdx, 0, 'a file that is not a Bible page is refused');
  t.ok(/isn’t a Bible page/.test(c.seen), 'and says why: ' + c.seen);
  await w.usePage('Old/Ours.html');
  await w.next();
  for (const e of c.all.filter((x) => x.attr.type === 'checkbox')) if (e.checked) await e.set(false);
  await w.next();
  t.eq([p.settings.htmlPath, asked.length, read('Holiday.html')], ['Old/Ours.html', 0, 'mine'], 'the page is used, and nothing downloaded');
  t.ok(w.closed && p.opened, 'and opens');
});
test('the-note-of-terminal-commands-is-asked-for', async () => {
  const { w, read, c } = await start();
  const box = c.all.find((e) => e.attr.type === 'checkbox' && e.value === 'note');
  t.ok(box && !box.checked, 'off by default');
  await box.set(true);
  await w.next(); await w.next();
  t.ok(/node "Bible\/build-bible-search\.js"/.test(read('Bible Search Setup.md')), 'written when asked for');
});
test('a-second-setup-shows-what-is-there', async () => {
  const { w, c, p, read } = await start({ ...whole('KJV', true), 'Bible/search-data/bd-KJV.json': '[]', [PAGE]: '<title>Bible Search — Bible Study</title>' }, { onboarded: true, htmlPath: PAGE });
  t.ok(/King James Version .*In your vault/.test(c.seen), c.seen);
  t.eq(ticked(c), [], 'nothing is picked for the reader');
  await c.all.find((e) => e.value === 'BSB').set(true);
  await w.next();
  await w.next();
  t.ok(read('Bible/BSB/Ruth/Ruth 1 (BSB).md') && /"plain":"KJV"/.test(read(PAGE)), 'another Bible is added beside it');
  t.eq(p.settings.setupDownloads, null, 'and setup is over');
});
test('a-half-fetched-bible-keeps-its-file-names', async () => {
  const { vault } = await start({ 'Bible/BSB/Ruth/Ruth 1 (BSB).md': '**1** words ^1\n' });
  const [spec] = T.computePending({ vault }, { BSB: true });
  t.eq([spec.trans, spec.anchor], ['BSB', false], 'or every chapter would be there twice');
});
test('closing-the-window-does-not-stop-the-download', async () => {
  const { w, p, read } = await start();
  await w.next();
  const going = w.next();
  await new Promise((r) => realTimeout(r, 5));
  w.close();
  await going; await p.job.run;
  t.ok(read(PAGE), 'the page is built');
  t.ok(notices.some((n) => /ready/i.test(n.m)), 'and a notice says so');
  t.ok(!notices.some((n) => /come back/i.test(n.m)), 'nobody is told that setup was left');
});
test('opened-again-the-window-shows-the-running-download', async () => {
  const { w, p } = await start();
  await w.next();
  const going = w.next();
  await new Promise((r) => realTimeout(r, 5));
  w.close();
  const w2 = new mod.OnboardingWizard(p.app, p); w2.plugin = p; w2.open();
  t.ok(/Downloading/.test(w2.contentEl.seen), w2.contentEl.seen);
  await going; await p.job.run;
  t.ok(/Your Bible is ready/.test(w2.contentEl.seen), w2.contentEl.seen);
});
H.runCases(cases).then(() => t.done('Setup asks little, downloads on a yes, and says what went wrong'));
