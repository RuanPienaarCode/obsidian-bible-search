'use strict';
/* Guard: a save is done once this device's own file is written, and marks.json is a copy
   that may be behind for a while. */
const H = require('./helpers/harness.cjs');
const D = require('./helpers/device.cjs');
H.stubObsidian(D.obsidianStubs);
globalThis.window = { setTimeout: () => 0, clearTimeout() {}, localStorage: D.storage() };
const M = require('./helpers/marks.cjs');
const { marks, openPage, MAIN, FOLDER } = M;
const mod = M.plugin(), v130 = M.older('1.3.0'), v120 = M.older('1.2.0');
const t = H.counter(), cases = [], test = (name, fn) => cases.push([name, fn]);
const V = '43003016', W = '1001001', [A, B] = ['aaaaaaaaaa', 'bbbbbbbbbb'];
const JOIN = '\n\n— Also written on another device —\n';
const START = JSON.stringify(marks({ nt: { [V]: { t: 'one', m: 5 } } }));
let now = 1000;
const clock = () => (now += 10);
const failure = async (p) => { try { await p; return null; } catch (e) { return String(e.message || e); } };
const device = (version, main, name, files) => D.makeDevice(version, H, main, files, D.storage(name));
const own = (d, name) => { const x = d.vault._store.get(FOLDER + name + '.json'); return x && JSON.parse(x).nt[V] ? JSON.parse(x).nt[V].t : null; };
const main = (d) => (d.marks().nt[V] ? d.marks().nt[V].t : null);
const reopened = async (d) => (await openPage(d, clock)).text(V);
function breaks(d, which) {
  const { process, create } = d.vault, bad = (path) => which === 'both' || (path === MAIN) === (which === 'main');
  d.vault.process = async (f, fn) => { if (bad(f.path)) throw new Error('disk full'); return process(f, fn); };
  d.vault.create = async (path, text) => { if (bad(path)) throw new Error('disk full'); return create(path, text); };
  return () => Object.assign(d.vault, { process, create });
}
for (const which of ['own', 'both']) test(`${which === 'own' ? 'own-file' : 'neither-file'}-can-be-written`.replace('own-file-can', 'own-file-cannot'), async () => {
  const d = await device(mod, START, A), p = await openPage(d, clock), mend = breaks(d, which);
  p.note(V, 'one, two');
  t.eq(await failure(p.save()), 'disk full', 'the page is told');
  t.eq([own(d, A), main(d), p.text(V)], [null, 'one', 'one, two'], 'nothing is on disk, and the page still has the words');
  t.eq(await failure(p.save()), 'disk full', 'told again at the next save');
  mend();
  await p.save();
  t.eq([own(d, A), main(d)], ['one, two', 'one, two'], 'then written once');
});
test('main-file-cannot-be-written', async () => {
  const said = [], was = H.obsidian && H.obsidian.Notice;
  const d = await device(mod, START, A), p = await openPage(d, clock), mend = breaks(d, 'main');
  d.plugin.marksFiles.behind = ((f) => function (e) { if (!this.told) said.push(e.message); return f.call(this, e); })(d.plugin.marksFiles.behind);
  for (const text of ['one, two', 'one, two, three']) { p.note(V, text); t.eq(await failure(p.save()), null, 'the save is done'); }
  t.eq([own(d, A), main(d), said], ['one, two, three', 'one', ['disk full']], 'in the device’s own file, and the reader is told once');
  t.eq(await reopened(d), 'one, two, three', 'a page opened now shows it');
  mend();
  await openPage(d, clock);
  t.eq(main(d), 'one, two, three', 'the next opening brings marks.json up to date');
});
test('closed-before-main-file-caught-up', async () => {
  const d = await device(mod, START, A), p = await openPage(d, clock);
  d.vault.process = ((f) => async (x, fn) => (x.path === MAIN ? new Promise(() => {}) : f(x, fn)))(d.vault.process);
  p.note(V, 'last words');
  p.save();
  await new Promise((r) => setTimeout(r, 20));
  t.eq([own(d, A), main(d)], ['last words', 'one'], 'the app closes between the two files');
  const again = await device(mod, d.text(), A, { [FOLDER + A + '.json']: d.vault._store.get(FOLDER + A + '.json') });
  t.eq([await reopened(again), main(again)], ['last words', 'last words'], 'opening again shows the words and catches up');
  const other = await device(mod, d.text(), B, { [FOLDER + A + '.json']: d.vault._store.get(FOLDER + A + '.json') });
  t.eq(await reopened(other), 'last words', 'and so does another device with the file');
  t.eq(await reopened(await device(v130, d.text(), A, { [FOLDER + A + '.json']: '{}' })), 'one', 'going back to 1.3.0 right then shows the note before it');
  t.eq(await reopened(await device(v130, again.text(), A)), 'last words', 'and after one opening, everything');
});
// An older version reads a marks.json that is behind, and its reader edits that note.
async function olderEdits(version, later) {
  const d = await device(mod, START, A), p = await openPage(d, clock), mend = breaks(d, 'main');
  if (!later) now += 5000;
  p.note(V, 'one, here'); await p.save();
  if (!later) now -= 5000;
  const old = await device(version, d.text(), B);
  let q;
  if (version === v130) { q = await openPage(old, clock); const saw = q.text(V); q.note(V, 'one, there'); await q.save(); q = saw; }
  else {
    const page = M.reader(clock), win = { loadMarks: async () => page.show(JSON.parse(await win.bibleSearchLoadMarks())) };
    old.open({ contentWindow: win, contentDocument: { addEventListener() {} } });
    await new Promise((r) => setTimeout(r, 5));
    q = page.marks.nt[V].t; page.note(V, 'one, there'); delete page.marks.changed;
    await win.bibleSearchSaveMarks(JSON.stringify(page.marks));
  }
  mend();
  d.sync(old.text());
  return [q, await reopened(d), own(d, A), main(d)];
}
for (const [name, v] of [['1.3.0', v130], ['1.2.0', v120]]) test(`${name}-edits-while-main-file-is-behind`, async () => {
  t.eq(await olderEdits(v, true), ['one', 'one, there', 'one, here', 'one, there'], 'it shows the note before; the later edit stands');
  t.eq(await olderEdits(v, false), ['one', 'one, here', 'one, here', 'one, here'], 'also when that is the one here');
});
test('older-note-arrives-during-a-save-is-kept', async () => {
  const d = await device(mod, JSON.stringify(marks()), A), p = await openPage(d, clock), real = d.vault.process;
  let once = true;
  d.vault.process = async (f, fn) => { if (f.path === MAIN && once) { once = false; d.sync(marks({ nt: { [V]: { t: 'theirs', m: 50 } } })); } return real(f, fn); };
  p.note(V, 'mine'); await p.save();
  t.eq([main(d), own(d, A)], ['mine' + JOIN + 'theirs', 'mine' + JOIN + 'theirs'], 'both, in both files');
});
test('tidied-note-stays-tidy', async () => {
  const mk = (id) => new M.Device(mod.__testables, id, START);
  const a = mk(A), b = mk(B), c = mk('cccccccccc');
  a.edit(100, (p) => p.note(V, 'phone')); b.edit(110, (p) => p.note(V, 'computer'));
  const swap = () => { for (const x of [a, b, c]) for (const y of [a, b, c]) if (x !== y && y.files[y.id]) x.receive(y); };
  swap();
  t.eq(c.see().nt[V].t, 'computer' + JOIN + 'phone', 'two versions, one line');
  c.edit(200, (p) => p.note(V, 'phone and computer')); swap();
  for (const x of [a, b, c]) t.eq(x.see().nt[V].t, 'phone and computer', 'tidied on a third device');
  a.main = START; b.main = START;
  for (const x of [a, b]) t.eq(x.see().nt[V].t, 'phone and computer', 'also when an old marks.json comes back');
  a.edit(300, (p) => p.note(V, '')); swap();
  for (const x of [a, b, c]) t.eq(x.see().nt[V], undefined, 'and deleting it deletes it all');
});
test('one-part-of-a-joined-note', async () => {
  const mk = (id) => new M.Device(mod.__testables, id, START), a = mk(A), b = mk(B);
  a.edit(100, (p) => p.note(V, 'phone')); b.edit(110, (p) => p.note(V, 'computer'));
  b.receive(a);
  b.edit(120, (p) => p.note(V, 'computer, longer' + JOIN + 'phone'));
  t.eq(b.files[B].nt[V].t, 'computer, longer', 'only this device’s part goes into its file');
  a.edit(130, (p) => p.note(V, 'phone, changed')); a.receive(b); b.receive(a);
  for (const x of [a, b]) t.eq(x.see().nt[V].t.split(JOIN).sort(), ['computer, longer', 'phone, changed'], 'so the other part is there once, as it is now');
  b.edit(140, (p) => p.note(V, 'computer, longer')); a.receive(b);
  for (const x of [a, b]) t.eq(x.see().nt[V].t, 'computer, longer', 'and can be taken out');
});
(async () => { await H.runCases(cases); t.done('A device’s own file is the save'); })();
