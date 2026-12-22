'use strict';
/* Guard: a page built before marks were dated, with this plugin. Updating the plugin
   does not rebuild the page, so this pairing is the common one. The page below does
   what those pages do: read the file through its own normalizeMarks(), and send its
   whole copy, undated, on every save. */
const H = require('./helpers/harness.cjs');
const D = require('./helpers/device.cjs');
H.stubObsidian(D.obsidianStubs);
globalThis.window = { setTimeout: () => 0, clearTimeout() {} };
const mod = require('../main.js');
const t = H.counter();
const cases = [];
const test = (name, fn) => cases.push([name, fn]);

const V = '43003016', W = '1001001', X = '45008028';
const YELLOW = { id: 's1', name: 'Yellow', color: '#e0b34a' }, ROSE = { id: 's2', name: 'Rose', color: '#cf6f86' };
const marks = (o = {}) => ({ v: 1, sets: [YELLOW, ROSE], hl: {}, bm: {}, nt: {}, ...o });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const failure = async (p) => { try { await p; return null; } catch (e) { return String(e.message || e); } };

function oldPage(local) {
  const win = {
    normalizeMarks(raw) {
      const out = { v: 1, sets: [], hl: {}, bm: {}, nt: {} };
      for (const s of (raw && raw.sets) || []) if (/^#[0-9a-f]{6}$/i.test(s.color)) out.sets.push({ id: s.id, name: s.name, color: s.color.toLowerCase() });
      const ids = out.sets.map((s) => s.id);
      if (!out.sets.length) out.sets = [YELLOW, ROSE].map((s) => ({ ...s }));
      for (const [k, v] of Object.entries((raw && raw.hl) || {})) if (/^\d+$/.test(k) && ids.includes(v)) out.hl[k] = v;
      for (const [k, v] of Object.entries((raw && raw.bm) || {})) if (v) out.bm[k] = 1;
      for (const [k, v] of Object.entries((raw && raw.nt) || {})) out.nt[k] = { t: (v.t || v).slice(0, 20000), m: v.m || 0 };
      return out;
    },
    readLocalMarks: () => local || null,
    async loadMarks() { page.loads++; const text = await win.bibleSearchLoadMarks(); page.marks = win.normalizeMarks(text ? JSON.parse(text) : win.readLocalMarks()); },
  };
  const page = { win, loads: 0, marks: null, save: () => win.bibleSearchSaveMarks(JSON.stringify(page.marks)) };
  return page;
}
async function open(device, local) {
  const page = oldPage(local);
  device.open({ contentWindow: page.win, contentDocument: { addEventListener() {} } });
  await wait(5);
  return page;
}

test('old-page-second-device-mark-survives', async () => {
  const d = await D.makeDevice(mod, H, JSON.stringify(marks()));
  const page = await open(d);
  d.sync(marks({ hl: { [V]: 's2' }, nt: { [V]: { t: 'from the phone', m: 5 } } }));
  page.marks.hl[W] = 's1';
  await page.save();
  t.eq(d.marks().hl, { [V]: 's2', [W]: 's1' }, 'both devices’ highlights');
  t.eq(d.marks().nt[V].t, 'from the phone', 'and the note');
});
test('old-page-dropped-entries-not-deleted', async () => {
  const long = 'x'.repeat(30000);
  const d = await D.makeDevice(mod, H, JSON.stringify({ ...marks({ hl: { [V]: 'mine', 'John 3:16': 's1' }, nt: { [V]: { t: long, m: 3 } } }), sets: [{ id: 'mine', name: 'Mine', color: 'yellow' }, YELLOW] }));
  const page = await open(d);
  t.eq(page.marks.hl, {}, 'the page dropped a highlight it could not colour');
  page.marks.hl[W] = 's1';
  await page.save();
  t.eq(d.marks().hl, { [V]: 'mine', 'John 3:16': 's1', [W]: 's1' }, 'the file keeps it');
  t.eq([d.marks().sets[0].color, d.marks().nt[V].t.length], ['yellow', 30000], 'and the colour as typed, and the whole note');
});
test('old-page-deletion-recorded', async () => {
  const d = await D.makeDevice(mod, H, JSON.stringify(marks({ hl: { [V]: 's1' }, bm: { [V]: 1 }, nt: { [V]: { t: 'gone', m: 40 } } })));
  const page = await open(d);
  page.marks.hl = {}; page.marks.bm = {}; page.marks.nt = {};
  await page.save();
  const m = d.marks();
  t.eq([m.hl, m.bm, m.nt], [{}, {}, {}], 'removed');
  t.ok(m.changed.hl[V] > 1e12 && m.changed.bm[V] > 1e12, 'with the time');
  t.eq(m.changed.nt[V], 40, 'and for a note, the time that note had');
});
test('old-page-two-panes', async () => {
  const d = await D.makeDevice(mod, H, JSON.stringify(marks()));
  const [a, b] = [await open(d), await open(d)];
  a.marks.hl[V] = 's1';
  b.marks.bm[W] = 1;
  await Promise.all([a.save(), b.save()]);
  b.marks.hl[X] = 's2';
  await b.save();
  a.marks.hl[V] = 's2';
  await a.save();
  t.eq([d.marks().hl, d.marks().bm], [{ [V]: 's2', [X]: 's2' }, { [W]: 1 }], 'each pane adds to the file');
});
test('old-page-open-note-box-does-not-erase-synced-note', async () => {
  const d = await D.makeDevice(mod, H, JSON.stringify(marks({ nt: { [W]: { t: 'older', m: 5 } } })));
  const page = await open(d);
  d.sync(marks({ nt: { [V]: { t: 'synced', m: 9 }, [W]: { t: 'newer', m: 9 } } }));
  await wait(400);
  t.eq(page.loads, 1, 'the page is not told to read again under an open note');
  // What the note box does when it loses focus: its text, compared with the page's own.
  for (const [k, box] of [[V, ''], [W, 'older']]) {
    const had = page.marks.nt[k] ? page.marks.nt[k].t : '';
    if (box !== had) { if (box) page.marks.nt[k] = { t: box, m: Date.now() }; else delete page.marks.nt[k]; }
  }
  await page.save();
  t.eq([d.marks().nt[V].t, d.marks().nt[W].t], ['synced', 'newer'], 'both synced notes stay');
});
test('old-page-failed-save-then-retry', async () => {
  const d = await D.makeDevice(mod, H, JSON.stringify(marks({ hl: { [V]: 's1' }, bm: { [W]: 1 }, nt: { [X]: { t: 'Start', m: 5 } } })));
  const page = await open(d);
  page.marks.nt[X] = { t: 'Start of mine', m: Date.now() };
  delete page.marks.hl[V];
  delete page.marks.bm[W];
  const { process, create } = d.vault;
  d.vault.process = d.vault.create = async () => { throw new Error('disk full'); };
  t.eq(await failure(page.save()), 'disk full', 'the page hears that it failed');
  Object.assign(d.vault, { process, create });
  t.eq(d.marks().hl, { [V]: 's1' }, 'nothing was written');
  const now = d.marks();
  now.nt[X] = { t: 'Start and theirs', m: 9 };
  d.sync(now);
  t.eq(await failure(page.save()), null, 'the next save runs');
  t.eq(d.marks().nt[X].t, 'Start of mine\n\n— Also written on another device —\nStart and theirs', 'and still knows which words were unsaved');
  t.eq([d.marks().hl, d.marks().bm], [{}, {}], 'and still knows what was removed');
});
test('local-copy-does-not-beat-late-file', async () => {
  const d = await D.makeDevice(mod, H);
  const page = await open(d, marks({ hl: { [V]: 's2', [W]: 's1' }, changed: { hl: { [V]: 9e14 } } }));
  t.eq(page.marks.hl, { [V]: 's2', [W]: 's1' }, 'the page starts from the device’s own copy');
  d.sync(marks({ hl: { [V]: 's1' } }));
  page.marks.bm[X] = 1;
  await page.save();
  t.eq([d.marks().hl, d.marks().bm], [{ [V]: 's1' }, { [X]: 1 }], 'the file that arrived stands, plus what the reader did here');
});
test('old-page-first-run-writes-the-local-copy', async () => {
  const d = await D.makeDevice(mod, H);
  const page = await open(d, marks({ hl: { [V]: 's2' } }));
  page.marks.hl[W] = 's1';
  await page.save();
  t.eq([d.marks().hl, d.marks().sets.length], [{ [V]: 's2', [W]: 's1' }, 2], 'as before');
});
test('damaged-file-is-never-read-as-empty', async () => {
  for (const bad of ['', '{"v":1,"hl"', '[]']) {
    const d = await D.makeDevice(mod, H, JSON.stringify(marks()));
    const page = await open(d);
    d.sync(bad);
    t.ok(/marks\.json/.test(await failure(page.win.bibleSearchLoadMarks())), 'reading reports it, so the page stops saving');
    page.marks.hl[W] = 's1';
    t.eq(await failure(page.save()), null, 'a save goes into the device’s own file');
    t.eq(d.text(), bad, 'and marks.json is left alone');
    const own = [...d.vault._store.keys()].find((p) => p.startsWith('Bible/search-data/marks/') && p.endsWith('.json'));
    t.eq(JSON.parse(d.vault._store.get(own)).hl[W], 's1', 'where the mark is');
  }
});
test('byte-order-mark-does-not-reach-the-page', async () => {
  const d = await D.makeDevice(mod, H, '\uFEFF' + JSON.stringify(marks({ hl: { [V]: 's1' } })));
  const page = await open(d);
  const back = await page.win.bibleSearchSaveMarks(JSON.stringify(marks({ hl: { [V]: 's1' } })), '{}');
  t.eq(await failure((async () => JSON.parse(back))()), null, 'what a save returns can be read');
  t.eq(d.text()[0], '\uFEFF', 'and a file with nothing new to say is left as it was');
});
test('file-changes-tell-open-pages', async () => {
  const d = await D.makeDevice(mod, H);
  let told = 0;
  d.open({ contentWindow: { bibleSearchMarksChanged() { told++; } }, contentDocument: { addEventListener() {} } });
  d.sync(marks());
  await wait(400);
  t.eq(told, 1, 'when marks.json first arrives');
  d.sync(marks({ bm: { [V]: 1 } }));
  d.sync(marks({ bm: { [W]: 1 } }));
  await wait(400);
  t.eq(told, 2, 'and once for a burst of changes');
  d.vault._external('Other.md', 'x');
  await wait(400);
  t.eq(told, 2, 'not for other files');
});

H.runCases(cases).then(() => t.done('Pages from before marks were dated lose nothing with this plugin'));
