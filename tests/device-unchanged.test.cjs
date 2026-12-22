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
test('stale-main-file-does-not-drop-a-note-still-on-screen', async () => {
  const old = marks(), full = marks({ nt: { [V]: { t: 'made on 1.3.0', m: 500 } } });
  for (const [what, open] of PAGES) {
    const d = await device(A, full), p = await open(d);
    d.sync(old);
    await write(p, () => p.note(X, 'another'));
    t.eq(texts(d.marks()), { [V]: 'made on 1.3.0', [X]: 'another' }, `${what} puts it back`);
    t.eq(texts(own(d)), { [X]: 'another' }, 'and does not call it its own');
  }
  const d = await device(A, full), p = await openPage(d, clock);
  p.note(V, 'a slip'); p.note(V, 'made on 1.3.0');
  d.sync(old);
  await p.save();
  t.eq([texts(d.marks()), own(d)], [{ [V]: 'made on 1.3.0' }, null], 'also one that was changed and put back');
});
test('note-put-back-does-not-hide-a-newer-one', async () => {
  // Two devices' notes, joined, reach this one in marks.json only, and an old marks.json
  // follows. Put back as if an older version had written it, the joined note would stand
  // on its time, over a note from a device whose clock is behind.
  const one = await device(B, marks(), { [ownPath(C)]: file({ nt: { [V]: { t: 'third', m: 90 } }, saw: { [V]: {} } }) });
  now = 2000;
  const p = await openPage(one, clock);
  p.note(V, 'second' + JOIN + 'third'); await p.save();
  for (const [what, open] of PAGES) {
    const d = await device(A, one.text()), q = await open(d);
    d.sync(marks());
    await write(q, () => q.note(X, 'another'));
    t.eq(texts(d.marks())[V], 'second' + JOIN + 'third', `${what} puts it back`);
    d.vault._external(ownPath(B), one.vault._store.get(ownPath(B)));
    d.vault._external(ownPath(C), file({ nt: { [V]: { t: 'third, changed behind time', m: 95 } }, saw: { [V]: {} } }));
    t.eq((await openPage(d, clock)).text(V), 'second' + JOIN + 'third, changed behind time', 'as the copy it was: the device files decide once they are here');
  }
});
test('deletion-arrives-before-its-device-file-hides-nothing-unseen', async () => {
  const theirs = file({ nt: { [V]: { t: 'theirs', m: 300 } }, saw: { [V]: {} } });
  const b = await device(B, marks(), { [ownPath(B)]: theirs }), q = await openPage(b, clock);
  await write(q, () => q.note(V, ''));
  t.eq([b.marks().nt, b.marks().changed.nt, b.marks().gone], [{}, { [V]: 300 }, { [V]: { m: 300, saw: { [B]: 300 } } }], 'marks.json says what the deletion covers');
  const d = await device(A, b.text(), { [ownPath(A)]: file({ nt: { [V]: { t: 'mine', m: 200 } }, saw: { [V]: {} } }) }), p = await openPage(d, clock);
  t.eq([p.text(V), texts(d.marks())], ['mine', { [V]: 'mine' }], 'the note it never saw is shown');
  now = 5000;
  await write(p, () => p.note(V, 'mine, longer'));
  d.vault._external(ownPath(B), b.vault._store.get(ownPath(B)));
  t.eq((await openPage(d, clock)).text(V), 'mine, longer', 'and so it stays when the file arrives');
  // The deleted note's own file, still as it was before: the deletion covers that one.
  const e = await device(A, b.text(), { [ownPath(B)]: theirs });
  t.eq((await openPage(e, clock)).text(V), null, 'and what it did cover stays away');
  const r = await openPage(e, clock);
  await write(r, () => r.note(V, 'new here'));
  e.sync(marks());
  t.eq((await openPage(e, clock)).text(V), 'new here', 'also after a new note, and with an old marks.json');
});
const deletedOn130 = async (main) => {
  const old = await device(undefined, main, {}, v130), q = await openPage(old, clock);
  await write(q, () => q.note(V, ''));
  return old.text();
};
test('deletion-by-1.3.0-still-counts', async () => {
  const d = await device(A, marks()), p = await openPage(d, clock);
  await write(p, () => p.note(V, 'one'));
  d.sync(await deletedOn130(d.text()));
  t.eq([(await openPage(d, clock)).text(V), d.marks().nt], [null, {}], 'deleted here too');
  t.eq(d.marks().gone, undefined, 'and nothing is claimed about what its reader saw');
});
test('old-gone-entry-is-ignored', async () => {
  const d = await device(A, marks()), p = await openPage(d, clock);
  await write(p, () => p.note(V, 'one')); await write(p, () => p.note(V, ''));
  t.ok(d.marks().gone[V], 'a deletion made here');
  // 1.3.0 writes on the verse and deletes that again. It leaves `gone` as it found it.
  const c = await device(undefined, d.text(), {}, v130), q = await openPage(c, clock);
  await write(q, () => q.note(V, 'two')); await write(q, () => q.note(V, ''));
  const left = c.marks();
  t.ok(left.gone[V].m !== left.changed.nt[V], 'the entry is from an earlier deletion');
  const e = await device(B, left, { [ownPath(B)]: file({ nt: { [V]: { t: 'older', m: left.changed.nt[V] - 1 } }, saw: { [V]: {} } }) });
  t.eq((await openPage(e, clock)).text(V), null, 'so the later time decides, as for any older version');
});
test('unchanged-highlight-is-not-written-to-own-file', async () => {
  const full = marks({ hl: { [V]: 's2', [W]: 's1' }, bm: { [V]: 1 }, sets: [...M.SETS, { id: 'r1', name: 'Promise', color: '#ff0000' }], changed: { hl: { [V]: 50 }, bm: { [V]: 50 }, sets: { r1: 40 } } });
  for (const [what, open] of PAGES) {
    const d = await device(A, full), p = await open(d);
    d.sync(marks({ hl: { [W]: 's1' } }));            // an old marks.json: no word of any of it
    await write(p, () => p.note(X, 'another'));
    const m = own(d);
    t.eq([m.hl, m.bm, m.sets, m.changed.hl], [{}, {}, [], {}], `nothing unchanged on ${what}`);
  }
});
test('recoloured-on-1.2.0-stands-with-older-page-open', async () => {
  for (const [what, open] of PAGES) {
    const d = await device(A, marks({ hl: { [V]: 's2' } })), p = await open(d);
    d.sync(marks({ hl: { [V]: 's1' } }));            // 1.2.0 writes no times
    for (const text of ['one', 'two']) {
      await write(p, () => p.note(X, text));
      t.eq([d.marks().hl, own(d).hl], [{ [V]: 's1' }, {}], `with ${what} open`);
    }
  }
});
test('unchanged-mark-fills-a-gap-only-in-main-file', async () => {
  const full = marks({ hl: { [V]: 's2', [W]: 's1' }, bm: { [V]: 1, [W]: 1 }, changed: { hl: { [V]: 50, [W]: 50 }, bm: { [V]: 50, [W]: 50 } } });
  for (const [what, open] of PAGES) {
    const d = await device(A, full), p = await open(d);
    d.sync(marks({ changed: { hl: { [V]: 50 }, bm: { [V]: 50 } } }));
    await write(p, () => p.note(X, 'another'));
    t.eq([d.marks().hl, d.marks().bm], [{ [W]: 's1' }, { [W]: 1 }], `${what}: back where nothing says removed, and only there`);
    t.eq([own(d).hl, own(d).bm], [{}, {}], 'never in the device’s own file');
  }
});
test('a-change-made-during-a-save-does-not-make-the-rest-changes', async () => {
  // The page does not take in the answer to a save when its reader did more meanwhile.
  const d = await device(A, marks({ hl: { [V]: 's2' } })), p = await openPage(d, clock);
  d.sync(marks({ hl: { [V]: 's1' } }));
  const send = async (from) => p.win.bibleSearchSaveMarks(JSON.stringify(p.marks), JSON.stringify({ nt: from, seed: null }));
  p.note(X, 'one'); await send({ [X]: null });
  p.note(X, 'two'); await send({ [X]: { t: 'one', m: 1 } });
  t.eq([d.marks().hl, own(d).hl, d.marks().nt[X].t], [{ [V]: 's1' }, {}, 'two'], 'the colour set elsewhere stands');
});
test('removed-colour-returns-with-a-new-highlight', async () => {
  const red = { id: 'r1', name: 'Promise', color: '#ff0000' };
  for (const [what, open] of PAGES) {
    const d = await device(A, marks({ sets: [...M.SETS, red] })), p = await open(d);
    d.sync(marks({ changed: { sets: { r1: 60 } } }));  // removed elsewhere, still on this page
    if (p.highlight) p.highlight(V, 'r1'); else p.marks.hl[V] = 'r1';
    await p.save();
    t.eq([d.marks().hl, d.marks().sets.find((s) => s.id === 'r1')], [{ [V]: 'r1' }, red], `the reader of ${what} has just used it`);
  }
});

(async () => { const only = process.argv[2]; await H.runCases(cases.filter(([n]) => !only || n.includes(only))); t.done('What a page carries along changes nothing, and nothing known is dropped'); })();
