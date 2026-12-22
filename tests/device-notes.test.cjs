'use strict';
/* Guard: marks.json and the devices' own files read as one, and what a save puts in
   each. Pure functions; device-files.test.cjs has the vault and the pages.

     combineMarks(mainText | null, { name: file }) -> text | null
         mainText itself when the device files add nothing; null when there is nothing.
         Throws when mainText is not a marks file.
     recordMarks(mainText | null, { name: file }, me, mine, base)
         -> { own, changed, touched, main }
         own: this device's file, `changed` when it differs; main: marks.json's text.
         Throws when mainText is not a marks file, or a result is too large to save. */
const H = require('./helpers/harness.cjs');
H.stubObsidian();
const M = require('./helpers/marks.cjs');
const { marks, copy, Device } = M;
const T = M.plugin().__testables;
const JOIN = '\n\n— Also written on another device —\n';
const t = H.counter();
const cases = [];
const test = (name, fn) => cases.push([name, fn]);

const V = '43003016', W = '1001001', X = '45008028', OLD = '19023001';
const [A, B, C] = ['aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc'];
const START = JSON.stringify(marks({ hl: { [OLD]: 's1' }, nt: { [OLD]: { t: 'from before', m: 5 } } }));
const pair = (main = START) => [new Device(T, A, main), new Device(T, B, main)];
const note = (k, text) => (p) => p.note(k, text);
const texts = (d) => Object.fromEntries(Object.entries(d.see().nt).map(([k, n]) => [k, n.t || n]));
const swap = (a, b) => { a.receive(b); b.receive(a); };

