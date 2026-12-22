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
    empty() { this.kids = []; }, addClass() {}, setText(m) { this.text = m; }, appendText(m) { this.text += m; },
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
  constructor() { this.buttons = []; settings.push(this); }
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
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
async function view(p) {
  const v = new mod.BibleSearchView({}, p);
  v.app = p.app; v.plugin = p; v.renderGen = 0;
  await v.render(); await settle();
  const bar = find(v.contentEl, 'bible-search-update');
  return { frame: all(v.contentEl).some((e) => e.tag === 'iframe'), bar, text: () => bar.kids[0].text, press: async () => { await bar.kids[1].on.click(); await settle(); }, buttons: bar ? bar.kids.filter((k) => k.tag === 'button').length : 0 };
}
async function wizard(p, mode, step) {
  const w = new mod.OnboardingWizard(p.app, p);
  w.plugin = p; w.stepIdx = 1;
  await w.next();
  t.eq(w.mode, mode, 'the wizard is in this mode');
  if (step) { w.stepIdx = w.steps().indexOf(step); settings = []; w.renderStep(); await settle(); }
  return w;
}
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
  t.ok(/checksum/.test(v.text()), v.text());
});
test('failed-build-leaves-the-page-and-the-notice', async () => {
  const { vault, p, page } = await vaultFrom(), before = page();
  const v = await view(p), read = vault.cachedRead;
  vault.cachedRead = async (f) => { if (/Ruth 1/.test(f.path)) throw new Error('EIO'); return read(f); };
  await v.press();
  t.eq(page(), before, 'the page stays');
  t.ok(/failed.*EIO/.test(v.text()), v.text());
  vault.cachedRead = read;
  t.ok((await view(p)).bar, 'and the update is still offered');
});
test('edited-template-is-kept-and-that-is-said', async () => {
  const { p, read, page } = await vaultFrom({ tpl: template('mine') });
  await (await view(p)).press();
  t.eq(read(TPL), template('mine'), 'kept');
  t.ok(page().includes('mine'), 'and used');
  t.ok(notices.some((m) => /edited search template.*was kept/.test(m)), notices.join('|'));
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
  t.ok(v.bar && /On This Day/.test(v.text()), 'the notice names it');
  t.eq(asked.length, 0, 'without downloading anything');
  await v.press();
  t.eq(read(at), day('new'), 'updated');
  t.ok(page().includes('new'), 'and on the page');
  t.ok(!(await view(p)).bar, 'once');
});
test('changed-extra-is-not-replaced-unasked', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p, read } = await vaultFrom({ files: { [at]: day('mine') }, settings: { ...await recorded(OTD, at, day('old')), templateTag: 'v1.2.40' } });
  const v = await view(p);
  t.ok(/Kept as they are.*On This Day/.test(v.text()), v.text());
  await v.press();
  t.eq(read(at), day('mine'), 'the notice’s button keeps it');
  t.ok(notices.some((m) => /On This Day was kept/.test(m)), notices.join('|'));
  await wizard(p, 'connect', 'extras');
  await button('On This Day', 'Update pack').click();
  t.eq(read(at), day('mine'), 'in the wizard, the first press only warns');
  t.ok(/lost/.test(row('On This Day').desc), row('On This Day').desc);
  await button('On This Day', 'Replace my version').click();
  t.eq(read(at), day('new'), 'the second replaces it');
});
test('an-extra-changed-while-the-wizard-is-open-still-warns', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { vault, p, read } = await vaultFrom({ files: { [at]: day('old') }, settings: await recorded(OTD, at, day('old')) });
  p.settings.layers = { onthisday: false };
  const w = await wizard(p, 'connect', 'extras');
  vault._external(at, day('mine'));
  await button('On This Day', 'Update pack').click();
  t.eq(read(at), day('mine'), 'the first press only warns');
  await button('On This Day', 'Replace my version').click();
  t.eq([read(at), w.data.layers.onthisday], [day('new'), false], 'the second replaces it, and a layer switched off stays off');
});
test('an-extra-that-cannot-be-read-is-not-replaced', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { vault, p, read } = await vaultFrom({ files: { [at]: day('mine') }, settings: await recorded(OTD, at, day('old')) });
  await wizard(p, 'connect', 'extras');
  const readBinary = vault.readBinary;
  vault.readBinary = async () => { throw new Error('still syncing'); };
  await button('On This Day', 'Update pack').click();
  vault.readBinary = readBinary;
  t.eq(read(at), day('mine'), 'nothing is replaced');
  t.ok(notices.some((m) => /can't be read yet/.test(m)), notices.join('|'));
});
test('a-failed-replacement-still-says-replace', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p, read } = await vaultFrom({ files: { [at]: day('mine') }, settings: await recorded(OTD, at, day('old')) });
  await wizard(p, 'connect', 'extras');
  await button('On This Day', 'Update pack').click();
  await serve({});
  await button('On This Day', 'Replace my version').click();
  t.eq(read(at), day('mine'), 'the download failed, so nothing is replaced');
  t.ok(button('On This Day', 'Replace my version'), 'and the button still says what it does');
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
}).map(([name, v]) => [`data/${name}.json`, JSON.stringify(v)]));
const packFiles = (key) => T.EXTRA_PACKS.find((x) => x.key === key).files();
for (const [key, label, at, rel] of [
  ['places', 'Download pack', T.MAPS_PACK_PATH, 'data/places-map.json'],
  ['places', 'Download pack', 'Bible/search-data/hm.json', 'data/history-map.json'],
  ['words', 'Download pack', T.LEXICON_PACK_PATH, 'data/lexicon.json'],
  ['plates', 'Download plates', T.platePartPath(1), 'data/plate-1.json'],
]) {
  test(`first-download-warns-before-replacing-a-changed-${rel.slice(5, -5)}`, async () => {
    const { p, read } = await vaultFrom({ files: { [at]: 'mine' }, settings: { templateTag: T.VAULT_TAG } });
    await serve({ ...served, ...PACKS });
    await wizard(p, 'connect', 'extras');
    const named = settings.filter((x) => x.buttons.some((b) => b.label === label) && T.CONTENT_LAYERS.some((l) => l.label === x.name && l.key === (key === 'plates' ? 'places' : key)));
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
  for (const [when, at, name] of [[OTD, hm, 'Maps'], [OTD, otd, 'On This Day'], ['data/allotments.json', hm, 'Maps']]) {
    const { vault, p, read } = await vaultFrom({ files: { ...old, [otd]: day('old') }, settings: { templateTag: T.VAULT_TAG, packs: { ...records } } });
    await serve({ ...served, ...PACKS });
    during(when, () => vault._external(at, 'mine'));
    await (await view(p)).press();
    t.eq(read(at), 'mine', `${at}, changed while ${when} is fetched, is kept`);
    t.ok(notices.some((m) => m.includes(name + ' was kept')), 'and named: ' + notices.join('|'));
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
  t.ok(notices.some((m) => /Atlas plates was kept/.test(m)), notices.join('|'));
});
test('an-extra-that-cannot-be-read-is-named-by-the-update', async () => {
  const ch = T.CHURCHHISTORY_PACK_PATH, otd = T.ONTHISDAY_PACK_PATH;
  const { vault, p, read } = await vaultFrom({ files: { [ch]: 'old', [otd]: day('old') }, settings: { templateTag: T.VAULT_TAG, packs: { [ch]: await T.sha256Hex(bytes('old')), [otd]: await T.sha256Hex(bytes(day('old'))) } } });
  await serve({ ...served, ...PACKS });
  const readBinary = vault.readBinary;
  vault.readBinary = async function (f) { if (f.path === ch) throw new Error('still syncing'); return readBinary.call(this, f); };
  await (await view(p)).press();
  t.eq([read(ch), read(otd)], ['old', day('new')], 'it is left alone, the other is updated');
  t.ok(notices.some((m) => /Church History was not updated, because it can’t be read yet/.test(m)), notices.join('|'));
  t.ok(!notices.some((m) => /up to date/.test(m)), 'and nothing says all is up to date');
  vault.readBinary = readBinary;
  t.ok(/Church History/.test((await view(p)).text()), 'it is offered again once it can be read');
});
test('prayers-that-cannot-be-read-are-named-by-the-update', async () => {
  const note = 'Prayers/Monastic/Day by Day.md';   // one of the published prayers, from before there was a record
  const { vault, p, read } = await vaultFrom({ files: { [note]: 'mine' }, settings: { templateTag: 'v1.2.40', layers: { prayers: false } } });
  const cachedRead = vault.cachedRead;
  vault.cachedRead = async function (f) { if (f.path === note) throw new Error('still syncing'); return cachedRead.call(this, f); };
  await (await view(p)).press();
  t.eq(read(note), 'mine', 'it is left alone');
  t.ok(notices.some((m) => /Prayers was not updated/.test(m)), notices.join('|'));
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
  for (const [rel, pin] of Object.entries(realPins)) if (/^data\/(?!prayers)/.test(rel)) {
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
test('failed-extra-does-not-stop-the-page', async () => {
  const at = T.ONTHISDAY_PACK_PATH, { p, read, page } = await vaultFrom({ files: { [at]: day('old') }, settings: { ...await recorded(OTD, at, day('old')), templateTag: 'v1.2.40' } });
  served = { ...served, [OTD]: day('tampered') };
  await (await view(p)).press();
  t.eq(read(at), day('old'), 'the extra stays as it was');
  t.ok(page().includes('new'), 'the page is updated');
  t.ok(notices.some((m) => /not every extra.*On This Day could not/.test(m)), notices.join('|'));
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
test('extra-downloaded-in-a-second-setup-reaches-the-page', async () => {
  const { p, page } = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } });
  const w = await wizard(p, 'connect', 'extras');
  await button('On This Day', 'Download pack').click();
  w.stepIdx = w.steps().indexOf('finish'); w.renderStep();
  await w.next();
  t.ok(page().includes('"01-01"'), 'Connect builds the page with it');
});
test('extra-downloaded-then-cancelled-is-not-forgotten', async () => {
  const { p, page } = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } });
  await wizard(p, 'connect', 'extras');
  await button('On This Day', 'Download pack').click();
  const v = await view(p);
  t.ok(v.bar && /not on this page yet/.test(v.text()), 'the page says it is behind');
  const w = await wizard(p, 'connect', 'finish');
  await w.next();
  t.ok(page().includes('"01-01"'), 'and a later Connect builds it');
});
test('second-setup-offers-another-bible', async () => {
  const { p, page, read } = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } });
  const w = await wizard(p, 'connect');
  t.ok(w.steps().includes('bibles'), 'the Bible step is there');
  w.stepIdx = w.steps().indexOf('bibles'); settings = []; w.renderStep();
  t.eq(w.pendingDownloads().length, 0, 'nothing is picked for the reader');
  settings.find((s) => /BSB|Berean/.test(s.name)).toggle.change(true);
  w.stepIdx = w.steps().indexOf('finish'); w.renderStep();
  t.ok(all(w.contentEl).some((e) => /^Download .*(BSB|Berean)/.test(e.text)), 'the last step names the download');
  await w.next();
  t.ok(read('Bible/BSB/Ruth/Ruth 1 (BSB).md'), 'it is downloaded, beside the Bible that owns the plain names');
  t.ok(/"plain":"KJV"/.test(page()), 'and the page is built again');
});
test('connect-with-nothing-new-builds-nothing', async () => {
  const { p, page } = await vaultFrom({ settings: { templateTag: T.VAULT_TAG } }), before = page();
  const w = await wizard(p, 'connect', 'finish');
  await w.next();
  t.eq([page(), asked.length], [before, 0], 'as before');
});

H.runCases(cases).then(() => t.done('Updates reach the page and the extras'));
