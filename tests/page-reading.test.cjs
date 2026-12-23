'use strict';
/* Guard: finding and reading in the real search page, in one headless browser page.

     BIBLE_SEARCH_TEMPLATE=<bible-search-template.html> \
     BIBLE_SEARCH_BROWSER=<a Chromium or chrome-headless-shell program> \
     node tests/page-reading.test.cjs [part of a case name]

   Both come from outside, as in marks-page.test.cjs; without them this FAILS.
   BIBLE_SEARCH_SHOTS=<folder> also saves a picture of each study card opened. */
const fs = require('fs');
const http = require('http');
const path = require('path');
const TEMPLATE = process.env.BIBLE_SEARCH_TEMPLATE, BROWSER = process.env.BIBLE_SEARCH_BROWSER, SHOTS = process.env.BIBLE_SEARCH_SHOTS;
for (const [name, file] of Object.entries({ BIBLE_SEARCH_TEMPLATE: TEMPLATE, BIBLE_SEARCH_BROWSER: BROWSER })) {
  if (!file || !fs.existsSync(file)) {
    console.error(`NOT RUN — ${name} ${file ? 'names no file: ' + file : 'is not set'}. See the top of tests/page-reading.test.cjs.`);
    process.exit(1);
  }
}
const H = require('./helpers/harness.cjs');
const { openPage } = require('./helpers/browser.cjs');
H.stubObsidian();
const T = require('../main.js').__testables;

const cases = [];
const test = (name, fn, size = [900, 700]) => cases.push({ name, fn, size });

