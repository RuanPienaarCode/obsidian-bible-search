'use strict';
/* Guard: the real search page, with the real plugin, in one headless browser page.

     BIBLE_SEARCH_TEMPLATE=<bible-search-template.html> \
     BIBLE_SEARCH_BROWSER=<a Chromium or chrome-headless-shell program> \
     node tests/marks-page.test.cjs

   The template lives in another repository, so both are given from outside. Without
   them this test FAILS: a test that did not run has not passed. */
const fs = require('fs');
const http = require('http');
const path = require('path');
const TEMPLATE = process.env.BIBLE_SEARCH_TEMPLATE, BROWSER = process.env.BIBLE_SEARCH_BROWSER;
for (const [name, file] of Object.entries({ BIBLE_SEARCH_TEMPLATE: TEMPLATE, BIBLE_SEARCH_BROWSER: BROWSER })) {
  if (!file || !fs.existsSync(file)) {
    console.error(`NOT RUN — ${name} ${file ? 'names no file: ' + file : 'is not set'}. See the top of tests/marks-page.test.cjs.`);
    process.exit(1);
  }
}
const H = require('./helpers/harness.cjs');
const D = require('./helpers/device.cjs');
const { openPage } = require('./helpers/browser.cjs');
H.stubObsidian(D.obsidianStubs);
const T = require('../main.js').__testables;

const cases = [];
const test = (name, fn) => cases.push([name, fn]);

