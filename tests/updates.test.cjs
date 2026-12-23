'use strict';
/* Guard: updating the plugin reaches the page and the downloaded extras.
   A page older than the plugin's template says so, with one button.
   An extra that was downloaded and not changed is brought up to date; one the
   reader changed is not replaced without a warning.
   And running setup again adds what it says it adds.

   BIBLE_SEARCH_MAIN names another main.js, to see these fail against an older one. */
const H = require('./helpers/harness.cjs');
const path = require('path');
const bytes = (text) => new Uint8Array(new TextEncoder().encode(text));
const notices = [], asked = [];
let offline = false, served = {};

// Elements and settings that remember what was put in them.
const el = (tag, o = {}) => {
  const e = { tag, cls: o.cls, text: o.text || '', kids: [], on: {}, style: {}, attr: o.attr,
    empty() { this.kids = []; }, addClass() {}, setAttribute() {}, setText(m) { this.text = m; }, appendText(m) { this.text += m; },
    createEl(t, opts) { const k = el(t, opts); this.kids.push(k); return k; },
    createDiv(opts) { return this.createEl('div', opts); },
    prepend(k) { this.kids = [k, ...this.kids.filter((x) => x !== k)]; },
    addEventListener(name, fn) { this.on[name] = fn; },
    querySelector: () => null, clientHeight: 700 };
  return e;
};
const all = (e) => [e, ...e.kids.flatMap(all)];
const find = (e, cls) => all(e).find((k) => k.cls === cls);
let settings = [];
class Control {
  setButtonText(t) { this.label = t; return this; } setTooltip() { return this; } setCta() { return this; }
  setDisabled(d) { this.disabled = d; return this; } setValue(v) { this.value = v; return this; }
  setPlaceholder() { return this; } onClick(f) { this.click = f; return this; } onChange(f) { this.change = f; return this; }
}
class Setting {
  constructor() { this.buttons = []; this.settingEl = el('div'); this.controlEl = el('div'); settings.push(this); }
  setHeading() { return this; }
  setName(n) { this.name = n; return this; } setDesc(d) { this.desc = d; return this; }
  addButton(f) { const c = new Control(); this.buttons.push(c); f(c); return this; }
  addToggle(f) { this.toggle = new Control(); f(this.toggle); return this; }
  addText(f) { f(new Control()); return this; }
}
class Modal { constructor(app) { this.app = app; this.titleEl = el('t'); this.contentEl = el('div'); } open() {} close() { this.closed = true; } }
H.stubObsidian({
  Modal, Setting,
  ItemView: class { constructor() { this.containerEl = el('div'); this.contentEl = el('div'); } },
  Notice: class { constructor(m) { this.m = String(m); notices.push(this.m); } setMessage() {} hide() {} },
  requestUrl: async ({ url }) => {
    if (offline) throw new Error('net::ERR_INTERNET_DISCONNECTED');
    const rel = url.replace(/^.*?\/scripture-vault\/[^/]+\//, '');
    asked.push(rel);
    if (rel in served) return { status: 200, text: served[rel], json: rel.endsWith('.json') ? JSON.parse(served[rel]) : null, arrayBuffer: bytes(served[rel]).buffer };
    if (url.endsWith('books.json')) return { status: 200, json: { books: T.BOOK_ORDER.map((b, i) => ({ id: T.BOOK_IDS[i], name: b, numberOfChapters: 1 })) } };
    return { status: 200, json: { chapter: { content: [{ type: 'verse', number: 1, content: ['words'] }] } } };
  },
});
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
const mod = require(process.env.BIBLE_SEARCH_MAIN ? path.resolve(process.env.BIBLE_SEARCH_MAIN) : '../main.js');
const T = mod.__testables;
const t = H.counter();
const cases = [];
const test = (name, fn) => cases.push([name, fn]);

const template = (v) => `<title>Bible Search — Bible Study</title>${v}__DATA_SCRIPTS__ const STUDY = __STUDY__; const STRUCT = __STRUCT__;`;
const TPL = 'Bible/bible-search-template.html', PAGE = 'Bible Search.html';
const OTD = 'data/on-this-day.json', PRAY = 'data/prayers.json';
const day = (label) => JSON.stringify({ '01-01': { label, entries: [] } });
const realPins = { ...T.PINNED_SHA256 };
async function serve(files) {
  served = files;
  for (const [rel, text] of Object.entries(files)) T.PINNED_SHA256[rel] = await T.sha256Hex(bytes(text));
}
/* A vault set up by an older plugin: its page, template and settings, as they were. */
async function vaultFrom({ files = {}, settings: saved = {}, tpl = template('old'), page } = {}) {
  offline = false; asked.length = 0; notices.length = 0; settings = [];
  Object.assign(T.PINNED_SHA256, realPins);
  await serve({ [TPL]: template('new'), [OTD]: day('new') });
  const vault = H.makeVault({
    [TPL]: tpl, 'Bible/KJV/Ruth/Ruth 1.md': '**1** In the days ^1\n',
    'Bible/search-data/bd-KJV.json': '[]',
    [PAGE]: page || '<title>Bible Search — Bible Study</title>old page', ...files,
  });
  const p = new mod();
  p.app = { vault, workspace: { getLeavesOfType: () => [] } };
  p.loadData = async () => ({ htmlPath: PAGE, onboarded: true, templateTag: 'v1.2.40', templateFingerprint: fnv(template('old')), ...saved });
  p.saved = null;
  p.saveData = async (s) => { p.saved = JSON.parse(JSON.stringify(s)); };
  p.activateView = async () => {}; p.refreshViews = () => { p.refreshed = true; };
  await p.loadSettings();
  return { vault, p, page: () => vault._store.get(PAGE), read: (f) => vault._store.get(f) };
}
const fnv = (s) => { let h = 0x811c9dc5; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); };
async function view(p) {
  const v = new mod.BibleSearchView({}, p);
  v.app = p.app; v.plugin = p; v.renderGen = 0;
  // The bar comes after the page: the view looks at the files first. When that look is over the bar is there, or there is none.
  const offer = v.offerUpdate;
  let looked = null;
  v.offerUpdate = (gen) => (looked = offer.call(v, gen));
  await v.render();
  t.ok(looked, 'the view looks for an update');
  await looked;
  const bar = find(v.contentEl, 'bible-search-update');
  return { frame: all(v.contentEl).some((e) => e.tag === 'iframe'), bar, text: () => bar.kids[0].text, press: async () => { await bar.kids[1].on.click(); }, buttons: bar ? bar.kids.filter((k) => k.tag === 'button').length : 0 };
}
async function settingsTab(p) {
  const tab = new mod.BibleSearchSettingTab(p.app, p);
  Object.assign(tab, { app: p.app, plugin: p, containerEl: el('div'), update: undefined });
  settings = []; tab.display();
  await p.packStates(); await new Promise((r) => setImmediate(r));   // the update buttons join their rows once the files were looked at
  return tab;
}
const setup = (p) => { const w = new mod.OnboardingWizard(p.app, p); w.plugin = p; w.onOpen(); return w; };
const row = (name) => settings.filter((s) => s.name && s.name.startsWith(name)).pop();
const button = (name, label) => (row(name) || { buttons: [] }).buttons.find((b) => b.label === label);