test('sync-replaces-main-file-note-returns', () => {
  const [a, b] = pair();
  a.edit(100, note(V, 'phone'));
  b.edit(110, note(W, 'computer'));
  a.main = b.main;   // the sync keeps the computer's marks.json, whole
  t.eq(texts(a), { [V]: 'phone', [W]: 'computer', [OLD]: 'from before' }, 'the phone still has its note');
});
test('other-device-sees-note-without-first-reopening', () => {
  const [a, b] = pair();
  a.edit(100, note(V, 'phone'));
  b.edit(110, note(W, 'computer'));
  b.receive(a);
  t.eq(texts(b), { [V]: 'phone', [W]: 'computer', [OLD]: 'from before' }, 'the computer shows both');
});
test('existing-marks-unchanged-with-no-device-files', () => {
  const file = JSON.stringify({ mine: 'keep', ...marks({ hl: { [V]: 's1', 'John 3:16': 's1' }, nt: { [V]: 'bare', [W]: { t: 'a', m: 1, tag: 'x' } } }) }, null, 2) + '\n';
  t.ok(T.combineMarks(file, {}) === file, 'the file itself, spacing and all');
  t.eq(T.combineMarks(null, {}), null, 'and nothing stays nothing');
  t.throws(() => T.combineMarks('{"v":1', {}), /marks\.json/);
});
test('same-verse-unseen-keeps-both', () => {
  const [a, b] = pair();
  a.edit(100, note(V, 'phone'));
  b.edit(110, note(V, 'computer'));
  swap(a, b);
  t.eq(a.see().nt[V].t, 'computer' + JOIN + 'phone', 'newest first');
  t.eq(a.see().nt[V].m, 111, 'one later than the newest');
  t.eq(texts(b), texts(a), 'the same on both');
});
test('joined-note-tidied-stays-tidy', () => {
  const [a, b] = pair();
  a.edit(100, note(V, 'phone'));
  b.edit(110, note(V, 'computer'));
  swap(a, b);
  a.edit(200, note(V, 'tidy'));
  t.eq(a.see().nt[V].t, 'tidy', 'where it was tidied');
  t.eq(a.files[A].saw[V], { [B]: 110 }, 'its file names the note it took into account');
  b.receive(a);
  t.eq(b.see().nt[V].t, 'tidy', 'and on the other device');
});
test('deleted-joined-note-stays-deleted', () => {
  const [a, b] = pair();
  a.edit(100, note(V, 'phone'));
  b.edit(110, note(V, 'computer'));
  swap(a, b);
  a.edit(200, note(V, ''));
  t.eq(a.see().nt[V], undefined, 'where it was deleted');
  b.receive(a);
  t.eq(b.see().nt[V], undefined, 'and on the other device');
  b.edit(210, note(V, 'again'));
  a.receive(b);
  t.eq(a.see().nt[V].t, 'again', 'a note written there afterwards is a new one');
});
test('deletion-holds-when-old-main-file-returns', () => {
  const [a, b] = pair();
  a.edit(100, (p) => { p.note(V, 'phone'); p.highlight(V, 's2'); });
  const before = a.main;
  b.receive(a);
  b.main = before;
  a.edit(200, (p) => { p.note(V, ''); p.note(OLD, ''); p.highlight(V, null); p.highlight(OLD, null); });
  for (const main of [before, START]) {
    a.main = main;
    t.eq([a.see().nt, a.see().hl], [{}, {}], 'nothing deleted comes back');
  }
  b.receive(a);
  t.eq([b.see().nt, b.see().hl], [{}, {}], 'nor on the other device');
});
test('second-unseen-save-does-not-hide-first-writer', () => {
  const [a, b] = pair();
  a.edit(100, note(V, 'phone'));
  b.edit(110, note(V, 'computer'));
  b.edit(120, note(V, 'computer, more'));
  swap(a, b);
  t.eq(a.see().nt[V].t, 'computer, more' + JOIN + 'phone', 'it never saw the phone’s note, however late it is');
});
test('carried-note-does-not-claim-to-have-seen-others', () => {
  const [a, b] = pair();
  const c = new Device(T, C, START);
  b.edit(90, note(V, 'computer'));
  a.edit(100, note(V, 'phone'));
  c.main = a.main;                       // the phone's marks.json, without its device file …
  const open = M.reader(() => 200).show(c.see());
  c.main = START;                        // … and then an older one, under the open page
  c.receive(b);
  c.edit(200, (p) => p.highlight(W, 's1'), open);
  t.eq([c.files[C].nt[V], c.files[C].saw[V]], [undefined, undefined], 'a note the reader here did not touch is not in its file at all');
  t.eq(c.see().nt[V].t, 'computer', 'and an old marks.json shows what the files say');
  c.receive(a);
  t.eq(c.see().nt[V].t, 'phone' + JOIN + 'computer', 'so both stay, once the phone’s file is there');
});
test('hand-edited-note-text-holds', () => {
  const [a] = pair();
  a.edit(100, note(V, 'as saved'));
  const m = JSON.parse(a.main);
  m.nt[V].t = 'changed by hand';
  a.main = JSON.stringify(m);
  t.eq(a.see().nt[V].t, 'changed by hand', 'with the time left as it was');
  t.ok(a.view() === a.main, 'and nothing is written');
  a.edit(200, note(V, 'then here'));
  t.eq(a.see().nt[V].t, 'then here', 'until it is edited in the app');
});
test('hand-removed-highlight-holds', () => {
  const [a] = pair();
  a.edit(100, (p) => { p.highlight(V, 's1'); p.put('bm', V, 1); });
  const m = JSON.parse(a.main);
  delete m.hl[V]; delete m.bm[V];
  a.main = JSON.stringify(m);
  t.eq([a.see().hl, a.see().bm], [{ [OLD]: 's1' }, {}], 'the time left in place says it was removed');
});
test('equal-times-main-file-wins-removal-still-wins', () => {
  const at = (set) => marks({ hl: set ? { [V]: set } : {}, changed: { hl: { [V]: 100 } } });
  const see = (main, file) => JSON.parse(T.combineMarks(JSON.stringify(main), { [A]: file })).hl[V];
  t.eq(see(at('s1'), at('s2')), 's1', 'a colour changed by hand holds');
  t.eq(see(at('s2'), at('s1')), 's2', 'whichever it is');
  t.eq([see(at('s1'), at(null)), see(at(null), at('s1'))], [undefined, undefined], 'a removal wins, on either side');
});
test('late-device-file-words-kept-from-main-file', () => {
  const [a, b] = pair();
  b.edit(90, note(V, 'computer'));
  a.edit(100, note(V, 'phone'));
  b.main = a.main;                       // marks.json is here, the phone's own file is not
  t.eq(b.see().nt[V].t, 'phone' + JOIN + 'computer', 'the words in marks.json count');
  b.main = b.view();
  b.receive(a);
  t.eq(b.see().nt[V].t, 'phone' + JOIN + 'computer', 'and only once when the file arrives');
});
test('combining-twice-writes-nothing', () => {
  const [a, b] = pair();
  a.edit(100, (p) => { p.note(V, 'phone'); p.highlight(V, 's1'); p.note(X, 'gone'); });
  a.edit(105, note(X, ''));
  b.edit(110, (p) => { p.note(V, 'computer'); p.colour({ id: 'n1', name: 'New', color: '#123456' }); p.highlight(W, 'n1'); });
  swap(a, b);
  for (const d of [a, b]) {
    d.main = d.view();
    t.ok(d.view() === d.main, 'the second time gives marks.json back as it is');
    const r = d.record(d.see(), { nt: {}, seed: null });
    t.eq([r.changed, r.main === d.main], [false, true], 'and so does a page that changed nothing');
  }
});