/* Everything below `test(` runs in the browser. V1 to V3 are verses of Ruth 1. */
test('sync-arrives-then-highlight', async () => {
  const d = await device(marks()), p = await pane(d);
  d.sync(marks({ hl: { [V1]: 's2' } }));
  await until(() => p.marks().hl[V1] === 's2', 'the page shows the synced highlight');
  await p.notes(2);
  p.swatch('s1');
  await until(() => d.marks().hl[V2] === 's1', 'the new highlight is saved');
  eq(d.marks().hl, { [V1]: 's2', [V2]: 's1' }, 'both are in the file');
});
test('highlight-before-the-page-heard-of-the-sync', async () => {
  const d = await device(marks()), p = await pane(d);
  await p.notes(2);
  d.sync(marks({ hl: { [V1]: 's2' }, nt: { [V1]: { t: 'phone', m: 5 } } }));
  p.swatch('s1');
  await until(() => d.marks().hl[V2] === 's1', 'saved');
  eq([d.marks().hl, d.marks().nt[V1].t], [{ [V1]: 's2', [V2]: 's1' }, 'phone'], 'nothing is lost');
});
test('two-panes', async () => {
  const d = await device(marks()), a = await pane(d), b = await pane(d);
  await a.notes(1); await b.notes(2);
  a.swatch('s1');
  await until(() => b.marks().hl[V1] === 's1', 'the other pane shows it');
  b.bookmark();
  await until(() => a.marks().bm[V2], 'and the other way round');
  eq([d.marks().hl, d.marks().bm], [{ [V1]: 's1' }, { [V2]: 1 }], 'both are in the file');
  const n = d.writes();
  await sleep(900);
  eq(d.writes(), n, 'and the panes do not keep writing at each other');
});
test('typing-while-file-changes', async () => {
  const d = await device(marks({ nt: { [V1]: { t: 'Start', m: 5 } } })), p = await pane(d);
  const ta = await p.notes(1);
  p.type('Start of mine');
  ta.setSelectionRange(3, 3);
  d.sync(marks({ nt: { [V1]: { t: 'Start and theirs', m: 9 } } }));
  await until(() => /theirs/.test(ta.value), 'their version arrives');
  eq(ta.value, 'Start of mine\n\n— Also written on another device —\nStart and theirs', 'after the words being typed, with the line between them');
  eq([ta.selectionStart, p.notes.box() === ta], [3, true], 'the cursor stays, in the same field');
  await until(() => d.marks().nt[V1].t === 'Start of mine\n\n— Also written on another device —\nStart and theirs', 'and the file has both');
});
test('typing-with-an-input-method-is-not-disturbed', async () => {
  const d = await device(marks()), p = await pane(d);
  const ta = await p.notes(1);
  ta.dispatchEvent(new p.win.CompositionEvent('compositionstart', { bubbles: true }));
  p.type('に');
  d.sync(marks({ nt: { [V1]: { t: 'theirs', m: 9 } } }));
  await sleep(1500);
  eq(ta.value, 'に', 'the field is left alone while composing');
  p.type('日本');
  ta.dispatchEvent(new p.win.CompositionEvent('compositionend', { bubbles: true }));
  await until(() => /^日本[^]*theirs$/.test(ta.value), 'then both texts are there');
  eq(d.marks().nt[V1].t, ta.value, 'and in the file');
});
test('untouched-note-field-shows-new-text', async () => {
  const d = await device(marks({ nt: { [V1]: { t: 'one', m: 5 } } })), p = await pane(d);
  const ta = await p.notes(1);
  d.sync(marks({ nt: { [V1]: { t: 'two', m: 9 } } }));
  await until(() => ta.value === 'two', 'the field shows the new text');
});
test('untouched-note-box-never-saves', async () => {
  const d = await device(marks({ nt: { [V1]: { t: 'one', m: 5 } } })), p = await pane(d);
  const ta = await p.notes(1);
  for (const value of ['', 'something the reader did not type']) {
    ta.value = value;   // behind the file, by whatever route
    ta.focus(); ta.blur();
    ta.dispatchEvent(new p.win.Event('blur'));
    await sleep(100);
    eq(d.marks().nt, { [V1]: { t: 'one', m: 5 } }, 'losing focus neither empties nor saves the note');
  }
  p.swatch('s1');
  await until(() => d.marks().hl[V1] === 's1', 'another edit saves');
  eq(d.marks().nt, { [V1]: { t: 'one', m: 5 } }, 'and does not take the box along');
});
test('note-cleared-by-the-reader-is-deleted', async () => {
  const d = await device(marks({ nt: { [V1]: { t: 'one', m: 5 } } })), p = await pane(d);
  await p.notes(1);
  p.type('');
  await until(() => !d.marks().nt[V1], 'deleted');
  eq(d.marks().changed.nt, { [V1]: 5 }, 'recorded with the time that note had');
});
test('edit-during-save-not-lost', async () => {
  const d = await device(marks()), p = await pane(d);
  await p.notes(1);
  const release = hold(d);
  p.type('first'); p.blur();
  await sleep(50);
  p.type('first and second');
  p.bookmark();
  release();
  await until(() => d.marks().bm[V1] && d.marks().nt[V1].t === 'first and second', 'both are saved, once');
  eq(p.notes.box().value, 'first and second', 'and the field is as typed');
});
test('re-add-during-save-then-older-file', async () => {
  const d = await device(marks({ hl: { [V1]: 's1' }, changed: { hl: { [V1]: 5 } } })), p = await pane(d);
  await p.notes(1);
  p.swatch('');
  await until(() => !d.marks().hl[V1], 'removed');
  const removed = d.text();
  const release = hold(d);
  p.swatch('s1');            // added again; its save is held up …
  await sleep(50);
  p.bookmark();              // … while another change is made
  release();
  await until(() => d.marks().hl[V1] === 's1' && d.marks().bm[V1], 'both saved');
  d.sync(removed);           // a sync puts the older file back
  await until(() => d.marks().hl[V1] === 's1' && d.marks().bm[V1], 'the page still knows they are later');
});
test('failed-save-does-not-beat-later-change', async () => {
  const d = await device(marks()), p = await pane(d);
  await p.notes(1);
  const { process, create } = d.vault;
  d.vault.process = d.vault.create = async () => { throw new Error('disk full'); };
  p.swatch('s1');
  await until(() => /could not be saved in the vault/.test(p.said()) && !/disk full/.test(p.said()), 'the reader is told');
  await sleep(20);
  const later = Date.now();
  await sleep(20);
  Object.assign(d.vault, { process, create });
  d.sync(marks({ hl: { [V1]: 's2' }, changed: { hl: { [V1]: later } } }));
  await until(() => p.marks().hl[V1] === 's2', 'the later change from the other device stands');
  eq(d.marks().hl[V1], 's2', 'in the file too');
});
test('note-saved-by-a-file-change-reports-back', async () => {
  const d = await device(marks()), p = await pane(d);
  await p.notes(1);
  p.type('mine');
  d.sync(marks({ hl: { [V2]: 's2' } }));   // saves the note before its own delay is up
  await until(() => d.marks().nt[V1], 'the note is saved');
  await sleep(900);
  eq(p.said(), 'Saved', 'and the reader is told');
  d.vault.process = async () => { throw new Error('disk full'); };
  p.type('mine, longer');
  d.sync(marks({ hl: { [V3]: 's2' } }));
  await until(() => /could not be saved in the vault/.test(p.said()) && !/disk full/.test(p.said()), 'a failure is told too');
});
test('local-copy-does-not-beat-late-file', async () => {
  localStorage.setItem('bs-marks', JSON.stringify(marks({ hl: { [V1]: 's2', [V2]: 's1' }, changed: { hl: { [V1]: 9e14 } } })));
  const d = await device(), p = await pane(d);
  eq(p.marks().hl, { [V1]: 's2', [V2]: 's1' }, 'the page starts from the device’s own copy');
  await p.notes(3);
  p.swatch('s1');
  await until(() => d.text() && d.marks().hl[V3], 'a first save makes the file');
  d.sync(marks({ hl: { [V1]: 's1' } }));   // the real file arrives
  await until(() => d.marks().hl[V3] === 's1', 'what the reader did here is merged in');
  eq(d.marks().hl, { [V1]: 's1', [V3]: 's1' }, 'and the old copy counts for nothing');
  eq(p.marks().hl, d.marks().hl, 'the page shows the same');
});
test('marks-file-arrives-as-create', async () => {
  const d = await device(), p = await pane(d);
  d.sync(marks({ hl: { [V1]: 's2' } }));
  await until(() => p.marks().hl[V1] === 's2', 'an open page shows it');
});
test('bad-colour-keeps-highlights', async () => {
  const file = marks({ hl: { [V1]: 's1' } });
  file.sets = [{ id: 's1', name: 'Mine', color: 'yellow' }];
  const d = await device(file), p = await pane(d);
  await p.notes(2);
  ok(/^#[0-9a-f]{6}$/.test(p.marks().sets[0].color) && p.marks().hl[V1] === 's1', 'shown in a colour the page can use');
  ok(p.verse(1).classList.contains('hl'), 'and painted');
  p.swatch('s1');
  await until(() => d.marks().hl[V2] === 's1', 'saved');
  eq([d.marks().hl, d.marks().sets], [{ [V1]: 's1', [V2]: 's1' }, file.sets], 'the file keeps the highlight and the colour as typed');
});
test('long-note-not-cut', async () => {
  const long = 'x'.repeat(25000);
  const d = await device(marks({ nt: { [V1]: long } })), p = await pane(d);
  const ta = await p.notes(1);
  eq(ta.value.length, 25000, 'shown whole');
  p.type(long.slice(0, 24990) + 'end');
  await until(() => d.marks().nt[V1].t && /end$/.test(d.marks().nt[V1].t), 'saved');
  eq(d.marks().nt[V1].t.length, 24993, 'whole');
});
test('empty-file-freezes-then-recovers', async () => {
  for (const bad of ['', '[]', '{"v":1']) {
    const d = await device(bad), p = await pane(d);
    await p.notes(1);
    ok(/could not be read/.test(p.said()), 'the reader is told');
    p.swatch('s1');
    await sleep(100);
    eq(d.text(), bad, 'nothing is written');
    d.sync(marks({ hl: { [V2]: 's2' } }));
    await until(() => d.marks().hl[V1] === 's1', 'when the file is back, saving goes on');
    eq(d.marks().hl, { [V1]: 's1', [V2]: 's2' }, 'with what was marked meanwhile');
    eq(p.said(), '', 'and the warning goes');
    localStorage.clear();
  }
});
test('new-page-with-old-plugin', async () => {
  let file = JSON.stringify(marks({ hl: { [V1]: 's2' } }));
  const p = await pane({ open(frame) {
    const win = frame.contentWindow;
    win.bibleSearchLoadData = async () => SIDECAR;
    win.bibleSearchLoadMarks = async () => file;
    win.bibleSearchSaveMarks = async (json) => { file = json; };
    win.bibleSearchHostReady();
  } });
  await until(() => p.marks().hl[V1] === 's2', 'reads');
  await p.notes(2);
  p.swatch('s1'); p.type('a note'); p.blur();
  await until(() => JSON.parse(file).nt[V2], 'saves');
  eq([JSON.parse(file).hl, JSON.parse(file).nt[V2].t, p.said()], [{ [V1]: 's2', [V2]: 's1' }, 'a note', 'Saved'], 'as before');
});
test('new-colours-made-in-two-panes-stay-two', async () => {
  const d = await device(marks()), a = await pane(d), b = await pane(d);
  await a.notes(1); await b.notes(2);
  for (const [p, name] of [[a, 'Promises'], [b, 'Commands']]) {
    p.press('.mk-colours'); p.press('[data-ed=""]');
    const field = p.doc.querySelector('.mk-name');
    field.value = name; field.dispatchEvent(new p.win.Event('input'));
    p.press('.mk-save');
  }
  await until(() => d.marks().sets.length === 4, 'both are in the file');
  const m = d.marks(), nameOf = (k) => m.sets.find((s) => s.id === m.hl[k]).name;
  eq([nameOf(V1), nameOf(V2)], ['Promises', 'Commands'], 'each on its own verse');
});
test('another-devices-file-arrives-while-the-page-is-open', async () => {
  const d = await device(marks()), p = await pane(d);
  await p.notes(1);
  p.type('mine'); p.blur();
  await until(() => ownFile(d).nt[V1].t === 'mine', 'the note is in this device’s own file');
  d.vault._external(PHONE, phoneNote(V1, 'phone', 5));
  await until(() => p.notes.box().value === 'mine' + JOIN + 'phone', 'the field shows both notes');
  p.type('mine and phone, tidied'); p.blur();
  await until(() => d.marks().nt[V1].t === 'mine and phone, tidied', 'tidied by the reader');
  const again = await pane(d);
  eq(again.marks().nt[V1].t, 'mine and phone, tidied', 'it stays tidy when opened again');
  const n = d.writes();
  await sleep(900);
  eq(d.writes(), n, 'and nobody keeps writing');
});
test('marks-file-cannot-be-written-for-a-while', async () => {
  const d = await device(marks()), p = await pane(d);
  await p.notes(1);
  const process = d.vault.process;
  d.vault.process = async (f, fn) => { if (f.path === 'Bible/search-data/marks.json') throw new Error('disk full'); return process(f, fn); };
  p.type('mine'); p.blur();
  await until(() => p.said() === 'Saved', 'the note is saved');
  eq([ownFile(d).nt[V1].t, d.marks().nt[V1]], ['mine', undefined], 'in this device’s own file');
  d.vault.process = process;
  p.type('mine, longer'); p.blur();
  await until(() => d.marks().nt[V1] && p.said() === 'Saved', 'then it can');
  eq([d.marks().nt[V1].t, p.notes.box().value], ['mine, longer', 'mine, longer'], 'and the words are there once');
});
test('marks-file-missing-but-another-devices-file-is-here', async () => {
  const d = await device(undefined, { [PHONE]: phoneNote(V1, 'phone', 5) }), p = await pane(d);
  eq([p.marks().nt[V1].t, d.text()], ['phone', undefined], 'the note is shown, and no marks.json is made');
  await p.notes(2);
  p.swatch('s1');
  await until(() => ownFile(d).hl[V2] === 's1', 'a highlight goes to this device’s own file');
  await sleep(100);
  eq(d.text(), undefined, 'still no marks.json');
  d.sync(marks({ hl: { [V3]: 's2' }, nt: { [V3]: { t: 'old', m: 1 } } }));
  await until(() => p.marks().hl[V3] === 's2' && d.marks().hl[V2] === 's1', 'when the full one arrives, both are there');
  eq([Object.keys(d.marks().nt).sort(), d.marks().hl], [[V1, V3].map(String), { [V2]: 's1', [V3]: 's2' }], 'nothing is lost');
});

/* The browser's side: a `require` for the plugin and helpers, then panes. */
function toolkit() {
  const loaded = {};
  const Module = { _load() { throw new Error('not stubbed'); } };
  const load = (name) => {
    if (name === 'module') return Module;
    if (name === 'obsidian') return Module._load('obsidian');
    if (name === 'assert') return null;
    if (loaded[name]) return loaded[name].exports;
    const module = loaded[name] = { exports: {} };
    const x = new XMLHttpRequest();
    x.open('GET', name, false); x.send();
    new Function('module', 'exports', 'require', x.responseText)(module, module.exports, load);
    return module.exports;
  };
  const H = load('/harness.cjs'), D = load('/device.cjs');
  H.stubObsidian(D.obsidianStubs);
  const mod = load('/main.js');
  Object.assign(window, { V1: 459009, V2: 459010, V3: 459011, asserted: 0 });
  window.marks = (o = {}) => ({ v: 1, sets: [{ id: 's1', name: 'Yellow', color: '#e0b34a' }, { id: 's2', name: 'Rose', color: '#cf6f86' }], hl: {}, bm: {}, nt: {}, ...o });
  window.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  window.ok = (c, what) => { if (!c) throw new Error(what); asserted++; };
  const flat = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
  window.eq = (a, b, what) => ok(flat(a) === flat(b), `${what}: got ${String(flat(a)).slice(0, 200)}, wanted ${String(flat(b)).slice(0, 200)}`);
  window.until = async (fn, what) => {
    for (let i = 0; i < 150; i++) { let v; try { v = fn(); } catch (e) { v = false; } if (v) return ok(true); await sleep(20); }
    ok(false, 'never happened: ' + what);
  };
  window.device = (file, others) => D.makeDevice(mod, H, file === undefined || typeof file === 'string' ? file : JSON.stringify(file), { 'Bible/search-data/bd-KJV.json': SIDECAR, ...others });
  // Another device's file, holding a note on one verse, and this device's own.
  Object.assign(window, { PHONE: 'Bible/search-data/marks/phone00000.json', JOIN: '\n\n— Also written on another device —\n' });
  window.phoneNote = (k, t, m) => JSON.stringify({ v: 1, sets: [], hl: {}, bm: {}, nt: { [k]: { t, m } }, changed: {}, saw: { [k]: {} } });
  window.ownFile = (d) => JSON.parse(d.vault._store.get('Bible/search-data/marks/' + localStorage.getItem('bible-search-device') + '.json'));
  // Holds up the next writes until released, as a slow disk does.
  window.hold = (d) => {
    const process = d.vault.process;
    let release;
    const gate = new Promise((r) => { release = r; });
    d.vault.process = async (...a) => { await gate; return process(...a); };
    return () => { d.vault.process = process; release(); };
  };
  window.pane = async (d) => {
    const frame = document.body.appendChild(Object.assign(document.createElement('iframe'), { src: '/page.html', width: 900, height: 700 }));
    await new Promise((r) => { frame.onload = r; });
    d.open(frame);
    await sleep(50);
    const win = frame.contentWindow, doc = win.document;
    const box = () => doc.querySelector('.mk-note');
    const p = {
      win, doc,
      marks: () => JSON.parse(win.eval('JSON.stringify(MARKS)')),
      verse: (v) => doc.querySelector(`.rv[data-v="${v}"]`),
      notes: async (v) => {
        await win.openVerse('KJV', 7, 1, v);
        doc.querySelector('#studytab-mk').click();
        return box();
      },
      press: (sel) => doc.querySelector(sel).click(),
      swatch: (id) => p.press(`.mk-row [data-set="${id}"]`),
      bookmark: () => p.press('.mk-bm'),
      type: (text) => { const ta = box(); ta.focus(); ta.value = text; ta.dispatchEvent(new win.Event('input', { bubbles: true })); },
      blur: () => box().dispatchEvent(new win.Event('blur')),
      said: () => doc.querySelector('.mk-said').textContent,
    };
    p.notes.box = box;
    return p;
  };
}

(async () => {
  const vault = H.makeVault({
    'Bible/bible-search-template.html': fs.readFileSync(TEMPLATE, 'utf8'),
    'Bible/KJV/Ruth/Ruth 1.md': [1, 2, 3, 4, 5].map((v) => `**${v}** Verse number ${v} ^${v}`).join('\n\n') + '\n',
  });
  await T.buildSearchIndex({ vault }, 'Bible Search.html');
  const at = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
  const served = {
    '/': ['text/html', '<!doctype html><meta charset="utf-8"><body>'],
    '/page.html': ['text/html', vault._store.get('Bible Search.html')],
    '/main.js': ['text/javascript', process.env.BIBLE_SEARCH_MAIN ? fs.readFileSync(process.env.BIBLE_SEARCH_MAIN, 'utf8') : at('../main.js')],
    '/harness.cjs': ['text/javascript', at('helpers/harness.cjs')],
    '/device.cjs': ['text/javascript', at('helpers/device.cjs')],
  };
  const server = http.createServer((req, res) => {
    const [type, body] = served[req.url] || ['text/plain', ''];
    res.writeHead(served[req.url] ? 200 : 404, { 'content-type': type + '; charset=utf-8' });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const page = await openPage(BROWSER, `http://127.0.0.1:${server.address().port}/`);
  let bad = 0;
  try {
    for (let i = 0; i < 100 && !(await page.run('document.readyState === "complete" && location.port !== ""')); i++) await new Promise((r) => setTimeout(r, 50));
    await page.run(`const SIDECAR = ${JSON.stringify(vault._store.get('Bible/search-data/bd-KJV.json'))}; (${toolkit})()`);
    const only = process.argv[2];
    for (const [name, fn] of cases) {
      if (only && !name.includes(only)) continue;
      try { await page.run(`localStorage.clear(); document.body.innerHTML = ''; (${fn})()`); console.log('ok   ' + name); }
      catch (e) { bad++; console.log('FAIL ' + name + ' — ' + String(e.message).split('\n')[0]); }
    }
    const n = await page.run('asserted');
    if (bad) console.log(`${bad} of ${cases.length} failed`);
    else console.log(`PASS — The page and the plugin keep every mark (${n} assertions).`);
  } finally { await page.close(); server.close(); }
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
