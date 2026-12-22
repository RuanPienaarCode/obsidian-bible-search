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
/* marks.json has not reached this device yet, as on a new phone: what is written now is
   written without sight of the notes in it. */
const PAGE_FILE = file({ nt: { [X]: { t: 'theirs', m: 7 } }, saw: { [X]: {} } });
const BOTH = 'new' + JOIN + 'from before';
const give = (from, to, name) => { to.vault._external(ownPath(name), from.vault._store.get(ownPath(name))); };
const read = async (d) => (await openPage(d, clock)).text(W);
// Read once and then again: the second time nothing is left to write.
const settled = async (d, want, what) => {
  t.eq(await read(d), want, what);
  const n = d.writes();
  t.eq([await read(d), d.writes()], [want, n], what + ', settled');
};
const stays = async (d, want, what) => { await settled(d, want, what); d.sync(START); await settled(d, want, what + ', also when an old marks.json returns'); };
const writtenBlind = async (text, files = { [ownPath(B)]: PAGE_FILE }) => {
  const d = await device(A, undefined, files), p = await openPage(d, clock);
  await write(p, () => p.note(W, text));
  return d;
};
test('note-written-before-main-file-arrives-keeps-the-old-one', async () => {
  for (const [what, files] of [['another device’s file is here', undefined], ['nothing else is here', {}]]) {
    const d = await writtenBlind('new', files);
    t.eq(await read(d), 'new', 'shown straight away');
    d.sync(START);
    await stays(d, BOTH, `both, where ${what}`);
    t.eq(own(d).saw[W].main, 0, 'its file says that nothing older was known');
    const e = await device(B, START, { [ownPath(A)]: d.vault._store.get(ownPath(A)) });
    await stays(e, BOTH, 'the same on another device');
    // marks.json with both in it comes before the device's file does.
    const f = await device(C, d.text());
    await settled(f, BOTH, 'and on one that has only marks.json');
  }
  const same = await writtenBlind('from before');
  same.sync(START);
  await stays(same, 'from before', 'the same words are shown once');
  // Written with marks.json known: the later note stands, as it always did.
  const known = await device(A, START), q = await openPage(known, clock);
  await write(q, () => q.note(W, 'changed'));
  t.eq(own(known).saw[W].main, undefined, 'no mark on a note written with marks.json there');
  await stays(known, 'changed', 'a note whose reader had the old one in front of them replaces it');
});
test('note-already-replaced-elsewhere-stays-away', async () => {
  const e = await device(B, START), p = await openPage(e, clock);
  await write(p, () => p.note(W, 'replaced'));
  const d = await device(A, undefined, { [ownPath(B)]: e.vault._store.get(ownPath(B)) }), q = await openPage(d, clock);
  await write(q, () => q.note(W, 'replaced, and more'));
  d.sync(START);
  await stays(d, 'replaced, and more', 'the device it builds on had seen the old note');
  await write(q, () => q.note(W, ''));
  await stays(d, null, 'and so it is with a deletion');
  // Replaced on this very device, which then starts again without marks.json.
  for (const text of ['mine, and more', '']) {
    const own = await device(A, START), r = await openPage(own, clock);
    await write(r, () => r.note(W, 'mine'));
    const again = await device(A, undefined, { [ownPath(A)]: own.vault._store.get(ownPath(A)) }), s = await openPage(again, clock);
    await write(s, () => s.note(W, text));
    again.sync(START);
    await stays(again, text || null, text ? 'its own earlier note had replaced the old one' : 'also when that one is deleted');
  }
});
test('two-devices-write-before-main-file-arrives', async () => {
  const d = await writtenBlind('one', {}), e = await device(B, undefined), p = await openPage(e, clock);
  await write(p, () => p.note(W, 'two'));
  const all = ['two', 'one', 'from before'].join(JOIN);
  d.sync(START); e.sync(START);
  await settled(d, 'one' + JOIN + 'from before', 'the first device'); await settled(e, 'two' + JOIN + 'from before', 'the second');
  give(d, e, A); give(e, d, B);
  // Whichever marks.json is the one that stays.
  for (const main of [d.text(), e.text(), JSON.stringify(START)]) {
    for (const x of [d, e]) { x.sync(main); t.eq((await read(x)).split(JOIN).sort(), all.split(JOIN).sort(), 'all three'); }
    t.eq(d.text(), e.text(), 'the same on both');
  }
  await stays(d, await read(d), 'and so it stays');
});
test('tidied-on-one-device-ends-it-for-all', async () => {
  for (const [what, text] of [['tidied', 'one text'], ['deleted', ''], ['the old part taken out', 'new'], ['the new part taken out', 'from before'], ['the old part changed', BOTH + ', changed']]) {
    for (const [where, name] of [['here', A], ['on another device', B]]) {
      const d = await writtenBlind('new');
      d.sync(START); await read(d);
      const e = name === A ? d : await device(B, d.text(), { [ownPath(A)]: d.vault._store.get(ownPath(A)) }), p = await openPage(e, clock);
      t.eq(p.text(W), BOTH, 'both in front of the reader');
      await write(p, () => p.note(W, text));
      if (e !== d) { give(e, d, B); await stays(d, text || null, `${what} ${where}, seen here`); }
      await stays(e, text || null, `${what} ${where}`);
    }
  }
});
test('deletion-before-main-file-arrives-shows-the-unseen-note', async () => {
  const d = await writtenBlind('a draft'), p = await openPage(d, clock);
  await write(p, () => p.note(W, ''));
  t.eq(await read(d), null, 'the draft is gone');
  d.sync(START);
  await stays(d, 'from before', 'the note nobody had seen is shown');
  const q = await openPage(d, clock);
  await write(q, () => q.note(W, ''));
  await stays(d, null, 'and deleting that one is final');
});
test('second-save-while-main-file-is-missing-still-counts-as-unread', async () => {
  const d = await writtenBlind('first'), p = await openPage(d, clock);
  await write(p, () => p.note(W, 'second'));
  d.sync(START);
  await stays(d, 'second' + JOIN + 'from before', 'without the words the reader had changed');
  // The other way round: a later save with marks.json there takes the mark away.
  t.eq(own(d).saw[W].main, 0, 'marked');
  const q = await openPage(d, clock);
  await write(q, () => q.note(W, 'third'));
  t.eq(own(d).saw[W].main, undefined, 'and no longer');
});
test('restart-alone-does-not-create-a-small-main-file', async () => {
  const d = await device(A, START), p = await openPage(d, clock);
  await write(p, () => p.note(V, 'mine'));
  // The app starts again, and marks.json is not here.
  const e = await device(A, undefined, { [ownPath(A)]: d.vault._store.get(ownPath(A)) }), q = await openPage(e, clock);
  for (const text of ['mine, one', 'mine, two']) {
    await write(q, () => q.note(V, text));
    t.eq([e.text(), texts(q.marks)], [undefined, { [V]: text }], 'saved and shown, and no marks.json made');
  }
  e.sync(START);
  t.eq(texts((await openPage(e, clock)).marks), { [V]: 'mine, two', [W]: 'from before' }, 'the full one is whole when it comes');
  // Lost for good: an empty one brings it back.
  await remove(e, MAIN); const f = await device(A, '{}', { [ownPath(A)]: e.vault._store.get(ownPath(A)) });
  await openPage(f, clock);
  t.eq(texts(f.marks()), { [V]: 'mine, two' }, 'an empty marks.json is filled again');
  // A vault with no marks at all gets its marks.json, also when the first try fails.
  const g = await device(A, undefined), r = await openPage(g, clock), { create } = g.vault;
  g.vault.create = async (path, text) => { if (path === MAIN) throw new Error('disk full'); return create(path, text); };
  await write(r, () => r.note(V, 'the first ever'));
  t.eq(g.text(), undefined, 'the first try failed');
  g.vault.create = create;
  await write(r, () => r.note(X, 'the second'));
  t.eq(texts(g.marks()), { [V]: 'the first ever', [X]: 'the second' }, 'a first use makes marks.json');
});
test('deleted-note-stays-away-while-its-device-file-is-late', async () => {
  // C deletes its note without having seen A's. Its marks.json is at A before its file is.
  const c = await device(C, marks()), p = await openPage(c, clock);
  await write(p, () => p.note(V, 'from C'));
  const a = await device(A, marks()), q = await openPage(a, clock);
  await write(q, () => q.note(V, 'from A'));
  give(c, a, C);
  await write(p, () => p.note(V, ''));
  a.sync(c.text());
  for (const when of ['at once', 'and when it is combined again', 'and again']) t.eq((await openPage(a, clock)).text(V), 'from A', when);
  give(c, a, C);
  t.eq((await openPage(a, clock)).text(V), 'from A', 'and with its file there');
});
test('parts-keep-their-order-while-one-is-edited', async () => {
  // The page keeps the cursor where it was, so the parts must not change places under it.
  const files = { [ownPath(B)]: file({ nt: { [V]: { t: 'theirs', m: 900 } }, saw: { [V]: {} } }) };
  const d = await device(A, marks(), { [ownPath(A)]: file({ nt: { [V]: { t: 'mine', m: 800 } }, saw: { [V]: {} } }), ...files }), p = await openPage(d, clock);
  t.eq(p.text(V), 'theirs' + JOIN + 'mine', 'the newest first');
  for (const text of ['theirs' + JOIN + 'mine, typing', 'theirs' + JOIN + 'mine, typing on']) {
    await write(p, () => p.note(V, text));
    t.eq(p.text(V), text, 'as the reader has it');
    t.eq((await openPage(d, clock)).text(V), text, 'and on a page opened after it');
  }
  t.eq(own(d).nt[V].t, 'mine, typing on', 'each device still has its own part only');
});
// A save that fails while a second one, which left before that was known, does not.
async function overlap(d, p, between = () => {}) {
  const { process } = d.vault;
  let failed = false;
  d.vault.process = async (f, fn) => { if (!failed) { failed = true; throw new Error('disk full'); } return process(f, fn); };
  const first = failure(p.save());
  between();
  const second = failure(p.save());
  t.eq([await first, await second], ['disk full', null], 'the first fails, the second does not');
  d.vault.process = process;
}
test('words-stay-when-two-saves-overlap-and-the-first-fails', async () => {
  const start = async () => { const d = await device(A, marks()), p = await openPage(d, clock); await write(p, () => p.note(V, 'old words')); return [d, p]; };
  const both = (d, p, text, what) => t.eq([p.text(V), texts(d.marks())[V] || null], [text || null, text || null], what);
  for (const text of ['new words', '']) {
    // And what the reader does next is done to these words, not to the old ones.
    for (const next of ['newer', '', 'old words']) {
      const [d, p] = await start();
      p.note(V, text); await overlap(d, p);
      both(d, p, text, 'the second save has them');
      await write(p, () => p.note(V, next));
      both(d, p, next, `then ${JSON.stringify(next)}`);
      await write(p, () => p.note(V, 'the last'));
      both(d, p, 'the last', 'and after that');
    }
  }
  // The second save has a change to the same note of its own.
  for (const text of ['newer', '', 'old words']) {
    const [d, p] = await start();
    p.note(V, 'new words'); await overlap(d, p, () => p.note(V, text));
    both(d, p, text, 'the last words count: ' + JSON.stringify(text));
  }
  // The other device's part is deleted: what is left is what this page last sent.
  const [d, p] = await start();
  d.vault._external(ownPath(B), file({ nt: { [V]: { t: 'theirs', m: 900 } }, saw: { [V]: {} } }));
  await write(p, () => p.note(X, 'another'));
  t.eq(p.text(V), 'old words' + JOIN + 'theirs', 'both');
  p.note(V, 'old words'); await overlap(d, p);
  both(d, p, 'old words', 'only its own part');
});
test('note-with-the-same-part-twice-hides-no-other', async () => {
  const from = (t, m) => file({ nt: { [V]: { t, m } }, saw: { [V]: {} } });
  const d = await device(A, marks({ nt: { [V]: { t: 'x' + JOIN + 'x', m: 5 } } }), { [ownPath(A)]: from('x', 800), [ownPath(B)]: from('theirs', 900) });
  for (const when of ['at once', 'and again']) t.eq((await openPage(d, clock)).text(V), 'theirs' + JOIN + 'x', when);
});
test('notice-once-per-failure-and-again-after-recovery', async () => {
  const d = await device(A, START), p = await openPage(d, clock), { process } = d.vault;
  const fail = () => { d.vault.process = async (f, fn) => { if (f.path === MAIN) throw new Error('disk full'); return process(f, fn); }; };
  said.length = 0;
  for (const by of ['a save', 'an opening']) {
    fail();
    for (const text of [by + ' 1', by + ' 2']) { p.note(V, text); t.eq(await failure(p.save()), null, 'the save is done'); }
    await openPage(d, clock);
    t.eq(said.length, 1, `one notice for two saves and an opening, before ${by}`);
    t.ok(/saved on this device/.test(said[0]) && /marks\.json could not be updated/.test(said[0]) && /other devices may not show these marks yet/i.test(said[0]) && /disk full/.test(said[0]), 'it says what that means: ' + said[0]);
    said.length = 0;
    d.vault.process = process;
    if (by === 'a save') await p.save(); else await openPage(d, clock);
    t.eq(texts(d.marks())[V], by + ' 2', 'marks.json catches up at ' + by);
  }
  fail();
  p.note(V, 'again'); await p.save();
  t.eq(said.length, 1, 'and after that a new failure is told again');
});

(async () => { const only = process.argv[2]; await H.runCases(cases.filter(([n]) => !only || n.includes(only))); t.done('What a page carries along changes nothing, and nothing known is dropped'); })();
