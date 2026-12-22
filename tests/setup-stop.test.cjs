'use strict';
/* Guard: Cancel and disabling the plugin stop a running setup. Before, the
   downloads ran on for the rest of the translation, wrote notes, built the page
   and announced success. */
const H = require('./helpers/harness.cjs');
let requests = 0, onRequest = () => {};
const notices = [];
const bytes = (body) => new Uint8Array(new TextEncoder().encode(JSON.stringify(body)));
const BOOKS = ['Genesis', 'Exodus', 'Ruth'];
class Setting { constructor() { return new Proxy(this, { get: (o, k) => k in o ? o[k] : () => o }); } }
class Modal { constructor(app) { this.app = app; this.titleEl = { setText() {} }; this.contentEl = el(); } open() {} close() { this.closed = true; } }
const el = () => ({ empty() {}, setText(m) { this.text = m; }, createEl: () => el(), createDiv: () => el() });
class ConfirmationModal { setTitle() {} setContent() {} addCancelButton() {} open() {}
  addButton(fn) { fn({ setButtonText() { return this; }, setDestructive() { return this; }, setCta() { return this; }, onClick(f) { ConfirmationModal.press = f; return this; } }); } }
H.stubObsidian({
  Modal, Setting, ConfirmationModal,
  Notice: class { constructor(m) { this.m = String(m); notices.push(this); } setMessage(m) { this.m = m; } hide() { this.hidden = true; } },
  requestUrl: async ({ url }) => {
    requests++;
    await new Promise((r) => setImmediate(r));
    onRequest(requests);
    const pack = /\/data\/([a-z0-9-]+)\.json$/.exec(url);
    if (pack) return { status: 200, json: FILES[pack[1]], arrayBuffer: bytes(FILES[pack[1]]).buffer };
    if (url.endsWith('books.json')) return { status: 200, json: { books: BOOKS.map((b) => ({ id: T.BOOK_IDS[T.BOOK_ORDER.indexOf(b)], name: b, numberOfChapters: 20 })) } };
    return { status: 200, json: { chapter: { content: [{ type: 'verse', number: 1, content: ['words'] }] } } };
  },
});
const mod = require('../main.js');
const T = mod.__testables;
const t = H.counter();

const TEMPLATE = '<title>Bible Search — Bible Study</title>__DATA_SCRIPTS__ const STRUCT = __STRUCT__;';
function setUp() {
  requests = 0; onRequest = () => {}; notices.length = 0;
  const vault = H.makeVault({ 'Bible/bible-search-template.html': TEMPLATE });
  const p = new mod();
  p.app = { vault, workspace: { getLeavesOfType: () => [] } };
  p.settings = { htmlPath: 'Bible Search.html', layers: {}, templateTag: T.VAULT_TAG, setupDownloads: { KJV: true } };
  p.saved = [];
  p.saveData = async (s) => { p.saved.push(JSON.parse(JSON.stringify(s))); };
  p.activateView = async () => { p.opened = true; };
  p.refreshViews = () => {};
  return { vault, p };
}
const cancel = (p) => {
  const tab = new mod.BibleSearchSettingTab(p.app, p);
  tab.app = p.app; tab.plugin = p; tab.rerender = () => {};
  tab.confirmCancelSetup();
  return ConfirmationModal.press();
};
// Four chapters download side by side, so up to three more answers may already be on their way.
const IN_FLIGHT = 4;
const stopAt = (n, fn) => { let writes; onRequest = (i) => { if (i === n) fn(); }; return writes; };

const cases = [];
const test = (name, fn) => cases.push([name, fn]);