/* Everything below `test(` runs in the page itself. */
test('apostrophes-straight-and-curly-are-one', async () => {
  // The straight and the curly one stand in different verses; each spelling finds both.
  for (const q of ["don't", 'don’t', 'don‘t', 'donʼt', "God's", 'God’s']) eq(await found(q), 2, q);
  await search("don't");
  eq([...document.querySelectorAll('#results mark')].map((m) => m.textContent), ["don't", 'Don’t'], 'and is highlighted as printed');
  eq(await found("don't fear"), 1, 'with another word too');
  eq(await found("'tis"), 1, 'an opening one is no part of the word');
});
test('phrases-in-any-quotes', async () => {
  for (const q of ['"born again"', '“born again”', '„born again“', '"born again', '“born again', ' "born  again" ']) eq(await found(q), 1, q);
  eq(await found('born again'), 2, 'without quotes, the words may be apart');
  eq(await found('"born again" spirit'), 1, 'a phrase and a word');
  eq(await found('spirit “born again”'), 1, 'either way round');
  eq(await found('"born again" water'), 0, 'both are needed');
  eq(await found('"God’s own"'), 1, 'an apostrophe inside a phrase');
  eq(await found('""'), 0, 'empty quotes find nothing');
  await search('"born again" spirit');
  eq([...document.querySelectorAll('#results mark')].map((m) => m.textContent), ['born again', 'Spirit'], 'both are highlighted');
});
test('notes-and-words-find-apostrophes', async () => {
  document.querySelector('#places [data-place="explore"]').click();
  document.querySelector('[data-exp="topics"]').click();
  for (const q of ["shepherd's", 'shepherd’s', '“shepherd’s crook”']) { await search(q); ok(/Shepherding/.test($('#results').textContent), 'topics: ' + q); }
  ok($('#results mark'), 'highlighted');
  document.querySelector('#places [data-place="explore"]').click();
  document.querySelector('[data-exp="words"]').click();
  for (const q of ["ram's", 'ram’s']) { await search(q); ok(/shofar/.test($('#results').textContent), 'words: ' + q); }
});
test('commentary-finds-quoted-words', () => {
  _cmx = { idx: { "'grace'": [4], "'tis": [8], "god's": [12], grace: [16], jesus: [20] } }; _cmxKeys = null;
  const hits = (q) => cmxTokens(q).map((w) => cmxExpand(w).length);
  eq(['grace', '‘grace’', "'grace'", '“grace”', "'tis", '’tis', 'God’s', "Jesus'"].map(hits), [[2], [2], [2], [2], [1], [1], [1], [1]], 'quote marks round a word change nothing');
  _cmx = _cmxKeys = null;
});
test('one-chapter-books-open-at-the-verse', async () => {
  const ref = (s) => { const r = parseRef(s); return r && [r.book, r.ch, r.v1]; };
  eq(['Jude 5', 'Philemon 6', 'Obadiah 3', '2 John 5', '3 John 4', 'Jude 1', 'Jude 1:3', 'Ruth 2'].map(ref),
    [['Jude', 1, 5], ['Philemon', 1, 6], ['Obadiah', 1, 3], ['2 John', 1, 5], ['3 John', 1, 4], ['Jude', 1, null], ['Jude', 1, 3], ['Ruth', 2, null]], 'read');
  await search('Jude 5');
  ok(/Jude 1:5/.test($('#results').textContent + $('#status').textContent), 'the search box offers the verse');
  const r = parseRef('Jude 5');
  await openVerse('KJV', r.bi, r.ch, r.v1);
  ok($('.rv.studying').dataset.v === '5', 'and it opens');
});
test('abbreviations', () => {
  const want = { Jhn: 'John', Jas: 'James', Phm: 'Philemon', Phlm: 'Philemon', Php: 'Philippians', Rv: 'Revelation', Rm: 'Romans', Jdg: 'Judges',
    Jb: 'Job', Nm: 'Numbers', Lv: 'Leviticus', Gn: 'Genesis', Ezk: 'Ezekiel', Dn: 'Daniel', Hb: 'Habakkuk', Pss: 'Psalms', Tt: 'Titus',
    '1 Pt': '1 Peter', '2 Pt': '2 Peter', '1Pt': '1 Peter', '1 Tm': '1 Timothy', '2 Tm': '2 Timothy', '1 Kgs': '1 Kings', '2 Kgs': '2 Kings',
    '1 Sm': '1 Samuel', '2 Sm': '2 Samuel', 'I Cor': '1 Corinthians', 'II Cor': '2 Corinthians', 'III John': '3 John', 'First John': '1 John',
    'Second Kings': '2 Kings', 'Third John': '3 John', SS: 'Song of Songs', Cant: 'Song of Songs', Qoh: 'Ecclesiastes', Apoc: 'Revelation', Ez: 'Ezra' };
  const got = Object.fromEntries(Object.keys(want).map((k) => [k, (parseRef(k + ' 1') || {}).book]));
  eq(got, want, 'each opens its book');
});
test('no-abbreviation-changed-its-book', () => {
  /* What matchBook() answered before the list grew, asked of everything up to four
     letters long, with and without a number. */
  const alias = { ps: 'Psalms', psalm: 'Psalms', 'song of solomon': 'Song of Songs', sos: 'Song of Songs', jn: 'John', mt: 'Matthew', mk: 'Mark', lk: 'Luke', dt: 'Deuteronomy', ex: 'Exodus' };
  const lower = BOOKS.map((b) => b.toLowerCase());
  const before = (raw) => {
    if (alias[raw]) return alias[raw];
    const nm = /^([1-3]) (.+)$/.exec(raw);
    if (nm && alias[nm[2]] && BOOKS.includes(nm[1] + ' ' + alias[nm[2]])) return nm[1] + ' ' + alias[nm[2]];
    let i = lower.indexOf(raw);
    if (i < 0) i = lower.findIndex((b) => b.startsWith(raw));
    return i < 0 ? null : BOOKS[i];
  };
  let asked = 0;
  const wrong = [], abc = 'abcdefghijklmnopqrstuvwxyz';
  const ask = (q) => { const was = before(q); if (was) { asked++; if (matchBook(q) !== was) wrong.push(`${q}: ${was} → ${matchBook(q)}`); } };
  const grow = (q) => { ask(q); ask('1 ' + q); ask('2 ' + q); ask('3 ' + q); if (q.length < 4) for (const c of abc) grow(q + c); };
  for (const c of abc) grow(c);
  for (const b of lower) for (let n = 1; n <= b.length; n++) if (b[n - 1] !== ' ') ask(b.slice(0, n));
  ok(asked > 400, 'enough were asked: ' + asked);
  eq(wrong, [], 'none opens another book');
});
test('open-in-obsidian-names-the-note-there-is', () => {
  eq([noteName('KJV', 'Ruth', 1), noteName('BSB', 'Ruth', 1)], ['Ruth 1', 'Ruth 1 (BSB)'], 'KJV has the plain names here');
  const was = STUDY.plain;
  STUDY.plain = 'BSB';
  eq([noteName('KJV', 'Ruth', 1), noteName('BSB', 'Ruth', 1)], ['Ruth 1 (KJV)', 'Ruth 1'], 'and BSB where it came first');
  STUDY.plain = null;
  eq(noteName('KJV', 'Ruth', 1), 'Ruth 1 (KJV)', 'or none');
  delete STUDY.plain;
  eq(noteName('KJV', 'Ruth', 1), 'Ruth 1', 'a page from an older builder is as before');
  STUDY.plain = was;
});