/* ── the page ── */
test('older-page-says-so-and-waits-for-the-button', async () => {
  const { vault, p, page, read } = await vaultFrom(), before = page();
  const v = await view(p);
  t.ok(v.bar, 'a notice is shown');
  t.ok(v.frame, 'above the page, which is still there');
  t.ok(/older version/.test(v.text()), v.text());
  t.eq(v.buttons, 1, 'with one button');
  t.eq([asked.length, vault._writes.length, page()], [0, 0, before], 'nothing is downloaded or built');
  await v.press();
  t.ok(page().includes('new') && !page().includes('__STUDY__'), 'pressed, the page is built from the new template');
  t.eq(read(TPL), template('new'), 'which is in the vault');
  t.ok(p.refreshed, 'and open views show it');
  t.ok(!(await view(p)).bar, 'after which there is nothing to say');
  const again = new mod(); Object.assign(again, { app: p.app, loadData: async () => p.saved, saveData: async () => {} });
  await again.loadSettings();
  t.ok(!(await view(again)).bar, 'nor after a restart');
});
test('a-page-brings-its-version-to-another-device', async () => {
  const a = await vaultFrom();
  await (await view(a.p)).press();
  const b = await vaultFrom({ page: a.page(), tpl: template('new') });
  t.ok(!(await view(b.p)).bar, 'the synced page is known to be current, whatever this device remembers');
  const c = await vaultFrom({ page: a.page().replace(T.VAULT_TAG, 'v99.0.0') });
  t.ok(!(await view(c.p)).bar, 'and a newer page is not offered an older one');
});
test('offline-update-leaves-the-page-working', async () => {
  const { p, page, read } = await vaultFrom(), before = page();
  const v = await view(p);
  offline = true;
  await v.press();
  t.eq([page(), read(TPL)], [before, template('old')], 'nothing is replaced');
  t.ok(/connection/.test(v.text()), v.text());
  offline = false;
  await v.press();
  t.ok(page().includes('new'), 'the same button works once back online');
});
test('a-changed-download-is-refused', async () => {
  const { p, page } = await vaultFrom(), before = page();
  served = { ...served, [TPL]: template('not what was pinned') };
  const v = await view(p);
  await v.press();
  t.eq(page(), before, 'the page stays');
  t.ok(/not what we expected/.test(v.text()), v.text());
});
test('failed-build-leaves-the-page-and-the-notice', async () => {
  const { vault, p, page } = await vaultFrom(), before = page();
  const v = await view(p), read = vault.cachedRead;
  vault.cachedRead = async (f) => { if (/Ruth 1/.test(f.path)) throw new Error('EIO'); return read(f); };
  await v.press();
  t.eq(page(), before, 'the page stays');
  t.ok(/Something went wrong.*works as before/.test(v.text()) && !/EIO/.test(v.text()), v.text());
  vault.cachedRead = read;
  t.ok((await view(p)).bar, 'and the update is still offered');
});
test('edited-template-is-kept-and-that-is-said', async () => {
  const { p, read, page } = await vaultFrom({ tpl: template('mine') });
  await (await view(p)).press();
  t.eq(read(TPL), template('mine'), 'kept');
  t.ok(page().includes('mine'), 'and used');
  t.ok(notices.some((m) => /has been changed.*was kept.*To have the new page, delete it/.test(m) && !/template (in|\()|v\d/.test(m)), notices.join('|'));
  t.ok(!(await view(p)).bar, 'without asking again for this version');
});
test('template-written-before-a-crash-is-not-called-edited', async () => {
  const { p } = await vaultFrom({ tpl: template('new') });
  await (await view(p)).press();
  t.ok(!notices.some((m) => /kept/.test(m)), notices.join('|'));
});
test('no-notice-without-a-page-or-during-setup', async () => {
  const a = await vaultFrom({ settings: { setupDownloads: { KJV: true } } });
  t.ok(!(await view(a.p)).bar, 'a setup that will resume builds the page itself');
  const b = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } });
  t.ok(!(await view(b.p)).bar, 'a page of this version is left alone');
});

