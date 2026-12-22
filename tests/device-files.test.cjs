'use strict';
/* Guard: the device files in the vault. The real plugin, a stand-in vault per device,
   and pages that date and send their marks as the search page does. What the files mean
   together is in device-notes.test.cjs. */
const H = require('./helpers/harness.cjs');
const D = require('./helpers/device.cjs');
H.stubObsidian(D.obsidianStubs);
globalThis.window = { setTimeout: () => 0, clearTimeout() {}, localStorage: D.storage() };
const M = require('./helpers/marks.cjs');
const { marks, wait, openPage, MAIN, FOLDER } = M;
const mod = M.plugin();
const T = mod.__testables;
const t = H.counter();
const cases = [];
const test = (name, fn) => cases.push([name, fn]);

const V = '43003016', W = '1001001', X = '45008028', OLD = '19023001';
const [A, B] = ['aaaaaaaaaa', 'bbbbbbbbbb'];
const JOIN = '\n\n— Also written on another device —\n';
const START = marks({ hl: { [OLD]: 's1' }, nt: { [OLD]: { t: 'from before', m: 5 } } });
const failure = async (p) => { try { await p; return null; } catch (e) { return String(e.message || e); } };
const own = (o = {}) => JSON.stringify({ v: 1, sets: [], hl: {}, bm: {}, nt: {}, changed: {}, saw: {}, ...o });
const phoneNote = own({ nt: { [V]: { t: 'phone', m: 100 } }, saw: { [V]: {} } });

const device = (name, main, files = {}, mode = mod) => D.makeDevice(mode, H, main === undefined || typeof main === 'string' ? main : JSON.stringify(main), files, D.storage(name));
const file = (d, name) => { const text = d.vault._store.get(FOLDER + name + '.json'); return text === undefined ? null : JSON.parse(text); };
const names = (d) => [...d.vault._store.keys()].filter((p) => p.startsWith(FOLDER) && p.endsWith('.json')).map((p) => p.slice(FOLDER.length, -5)).sort();
const carry = (from, to, path) => to.vault._external(path, from.vault._store.get(path));
const write = async (p, fn) => { fn(p); await p.save(); };
const breakMain = (d) => {
  const real = d.vault.process;
  d.vault.process = async (f, fn) => { if (f.path === MAIN) throw new Error('disk full'); return real(f, fn); };
  return () => { d.vault.process = real; };
};