/* ── the study card ── */
// A real card, a commentary say, is far taller than the pane.
const TALL = "document.head.insertAdjacentHTML('beforeend', '<style>.study-body{min-height:2500px}</style>')";
const phone = [390, 844], tablet = [820, 1180], wide = [1280, 800];
for (const [size, name] of [[phone, 'phone'], [tablet, 'tablet']]) {
  test(`${name}-tapped-verse-stays-in-view`, async () => {
    await openVerse('KJV', JOHN, 3);
    for (const v of [16, 2, 36, 35]) {
      const verse = $(`.rv[data-v="${v}"]`);
      verse.scrollIntoView({ block: 'center', behavior: 'instant' });
      const top = verse.getBoundingClientRect().top;
      tap(verse);
      await until(() => $('.study') && !/Loading/.test($('.study').textContent), 'the card opens');
      await sleep(350);                          // it slides in
      ok(inView(verse), `verse ${v} is in view: ${Math.round(verse.getBoundingClientRect().top)}, below ${Math.round($('.reader-head').getBoundingClientRect().bottom)}`);
      const card = $('.study').getBoundingClientRect();
      ok(Math.abs(card.bottom - innerHeight) < 1, 'its card is a sheet at the bottom');
      ok(verse.getBoundingClientRect().bottom <= card.top + 1, `which does not cover the verse: ${Math.round(verse.getBoundingClientRect().bottom)}, the sheet at ${Math.round(card.top)}`);
      ok($('.study').getBoundingClientRect().top < innerHeight - 40, 'which shows');
      ok(verse.getBoundingClientRect().top <= top + 1, 'and the verse was not pushed down');
      eq(document.querySelectorAll('.study').length, 1, 'one card');
    }
    $('.study-close').click();
    ok(inView($('.rv[data-v="35"]')) && !$('.study'), 'closing it stays at the verse');
  }, size);
}
test('chart-symbols-stand-at-full-strength', async () => {
  const strength = (e) => { let n = 1; for (let x = e; x && x.id !== 'chdCanvas'; x = x.parentElement) n *= +getComputedStyle(x).opacity; return n; };
  const all = (sel) => [...document.querySelectorAll('#chdCanvas ' + sel)];
  chFam = null;
  renderChurchHistory('');
  await sleep(500);
  const drawn = all('svg path').filter((e) => !e.dataset.c);
  ok(drawn.length > 5, 'symbols are drawn on the chart: ' + drawn.length);
  eq(drawn.filter((e) => strength(e) < 0.5).length, 0, 'faded symbols with no filter');
  const d = chData(), fam = d.nodes.find((n) => n.kind !== 'event' && d.nodes.some((k) => k.family === n.family && (k.parents || []).includes(n.id))).family;
  chFam = fam;
  chApplyFilter('');
  await sleep(500);                              // the boxes fade
  const inFam = (id) => d.byId[id].family === fam;
  const lines = all('path').filter((e) => e.dataset.c), out = lines.filter((e) => !inFam(e.dataset.c) && !inFam(e.dataset.p)), kept = lines.filter((e) => inFam(e.dataset.c) && inFam(e.dataset.p));
  ok(out.length > 5 && kept.length > 0, `lines of other families and its own: ${out.length}, ${kept.length}`);
  eq([out.filter((e) => strength(e) > 0.2).length, kept.filter((e) => strength(e) < 0.2).length], [0, 0], 'other families’ lines dim, its own do not');
  const boxes = d.nodes.filter((n) => n.family !== fam).map((n) => document.getElementById('ch-' + n.id));
  eq(boxes.filter((e) => strength(e) > 0.2).length, 0, 'other families’ boxes dim');
  chFam = null;
});
test('phone-second-verse-above-a-tall-card-does-not-jump', async () => {
  await openVerse('KJV', JOHN, 3, 5);
  await sleep(100);
  const verse = $('.rv[data-v="7"]');
  verse.scrollIntoView({ block: 'center', behavior: 'instant' });
  const top = verse.getBoundingClientRect().top;
  tap(verse);
  await sleep(200);
  ok(inView(verse) && verse.getBoundingClientRect().top <= top + 1, `it is where it was tapped or higher: ${top} → ${verse.getBoundingClientRect().top}`);
}, phone);
test('phone-arriving-at-a-verse-shows-its-card', async () => {
  await openVerse('KJV', JOHN, 3, 16);
  await until(() => $('.study') && !/Loading/.test($('.study').textContent), 'the card opens');
  await sleep(350);
  const verse = $('.rv[data-v="16"]').getBoundingClientRect(), card = $('.study').getBoundingClientRect();
  ok(inView($('.rv[data-v="16"]')) && verse.bottom <= card.top + 1, `the verse is above its sheet: ${Math.round(verse.bottom)}, the sheet at ${Math.round(card.top)}`);
  ok(card.height > 200 && card.bottom <= innerHeight + 1, 'and the sheet has room');
}, phone);
test('phone-escape-and-paging', async () => {
  await openVerse('KJV', JOHN, 3, 16);
  await sleep(100);
  scrollBy({ top: 300, behavior: 'instant' });
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  ok(!$('.study') && inView($('.rv[data-v="16"]')), 'Escape goes back to the verse');
  await openVerse('KJV', JOHN, 3, 16);
  const next = openVerse('KJV', JOHN, 2);
  eq(document.querySelectorAll('.study').length <= 1, true, 'the turning page carries no second card');
  await next;
  await until(() => !$('.study'), 'the card goes with its chapter');
}, phone);
test('wide-layout-is-as-before', async () => {
  await openVerse('KJV', JOHN, 3);
  const verse = $('.rv[data-v="16"]');
  verse.scrollIntoView({ block: 'center', behavior: 'instant' });
  const top = verse.getBoundingClientRect().top;
  tap(verse);
  await sleep(100);
  ok($('.study').parentNode === $('#reader'), 'the card is beside the chapter');
  eq(verse.getBoundingClientRect().top, top, 'and nothing moves');
}, wide);
test('turning-the-tablet-keeps-the-note-being-written', async () => {
  await openVerse('KJV', JOHN, 3, 16);
  $('#studytab-mk').click();
  const box = $('.mk-note');
  box.focus(); box.value = 'half a tho'; box.dispatchEvent(new Event('input', { bubbles: true }));
  box.setSelectionRange(4, 6);
  await resize(1280, 800);
  const beside = () => $('.study').getBoundingClientRect().left >= $('.reader-body').getBoundingClientRect().right - 1;
  await until(beside, 'wide: the card is beside the chapter');
  eq([$('.mk-note') === box, document.activeElement === box, box.value, box.selectionStart, box.selectionEnd], [true, true, 'half a tho', 4, 6], 'the same field, the words and the cursor');
  box.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
  await resize(820, 1180);
  await sleep(100);
  eq([$('.mk-note') === box, document.activeElement === box, box.value], [true, true, 'half a tho'], 'an input method that is composing keeps its field');
  box.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
  await until(() => !beside() && Math.abs($('.study').getBoundingClientRect().bottom - innerHeight) < 1, 'narrow: a sheet at the bottom');
  eq([$('.mk-note') === box, document.activeElement === box, box.value], [true, true, 'half a tho'], 'still the same field');
}, tablet);