/* ── the extras ── */
const recorded = async (rel, at, text) => ({ templateTag: T.VAULT_TAG, packs: { [at]: await T.sha256Hex(bytes(text)) } });
test('downloaded-extra-is-updated-with-the-page', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p, read, page } = await vaultFrom({ files: { [at]: day('old') }, settings: await recorded(OTD, at, day('old')) });
  const v = await view(p);
  t.ok(v.bar && /On this day/.test(v.text()), 'the notice names it');
  t.eq(asked.length, 0, 'without downloading anything');
  await v.press();
  t.eq(read(at), day('new'), 'updated');
  t.ok(page().includes('new'), 'and on the page');
  t.ok(!(await view(p)).bar, 'once');
});
test('changed-extra-is-not-replaced-unasked', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p, read } = await vaultFrom({ files: { [at]: day('mine') }, settings: { ...await recorded(OTD, at, day('old')), templateTag: 'v1.2.40' } });
  const v = await view(p);
  t.ok(/Kept as they are.*On this day/.test(v.text()), v.text());
  await v.press();
  t.eq(read(at), day('mine'), 'the notice’s button keeps it');
  t.ok(notices.some((m) => /On this day was kept/.test(m)), notices.join('|'));
  await settingsTab(p);
  await button('On this day', 'Update').click();
  t.eq(read(at), day('mine'), 'in the settings, the first press only warns');
  t.ok(/lost/.test(row('On this day').desc), row('On this day').desc);
  await button('On this day', 'Replace my version').click();
  t.eq(read(at), day('new'), 'the second replaces it');
});
test('an-extra-changed-while-the-settings-are-open-still-warns', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { vault, p, read } = await vaultFrom({ files: { [at]: day('old') }, settings: await recorded(OTD, at, day('old')) });
  p.settings.layers = { onthisday: false };
  await settingsTab(p);
  vault._external(at, day('mine'));
  await button('On this day', 'Update').click();
  t.eq(read(at), day('mine'), 'the first press only warns');
  await button('On this day', 'Replace my version').click();
  t.eq([read(at), p.settings.layers.onthisday], [day('new'), false], 'the second replaces it, and a layer switched off stays off');
});
test('an-extra-that-cannot-be-read-is-not-replaced', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { vault, p, read } = await vaultFrom({ files: { [at]: day('mine') }, settings: await recorded(OTD, at, day('old')) });
  await settingsTab(p);
  const readBinary = vault.readBinary;
  vault.readBinary = async () => { throw new Error('still syncing'); };
  await button('On this day', 'Update').click();
  vault.readBinary = readBinary;
  t.eq(read(at), day('mine'), 'nothing is replaced');
  t.ok(notices.some((m) => /can't be read yet/.test(m)), notices.join('|'));
});
test('a-failed-replacement-still-says-replace', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p, read } = await vaultFrom({ files: { [at]: day('mine') }, settings: await recorded(OTD, at, day('old')) });
  await settingsTab(p);
  await button('On this day', 'Update').click();
  await serve({});
  await button('On this day', 'Replace my version').click();
  t.eq(read(at), day('mine'), 'the download failed, so nothing is replaced');
  t.ok(button('On this day', 'Replace my version'), 'and the button still says what it does');
});
test('one-changed-file-among-old-ones-keeps-the-extra', async () => {
  const [a, b] = T.EXTRA_PACKS.find((x) => x.key === 'places').files();
  const { p } = await vaultFrom({ files: { [T.MAPS_PACK_PATH]: 'mine', [T.BASEMAP_PACK_PATH]: 'mine' }, settings: { templateTag: T.VAULT_TAG } });
  // The record says the first is current; the reader changed it since. The others are missing or old.
  p.settings.packs = { [a.path]: T.PINNED_SHA256[a.rel], [b.path]: await T.sha256Hex(bytes('mine')) };
  t.eq((await p.packStates()).places, 'edited', 'the changed file is noticed');
});
/* The smallest file each extra accepts. */
const land = { land: [], lakes: [], rivers: [] }, spot = { n: 'a', lat: 1, lon: 1 };
const PACKS = Object.fromEntries(Object.entries({
  'places-map': { v: {}, p: Array.from({ length: 101 }, () => ['a', 1, 1, 0, 0]) },
  basemap: { w: 1, h: 1, p: [1, 1, 1], ...land }, 'basemap-world': { w: 1, h: 1, p: [1, 1, 1], ...land },
  journeys: { j: [{ name: 'a', stops: [spot, spot] }] }, 'history-map': { ch: [], otd: [] }, allotments: { a: [{ tribe: 'a', ch: 1, points: [spot] }] },
  lexicon: Array.from({ length: 1001 }, (_, i) => ['G' + i, '', '', '', '', '', '', '']),
  plates: { plates: [0, 1].map((i) => ({ i, title: 'a', w: 1, h: 1, books: [] })) },
  'plate-0': { mime: 'image/webp', data: 'A'.repeat(600) }, 'plate-1': { mime: 'image/webp', data: 'C'.repeat(600) },
  'church-history': { eras: [], families: [], nodes: [{}] },
  ...require('./helpers/map-packs.cjs'),
}).map(([name, v]) => [`data/${name}.json`, JSON.stringify(v)]));
const packFiles = (key) => T.EXTRA_PACKS.find((x) => x.key === key).files();
for (const [key, label, at, rel] of [
  ['places', 'Download, 1.7 MB', T.MAPS_PACK_PATH, 'data/places-map.json'],
  ['places', 'Download, 1.7 MB', 'Bible/search-data/hm.json', 'data/history-map.json'],
  ['words', 'Download, 3.1 MB', T.LEXICON_PACK_PATH, 'data/lexicon.json'],
  ['plates', 'Download, 5.7 MB', T.platePartPath(1), 'data/plate-1.json'],
]) {
  test(`first-download-warns-before-replacing-a-changed-${rel.slice(5, -5)}`, async () => {
    const { p, read } = await vaultFrom({ files: { [at]: 'mine' }, settings: { templateTag: T.VAULT_TAG } });
    await serve({ ...served, ...PACKS });
    await settingsTab(p);
    const named = settings.filter((x) => x.buttons.some((b) => b.label === label) && x.name === T.EXTRA_PACKS.find((l) => l.key === key).name);
    t.eq(named.length, 1, 'the download is offered');
    const [setting] = named, press = (l) => setting.buttons.find((b) => b.label === l).click();
    await press(label);
    t.eq([read(at), asked.length], ['mine', 0], 'the first press only warns');
    t.ok(/lost/.test(setting.desc), setting.desc);
    await press('Replace my version');
    t.eq(read(at), PACKS[rel], 'the second replaces it');
  });
}
test('a-first-download-beside-untouched-files-does-not-warn', async () => {
  const { p, read } = await vaultFrom({ files: { [T.MAPS_PACK_PATH]: PACKS['data/places-map.json'] }, settings: { templateTag: T.VAULT_TAG } });
  await serve({ ...served, ...PACKS });
  await p.installPack(T.EXTRA_PACKS.find((x) => x.key === 'places'));
  t.eq(read(T.BASEMAP_PACK_PATH), PACKS['data/basemap.json'], 'the missing file arrives');
});
// Runs `act` when the file is asked for: the reader, or a sync, at work during the update.
const during = (rel, act) => { const text = served[rel]; Object.defineProperty(served, rel, { enumerable: true, get: () => { act(); return text; } }); };
test('a-file-changed-while-the-update-runs-is-kept-and-named', async () => {
  const hm = 'Bible/search-data/hm.json', otd = T.ONTHISDAY_PACK_PATH, maps = packFiles('places');
  const old = Object.fromEntries(maps.map((f) => [f.path, 'old ' + f.rel]));
  const records = Object.fromEntries(await Promise.all(Object.entries({ ...old, [otd]: day('old') }).map(async ([f, text]) => [f, await T.sha256Hex(bytes(text))])));
  for (const [when, at, name] of [[OTD, hm, 'Maps'], [OTD, otd, 'On this day'], ['data/allotments.json', hm, 'Maps']]) {
    const { vault, p, read } = await vaultFrom({ files: { ...old, [otd]: day('old') }, settings: { templateTag: T.VAULT_TAG, packs: { ...records } } });
    await serve({ ...served, ...PACKS });
    during(when, () => vault._external(at, 'mine'));
    await (await view(p)).press();
    t.eq(read(at), 'mine', `${at}, changed while ${when} is fetched, is kept`);
    t.ok(notices.some((m) => m.includes(name + (name === 'Maps' ? ' were kept' : ' was kept'))), 'and named: ' + notices.join('|'));
    if (at === hm) t.eq([read(T.MAPS_PACK_PATH), read(otd)], ['old data/places-map.json', day('new')], 'the rest of Maps waits too, and the other extra is updated');
  }
});
test('a-plate-changed-while-the-update-runs-is-kept', async () => {
  const files = packFiles('plates').slice(0, 3), old = Object.fromEntries(files.map((f) => [f.path, 'old']));
  const { vault, p, read } = await vaultFrom({ files: old, settings: { templateTag: T.VAULT_TAG, packs: Object.fromEntries(await Promise.all(files.map(async (f) => [f.path, await T.sha256Hex(bytes('old'))]))) } });
  await serve({ ...served, ...PACKS });
  during('data/plate-1.json', () => vault._external(T.platePartPath(1), 'mine'));
  await (await view(p)).press();
  t.eq(read(T.platePartPath(1)), 'mine', 'it is kept');
  t.ok(notices.some((m) => /Period maps were kept/.test(m)), notices.join('|'));
});
/* Two devices share a vault, and its settings with it. The other one runs a later version of
   the plugin, with a later file: this very main.js, under a later tag. */