/* Three devices, edits at random, clocks that are wrong, device files that come late,
   and a sync that replaces marks.json whole with that of the last device to change it.
   Pages stay open across several edits and syncs. */
function trial(seed, sameVerses) {
  let s = seed + 1;
  const rnd = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 65536) % n; };
  let clock = 1000, words = 0;
  const written = new Map(), server = { main: null, files: {} };
  const skew = [0, rnd(3) ? 0 : 500, rnd(3) ? 0 : -300];
  const devices = [A, B, C].map((id, i) => Object.assign(new Device(T, id), { i, page: null, dirty: false }));
  const sync = (d, late) => {
    if (d.dirty) { server.main = d.main; d.dirty = false; } else if (server.main !== null) d.main = server.main;
    if (d.files[d.id]) server.files[d.id] = d.files[d.id];
    for (const id of Object.keys(server.files)) if (id !== d.id && !(late && rnd(4) === 0)) d.files = { ...d.files, [id]: server.files[id] };
  };
  const keep = (d, main) => { if (main !== d.main) { d.main = main; d.dirty = true; } };
  const show = (d) => {
    const v = d.view();
    if (v !== null) { keep(d, v); }
    d.page = M.reader(() => clock + skew[d.i]).show(v === null ? null : JSON.parse(v));
  };
  const save = (d) => {
    const main = d.main, r = d.record(d.page.marks, d.page.base());
    d.main = main;
    keep(d, r.main);
    d.page.from = {};
    d.page.show(JSON.parse(r.main));
  };
  const edit = (d) => {
    clock += 1 + rnd(20);
    if (!d.page || rnd(3) === 0) show(d);
    const p = d.page, k = String(sameVerses ? 1 + rnd(4) : 10 * (d.i + 1) + rnd(4)), a = p.marks.nt[k];
    if (rnd(3) === 0) p.highlight(k, rnd(2) ? 's' + (1 + rnd(2)) : null);
    else if (a && rnd(4) === 0) {
      for (const [w, on] of written) if (on.k === k && a.t.includes(w)) written.delete(w);
      p.note(k, '');
    } else {
      const w = 'w' + ++words + ';';
      written.set(w, { k });
      p.note(k, (a ? a.t + ' ' : '') + w);
    }
    save(d);
  };
  for (let step = 0; step < 16; step++) { const d = devices[rnd(3)]; if (rnd(5) < 3) edit(d); else sync(d, true); if (d.page && rnd(4) === 0) save(d); }
  for (let pass = 0; pass < 5; pass++) for (const d of devices) { sync(d); show(d); }
  for (const d of devices) sync(d);
  const plain = (m) => JSON.stringify(['hl', 'bm', 'nt'].map((kind) => Object.entries(m[kind]).map(([k, v]) => [k, v.t || v]).sort()));
  const ends = devices.map((d) => d.see());
  let lost = 0;
  for (const [w, { k }] of written) if (!ends[0].nt[k] || !ends[0].nt[k].t.includes(w)) lost++;
  return { lost, notes: written.size, agree: new Set(ends.map(plain)).size === 1, quiet: devices.every((d) => d.view() === d.main) };
}
test('random-three-devices-no-loss-and-all-agree', () => {
  for (const same of [false, true]) {
    let lost = 0, notes = 0;
    for (let i = 0; i < 3000; i++) {
      const r = trial(i, same);
      if (!r.agree || !r.quiet) t.ok(false, `run ${i}${same ? ', same verses' : ''}: ${r.agree ? 'still writing' : 'the devices differ'}`);
      lost += r.lost; notes += r.notes;
    }
    if (process.env.BIBLE_SEARCH_COUNTS) console.log(`     ${same ? 'same few verses' : 'different verses'}: ${lost} of ${notes} notes lost`);
    // On the same verse, a removal dated by a clock that runs ahead still beats a note
    // written without sight of it, as mergeMarks has it. Rare, and accepted.
    t.ok(same ? lost <= notes / 1000 : lost === 0, `${lost} of ${notes} notes lost${same ? ' on the same verses' : ''}`);
  }
});

/* Colours: a device file says what its highlights look like, with no time, and that
   counts only when nothing else says so. */
