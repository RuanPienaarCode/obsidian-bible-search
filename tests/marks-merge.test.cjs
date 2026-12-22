'use strict';
/* Guard: merging a page's marks into marks.json. Highlights, bookmarks and notes made
   on another device or in another pane survive, removals stay removed, and every
   device ends up with the same marks. */
const H = require('./helpers/harness.cjs');
H.stubObsidian();
const { mergeMarks } = require('../main.js').__testables;
const t = H.counter();
const cases = [];
const test = (name, fn) => cases.push([name, fn]);

const V = '43003016', W = '1001001', X = '45008028';
const SETS = [{ id: 's1', name: 'Yellow', color: '#e0b34a' }, { id: 's2', name: 'Rose', color: '#cf6f86' }];
const marks = (o = {}) => ({ v: 1, sets: SETS, hl: {}, bm: {}, nt: {}, ...o });
const merge = (file, mine, base) => JSON.parse(mergeMarks(JSON.stringify(file), mine, base));
const hl = (key, set, m) => marks({ hl: set ? { [key]: set } : {}, changed: { hl: { [key]: m } } });
const note = (text, m, key = V) => marks({ nt: { [key]: { t: text, m } } });
const gone = (m, key = V) => marks({ changed: { nt: { [key]: m } } });

test('keeps-both-devices-marks', () => {
  const r = merge(marks({ hl: { [V]: 's1' }, bm: { [V]: 1 }, nt: { [V]: { t: 'phone', m: 5 } } }), hl(W, 's2', 9));
  t.eq(r.hl, { [V]: 's1', [W]: 's2' }, 'both highlights');
  t.eq([r.bm, r.nt], [{ [V]: 1 }, { [V]: { t: 'phone', m: 5 } }], 'and the bookmark and note this page never saw');
});
test('removed-mark-stays-removed-against-stale-copy', () => {
  t.eq(merge(hl(V, null, 20), hl(V, 's1', 10)).hl, {}, 'an older copy does not bring it back');
  t.eq(merge(hl(V, null, 20), marks({ hl: { [V]: 's1' } })).hl, {}, 'nor does an undated one');
});
test('removal-by-other-device-is-taken', () => {
  const r = merge(hl(V, 's1', 10), hl(V, null, 20));
  t.eq([r.hl, r.changed.hl], [{}, { [V]: 20 }], 'removed, and the removal is recorded');
});
test('same-verse-later-colour-wins', () => {
  t.eq(merge(hl(V, 's1', 10), hl(V, 's2', 20)).hl[V], 's2', 'the page is later');
  t.eq(merge(hl(V, 's1', 30), hl(V, 's2', 20)).hl[V], 's1', 'the file is later');
});
test('undated-files-union', () => {
  t.eq(merge(marks({ hl: { [V]: 's1' } }), marks({ hl: { [W]: 's2' } })).hl, { [V]: 's1', [W]: 's2' }, 'nothing known about it is not a removal');
});
test('combined-note-keeps-both-unsaved-texts', () => {
  // Two pages, both with unsaved words on the same verse.
  const began = { nt: { [V]: { t: 'Start', m: 1 } } };
  const first = merge(note('Start', 1), note('Start, then one', 10), began);
  const second = merge(first, note('Start, then two', 12), began);
  t.eq(second.nt[V].t, 'Start, then two\n\n— Also written on another device —\nStart, then one', 'two versions of a note have the line between them');
  const other = merge(note('Quite different', 11), note('Start, then two', 12), began);
  t.ok(/^Start, then two\n\n— Also written on another device —\nQuite different$/.test(other.nt[V].t), 'however they began');
  t.ok(second.nt[V].m > 12, 'dated after both');
  for (const page of [first, second]) t.eq(merge(second, page), second, 'and it stops changing');
});
test('new-note-on-both-sides-keeps-both', () => {
  t.eq(merge(note('theirs', 5), note('mine', 9), { nt: { [V]: null } }).nt[V].t, 'mine\n\n— Also written on another device —\ntheirs', 'both texts');
});
test('newer-saved-note-wins-whole', () => {
  t.eq(merge(note('older', 5), note('newer', 9)).nt[V], { t: 'newer', m: 9 }, 'the page is newer');
  t.eq(merge(note('newer', 9), note('older', 5)).nt[V], { t: 'newer', m: 9 }, 'the file is newer');
  t.eq(merge(note('Start', 1), note('Start and more', 9), { nt: { [V]: { t: 'Start', m: 1 } } }).nt[V].t, 'Start and more', 'an ordinary edit is not combined');
});
test('unseen-edit-survives-earlier-and-later-deletion', () => {
  // Both hold a note from 90. One edits it at 103; the other, not having seen that,
  // deletes it — before or after makes no difference, as the record says "90".
  t.eq(merge(gone(90), note('new words', 103)).nt[V].t, 'new words', 'the edit arrives after the deletion');
  t.eq(merge(note('new words', 103), gone(90)).nt[V].t, 'new words', 'the deletion arrives after the edit');
  t.eq(merge(note('old words', 90), gone(90)).nt, {}, 'the note that was deleted is deleted');
});
test('deleted-undated-note-stays-deleted', () => {
  const file = merge(note('by hand', 0), gone(0));
  t.eq([file.nt, file.changed.nt], [{}, { [V]: 0 }], 'deleted, and a record of 0 is kept');
  t.eq(merge(file, note('by hand', 0)).nt, {}, 'a copy that still has it does not bring it back');
  t.eq(merge(file, marks({ nt: { [V]: 'by hand' } })).nt, {}, 'nor when it is a bare string');
});
test('equal-times-same-result-in-either-order', () => {
  const both = (a, b) => [merge(a, b), merge(b, a)];
  let [r, q] = both(hl(V, 's1', 10), hl(V, 's2', 10));
  t.eq([r.hl[V], q.hl[V]], ['s2', 's2'], 'two colours');
  [r, q] = both(hl(V, 's1', 10), hl(V, null, 10));
  t.eq([r.hl, q.hl], [{}, {}], 'a removal beats a colour');
  [r, q] = both(note('abc', 10), note('abcd', 10));
  t.eq([r.nt[V].t, q.nt[V].t], ['abcd', 'abcd'], 'two notes');
});
test('set-put-back-stays-back', () => {
  const removed = { ...marks({ changed: { sets: { s2: 50 } } }), sets: [SETS[0]] };
  const using = { ...hl(V, 's2', 60) };
  const file = merge(removed, using);
  t.ok(file.sets.some((s) => s.id === 's2' && s.name === 'Rose'), 'a colour still in use comes back');
  t.eq(file.changed.sets.s2, 51, 'dated after its removal');
  t.eq(merge(file, removed), file, 'and the device that removed it does not remove it again');
  t.ok(merge(removed, file).sets.some((s) => s.id === 's2'), 'in either direction');
});
test('future-time-then-edit-wins', () => {
  const far = 4e12;
  const file = hl(V, 's1', far);
  t.eq(merge(file, hl(V, 's2', far + 1)).hl[V], 's2', 'one more than a time from a clock far ahead');
});
test('bad-times-count-as-zero', () => {
  for (const bad of ['99', -1, 1.5, 1e300, null, 8.64e15 + 2, {}]) {
    t.eq(merge(hl(V, 's1', bad), hl(V, 's2', 1)).hl[V], 's2', 'highlight dated ' + JSON.stringify(bad));
    t.eq(merge(note('old', bad), note('new', 1)).nt[V].t, 'new', 'note dated ' + JSON.stringify(bad));
  }
});
test('starting-points-never-beat-the-file', () => {
  const seed = marks({ hl: { [V]: 's2', [W]: 's1' }, nt: { [X]: { t: 'old local', m: 7 } } });
  const mine = { ...seed, hl: { ...seed.hl, [X]: 's1' }, changed: { hl: { [X]: 9 } } };
  const r = merge(marks({ hl: { [V]: 's1' } }), mine, { nt: {}, seed });
  t.eq([r.hl, r.nt], [{ [V]: 's1', [X]: 's1' }, {}], 'only what the reader changed counts');
  t.eq(JSON.parse(mergeMarks(null, mine, { nt: {}, seed })).hl, mine.hl, 'with no file, all of it is the start of one');
});
test('unknown-keys-and-bad-entries-survive', () => {
  const file = { mine: 'keep', ...marks({ hl: { [V]: 's1', 'John 3:16': 's1', [X]: 7 }, nt: { [V]: { t: 'a', m: 1, tag: 'x' } } }) };
  file.sets = [{ id: 's1', name: 'Mine', color: 'yellow', extra: 1 }, 'junk'];
  const r = merge(file, { ...hl(W, 's1', 9), nt: { [V]: { t: 'b', m: 9 } } }, { nt: {}, seed: marks() });
  t.eq(r.mine, 'keep', 'a key this version does not know');
  t.eq(r.hl, { [V]: 's1', 'John 3:16': 's1', [X]: 7, [W]: 's1' }, 'entries it cannot read');
  t.eq(r.sets.slice(0, 2), file.sets, 'a colour it cannot show');
});
test('note-put-back-by-hand-is-kept', () => {
  const file = { ...note('by hand', 5), changed: { nt: { [V]: 90 } } };
  t.eq(merge(file, gone(90)).nt[V].t, 'by hand', 'a note beside its own deletion record is meant');
});
test('no-difference-returns-same-text', () => {
  const text = JSON.stringify(marks({ hl: { [V]: 's1' }, nt: { [V]: 'bare' } }), null, 2) + '\n';
  t.ok(mergeMarks(text, marks({ hl: { [V]: 's1' }, nt: { [V]: { t: 'bare', m: 0 } } }), {}) === text, 'spacing and all, so nothing is written');
});
test('over-limit-throws', () => {
  t.throws(() => merge(note('a'.repeat(2.1e6), 1), note('b'.repeat(2.1e6), 1, W)), /too large/);
});
test('empty-array-broken-file-throws', () => {
  for (const bad of ['', ' \n', '[]', '{"v":1,"hl":{', 'null', '"x"']) t.throws(() => mergeMarks(bad, hl(V, 's1', 1), {}), /^Error: marks\.json/);
});
test('random-order-converges', () => {
  // Three copies; random edits, each dated as the page dates them; merges in any order.
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const max = Math.max, KEYS = [V, W, X];
  // The order colours are listed in is each file's own.
  const plain = (m) => JSON.stringify([m.sets.slice().sort((a, b) => (a.id < b.id ? -1 : 1)), ...['hl', 'bm', 'nt'].map((k) => Object.entries(m[k]).sort()),
    ...['hl', 'bm', 'nt', 'sets'].map((k) => Object.entries((m.changed || {})[k] || {}).sort())]);
  for (let round = 0; round < 400; round++) {
    const copies = [0, 1, 2].map(() => JSON.stringify(marks()));
    const clock = [rnd(20), rnd(20), rnd(20)];
    for (let step = 0; step < 25; step++) {
      const i = rnd(3);
      if (rnd(3) === 0) { copies[i] = mergeMarks(copies[i], JSON.parse(copies[rnd(3)]), {}); continue; }
      const m = JSON.parse(copies[i]), k = KEYS[rnd(3)], ch = { hl: {}, bm: {}, nt: {}, sets: {}, ...m.changed };
      const date = (kind, id) => { ch[kind][id] = max(clock[i] += rnd(3), (ch[kind][id] || 0) + 1); };
      const what = rnd(5), id = ['s1', 's2', 's3'][rnd(3)];
      if (what === 0 && m.sets.some((s) => s.id === id)) { m.hl[k] = id; date('hl', k); }
      if (what === 1) { if (m.hl[k]) { delete m.hl[k]; date('hl', k); } if (rnd(2)) { m.bm[k] = 1; date('bm', k); } else if (m.bm[k]) { delete m.bm[k]; date('bm', k); } }
      if (what === 2) m.nt[k] = { t: 'n' + rnd(50), m: max(clock[i] += rnd(3), (m.nt[k] ? m.nt[k].m : ch.nt[k] === undefined ? -1 : ch.nt[k]) + 1) };
      if (what === 2) delete ch.nt[k];
      if (what === 3 && m.nt[k]) { ch.nt[k] = m.nt[k].m; delete m.nt[k]; }
      if (what === 4) {
        const at = m.sets.findIndex((s) => s.id === id);
        if (at >= 0 && rnd(2)) {
          m.sets.splice(at, 1); date('sets', id);
          for (const x of KEYS) if (m.hl[x] === id) { delete m.hl[x]; date('hl', x); }
        } else { const s = { id, name: 'N' + rnd(9), color: '#00000' + rnd(9) }; if (at >= 0) m.sets[at] = s; else m.sets.push(s); date('sets', id); }
      }
      copies[i] = JSON.stringify({ ...m, changed: ch });
    }
    const order = () => { for (let n = 0; n < 3; n++) { const a = rnd(3); copies[a] = mergeMarks(copies[a], JSON.parse(copies[(a + 1 + rnd(2)) % 3]), {}); } };
    order();
    for (let pass = 0; pass < 3; pass++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) copies[a] = mergeMarks(copies[a], JSON.parse(copies[b]), {});
    const ends = copies.map((c) => plain(JSON.parse(c)));
    if (new Set(ends).size !== 1) t.eq(ends[1] === ends[0] ? ends[2] : ends[1], ends[0], 'round ' + round + ': all three end the same');
    for (const a of copies) for (const b of copies) if (mergeMarks(a, JSON.parse(b), {}) !== a) t.ok(false, 'round ' + round + ': a further merge writes nothing');
  }
  t.ok(true, '400 rounds');
});

H.runCases(cases).then(() => t.done('Marks merge without losing any'));