test('device-file-written-before-main-file', async () => {
  const d = await device(A, START), p = await openPage(d);
  await write(p, () => p.note(V, 'one'));
  t.eq(d.vault._writes, [FOLDER + A + '.json', MAIN], 'when it is made');
  await write(p, () => p.note(V, 'two'));
  t.eq(d.vault._writes.slice(2), [FOLDER + A + '.json', MAIN], 'and when it is there');
  t.eq(file(d, A).nt[V].t, 'two', 'with the change');
  t.eq([file(d, A).nt[OLD], file(d, A).hl], [undefined, {}], 'and nothing that was there before');
});
test('main-file-write-fails-note-is-in-device-file', async () => {
  const d = await device(A, START), p = await openPage(d);
  const mend = breakMain(d);
  p.note(V, 'mine');
  t.eq(await failure(p.save()), 'disk full', 'the page hears of it');
  t.eq([file(d, A).nt[V].t, d.marks().nt[V]], ['mine', undefined], 'the note is on disk all the same');
  p.note(V, 'mine, longer');
  t.eq(await failure(p.save()), 'disk full', 'and again');
  t.eq(file(d, A).nt[V].t, 'mine, longer', 'with what was typed since');
  mend();
  // Meanwhile marks.json took in a note from an older version, unseen here.
  d.sync({ ...START, nt: { ...START.nt, [V]: { t: 'theirs', m: 50 } } });
  await write(p, () => p.note(V, 'mine, longer still'));
  t.eq(d.marks().nt[V].t, 'mine, longer still' + JOIN + 'theirs', 'both texts, each once');
  t.eq(file(d, A).nt[V].t, d.marks().nt[V].t, 'in both files');

  const e = await device(B, START), q = await openPage(e);
  e.sync('{"v":1,"nt"');
  q.note(V, 'while it is damaged');
  t.ok(/marks\.json is damaged/.test(await failure(q.save())), 'a damaged marks.json is reported');
  t.eq([file(e, B).nt[V].t, e.text()], ['while it is damaged', '{"v":1,"nt"'], 'and left alone, and the note is safe');
});
test('two-writes-in-a-failed-save-are-not-doubled', async () => {
  const d = await device(A, START), p = await openPage(d), q = await openPage(d);
  const mend = breakMain(d);
  p.note(V, 'mine');
  await failure(p.save());
  mend();
  await q.save();                         // another pane saves, and takes the note along
  t.eq(d.marks().nt[V].t, 'mine', 'as it is shown there');
  await write(p, () => p.note(V, 'mine, changed'));
  t.eq(d.marks().nt[V].t, 'mine, changed', 'the reader’s own words are not joined to themselves');
});
test('main-file-replaced-during-a-save', async () => {
  const d = await device(A, START), p = await openPage(d);
  const real = d.vault.process;
  let once = true;
  d.vault.process = async (f, fn) => {
    if (f.path === MAIN && once) { once = false; d.sync({ ...START, nt: { [V]: { t: 'theirs', m: 50 } }, hl: { [X]: 's2' } }); }
    return real(f, fn);
  };
  await write(p, () => p.note(V, 'mine'));
  t.eq([d.marks().nt[V].t, d.marks().hl[X]], ['mine' + JOIN + 'theirs', 's2'], 'what came in between is merged, not overwritten');
});
test('unreadable-other-file-skipped-not-overwritten', async () => {
  for (const bad of ['', '{"v":1,"nt":{', '[]', null]) {
    const path = FOLDER + B + '.json';
    const d = await device(A, START, { [path]: bad === null ? phoneNote : bad });
    if (bad === null) d.vault._unreadable.add(path);
    const p = await openPage(d);
    t.eq(p.text(OLD), 'from before', 'the rest is shown');
    await write(p, () => p.note(W, 'here'));
    t.eq([d.marks().nt[W].t, d.vault._store.get(path)], ['here', bad === null ? phoneNote : bad], 'saving works, and the file is as it was');
    d.vault._external(path, phoneNote);
    await wait(400);
    t.eq(p.text(V), 'phone', 'and it is read once it changes');
  }
});
test('unreadable-own-file-kept-new-name-used', async () => {
  for (const how of ['damaged', 'unreadable']) {
    const path = FOLDER + A + '.json', bad = how === 'damaged' ? '{"v":1,"nt":{' : phoneNote;
    const d = await device(A, START, { [path]: bad });
    if (how === 'unreadable') d.vault._unreadable.add(path);
    const p = await openPage(d);
    await write(p, () => p.note(W, 'here'));
    const name = names(d).find((n) => n !== A);
    t.ok(/^[a-z0-9]{10}$/.test(name || ''), 'another name is made');
    t.eq([d.vault._store.get(path), file(d, name).nt[W].t], [bad, 'here'], 'the old file is as it was, the change is in the new one');
    await write(p, () => p.note(W, 'here again'));
    t.eq(names(d).length, 2, 'and the new name is kept');
  }
});
test('conflict-copy-ignored', async () => {
  const stray = own({ nt: { [V]: { t: 'deleted long ago', m: 1 } }, hl: { [V]: 's2' } });
  const d = await device(A, START, Object.fromEntries([B + ' 2', B + ' (conflict)', B.toUpperCase(), 'marks', B + 'b'].map((n) => [FOLDER + n + '.json', stray]).concat([[FOLDER + 'more/' + B + '.json', stray], [FOLDER + B + '.txt', stray], ['Bible/search-data/marks 2.json', stray]])));
  const p = await openPage(d);
  t.eq([p.text(V), p.marks.hl], [null, { [OLD]: 's1' }], 'only files with exactly a device’s name are read');
  t.eq(d.writes(), 0, 'and nothing is written');
});
test('storage-cleared-new-name-old-file-still-read', async () => {
  const d = await device(undefined, START), p = await openPage(d);
  await write(p, () => p.note(V, 'before'));
  const [first] = names(d);
  t.ok(/^[a-z0-9]{10}$/.test(first), 'ten letters and digits');
  const e = await device(undefined, START, Object.fromEntries(d.vault._store));
  e.sync(START);                          // marks.json too is an older one
  const q = await openPage(e);
  t.eq(q.text(V), 'before', 'the old file is still read');
  await write(q, () => q.note(W, 'after'));
  t.eq(names(e).length, 2, 'and a new one is started');
  t.eq([file(e, first).nt[V].t, Object.keys(file(e, names(e).find((n) => n !== first)).nt)], ['before', [W]], 'with only what is new');
});
test('device-name-is-kept-in-browser-storage', async () => {
  const held = D.storage();
  const first = (await D.makeDevice(mod, H, undefined, {}, held)).plugin.marksFiles.deviceName();
  t.eq((await D.makeDevice(mod, H, undefined, {}, held)).plugin.marksFiles.deviceName(), first, 'after a restart, and in another vault');
  t.eq(held.getItem('bible-search-device'), first, 'under its key');
  const none = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const d = await D.makeDevice(mod, H, JSON.stringify(START), {}, none), p = await openPage(d);
  await write(p, () => p.note(V, 'x'));
  await write(p, () => p.note(V, 'y'));
  t.eq(names(d).length, 1, 'and where storage is blocked, one name lasts until the app closes');
});
test('two-panes-share-one-device-file', async () => {
  const d = await device(A, START), p = await openPage(d), q = await openPage(d);
  p.note(V, 'left'); q.note(W, 'right'); q.highlight(X, 's2');
  await Promise.all([p.save(), q.save()]);
  t.eq(names(d), [A], 'one file');
  t.eq([file(d, A).nt[V].t, file(d, A).nt[W].t, file(d, A).hl[X]], ['left', 'right', 's2'], 'with what was done in either');
  await wait(400);
  t.eq([p.text(W), q.text(V)], ['right', 'left'], 'and each shows the other’s');
  const n = d.writes();
  await wait(700);
  t.eq(d.writes(), n, 'and they do not keep writing at each other');
});
test('device-file-arrives-while-page-open', async () => {
  const d = await device(A, START), p = await openPage(d), path = FOLDER + B + '.json';
  d.vault._external(path, phoneNote);
  await wait(400);
  t.eq([p.text(V), d.marks().nt[V].t], ['phone', 'phone'], 'for the first time');
  d.vault._external(path, own({ nt: { [V]: { t: 'phone, more', m: 200 } }, saw: { [V]: {} } }));
  await wait(400);
  t.eq([p.text(V), d.marks().nt[V].t], ['phone, more', 'phone, more'], 'and when it changes');
  t.eq(names(d), [B], 'taking marks in is no change made here');
});
test('open-page-does-not-bring-back-what-it-was-shown', async () => {
  // Both notes are on screen, joined. The phone then settles the verse without having
  // seen this device's half: the joined text is an old copy, not something written here.
  const mine = own({ nt: { [V]: { t: 'computer', m: 90 } }, saw: { [V]: {} } });
  const d = await device(A, START, { [FOLDER + A + '.json']: mine, [FOLDER + B + '.json']: phoneNote }), p = await openPage(d);
  t.eq(p.text(V), 'phone' + JOIN + 'computer', 'joined');
  d.vault._external(FOLDER + B + '.json', own({ changed: { nt: { [V]: 100 } }, saw: { [V]: { [B]: 100 } } }));
  await wait(400);
  t.eq([p.text(V), JSON.stringify(file(d, A))], ['computer', mine], 'the page takes the change, and claims nothing');
  // And the other way: a removal it was shown does not take away a note that came since.
  const e = await device(A, { ...START, changed: { nt: { [V]: 100 } } }), q = await openPage(e);
  e.vault._external(FOLDER + B + '.json', own({ changed: { nt: { [V]: 100 } }, saw: { [V]: { [B]: 100 } } }));
  e.vault._external(FOLDER + 'cccccccccc.json', own({ nt: { [V]: { t: 'unseen', m: 80 } }, saw: { [V]: {} } }));
  await wait(400);
  t.eq([q.text(V), names(e)], ['unseen', [B, 'cccccccccc']], 'it is shown, and nothing is recorded here');
});

