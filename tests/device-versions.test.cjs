'use strict';
/* Guard: devices on different versions share one vault, and going back loses nothing.

   The older versions are the real main.js files, read out of this repository's history:
     1.2.0   the release tag
     1.2.1   commit 1ef0525. That number was never released: it stands for the version
             just before the device files. 1.3.0 ships that commit with new pins and a
             version number, and nothing else changed
   Without that history the test FAILS: see older() in helpers/marks.cjs. */
const H = require('./helpers/harness.cjs');
const D = require('./helpers/device.cjs');
H.stubObsidian(D.obsidianStubs);
globalThis.window = { setTimeout: () => 0, clearTimeout() {}, localStorage: D.storage() };
const M = require('./helpers/marks.cjs');
const { marks, wait, openPage, MAIN, FOLDER } = M;
const mod = M.plugin();
const t = H.counter();
const cases = [];
const test = (name, fn) => cases.push([name, () => fn()]);
let v120, v121;
try { v120 = M.older('1.2.0'); v121 = M.older('1ef0525'); } catch (e) { console.error(e.message); process.exit(1); }

const V = '43003016', W = '1001001', X = '45008028', Y = '66022021', OLD = '19023001';
const [A, B] = ['aaaaaaaaaa', 'bbbbbbbbbb'];
const START = JSON.stringify(marks({ hl: { [OLD]: 's1' }, nt: { [OLD]: { t: 'from before', m: 5 } } }));
let now = 1000;
const clock = () => (now += 10);

const device = (version, main, files, name) => D.makeDevice(version, H, main, files, D.storage(name));
const write = async (p, fn) => { fn(p); await p.save(); };
// Changes on 1.2.0: its page sends its whole copy with no times, and the plugin puts that in place of the file.
async function write120(d, fn) {
  const p = M.reader(clock);
  const win = { loadMarks: async () => p.show(JSON.parse(await win.bibleSearchLoadMarks())) };
  d.open({ contentWindow: win, contentDocument: { addEventListener() {} } });
  await wait(5);
  fn(p);
  delete p.marks.changed;
  await win.bibleSearchSaveMarks(JSON.stringify(p.marks));
}
const files = (d) => Object.fromEntries([...d.vault._store].filter(([p]) => p !== MAIN));
const see = async (d) => { const p = await openPage(d, clock); return [Object.fromEntries(Object.keys(p.marks.nt).map((k) => [k, p.text(k)])), p.marks.hl]; };

test('1.2.1-edit-and-delete-count', async () => {
  const a = await device(mod, START, {}, A), p = await openPage(a, clock);
  await write(p, () => { p.note(V, 'one'); p.note(W, 'two'); p.note(X, 'three'); p.highlight(V, 's1'); p.highlight(W, 's1'); });
  const c = await device(v121, a.text()), q = await openPage(c, clock);
  t.eq([q.text(V), q.text(W)], ['one', 'two'], 'it reads marks.json');
  await write(q, () => { q.note(V, 'one, edited'); q.note(W, ''); q.highlight(V, 's2'); q.highlight(W, null); q.note(Y, 'new there'); });
  a.sync(c.text());
  await wait(400);
  const want = [{ [V]: 'one, edited', [X]: 'three', [Y]: 'new there', [OLD]: 'from before' }, { [V]: 's2', [OLD]: 's1' }];
  t.eq(await see(a), want, 'its edits and deletions count on the updated device');
  await write(p, () => p.note(X, 'three, here'));
  want[0][X] = 'three, here';
  t.eq(await see(a), want, 'and still do after a change there');
  c.sync(a.text());
  t.eq(await see(c), want, 'and both show the same');
});
test('1.2.0-opens-and-edits-main-file', async () => {
  const a = await device(mod, START, {}, A), p = await openPage(a, clock);
  await write(p, () => { p.note(V, 'one'); p.note(W, 'two'); p.highlight(V, 's1'); });
  const c = await device(v120, a.text());
  await write120(c, (q) => {
    t.eq([q.marks.nt[V].t, q.marks.hl[V]], ['one', 's1'], 'it reads marks.json');
    q.note(V, 'one, edited'); q.note(Y, 'new there'); q.highlight(X, 's2');
  });
  a.sync(c.text());
  await wait(400);
  const want = [{ [V]: 'one, edited', [W]: 'two', [Y]: 'new there', [OLD]: 'from before' }, { [V]: 's1', [X]: 's2', [OLD]: 's1' }];
  t.eq(await see(a), want, 'its edits count, and nothing else changes');
  const n = a.writes();
  await see(a);
  t.eq(a.writes(), n, 'the updated device settles');
  // Known limits: 1.2.0 gives no time, so what a device file knows stands against it.
  c.sync(a.text());
  await write120(c, (q) => { q.note(W, ''); q.highlight(V, 's2'); q.note(OLD, ''); });
  // Opened afresh: a page that was open all along would put back what it still shows, as before.
  const [notes, hl] = await see(await device(mod, c.text(), files(a), A));
  t.eq([notes[W], hl[V], notes[OLD]], ['two', 's1', undefined], 'only marks from before the device files can be removed there');
});
test('go-back-to-1.2.1-shows-everything', async () => {
  const a = await device(mod, START, {}, A), p = await openPage(a, clock);
  await write(p, () => { p.note(V, 'phone'); p.note(W, 'gone'); p.highlight(V, 's1'); });
  await write(p, () => p.note(W, ''));
  const b = await device(mod, START, {}, B), q = await openPage(b, clock);
  await write(q, () => { q.note(V, 'computer'); q.note(X, 'computer too'); q.highlight(OLD, null); });
  b.vault._external(FOLDER + A + '.json', a.vault._store.get(FOLDER + A + '.json'));
  const shown = await see(b);
  t.ok(/computer[^]*phone/.test(shown[0][V]) && shown[0][W] === undefined, 'both devices’ marks are there first');
  const back = await device(v121, b.text(), files(b));
  t.eq(await see(back), shown, 'and all of it with the older plugin');
  t.eq(back.writes(), 0, 'which only has to read');
});
test('update-again-after-going-back', async () => {
  const a = await device(mod, START, {}, A), p = await openPage(a, clock);
  await write(p, () => { p.note(V, 'one'); p.note(W, 'two'); p.note(X, 'three'); p.highlight(V, 's1'); p.highlight(X, 's1'); });
  const back = await device(v121, a.text(), files(a)), q = await openPage(back, clock);
  await write(q, () => { q.note(V, 'one, edited after going back'); q.note(W, ''); q.highlight(V, null); q.highlight(Y, 's2'); });
  const again = await device(mod, back.text(), files(back), A), r = await openPage(again, clock);
  const want = [{ [V]: 'one, edited after going back', [X]: 'three', [OLD]: 'from before' }, { [X]: 's1', [Y]: 's2', [OLD]: 's1' }];
  t.eq(await see(again), want, 'what was done in the older version stands');
  await write(r, () => r.note(V, 'and once more'));
  want[0][V] = 'and once more';
  t.eq(await see(again), want, 'and a later change here counts again');
});

H.runCases(cases).then(() => t.done('Older versions and this one keep each other’s marks'));