const RED = { id: 'r1', name: 'Promise', color: '#ff0000' };
const WITH_RED = JSON.stringify(marks({ sets: [...M.SETS, RED] }));
const colours = (d) => d.see().sets.map((s) => s.id);
test('deleted-colour-stays-deleted-with-undated-copy-elsewhere', () => {
  const [a, b] = pair(WITH_RED);
  a.edit(100, (p) => p.highlight(V, 'r1'));
  t.eq([a.files[A].sets, a.files[A].changed.sets], [[RED], {}], 'the colour is beside the highlight, with no time');
  const old = a.main;
  b.receive(a);
  b.main = a.main;
  b.edit(200, (p) => p.colour({ id: 'r1' }));
  a.receive(b);
  for (const [what, main] of [['current', b.main], ['old', old], ['missing', null]]) {
    for (const d of [a, b]) {
      d.main = main;
      t.ok(!colours(d).includes('r1') && !d.see().hl[V], `with a ${what} marks.json`);
    }
  }
});
test('unused-undated-colour-is-not-added', () => {
  const [a] = pair(WITH_RED);
  a.edit(100, (p) => p.highlight(V, 'r1'));
  const later = { hl: { [V]: 's1' }, changed: { hl: { [V]: 200 } } };
  a.main = JSON.stringify(marks(later));
  t.eq(colours(a), ['s1', 's2'], 'no highlight wears it any more');
  a.main = JSON.stringify(marks({ ...later, hl: {}, sets: [] }));
  t.eq(colours(a), [], 'nor is it the start of a list where there is none');
});
test('unseen-highlight-brings-its-colour-back', () => {
  const [a, b] = pair(WITH_RED);
  a.edit(100, (p) => p.highlight(V, 'r1'));
  b.edit(200, (p) => p.colour({ id: 'r1' }));
  a.main = b.main;                       // the colour is defined nowhere but in the phone's file
  swap(a, b);
  for (const d of [a, b]) {
    t.eq([d.see().hl[V], d.see().sets.find((s) => s.id === 'r1')], ['r1', RED], 'the highlight and its colour');
    d.main = d.view();
    t.ok(d.view() === d.main, 'settled');
  }
  t.eq(a.see().sets, b.see().sets, 'the same on both');
  // A colour made in the app has a time; that one is a spare too, once a deletion has beaten it.
  const [c, d] = pair();
  c.edit(100, (p) => { p.colour(RED); p.highlight(V, 'r1'); });
  d.main = c.main;
  d.edit(200, (p) => p.colour({ id: 'r1' }));
  c.edit(210, (p) => p.highlight(W, 'r1'));
  c.main = d.main;
  c.receive(d);
  t.eq([c.see().hl, c.see().sets.find((s) => s.id === 'r1')], [{ [W]: 'r1', [OLD]: 's1' }, RED], 'also with a time');
});
test('lost-main-file-highlight-keeps-its-colour', () => {
  const [a] = pair(WITH_RED);
  a.edit(100, (p) => p.highlight(V, 'r1'));
  a.main = null;
  t.eq([a.see().hl, a.see().sets], [{ [V]: 'r1' }, [RED]], 'from the device file alone');
});
test('renamed-colour-beats-undated-copy', () => {
  const [a, b] = pair(WITH_RED);
  a.edit(100, (p) => p.highlight(V, 'r1'));
  b.edit(200, (p) => p.colour({ ...RED, name: 'Hope' }));
  b.receive(a);
  for (const main of [b.main, WITH_RED, null]) {
    b.main = main;
    t.eq(b.see().sets.find((s) => s.id === 'r1').name, 'Hope', 'the name given later');
  }
  const [c] = pair(WITH_RED);
  c.edit(100, (p) => p.highlight(V, 'r1'));
  c.main = JSON.stringify(marks({ sets: [{ ...RED, name: 'By hand' }] }));
  t.eq(c.see().sets, [{ ...RED, name: 'By hand' }], 'and marks.json’s own, though it has no time either');
});
test('colour-copy-does-not-cancel-own-deletion-record', () => {
  const [a, b] = pair(WITH_RED);
  a.edit(100, (p) => p.colour({ id: 'r1' }));
  b.edit(110, (p) => p.highlight(V, 'r1'));
  a.receive(b);                          // the other device used it, so it is back here
  a.edit(120, (p) => p.highlight(W, 'r1'));
  t.eq(a.files[A].changed.sets, { r1: 101 }, 'stored with the time it came back with');
  t.eq(a.files[A].sets, [RED], 'beside the highlight');
  a.edit(130, (p) => p.colour({ id: 'r1' }));
  a.edit(140, (p) => p.highlight(X, 's1'));
  t.eq([a.files[A].sets.map((s) => s.id), a.files[A].changed.sets], [['s1'], { r1: 130 }], 'removed again, that stands');
  for (const main of [a.main, WITH_RED, null]) {
    a.main = main;
    t.ok(!colours(a).includes('r1'), 'whatever marks.json returns');
  }
});

H.runCases(cases).then(() => t.done('Every device’s marks are kept, and all devices show the same'));