/* marks.json is missing. It may only be late: a new one with less in it could take the
   place of the full one on every device. */
test('main-file-missing-shown-not-created', async () => {
  const d = await device(A, undefined, { [FOLDER + A + '.json']: own({ hl: { [W]: 's1' }, changed: { hl: { [W]: 50 } } }), [FOLDER + B + '.json']: phoneNote }), p = await openPage(d);
  t.eq([p.text(V), p.marks.hl], ['phone', { [W]: 's1' }], 'what the device files hold is shown');
  t.eq(d.writes(), 0, 'and nothing is written');
});
test('main-missing-open-creates-nothing', async () => {
  for (const files of [{}, { [FOLDER + A + '.json']: phoneNote }, { [FOLDER + B + '.json']: phoneNote }]) {
    const d = await device(A, undefined, files);
    await openPage(d);
    await wait(400);
    t.eq([d.writes(), d.text()], [0, undefined], 'whatever else is there: ' + Object.keys(files));
  }
});
test('main-missing-save-with-other-device-writes-own-file-only', async () => {
  for (const other of [phoneNote, '{"v":1,']) {
    const d = await device(A, undefined, { [FOLDER + B + '.json']: other }), p = await openPage(d);
    await write(p, () => p.note(W, 'here'));
    t.eq(d.vault._writes, [FOLDER + A + '.json'], 'also when the other file cannot be read');
    t.eq(p.text(W), 'here', 'the page shows it');
    await write(p, () => p.note(W, 'here, more'));
    t.eq([d.text(), p.text(W), file(d, A).nt[W].t], [undefined, 'here, more', 'here, more'], 'and so it goes on');
  }
  // The other device's file comes while the save is on its way.
  const d = await device(A), p = await openPage(d);
  const real = d.vault.create;
  d.vault.create = async (path, text) => { const f = await real(path, text); if (path.includes(A)) d.vault._external(FOLDER + B + '.json', phoneNote); return f; };
  await write(p, () => p.note(W, 'here'));
  t.eq(d.text(), undefined, 'looked for just before writing');
});
test('main-missing-save-alone-creates-main', async () => {
  const d = await device(A), p = await openPage(d);
  await write(p, () => { p.highlight(V, 's1'); p.note(W, 'first'); });
  t.eq([d.marks().hl, d.marks().nt[W].t, d.marks().sets.length], [{ [V]: 's1' }, 'first', 2], 'as before');
  t.eq(d.vault._writes, [FOLDER + A + '.json', MAIN], 'after the device file');
});
test('full-main-arrives-later-keeps-old-and-new-marks', async () => {
  const d = await device(A, undefined, { [FOLDER + B + '.json']: phoneNote }), p = await openPage(d);
  await write(p, () => { p.note(W, 'here'); p.highlight(X, 's2'); });
  d.sync(START);
  await wait(400);
  const want = [{ [V]: 'phone', [W]: 'here', [OLD]: 'from before' }, { [OLD]: 's1', [X]: 's2' }];
  const got = (m) => [Object.fromEntries(Object.entries(m.nt).map(([k, n]) => [k, n.t])), m.hl];
  t.eq(got(d.marks()), want, 'all of it is in marks.json');
  t.eq(got(p.marks), want, 'and on the open page');
});
test('first-save-leaves-shared-copy-out-of-device-file', async () => {
  const d = await device(A), p = await openPage(d);
  // What browser storage had, from whichever vault: the page starts from it.
  p.marks.hl[V] = 's2'; p.marks.nt[X] = { t: 'another vault’s', m: 7 }; p.marks.sets.push({ id: 'z', name: 'Other', color: '#111111' });
  p.seed = M.copy({ ...p.marks, changed: undefined });
  await write(p, () => p.highlight(W, 's1'));
  t.eq([d.marks().hl, d.marks().nt[X].t], [{ [V]: 's2', [W]: 's1' }, 'another vault’s'], 'marks.json starts from it, as before');
  t.eq([file(d, A).hl, file(d, A).nt, file(d, A).sets.map((s) => s.id)], [{ [W]: 's1' }, {}, ['s1']], 'the device file has only what was done here');
  d.sync(START);
  await wait(400);
  t.eq([d.marks().hl, d.marks().nt[X]], [{ [OLD]: 's1', [W]: 's1' }, undefined], 'so it is not merged into the real marks later');
});
test('empty-object-main-file-is-filled', async () => {
  const d = await device(A, '{}', { [FOLDER + B + '.json']: own({ nt: { [V]: { t: 'phone', m: 100 } }, hl: { [W]: 's1' }, sets: [M.SETS[0]], changed: { hl: { [W]: 100 } }, saw: { [V]: {} } }) });
  await openPage(d);
  t.eq([d.marks().nt[V].t, d.marks().hl, d.marks().sets], ['phone', { [W]: 's1' }, [M.SETS[0]]], 'the way to have marks.json made again');
});