for (const [how, act] of [['cancel', cancel], ['disable', (p) => p.onunload()]]) {
  test(`${how}-stops-a-resumed-setup`, async () => {
    const { vault, p } = setUp();
    let written;
    stopAt(10, () => { act(p); written = vault._writes.length; });
    await p.resumeSetup();
    t.ok(requests <= 10 + IN_FLIGHT, `requests stop (${requests})`);
    t.eq(vault._writes.length, written, 'no file is written after it');
    t.ok(!vault._store.has('Bible Search.html'), 'no page is built');
    t.ok(notices.every((n) => !/finished|incomplete|failed/.test(n.m)), 'nothing claims it finished or will retry');
    t.ok(notices[0].hidden, 'the progress notice is gone');
    t.eq(p.settings.setupDownloads, how === 'cancel' ? null : { KJV: true }, how === 'cancel' ? 'the ticket is dropped' : 'the ticket stays, so enabling resumes');
  });

  test(`${how}-stops-the-wizard-download`, async () => {
    const { vault, p } = setUp();
    const w = new mod.OnboardingWizard(p.app, p);
    w.plugin = p;
    let written;
    stopAt(10, () => { act(p); written = vault._writes.length; });
    await w.runDownloads(T.computePending(p.app, { KJV: true }));
    t.ok(requests <= 10 + IN_FLIGHT, `requests stop (${requests})`);
    t.eq(vault._writes.length, written, 'no file is written after it');
    t.ok(!p.opened, 'no view is opened');
    t.ok(w.closed, 'the progress window closes');
    t.ok(notices.every((n) => !/ready|resume/i.test(n.m)), 'nothing claims it is ready or will resume');
  });
}

test('disable-stops-the-build', async () => {
  const { vault, p } = setUp();
  vault._store.set('Bible/KJV/Ruth/Ruth 1.md', '**1** words ^1');
  vault._external('Bible/KJV/Ruth/Ruth 2.md', '**1** words ^1');
  let written;
  const stop = p.setupStop();
  const read = vault.cachedRead;
  vault.cachedRead = async (f) => { p.onunload(); written = vault._writes.length; return read(f); };
  let err = null;
  try { await T.buildSearchIndex(p.app, 'Bible Search.html', null, {}, stop); } catch (e) { err = e; }
  t.ok(err && err.stopped, 'the build says it was stopped');
  t.eq(vault._writes.length, written, 'and writes nothing');
});

/* The smallest file each extra pack accepts. Each is pinned to its own checksum, so
   that only the stop can keep it from being written. */
const shapes = { land: [], lakes: [], rivers: [] };
const place = { n: 'a', lat: 1, lon: 1 };
const FILES = {
  'on-this-day': { '01-01': [] },
  'church-history': { eras: [], families: [], nodes: [{}] },
  lexicon: Array.from({ length: 1001 }, (_, i) => ['G' + i, '', '', '', '', '', '', '']),
  prayers: { notes: [{ path: 'Prayers/A.md', body: 'a' }, { path: 'Prayers/B.md', body: 'b' }] },
  'places-map': { v: {}, p: Array.from({ length: 101 }, () => ['a', 1, 1, 0, 0]) },
  basemap: { w: 1, h: 1, p: [1, 1, 1], ...shapes },
  'basemap-world': { w: 1, h: 1, p: [1, 1, 1], ...shapes },
  journeys: { j: [{ name: 'a', stops: [place, place] }] },
  'history-map': { ch: [], otd: [] },
  allotments: { a: [{ tribe: 'a', ch: 1, points: [place] }] },
  ...require('./helpers/map-packs.cjs'),
  plates: { plates: [0, 1].map((i) => ({ i, title: 'a', w: 1, h: 1, books: [] })) },
  'plate-0': { mime: 'image/webp', data: 'A'.repeat(600) },
  'plate-1': { mime: 'image/webp', data: 'A'.repeat(600) },
};
for (const pack of ['downloadOnThisDayPack', 'downloadChurchHistoryPack', 'downloadLexiconPack', 'downloadPrayersPack', 'downloadMapsPack', 'downloadPlatesPack']) {
  test(`stop-reaches-${pack}`, async () => {
    const pins = { ...T.PINNED_SHA256 };
    try {
      for (const [name, body] of Object.entries(FILES)) T.PINNED_SHA256[`data/${name}.json`] = await T.sha256Hex(bytes(body));
      const whole = setUp();
      await T[pack](whole.p.app, whole.p.setupStop());
      const asked = requests;
      t.ok(whole.vault._writes.length, 'left alone, it is written');
      for (const act of [cancel, (p) => p.onunload()]) {
        for (let n = 1; n <= asked; n++) {
          const { vault, p } = setUp();
          let written;
          stopAt(n, () => { act(p); written = vault._writes.length; });
          let err = null;
          try { await T[pack](p.app, p.setupStop()); } catch (e) { err = e; }
          t.ok(err && err.stopped, `stopped at request ${n}, it says so (${err})`);
          t.eq([requests, vault._writes.length], [n, written], 'and asks for and writes nothing more');
        }
      }
    } finally { Object.assign(T.PINNED_SHA256, pins); }
  });
}

