'use strict';
/* Guard: what an open page only carries along never speaks for its reader, a lost or old
   marks.json takes nothing away that is still known, and a deletion counts for exactly
   what its reader had seen. The real plugin, and pages of both kinds. */
const H = require('./helpers/harness.cjs');
const D = require('./helpers/device.cjs');
const said = [];
H.stubObsidian({ ...D.obsidianStubs, Notice: class { constructor(text) { said.push(text); } } });
globalThis.window = { setTimeout: () => 0, clearTimeout() {}, localStorage: D.storage() };
const M = require('./helpers/marks.cjs');
const { marks, openPage, MAIN, FOLDER } = M;
const mod = M.plugin(), v130 = M.older('1.3.0');
const t = H.counter(), cases = [], test = (name, fn) => cases.push([name, fn]);
const V = '43003016', W = '1001001', X = '45008028', [A, B, C] = ['aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc'];
const JOIN = '\n\n— Also written on another device —\n';
const START = marks({ hl: { [W]: 's1' }, nt: { [W]: { t: 'from before', m: 5 } } });
let now = 1000;
const clock = () => (now += 10);
const failure = async (p) => { try { await p; return null; } catch (e) { return String(e.message || e); } };
const device = (name, main, files = {}, version = mod) => D.makeDevice(version, H, main === undefined || typeof main === 'string' ? main : JSON.stringify(main), files, D.storage(name));
const ownPath = (name) => FOLDER + name + '.json';
const own = (d, name = A) => { const x = d.vault._store.get(ownPath(name)); return x ? JSON.parse(x) : null; };
const file = (o = {}) => JSON.stringify({ v: 1, sets: [], hl: {}, bm: {}, nt: {}, changed: {}, saw: {}, ...o });
const remove = (d, path) => d.vault.delete({ path });
const texts = (m) => Object.fromEntries(Object.entries(m.nt).map(([k, n]) => [k, n.t || n]));
const write = async (p, fn) => { fn(p); await p.save(); };
// A page from an older template: its whole copy, with no times, on every save.
async function olderPage(d) {
  const p = {};
  p.win = { normalizeMarks: (raw) => { const { sets, hl, bm, nt } = M.copy(raw || marks()); return { v: 1, sets: sets || [], hl: hl || {}, bm: bm || {}, nt: nt || {} }; }, readLocalMarks: () => null };
  d.open({ contentWindow: p.win, contentDocument: { addEventListener() {} } });
  p.marks = p.win.normalizeMarks(JSON.parse(await p.win.bibleSearchLoadMarks()));
  p.note = (k, text) => { if (text) p.marks.nt[k] = { t: text, m: clock() }; else delete p.marks.nt[k]; };
  p.save = () => p.win.bibleSearchSaveMarks(JSON.stringify(p.marks));
  return p;
}
const PAGES = [['the current page', (d) => openPage(d, clock)], ['an older page', olderPage]];

test('main-file-disappears-while-page-open-keeps-old-notes', async () => {
  for (const [what, open] of PAGES) {
    const d = await device(A, START), p = await open(d);
    await write(p, () => p.note(V, 'one'));
    await remove(d, MAIN);
    await write(p, () => p.note(V, 'one, two'));
    t.eq([texts(d.marks()), d.marks().hl], [{ [V]: 'one, two', [W]: 'from before' }, { [W]: 's1' }], `alone: marks.json is whole again, with ${what}`);
    // A page opened meanwhile shows less, and must not make that all there is.
    await remove(d, MAIN);
    const late = await openPage(d, clock);
    await write(late, () => late.note(X, 'on a late page'));
    t.eq(texts(d.marks()), { [V]: 'one, two', [W]: 'from before', [X]: 'on a late page' }, 'also from a page that never had the old notes');
    // Another device has a file here, so marks.json is not made again. The page still has it all.
    const e = await device(A, START, { [ownPath(B)]: file({ nt: { [X]: { t: 'theirs', m: 7 } }, saw: { [X]: {} } }) }), q = await openPage(e, clock);
    await remove(e, MAIN);
    for (const text of ['one', 'one, two']) {
      await write(q, () => q.note(V, text));
      t.eq([e.text(), texts(q.marks), q.marks.hl], [undefined, { [V]: text, [W]: 'from before', [X]: 'theirs' }, { [W]: 's1' }], 'with another device: shown, not made');
    }
    t.eq(texts(own(e)), { [V]: 'one, two' }, 'and nothing old passes for a change made here');
  }
});
test('start-again-after-deleting-everything', async () => {
  const d = await device(A, START), p = await openPage(d, clock);
  await write(p, () => p.note(V, 'old'));
  await remove(d, MAIN); await remove(d, ownPath(A));
  const q = await openPage(d, clock);
  t.eq(q.marks.nt, {}, 'it opens empty');
  await write(q, () => q.note(X, 'new'));
  t.eq([texts(d.marks()), d.marks().hl, texts(own(d))], [{ [X]: 'new' }, {}, { [X]: 'new' }], 'and what was there does not return');
});

(async () => { const only = process.argv[2]; await H.runCases(cases.filter(([n]) => !only || n.includes(only))); t.done('What a page carries along changes nothing, and nothing known is dropped'); })();