test('damaged-main-file-message-names-the-marks-folder', async () => {
  const d = await device(A, '{"v":1'), p = await openPage(d);
  t.ok(/to start again, delete it and the marks folder/.test(String(p.error && p.error.message)), 'deleting marks.json alone brings the marks back');
});
test('rebuild-and-translation-removal-leave-marks-folder', async () => {
  const page = 'Bible Search.html', bare = '<title>Bible Search — Bible Study</title><script>window.setBibleSearchTheme=1</script>\n__DATA_SCRIPTS__\n__BOOKS__\n__STRUCT__\n';
  const verses = '**1** In the beginning ^1\n\n**2** And the earth ^2\n';
  const vault = H.makeVault({
    'Bible/bible-search-template.html': bare, 'Bible/KJV/Genesis/Genesis 1.md': verses, 'Bible/BSB/Genesis/Genesis 1.md': verses,
    [MAIN]: JSON.stringify(START), [FOLDER + A + '.json']: phoneNote, [FOLDER + B + '.json']: phoneNote,
  });
  const kept = () => [MAIN, FOLDER + A + '.json', FOLDER + B + '.json'].map((p) => vault._store.get(p));
  const before = kept();
  await T.buildSearchIndex({ vault }, page);
  t.ok(vault._store.has('Bible/search-data/bd-BSB.json'), 'built with two translations');
  await vault.delete(vault.getAbstractFileByPath('Bible/BSB/Genesis/Genesis 1.md'));
  await T.buildSearchIndex({ vault }, page);
  t.ok(!vault._store.has('Bible/search-data/bd-BSB.json'), 'and one is gone');
  t.eq(kept(), before, 'the marks and the device files are as they were');
});
test('same-words-on-two-devices-are-shown-once', async () => {
  const theirs = own({ nt: { [V]: { t: 'grace', m: 100 } }, saw: { [V]: {} } }), mine = own({ nt: { [V]: { t: 'grace', m: 90 } }, saw: { [V]: {} } });
  const d = await device(A, START, { [FOLDER + A + '.json']: mine, [FOLDER + B + '.json']: theirs }), p = await openPage(d);
  t.eq(p.text(V), 'grace', 'not joined to itself');
});
test('page-from-before-deletes-a-joined-note', async () => {
  // A page made before pages said what they started from sends its whole copy, no times.
  const mine = own({ nt: { [V]: { t: 'computer', m: 90 } }, saw: { [V]: {} } });
  const d = await device(A, START, { [FOLDER + A + '.json']: mine, [FOLDER + B + '.json']: phoneNote });
  const win = { normalizeMarks: ({ v, sets, hl, bm, nt }) => ({ v, sets, hl, bm, nt }) };
  d.open({ contentWindow: win, contentDocument: { addEventListener() {} } });
  const shown = win.normalizeMarks(JSON.parse(await win.bibleSearchLoadMarks()));
  t.eq(shown.nt[V].t, 'phone' + JOIN + 'computer', 'it shows both');
  delete shown.nt[V];
  await win.bibleSearchSaveMarks(JSON.stringify(shown));
  t.eq([(await openPage(d)).text(V), d.marks().nt[V]], [null, undefined], 'and neither half comes back');
});
test('device-file-read-again-only-when-it-changes', async () => {
  const d = await device(A, START, { [FOLDER + B + '.json']: phoneNote }), real = d.vault.read, read = [];
  d.vault.read = async (f) => { read.push(f.path); return real(f); };
  const p = await openPage(d);
  await write(p, () => p.note(W, 'one'));
  await openPage(d);
  t.eq(read.filter((x) => x === FOLDER + B + '.json').length, 1, 'once for three openings and saves');
  d.vault._external(FOLDER + B + '.json', own({ nt: { [V]: { t: 'phone again', m: 120 } }, saw: { [V]: {} } }));
  t.eq((await openPage(d)).text(V), 'phone again', 'and again after a sync');
});
test('newer-unseen-note-arrives-while-typing', async () => {
  // It is shown first, so the words the reader started from are no longer at the start.
  const mine = own({ nt: { [V]: { t: 'x', m: 90 } }, saw: { [V]: {} } });
  const c = 'cccccccccc', third = own({ nt: { [V]: { t: 'z', m: 80 } }, saw: { [V]: {} } });
  const d = await device(A, START, { [FOLDER + A + '.json']: mine, [FOLDER + c + '.json']: third }), p = await openPage(d);
  t.eq(p.text(V), 'x' + JOIN + 'z', 'two at first');
  p.note(V, 'x and z, tidied');
  d.vault._external(FOLDER + B + '.json', own({ nt: { [V]: { t: 'y', m: 85 } }, saw: { [V]: {} } }));
  await wait(400);
  t.eq(d.marks().nt[V].t, 'x and z, tidied' + JOIN + 'y', 'one in between is added, once');
  p.note(V, 'all tidied');
  d.vault._external(FOLDER + B + '.json', own({ nt: { [V]: { t: 'all tidied, and more', m: 9e14 } }, saw: { [V]: {} } }));
  await wait(400);
  t.eq(d.marks().nt[V].t, 'all tidied' + JOIN + 'all tidied, and more', 'and one that is newest');
});
test('saving-the-same-words-again-keeps-them-in-the-device-file', async () => {
  const d = await device(A, START), p = await openPage(d), q = await openPage(d);
  const mend = breakMain(d);
  p.note(V, 'mine');
  await failure(p.save());
  mend();
  await q.save();                         // another pane puts the note in marks.json
  await p.save();
  t.eq([d.marks().nt[V].t, file(d, A).nt[V].t], ['mine', 'mine'], 'in both files');
  d.sync(START);                          // a sync takes it out of marks.json
  t.eq((await openPage(d)).text(V), 'mine', 'and it returns');
  const again = breakMain(d);
  p.note(V, '');
  await failure(p.save());
  again();
  await q.save();
  await p.save();
  t.eq([d.marks().nt[V], file(d, A).nt[V], typeof file(d, A).changed.nt[V]], [undefined, undefined, 'number'], 'a deletion sent again stays recorded as well');
  // Words taken back before they were ever saved leave nothing behind.
  breakMain(d);
  p.note(W, 'never mind');
  await failure(p.save());
  p.note(W, '');
  await failure(p.save());
  t.eq(file(d, A).nt[W], undefined, 'and a note taken back is gone');
});
test('page-from-before-undoes-what-a-failed-save-kept', async () => {
  const d = await device(A, marks({ nt: { [X]: { t: 'here', m: 5 } } }));
  const win = { normalizeMarks: ({ v, sets, hl, bm, nt }) => ({ v, sets, hl, bm, nt }) };
  d.open({ contentWindow: win, contentDocument: { addEventListener() {} } });
  const m = win.normalizeMarks(JSON.parse(await win.bibleSearchLoadMarks())), send = () => win.bibleSearchSaveMarks(JSON.stringify(m));
  let mend = breakMain(d);
  m.hl = { [V]: 's1' }; m.bm = { [V]: 1 }; m.nt = { ...m.nt, [V]: { t: 'draft', m: Date.now() }, [X]: { t: 'here, longer', m: Date.now() } };
  t.eq(await failure(send()), 'disk full', 'the save fails');
  t.eq([file(d, A).hl[V], file(d, A).nt[X].t], ['s1', 'here, longer'], 'but this device has it');
  m.hl = {}; m.bm = {}; delete m.nt[V]; m.nt[X] = { t: 'here, longer still', m: Date.now() + 5 };
  mend();
  await send();
  const now = d.marks();
  t.eq([now.hl, now.bm, now.nt[V], now.nt[X].t], [{}, {}, undefined, 'here, longer still'], 'what was undone stays undone, and the words are there once');
  t.eq((await openPage(d)).marks.hl, {}, 'also when it is opened again');
  mend = breakMain(d);
  m.nt[X] = { t: 'a slip', m: Date.now() + 9 };
  await failure(send());
  m.nt[X] = { t: 'here, longer still', m: Date.now() + 10 };
  mend();
  await send();
  t.eq([d.marks().nt[X].t, file(d, A).nt[X].t], ['here, longer still', 'here, longer still'], 'and a note put back as it was is that again');
});

(async () => { const only = process.argv[2]; await H.runCases(cases.filter(([n]) => !only || n.includes(only))); t.done('Each device keeps its own marks file, safely'); })();