test('plates-stopped-at-the-last-one-are-not-listed', async () => {
  const pins = { ...T.PINNED_SHA256 };
  try {
    for (const [name, body] of Object.entries(FILES)) T.PINNED_SHA256[`data/${name}.json`] = await T.sha256Hex(bytes(body));
    const { vault, p } = setUp();
    vault.on('create', (f) => { if (f.path === T.platePartPath(1)) p.onunload(); });
    let err = null;
    try { await T.downloadPlatesPack(p.app, p.setupStop()); } catch (e) { err = e; }
    t.ok(err && err.stopped && !vault._store.has(T.PLATES_INDEX_PATH), 'the index that lists them is not written');
  } finally { Object.assign(T.PINNED_SHA256, pins); }
});

test('tapping-next-twice-moves-one-step', async () => {
  const { p } = setUp();
  const w = new mod.OnboardingWizard(p.app, p);
  w.plugin = p; w.renderStep = () => {};
  w.stepIdx = w.steps().indexOf('locate');
  const from = w.stepIdx;
  await Promise.all([w.next(), w.next()]);
  t.eq(w.stepIdx, from + 1, 'the step after the page path is not skipped');
  await w.next();
  t.eq(w.stepIdx, from + 2, 'and Next works again');
});

test('back-wins-over-a-next-still-checking', async () => {
  const { p } = setUp();
  const w = new mod.OnboardingWizard(p.app, p);
  w.plugin = p; w.renderStep = () => {};
  const from = w.stepIdx = w.steps().indexOf('locate');
  const next = w.next();
  w.stepIdx--;
  await next;
  t.eq(w.stepIdx, from - 1, 'the reader stays where Back went');
});

test('a-stopped-pack-is-not-reported-as-a-failure', async () => {
  const { p } = setUp();
  const w = new mod.OnboardingWizard(p.app, p);
  w.plugin = p; w.renderStep = () => {};
  const button = { setButtonText() { return button; }, setDisabled() { return button; } };
  for (const e of [Object.assign(new Error('Setup was stopped.'), { stopped: true }), new Error('offline')]) {
    notices.length = 0;
    w.packFailed(e, button, 'Download pack');
    t.eq(notices.map((n) => n.m), e.stopped ? [] : ['offline'], 'only a real failure is shown');
  }
});

test('a-setup-left-alone-finishes', async () => {
  const { vault, p } = setUp();
  await p.resumeSetup();
  t.ok(vault._store.has('Bible Search.html'), 'the page is built');
});

test('setup-runs-again-after-a-cancel', async () => {
  const { vault, p } = setUp();
  stopAt(5, () => cancel(p));
  await p.resumeSetup();
  onRequest = () => {};
  p.settings.setupDownloads = { KJV: true };
  await p.resumeSetup();
  t.ok(vault._store.has('Bible Search.html'), 'the page is built');
});

H.runCases(cases).then(() => t.done('Cancel and disable stop a running setup'));