function toolkit(base) {
  Object.assign(window, { asserted: 0, JOHN: 42, $: (s) => document.querySelector(s) });
  window.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  window.ok = (c, what) => { if (!c) throw new Error(what); asserted++; };
  window.eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
  window.until = async (fn, what) => {
    for (let i = 0; i < 100; i++) { let v; try { v = fn(); } catch (e) { v = false; } if (v) return ok(true); await sleep(20); }
    ok(false, 'never happened: ' + what);
  };
  window.search = (q) => { document.getElementById('q').value = q; return run(); };
  window.found = async (q) => { await search(q); return +(/^\d+/.exec($('#status').textContent) || [0])[0]; };
  window.tap = (e) => e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  window.inView = (e) => { const r = e.getBoundingClientRect(), head = $('.reader-head').getBoundingClientRect(); return r.top >= Math.max(0, head.bottom) - 1 && r.bottom <= innerHeight + 1; };
  window.resize = async (w, h) => { await fetch(`/size?${w}x${h}`); await sleep(100); };
  window.bibleSearchLoadData = async (id) => { const r = await fetch('/data/' + id); if (!r.ok) throw new Error('no ' + id); return r.text(); };
  window.bibleSearchLoadMarks = async () => null;
  window.bibleSearchSaveMarks = async () => {};
  window.bibleSearchHostReady();
}