const later = (() => {
  const fs = require('fs'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bible-search-later-')), file = path.join(dir, 'main.js');
  const own = process.env.BIBLE_SEARCH_MAIN ? path.resolve(process.env.BIBLE_SEARCH_MAIN) : path.join(__dirname, '..', 'main.js');
  fs.writeFileSync(file, fs.readFileSync(own, 'utf8').replace(/const VAULT_TAG = "v[\d.]+"/, 'const VAULT_TAG = "v99.0.0"'));
  try { return require(file); } finally { fs.rmSync(dir, { recursive: true }); }
})();
// The other device downloads `key` as `files` have it. Returns this device, started after that arrived.
async function afterLaterDevice(key, files, before = {}) {
  const here = await vaultFrom({ files: before, settings: { templateTag: T.VAULT_TAG } }), there = new later();
  Object.assign(there, { app: here.p.app, loadData: async () => ({ ...here.p.settings }), saveData: async (s) => { there.saved = JSON.parse(JSON.stringify(s)); } });
  await there.loadSettings();
  const mine = served, pins = later.__testables.PINNED_SHA256;
  served = files;
  for (const [rel, text] of Object.entries(files)) pins[rel] = await T.sha256Hex(bytes(text));
  await there.installPack(later.__testables.EXTRA_PACKS.find((x) => x.key === key));
  served = mine; asked.length = 0;
  const p = new mod();
  Object.assign(p, { app: here.p.app, loadData: async () => ({ ...there.saved, extrasWaiting: false }), saveData: async (s) => { p.saved = JSON.parse(JSON.stringify(s)); }, activateView: async () => {}, refreshViews() {} });
  await p.loadSettings();
  return { ...here, p, there };
}
test('an-older-device-leaves-a-later-extra-alone', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p, read } = await afterLaterDevice('onthisday', { [OTD]: day('later') });
  t.eq(read(at), day('later'), 'the other device wrote its file');
  t.eq((await p.packStates()).onthisday, 'newer', 'which is known to be later than ours');
  t.ok(!(await view(p)).bar, 'no notice offers an older one');
  await settingsTab(p);
  t.ok(!button('On this day', 'Update'), 'nor do the settings');
  await p.updateAll(() => {});
  t.eq([read(at), asked.includes(OTD)], [day('later'), false], 'an update for another reason leaves it');
});
test('a-later-extra-with-a-file-missing-here-is-not-filled-with-older-ones', async () => {
  const files = { ...PACKS, 'data/history-map.json': JSON.stringify({ ch: [], otd: [], later: 1 }) }, hm = 'Bible/search-data/hm.json';
  const { vault, p, read } = await afterLaterDevice('places', files);
  await serve({ ...served, ...PACKS });
  await vault.delete(vault.getAbstractFileByPath('Bible/search-data/jr.json'));
  t.eq((await p.packStates()).places, 'newer', 'one later file is enough');
  let e; try { await p.installPack(T.EXTRA_PACKS.find((x) => x.key === 'places')); } catch (x) { e = x; }
  t.ok(e && e.newer && /newer version/.test(e.message), 'a download asked for all the same is refused: ' + (e && e.message));
  t.eq(read(hm), files['data/history-map.json'], 'and nothing is replaced');
});
test('a-file-both-versions-share-does-not-hold-back-an-update', async () => {
  const [a, b] = packFiles('plates'), { p } = await vaultFrom({ files: { [a.path]: 'same', [b.path]: 'old' }, settings: { templateTag: T.VAULT_TAG } });
  const same = await T.sha256Hex(bytes('same')), two = { ...T.EXTRA_PACKS.find((x) => x.key === 'plates'), files: () => [a, b] };
  T.PINNED_SHA256[a.rel] = same;
  Object.assign(p.settings, { packs: { [a.path]: same, [b.path]: await T.sha256Hex(bytes('old')) }, packTags: { [a.path]: { pin: same, tag: 'v99.0.0' } } });
  t.eq(await T.packState(p.app, p.settings, two), 'old', 'the other file is older than ours');
  await p.app.vault.delete(p.app.vault.getAbstractFileByPath(b.path));
  t.eq(await T.packState(p.app, p.settings, two), 'old', 'also when it is gone: ours is no older than what the later version had');
});
test('an-older-device-does-not-offer-its-older-prayers', async () => {
  const pack = (body) => JSON.stringify({ notes: [{ path: 'Prayers/One.md', body }] });
  const { p, read } = await afterLaterDevice('prayers', { [PRAY]: pack('later') });
  await serve({ ...served, [PRAY]: pack('ours') });
  t.eq((await p.packStates()).prayers, 'newer');
  await p.updateAll(() => {});
  t.eq(read('Prayers/One.md'), 'later', 'the note stays');
});
test('a-later-extra-that-arrives-during-an-update-is-kept', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { vault, p, read } = await vaultFrom({ files: { [at]: day('old') }, settings: await recorded(OTD, at, day('old')) });
  const pin = await T.sha256Hex(bytes(day('later')));
  during(OTD, () => { vault._external(at, day('later')); p.settings.packs[at] = pin; p.settings.packTags = { [at]: { pin, tag: 'v99.0.0' } }; });
  await (await view(p)).press();
  t.eq(read(at), day('later'), 'kept');
  t.ok(notices.some((m) => /On this day.*newer version/.test(m)) && !notices.some((m) => /changed/.test(m)), notices.join('|'));
});
// The other device's file and settings reach a device that has been open all along.
const arrives = (vault, p, at, text, pin, more = {}) => {
  if (text) vault._external(at, text);
  p.saved = JSON.parse(JSON.stringify({ ...p.settings, ...more }));
  p.saved.packs = { ...p.saved.packs, [at]: pin }; p.saved.packTags = { ...p.saved.packTags, [at]: { pin, tag: 'v99.0.0' } };
  p.loadData = async () => JSON.parse(JSON.stringify(p.saved));
};
test('any-save-keeps-what-a-later-device-recorded', async () => {
  const at = T.ONTHISDAY_PACK_PATH, pin = await T.sha256Hex(bytes(day('later')));
  const { vault, p } = await vaultFrom({ files: { [at]: day('old') }, settings: await recorded(OTD, at, day('old')) });
  arrives(vault, p, at, null, pin);
  await p.saveSettings();                       // a switch in the settings, or the start of an update
  t.eq([p.saved.packs[at], p.saved.packTags[at]], [pin, { pin, tag: 'v99.0.0' }], 'the record is still there');
  t.eq((await p.packStates()).onthisday, 'newer');
});
test('an-update-pressed-before-the-later-file-arrives-writes-no-older-one', async () => {
  const at = T.ONTHISDAY_PACK_PATH, pin = await T.sha256Hex(bytes(day('later')));
  const { vault, p, read } = await vaultFrom({ files: { [at]: day('old') }, settings: { ...await recorded(OTD, at, day('old')), templateTag: 'v1.2.40' } });
  const v = await view(p);
  arrives(vault, p, at, null, pin);
  await v.press();
  t.eq([read(at), p.saved.packs[at]], [day('old'), pin], 'the later one can still come');
});
test('later-prayers-still-on-their-way-are-not-replaced-by-older-ones', async () => {
  const { vault, p, read } = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } }), prayers = T.EXTRA_PACKS.find((x) => x.key === 'prayers');
  await serve({ ...served, [PRAY]: JSON.stringify({ notes: [{ path: 'Prayers/One.md', body: 'ours' }] }) });
  arrives(vault, p, PRAY, null, 'e'.repeat(64), { prayerNotes: { 'Prayers/One.md': 'theirs' } });
  let e; try { await p.installPack(prayers); } catch (x) { e = x; }
  t.ok(e && e.newer, 'refused: ' + (e && e.message)); t.eq(read('Prayers/One.md'), undefined, 'nothing written');
  await p.saveSettings();
  t.eq(p.saved.prayerNotes, { 'Prayers/One.md': 'theirs' }, 'and what is known of each note is kept');
});
test('a-later-extra-that-syncs-in-while-the-app-is-open-is-left-alone', async () => {
  const at = T.ONTHISDAY_PACK_PATH, pin = await T.sha256Hex(bytes(day('later')));
  const { vault, p, read } = await vaultFrom({ files: { [at]: day('old') }, settings: await recorded(OTD, at, day('old')) });
  t.eq((await p.packStates()).onthisday, 'old', 'before');
  arrives(vault, p, at, day('later'), pin);
  let e; try { await p.installPack(T.EXTRA_PACKS.find((x) => x.key === 'onthisday')); } catch (x) { e = x; }
  t.ok(e && e.newer, 'a download is refused as older: ' + (e && e.message));
  p._packStates = null;
  t.eq((await p.packStates()).onthisday, 'newer', 'and the next look says so');
  await p.saveSettings();
  t.eq([read(at), p.saved.packs[at], p.saved.packTags[at]], [day('later'), pin, { pin, tag: 'v99.0.0' }], 'nor does saving forget it');
});
test('a-later-extra-that-syncs-in-during-the-download-is-kept', async () => {
  const at = T.ONTHISDAY_PACK_PATH, pin = await T.sha256Hex(bytes(day('later')));
  const { vault, p, read } = await vaultFrom({ files: { [at]: day('old') }, settings: await recorded(OTD, at, day('old')) });
  during(OTD, () => arrives(vault, p, at, day('later'), pin));
  await (await view(p)).press();
  t.eq(read(at), day('later'), 'kept');
  t.ok(notices.some((m) => /On this day.*newer version/.test(m)), notices.join('|'));
});
test('settings-that-arrive-before-their-file-are-not-overwritten', async () => {
  const at = T.ONTHISDAY_PACK_PATH, pin = await T.sha256Hex(bytes(day('later')));
  const { vault, p } = await vaultFrom({ files: { [at]: day('new') }, settings: { templateTag: T.VAULT_TAG } });
  T.PINNED_SHA256[OTD] = await T.sha256Hex(bytes(day('new')));
  arrives(vault, p, at, null, pin);
  t.eq((await p.packStates()).onthisday, 'newer', 'our own file is still here, a later one is on its way');
  t.eq([p.settings.packs[at], p.settings.packTags[at].tag], [pin, 'v99.0.0'], 'the record stays');
  vault._external(at, day('later')); p._packStates = null;
  t.eq((await p.packStates()).onthisday, 'newer', 'so the file is known when it comes');
});
test('settings-that-cannot-be-read-stop-nothing', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p } = await vaultFrom({ files: { [at]: day('old') }, settings: await recorded(OTD, at, day('old')) });
  for (const odd of [async () => null, async () => ({ packTags: { [at]: null } }), async () => { throw new Error('half synced'); }]) {
    p.loadData = odd; p._packStates = null;
    t.eq((await p.packStates()).onthisday, 'old');
  }
});
test('prayers-both-versions-share-can-be-downloaded-again', async () => {
  const { p } = await vaultFrom({ files: { 'Prayers/One.md': 'same' }, settings: { templateTag: T.VAULT_TAG } }), pin = T.PINNED_SHA256[PRAY];
  Object.assign(p.settings, { packs: { [PRAY]: pin }, packTags: { [PRAY]: { pin, tag: 'v99.0.0' } } });
  t.eq((await p.packStates()).prayers, 'current');
});
test('only-the-tag-of-this-very-file-counts', async () => {
  const at = T.ONTHISDAY_PACK_PATH, pin = await T.sha256Hex(bytes(day('old')));
  for (const [tags, why] of [[{ [at]: { pin: 'f'.repeat(64), tag: 'v99.0.0' } }, 'the tag of a copy an older plugin has since replaced'], [{ [at]: { pin, tag: 'v0.0.1' } }, 'an earlier tag'], [{ [at]: { pin, tag: T.VAULT_TAG } }, 'our own tag'], [{ [at]: null }, 'an empty one'], [{ [at]: { pin } }, 'no tag'], [undefined, 'a record from before tags']]) {
    const { p } = await vaultFrom({ files: { [at]: day('old') }, settings: { ...await recorded(OTD, at, day('old')), packTags: tags } });
    t.eq((await p.packStates()).onthisday, 'old', why);
  }
});
test('a-download-records-the-version-it-came-with', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p } = await vaultFrom({ files: { [at]: day('old') }, settings: await recorded(OTD, at, day('old')) });
  await (await view(p)).press();
  t.eq(p.saved.packTags[at], { pin: T.PINNED_SHA256[OTD], tag: T.VAULT_TAG });
});
test('a-file-found-current-does-not-lose-a-later-tag', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p } = await afterLaterDevice('onthisday', { [OTD]: day('new') });
  T.PINNED_SHA256[OTD] = await T.sha256Hex(bytes(day('new')));
  await p.packStates();
  t.eq(p.settings.packTags[at].tag, 'v99.0.0', 'the same file in both versions');
});
test('an-extra-that-cannot-be-read-is-named-by-the-update', async () => {
  const ch = T.CHURCHHISTORY_PACK_PATH, otd = T.ONTHISDAY_PACK_PATH;
  const { vault, p, read } = await vaultFrom({ files: { [ch]: 'old', [otd]: day('old') }, settings: { templateTag: T.VAULT_TAG, packs: { [ch]: await T.sha256Hex(bytes('old')), [otd]: await T.sha256Hex(bytes(day('old'))) } } });
  await serve({ ...served, ...PACKS });
  const readBinary = vault.readBinary;
  vault.readBinary = async function (f) { if (f.path === ch) throw new Error('still syncing'); return readBinary.call(this, f); };
  await (await view(p)).press();
  t.eq([read(ch), read(otd)], ['old', day('new')], 'it is left alone, the other is updated');
  t.ok(notices.some((m) => /Church history was not updated, because it can’t be read yet/.test(m)), notices.join('|'));
  t.ok(!notices.some((m) => /up to date/.test(m)), 'and nothing says all is up to date');
  vault.readBinary = readBinary;
  t.ok(/Church history/.test((await view(p)).text()), 'it is offered again once it can be read');
});
test('prayers-that-cannot-be-read-are-named-by-the-update', async () => {
  const note = 'Prayers/Monastic/Day by Day.md';   // one of the published prayers, from before there was a record
  const { vault, p, read } = await vaultFrom({ files: { [note]: 'mine' }, settings: { templateTag: 'v1.2.40', layers: { prayers: false } } });
  const cachedRead = vault.cachedRead;
  vault.cachedRead = async function (f) { if (f.path === note) throw new Error('still syncing'); return cachedRead.call(this, f); };
  await (await view(p)).press();
  t.eq(read(note), 'mine', 'it is left alone');
  t.ok(notices.some((m) => /Prayers were not updated/.test(m)), notices.join('|'));
});
test('no-second-build-while-setup-is-downloading', async () => {
  const { p, page } = await vaultFrom(), before = page();
  const v = await view(p);
  p.settings.setupDownloads = { BSB: true };   // the wizard is at work behind a closed window
  await v.press();
  t.eq(page(), before, 'nothing is built');
  t.ok(/still being set up/.test(v.text()), v.text());
});
test('extras-from-before-the-record-are-known-by-their-content', async () => {
  const at = T.ONTHISDAY_PACK_PATH, state = async (text) => {
    const { p } = await vaultFrom({ files: { [at]: text }, settings: { templateTag: T.VAULT_TAG } });
    return T.packState(p.app, p.settings, T.EXTRA_PACKS[0]);
  };
  const kept = T.PUBLISHED_BEFORE_RECORDS[OTD];
  T.PUBLISHED_BEFORE_RECORDS[OTD] = kept + ' ' + (await T.sha256Hex(bytes(day('old')))).slice(0, 16);
  try { t.eq([await state(day('old')), await state(day('new')), await state(day('mine'))], ['old', 'current', 'edited'], 'published, pinned, changed'); }
  finally { T.PUBLISHED_BEFORE_RECORDS[OTD] = kept; }
  // The files the plugin downloaded before it kept a record. The map's newer ones came later and are always recorded.
  const later = Object.keys(require('./helpers/map-packs.cjs')).map((id) => `data/${id}.json`);
  for (const rel of Object.keys(realPins)) if (/^data\/(?!prayers)/.test(rel) && !later.includes(rel)) {
    t.ok(kept && T.PUBLISHED_BEFORE_RECORDS[rel].split(' ').every((h) => /^[0-9a-f]{16}$/.test(h)), rel + ' is listed');
  }
  t.ok(T.PRAYERS_BEFORE_RECORDS.paths.length === 640 && T.PRAYERS_BEFORE_RECORDS.last.length === 640, 'and all 80 prayers');
});
test('maps-from-before-a-file-was-added-count-as-old', async () => {
  const files = Object.fromEntries(T.MAP_PACK_FILES.slice(0, 2).map((f) => [f.path, 'x']));
  const { p } = await vaultFrom({ files });
  await serve({ ...served, ...Object.fromEntries(T.MAP_PACK_FILES.slice(0, 2).map((f) => [f.url.slice(T.RAW.length + 1), 'x'])) });
  p.settings.packs = Object.fromEntries(T.MAP_PACK_FILES.slice(0, 2).map((f) => [f.path, T.PINNED_SHA256[f.url.slice(T.RAW.length + 1)]]));
  t.eq(await T.packState(p.app, p.settings, T.EXTRA_PACKS.find((x) => x.key === 'places')), 'old', 'the missing ones are an update');
});
/* The map's newer files. An older install has the first six, untouched. */
const NEW_MAPS = Object.keys(require('./helpers/map-packs.cjs')), idOf = (f) => f.path.slice('Bible/search-data/'.length, -5);
const olderMaps = async (v = '') => {
  const six = packFiles('places').filter((f) => !NEW_MAPS.includes(idOf(f)));
  const files = Object.fromEntries(six.map((f) => [f.path, v + PACKS[f.rel]]));
  const packs = Object.fromEntries(await Promise.all(six.map(async (f) => [f.path, await T.sha256Hex(bytes(files[f.path]))])));
  const made = await vaultFrom({ files, settings: { templateTag: T.VAULT_TAG, packs } });
  await serve({ ...served, ...PACKS });
  return { ...made, files };
};
const maps = (vault) => Object.fromEntries([...vault._store].filter(([f]) => packFiles('places').some((x) => x.path === f)));
test('a-new-install-gets-every-map-file', async () => {
  t.eq(packFiles('places').map(idOf).filter((id) => NEW_MAPS.includes(id)).sort(), [...NEW_MAPS].sort(), 'the newer files are part of Maps');
  const { vault, p, read } = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } });
  await serve({ ...served, ...PACKS });
  await p.installPack(T.EXTRA_PACKS.find((x) => x.key === 'places'));
  for (const f of packFiles('places')) t.eq(read(f.path), PACKS[f.rel], f.rel);
  t.eq(vault._writes.length, 14, 'each written once');
  t.eq((await p.packStates()).places, 'current', 'and nothing more to fetch');
});
test('older-maps-are-offered-the-new-files-and-stay-until-then', async () => {
  const { vault, p, page, files, read } = await olderMaps(), before = page();
  const v = await view(p);
  t.ok(v.bar && v.frame && /newer version of these extras: Maps\./.test(v.text()), v.bar && v.text());
  t.eq([asked.length, vault._writes.length, page(), maps(vault)], [0, 0, before, files], 'nothing is touched before the button');
  await v.press();
  for (const f of packFiles('places')) t.eq(read(f.path), PACKS[f.rel], f.rel);
  t.ok(!(await view(p)).bar, 'and then there is nothing to say');
});
test('a-map-download-that-is-cut-off-changes-nothing', async () => {
  for (const f of packFiles('places')) {
    const { vault, p, files } = await olderMaps('older ');
    during(f.rel, () => { throw new Error('net::ERR_CONNECTION_RESET'); });
    await (await view(p)).press();
    t.eq(maps(vault), files, 'cut off at ' + f.rel);
    t.ok(notices.some((m) => /Maps could not/.test(m)), notices.join('|'));
    t.ok(/Maps/.test((await view(p)).text()), 'it is offered again');
  }
});
test('map-files-that-belong-together-arrive-together-or-not-at-all', async () => {
  for (const fresh of [true, false]) for (let n = 1; n <= packFiles('places').length; n++) {
    const { vault, p, files } = fresh ? { ...await vaultFrom({ settings: { templateTag: T.VAULT_TAG } }), files: {} } : await olderMaps('older ');
    await serve({ ...served, ...PACKS });
    const real = { create: vault.create, process: vault.process, modify: vault.modify };
    let count = 0, failed = null;
    const full = (name, at) => async function (f, x) {
      if (packFiles('places').some((q) => q.path === at(f))) { if (failed === at(f) || !failed && ++count === n) { failed = at(f); throw new Error('ENOSPC'); } }
      return real[name].call(this, f, x);
    };
    vault.create = full('create', (f) => f); vault.process = full('process', (f) => f.path); vault.modify = full('modify', (f) => f.path);
    let err = null;
    try { await p.installPack(T.EXTRA_PACKS.find((x) => x.key === 'places')); } catch (e) { err = e; }
    Object.assign(vault, real);
    t.ok(err && /ENOSPC/.test(err.message), `the failure at write ${n} is told: ${err}`);
    t.eq(maps(vault), files, `nothing new stays after write ${n} failed, ${fresh ? 'on a new install' : 'over older maps'}`);
  }
});
// Writing `at` fails, for as long as it is asked.
const noRoomFor = (vault, ...paths) => { for (const name of ['create', 'process', 'modify']) { const real = vault[name]; vault[name] = async function (f, x) { if (paths.some((x) => x === (f.path || f))) throw new Error('ENOSPC'); return real.call(this, f, x); }; } };
const installMaps = async (p, replace) => { try { await p.installPack(T.EXTRA_PACKS.find((x) => x.key === 'places'), undefined, replace); return null; } catch (e) { return e; } };
test('a-map-file-the-vault-has-not-listed-yet-is-put-back-too', async () => {
  const { vault, p, files, read } = await olderMaps('older '), bw = 'Bible/search-data/bw.json';
  vault._hideFromIndex(bw); noRoomFor(vault, 'Bible/search-data/me.json');
  t.ok(/ENOSPC/.test(await installMaps(p)), 'the failure is told');
  t.eq(read(bw), files[bw], 'the older file is back');
});
test('a-map-file-that-cannot-be-read-stops-the-download-before-it-writes', async () => {
  const { vault, p, files } = await olderMaps('older ');
  vault._unreadable.add('Bible/search-data/al.json');
  t.ok(/can't be read yet/.test(await installMaps(p, true)), 'and that is said');
  t.eq([maps(vault), vault._writes.length], [files, 0], 'nothing is written');
});
test('a-map-file-that-cannot-be-put-back-is-told', async () => {
  const { vault, p } = await olderMaps('older ');
  noRoomFor(vault, 'Bible/search-data/me.json');
  const next = vault.process, seen = {};
  vault.process = async function (f, x) { if (f.path === T.MAPS_PACK_PATH && seen[f.path]) throw new Error('ENOSPC'); seen[f.path] = 1; return next.call(this, f, x); };
  vault.modify = async () => { throw new Error('ENOSPC'); };
  t.ok(/ENOSPC.*Download the maps again/.test(await installMaps(p)), 'the reader is told what to do');
});
test('a-little-picture-never-waits-for-its-list-nor-a-list-for-its-pictures', async () => {
  // Killed between two writes nothing can be put back, so the pictures go first: a list without them is never there.
  const order = packFiles('places').map(idOf);
  t.ok(order.indexOf('mi') < order.indexOf('me'), order.join());
});
test('a-map-file-of-the-wrong-shape-is-refused', async () => {
  const good = require('./helpers/map-packs.cjs');
  const wrong = { mg: [{ g: [1] }, { h: 5 }, { a: null }], rl: [{ mime: 'text/html' }, { b: [0, 0, 1] }, { data: '"><script>' }], rw: [{ w: 0 }, { b: null }],
    rd: [{ r: [] }, { r: [[1, ['x']]] }, { r: [[1]] }], rm: [{ maps: [] }, { maps: [{ id: 'a' }] }, { arcs: [['x']] }, { eras: 'a' }], em: [{ maps: [] }, { maps: [{ id: 'a' }] }, { arcs: [['x']] }, { eras: 'a' }], mi: [{ mime: 'image/svg+xml' }, { cells: [] }, { foot: null }], me: [{ e: [{}] }, { at: null }, { h: 1 }] };
  for (const id of NEW_MAPS) for (const change of [...wrong[id], { v: 2 }]) {
    const { vault, p, files } = await olderMaps('older ');
    await serve({ ...served, [`data/${id}.json`]: JSON.stringify({ ...good[id], ...change }) });
    let err = null;
    try { await p.installPack(T.EXTRA_PACKS.find((x) => x.key === 'places')); } catch (e) { err = e; }
    t.ok(err && /unexpected shape/.test(err.message), `${id} with ${JSON.stringify(change)}: ${err}`);
    t.eq(maps(vault), files, 'and nothing is written');
  }
});
test('failed-extra-does-not-stop-the-page', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p, read, page } = await vaultFrom({ files: { [at]: day('old') }, settings: { ...await recorded(OTD, at, day('old')), templateTag: 'v1.2.40' } });
  served = { ...served, [OTD]: day('tampered') };
  await (await view(p)).press();
  t.eq(read(at), day('old'), 'the extra stays as it was');
  t.ok(page().includes('new'), 'the page is updated');
  t.ok(notices.some((m) => /not every extra.*On this day could not/.test(m)), notices.join('|'));
  t.ok((await view(p)).bar, 'and the extra is still offered');
});
test('plates-fetch-only-what-changed', async () => {
  const plate = (c) => JSON.stringify({ mime: 'image/webp', data: c.repeat(600) }), P = T.platePartPath;
  const index = (title) => JSON.stringify({ plates: [0, 1].map((i) => ({ i, title, w: 1, h: 1, books: [] })) });
  const { p, read } = await vaultFrom({ files: { [T.PLATES_INDEX_PATH]: index('old'), [P(0)]: plate('A'), [P(1)]: plate('B') } });
  await serve({ ...served, 'data/plates.json': index('new'), 'data/plate-0.json': plate('A'), 'data/plate-1.json': plate('C') });
  p.settings.packs = { [T.PLATES_INDEX_PATH]: await T.sha256Hex(bytes(index('old'))), [P(1)]: await T.sha256Hex(bytes(plate('B'))) };
  await p.installPack(T.EXTRA_PACKS.find((x) => x.key === 'plates'), { kept: 0 });
  t.eq(asked, ['data/plates.json', 'data/plate-1.json'], 'the unchanged plate is not fetched again');
  t.eq(read(P(1)), plate('C'), 'the changed one is');
});
test('prayers-are-updated-note-by-note', async () => {
  const pack = (v, more = []) => JSON.stringify({ notes: ['A', 'B', 'C'].map((n) => ({ path: `Prayers/${n}.md`, body: n + v })).concat(more) });
  const { vault, p, read } = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } });
  await serve({ ...served, [PRAY]: pack(1) });
  const prayers = T.EXTRA_PACKS.find((x) => x.key === 'prayers');
  t.eq(await p.installPack(prayers), 3, 'downloaded');
  t.eq(await T.packState(p.app, p.settings, prayers), 'current', 'current');
  vault._external('Prayers/B.md', 'B rewritten');
  await vault.delete(vault.getAbstractFileByPath('Prayers/C.md'));
  await serve({ ...served, [PRAY]: pack(2, [{ path: 'Prayers/D.md', body: 'D2' }]) });
  t.eq(await T.packState(p.app, p.settings, prayers), 'old', 'then a newer pack is pinned');
  await p.updateAll(() => {}).then((r) => t.ok(/1 of the prayers were kept/.test(r.message), r.message));
  t.eq(['A', 'B', 'C', 'D'].map((n) => read(`Prayers/${n}.md`)), ['A2', 'B rewritten', undefined, 'D2'], 'untouched updated, changed kept, deleted stays deleted, new added');
});
test('a-prayers-folder-of-ones-own-is-not-a-download', async () => {
  const { p } = await vaultFrom({ files: { 'Prayers/Mine.md': 'my own' } });
  await serve({ ...served, [PRAY]: '{"notes":[]}' });
  t.eq(await T.packState(p.app, p.settings, T.EXTRA_PACKS.find((x) => x.key === 'prayers')), 'absent', 'nothing is offered for it');
});