(async () => {
  const say = 'and this is a sentence long enough to wrap onto a second line on a phone, as most verses do.';
  const notes = {};
  const chapter = (book, ch, n, special = {}) => {
    for (const [t, suffix] of [['KJV', ''], ['BSB', ' (BSB)']]) {
      notes[`Bible/${t}/${book}/${book} ${ch}${suffix}.md`] = Array.from({ length: n }, (_, i) => `**${i + 1}** ${special[i + 1] || `Verse ${i + 1}, ${say}`} ^${i + 1}`).join('\n\n') + '\n';
    }
  };
  chapter('John', 2, 25); chapter('John', 3, 36, { 3: 'Except a man be born again, by the Spirit.', 4: 'Can he be born of water again?', 5: 'Don’t marvel at God’s own.' });
  chapter('Ruth', 1, 22, { 1: "And don't fear; 'tis God's will." }); chapter('Ruth', 2, 5);
  for (const b of ['Jude', 'Philemon', 'Obadiah', '2 John', '3 John']) chapter(b, 1, 25);
  const vault = H.makeVault({
    ...notes,
    'Bible/bible-search-template.html': fs.readFileSync(TEMPLATE, 'utf8'),
    'Topics/Shepherding.md': '# Shepherding\n\nThe shepherd’s crook guides the flock.\n',
    'Bible/search-data/lex-meta.json': '{"n":1,"hebrew":1,"greek":0}',
    'Bible/search-data/lex.json': JSON.stringify([['H7782', 'שׁוֹפָר', 'shofar', 'sho-far', '', "a cornet or curved horn, the ram's horn", 'cornet, trumpet', '']]),
    'Bible/church-history.json': fs.readFileSync(path.resolve(path.dirname(TEMPLATE), '..', 'data', 'church-history.json'), 'utf8'),
    'Bible/search-data/bx.json': '{}', 'Bible/search-data/cm-42.json': '{}',
    'Bible/search-data/xr.json': '{}',
  });
  await T.buildSearchIndex({ vault }, 'Bible Search.html');
  let page;
  const setSize = (w, h) => page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const server = http.createServer(async (req, res) => {
    const size = /^\/size\?(\d+)x(\d+)$/.exec(req.url);
    if (size) await setSize(+size[1], +size[2]);
    const body = req.url === '/page.html' ? vault._store.get('Bible Search.html') : size ? '' : vault._store.get('Bible/search-data/' + req.url.replace('/data/', '') + '.json');
    res.writeHead(body === undefined ? 404 : 200, { 'content-type': (req.url === '/page.html' ? 'text/html' : 'text/plain') + '; charset=utf-8' });
    res.end(body || '');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/page.html`;
  page = await openPage(BROWSER, 'about:blank');
  let bad = 0, asserted = 0;
  const open = async (dark) => {
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    await page.send('Page.navigate', { url });
    for (let i = 0; i < 200 && !(await page.run('location.port !== "" && document.readyState === "complete" && !!window.bibleSearchHostReady').catch(() => false)); i++) await new Promise((r) => setTimeout(r, 25));
    await page.run(`localStorage.clear(); (${toolkit})()`);
    await page.run('openVerse("KJV", 7, 1).then(closeReader)');
  };
  try {
    const only = process.argv[2];
    for (const { name, fn, size } of cases) {
      if (only && !name.includes(only)) continue;
      try { await setSize(...size); await open(); if (size === phone || size === tablet) await page.run(TALL); await page.run(`(${fn})()`); console.log('ok   ' + name); }
      catch (e) { bad++; console.log('FAIL ' + name + ' — ' + String(e.message).split('\n')[0]); }
      asserted += await page.run('asserted').catch(() => 0);
    }
    if (SHOTS) {
      for (const [w, h] of [[390, 844], [820, 1180]]) for (const dark of [false, true]) {
        await setSize(w, h); await open(dark);
        await page.run(`(async () => { await openVerse('KJV', JOHN, 3); const v = $('.rv[data-v="16"]'); v.scrollIntoView({ block: 'center', behavior: 'instant' }); tap(v); await sleep(400); })()`);
        const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(SHOTS, `${w}-${dark ? 'dark' : 'light'}.png`), Buffer.from(data, 'base64'));
      }
    }
    if (bad) console.log(`${bad} failed`);
    else console.log(`PASS — The page finds, opens and shows what was asked for (${asserted} assertions).`);
  } finally { await page.close(); server.close(); }
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