/* ── running setup again ── */
test('extra-chosen-in-a-second-setup-reaches-the-page', async () => {
  const { p, page } = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } }), w = setup(p);
  t.eq(w.mode, 'connect', 'the page that is there is used');
  await w.next();
  w.data.extras.onthisday = true;
  await w.next();
  t.ok(page().includes('"01-01"'), 'the page is built with it');
});
test('extra-downloaded-but-not-built-is-not-forgotten', async () => {
  const { vault, p, page } = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } }), read = vault.cachedRead;
  await settingsTab(p);
  vault.cachedRead = async (f) => { if (/Ruth 1/.test(f.path)) throw new Error('EIO'); return read(f); };
  await button('On this day', 'Download, 0.1 MB').click();
  vault.cachedRead = read;
  const v = await view(p);
  t.ok(v.bar && /not on this page yet/.test(v.text()), 'the page says it is behind');
  const w = setup(p);
  await w.next(); await w.next();
  t.ok(page().includes('"01-01"'), 'and a later setup builds it');
});
test('second-setup-offers-another-bible', async () => {
  const { p, page, read } = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } }), w = setup(p);
  t.eq(w.pendingDownloads().length, 0, 'nothing is picked for the reader');
  const box = all(w.contentEl).find((e) => e.tag === 'input' && e.value === 'BSB');
  box.checked = true; box.on.change();
  await w.next();
  t.ok(all(w.contentEl).some((e) => /^Download 9 MB$/.test(e.text)), 'the button says how much it fetches');
  await w.next();
  t.ok(read('Bible/BSB/Ruth/Ruth 1 (BSB).md'), 'it is downloaded, beside the Bible that owns the plain names');
  t.ok(/"plain":"KJV"/.test(page()), 'and the page is built again');
});
test('setup-with-nothing-new-builds-nothing', async () => {
  const { p, page } = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } }), before = page(), w = setup(p);
  await w.next(); await w.next();
  t.eq([page(), asked.length], [before, 0], 'as before');
});

H.runCases(cases).then(() => t.done('Updates reach the page and the extras'));
