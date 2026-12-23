'use strict';
/* Guard: the five places (Home, Read, My notes, Map, Explore), and what the page
   remembers between two openings.

     BIBLE_SEARCH_TEMPLATE=<bible-search-template.html> \
     BIBLE_SEARCH_BROWSER=<a Chromium or chrome-headless-shell program> \
     node tests/page-places.test.cjs [part of a case name]

   Both come from outside, as in page-reading.test.cjs; without them this FAILS. A case
   is one or more steps, and the page is loaded again between two steps. The host is
   wired the way the plugin does it: on load, after the page's own script has run. */
const fs = require('fs');
const http = require('http');
const path = require('path');
const TEMPLATE = process.env.BIBLE_SEARCH_TEMPLATE, BROWSER = process.env.BIBLE_SEARCH_BROWSER;
for (const [name, file] of Object.entries({ BIBLE_SEARCH_TEMPLATE: TEMPLATE, BIBLE_SEARCH_BROWSER: BROWSER })) {
  if (!file || !fs.existsSync(file)) {
    console.error(`NOT RUN — ${name} ${file ? 'names no file: ' + file : 'is not set'}. See the top of tests/page-places.test.cjs.`);
    process.exit(1);
  }
}
const H = require('./helpers/harness.cjs');
const { openPage } = require('./helpers/browser.cjs');
H.stubObsidian();
const T = require('../main.js').__testables;

const cases = [];
const wide = [1200, 800], phone = [375, 812];
const test = (name, steps, { sizes = [wide], ...host } = {}) => sizes.forEach((size) =>
  cases.push({ name: name + (sizes.length > 1 ? (size === phone ? ' (phone)' : ' (desktop)') : ''), steps: [].concat(steps), size, host }));
const both = { sizes: [wide, phone] };

/* Everything below runs in the page itself. */
test('five_places_are_reachable_on_phone_and_desktop', async () => {
  const on = () => [...document.querySelectorAll('#places [aria-current="page"]')].filter(seen).map((b) => b.dataset.place);
  eq([...document.querySelectorAll('#places [data-place]')].filter(seen).map((b) => b.dataset.place).filter((p) => p !== 'search'), ['home', 'read', 'notes', 'map', 'explore'], 'the five, in this order');
  for (const [p, box] of [['read', '#start'], ['notes', '#tool'], ['map', '.atlas'], ['explore', '#explore'], ['home', '#home']]) {
    go(p);
    await until(() => seen($(box)), p + ' shows');
    eq(on(), [p], 'and is marked');
    eq(document.body.dataset.place, p, 'and is where we are');
    ok(seen($(`#places [data-place="${p}"]`)), 'with the places still in sight');
  }
}, both);
test('every_old_tab_opens_from_its_new_place', async () => {
  const inExplore = { words: 'Dictionary', prayers: 'Prayers', onthisday: 'On this day', timeline: 'Timeline', churchhistory: 'Church history', topics: 'Topics', faq: 'Questions and answers', articles: 'Articles', history: 'History notes', commentary: 'Commentary', translations: 'Translations' };
  go('explore');
  eq([...document.querySelectorAll('#explore [data-exp]')].filter(seen).map((b) => b.dataset.exp).sort(), Object.keys(inExplore).sort(), 'eleven of the old tabs');
  for (const [s, name] of Object.entries(inExplore)) {
    go('explore');
    tap($(`#explore [data-exp="${s}"]`));
    ok(seen($('#tool')) && source === s, s + ' opens');
    eq($('#placeTitle').textContent, name, 'under its name');
    eq(document.body.dataset.place, 'explore', 'and Explore stays marked');
    tap($('#toolBack'));
    ok(seen($('#explore')), 'and there is a way back');
  }
  go('notes');
  eq([...document.querySelectorAll('#showMarks button')].filter(seen).map((b) => b.dataset.marks), ['all', 'notes', 'highlights', 'bookmarks'], 'both lists of marks, as one');
  tap($('#showMarks [data-marks="bookmarks"]'));
  ok(source === 'marks' && document.body.dataset.place === 'notes', 'bookmarks');
  go('search');
  ok(source === 'bible' && seen($('#q')), 'the Bible search');
  go('map');
  eq(source, 'maps', 'the map');
});
test('every_place_shows_something_without_typing', async () => {
  go('home');
  ok($('#home').innerText.trim().length > 200, 'home');
  go('read');
  ok(document.querySelectorAll('#start [data-book]').length === 66, 'reading offers all the books');
  go('search');
  ok(/John 3:16/.test($('#results').innerText), 'searching says what to type');
  for (const s of ['words', 'prayers', 'onthisday', 'timeline', 'churchhistory', 'topics', 'faq', 'articles', 'history', 'commentary', 'translations']) {
    selectSource(s);
    await until(() => (s === 'commentary' ? $('#status') : $('#results')).innerText.trim().length > 5, s);
    ok(!/Nothing/.test($('#results').innerText), s + ' has something in it');
  }
  selectSource('topics');
  tap([...document.querySelectorAll('#results [data-open="note"]')].find((a) => /Shepherding/.test(a.textContent)));
  await until(() => /crook/.test($('#reader').innerText), 'and what it lists opens');
});
test('an_old_search_never_hides_notes', async () => {
  localStorage.setItem('bs-marks', JSON.stringify(MARKS_SAMPLE)); await loadMarks();
  go('search');
  await search('shepherd');
  go('notes');
  await until(() => document.querySelectorAll('#results [data-open="verse"]').length === 3, 'every mark');
  eq($('#q').value, '', 'and an empty box');
  await search('born');
  eq(document.querySelectorAll('#results [data-open="verse"]').length, 1, 'the box filters them');
  go('explore');
  selectSource('topics');
  eq($('#q').value, '', 'nor does it follow to Explore');
  go('notes');
  await until(() => document.querySelectorAll('#results [data-open="verse"]').length === 3, 'every mark again');
  go('search');
  eq($('#q').value, 'shepherd', 'the Bible search keeps its own words');
});
test('home_on_a_new_device_offers_a_first_chapter', async () => {
  eq(document.body.dataset.place, 'home', 'it opens on Home');
  ok(/Start reading/.test($('#home h1').textContent), 'with a beginning');
  ok(/Your notes will show here/.test($('#home').innerText) && !/Recent chapters/.test($('#home').innerText), 'and no empty lists');
  const b = [...document.querySelectorAll('#home button')].find((x) => x.textContent === 'Read John 1');
  tap(b);
  await until(() => $('.reader-body .rv'), 'the chapter');
  eq($('.reader .ct').textContent, 'John 1', 'John 1 opens');
  ok(!$('.study'), 'with nothing over it');
}, both);
test('home_carries_on_from_the_verse_you_reached', [async () => {
  await openVerse('KJV', JOHN, 3);
  $('.rv[data-v="16"]').scrollIntoView({ block: 'start', behavior: 'instant' });
  await sleep(500);
  go('home');
  await until(() => /For God so loved the world/.test($('#home .hero').innerText), 'the words of the verse: ' + $('#home .hero').innerText);
  ok(/You stopped at verse 16/.test($('#home .hero').innerText), 'and where it is: ' + $('#home .hero').innerText);
  eq($('#home h1').textContent, 'John 3', 'the chapter');
}, async () => {
  await until(() => /You stopped at verse 16/.test($('#home .hero').innerText), 'still so after a restart');
  tap([...document.querySelectorAll('#home button')].find((x) => x.textContent === 'Carry on reading'));
  await until(() => $('.reader-body .rv'), 'the chapter');
  await sleep(100);
  const top = $('.rv[data-v="16"]').getBoundingClientRect().top - $('.reader-head').getBoundingClientRect().bottom;
  ok(top > -2 && top < 60, 'at that verse: ' + top);
  ok(!$('.study'), 'with no card open');
}], both);
test('home_lists_recent_chapters_and_latest_notes', async () => {
  localStorage.setItem('bs-marks', JSON.stringify(MARKS_SAMPLE)); await loadMarks();
  for (const [b, c] of [[7, 1], [7, 2], [JOHN, 1], [JOHN, 2], [JOHN, 3], [18, 23], [JOHN, 3]]) await openVerse('KJV', b, c);
  go('home');
  await until(() => /The LORD is my shepherd/.test($('#home').innerText), 'the first words of each');
  eq([...document.querySelectorAll('#home [data-recent]')].map((b) => b.querySelector('b').textContent), ['Psalm 23', 'John 2', 'John 1', 'Ruth 2', 'Ruth 1'], 'newest first, each once, without the open one');
  eq([...document.querySelectorAll('#home [data-note]')].map((b) => b.innerText.split('\n')[0]), ['John 3:3', 'Ruth 1:16'], 'notes, latest first');
  tap($('#home [data-note]'));
  await until(() => $('.rv.studying'), 'a note opens at its verse');
  eq($('.rv.studying').dataset.v, '3', 'verse 3');
  go('home');
  tap($('#home [data-place="notes"]'));
  eq(document.body.dataset.place, 'notes', 'and all of them are one press away');
}, both);
test('all_books_open_any_chapter', async () => {
  eq([...document.querySelectorAll('#home [data-book]')].map((b) => b.textContent), BOOKS, 'all 66 in order');
  tap($('#home [data-book="7"]'));
  const ch = [...document.querySelectorAll('#home [data-chapter]')];
  eq(ch.map((b) => b.textContent), ['1', '2'], 'its chapters');
  eq($('#home [data-book="7"]').getAttribute('aria-expanded'), 'true', 'said to be open');
  tap(ch[1]);
  await until(() => $('.reader .ct') && $('.reader .ct').textContent === 'Ruth 2', 'the chapter');
  tap($('[data-panel="books"]'));
  ok(seen($('#popBooks')), 'the title opens the books as well');
  eq($('#popBooks [data-chapter][aria-current]').textContent, '2', 'at the chapter being read');
  tap($('#popBooks [data-book="64"]'));
  await until(() => $('.reader .ct').textContent === 'Jude', 'a book of one chapter opens at once');
  ok(!seen($('#popBooks')), 'and the panel goes');
}, both);
test('the_reader_header_stays_in_reach_while_scrolling', async () => {
  await openVerse('KJV', JOHN, 3);
  for (const y of [400, 1200, 700, 5000]) {
    scrollTo({ top: y, behavior: 'instant' });
    await sleep(350);
    const r = $('.reader-head').getBoundingClientRect();
    ok(r.top >= 0 && r.top < 60 && r.bottom < 120, `at ${y} it is in sight: ${r.top}`);
    for (const s of ['[data-step="-1"]', '[data-step="1"]', '[data-panel="books"]', '[data-panel="tr"]', '[data-panel="aa"]']) {
      const b = $('.reader-head ' + s), q = b.getBoundingClientRect();
      ok(b.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)), `${s} can be pressed at ${y}`);
      ok(q.right <= innerWidth && q.left >= 0, 'and is on the screen');
    }
  }
}, both);
test('chapters_step_across_a_book_boundary_and_stop_at_the_ends', async () => {
  const at = () => $('.reader .ct').textContent, step = (n) => $(`[data-step="${n}"]`);
  await openVerse('KJV', 64, 1);
  tap(step(-1)); await until(() => at() === '3 John', 'back into the book before');
  tap(step(1)); await until(() => at() === 'Jude', 'and on again');
  tap([...document.querySelectorAll('.reader-foot button')].find((b) => /^Next/.test(b.textContent))); await until(() => /^Revelation/.test(at()), 'the button at the end does the same');
  await openVerse('KJV', 0, 1);
  ok(step(-1).disabled && !step(1).disabled, 'nothing before Genesis 1');
  await openVerse('KJV', 65, STRUCT[65].maxCh);
  ok(step(1).disabled && !step(-1).disabled, 'nothing after the last chapter');
  ok(![...document.querySelectorAll('.reader-foot button')].some((b) => /^Next/.test(b.textContent)), 'and no Next there');
});
test('switching_translation_keeps_the_verse', async () => {
  await openVerse('KJV', JOHN, 3);
  const verse = () => $('.rv[data-v="16"]');
  verse().scrollIntoView({ block: 'start', behavior: 'instant' });
  await sleep(500);
  const top = verse().getBoundingClientRect().top;
  tap($('[data-panel="tr"]'));
  eq([...document.querySelectorAll('#popTr [data-tr]')].map((b) => [b.dataset.tr, b.getAttribute('aria-pressed')]), [['BSB', 'false'], ['KJV', 'true']], 'the ones there are');
  tap($('#popTr [data-tr="BSB"]'));
  await until(() => /BSB/.test($('[data-panel="tr"]').textContent) && verse(), 'the other one');
  await sleep(50);
  ok(Math.abs(verse().getBoundingClientRect().top - top) < 3, `verse 16 has not moved: ${top} → ${verse().getBoundingClientRect().top}`);
  ok(!seen($('#popTr')) && !$('.study'), 'the panel is gone and no card opened');
  tap(verse()); await sleep(150);
  tap($('[data-panel="tr"]')); tap($('#popTr [data-tr="KJV"]'));
  await until(() => $('.rv.studying'), 'an open card is still open');
  eq($('.rv.studying').dataset.v, '16', 'at its verse');
}, both);
test('reading_options_apply_and_are_remembered', [async () => {
  await openVerse('KJV', JOHN, 3);
  const size = () => parseFloat(getComputedStyle($('.rvt')).fontSize), was = size(), font = getComputedStyle($('.rvt')).fontFamily;
  tap($('[data-panel="aa"]'));
  tap($('#popAa [data-size="1"]'));
  ok(size() > was && $('#popAa output').textContent === String(size()), 'larger');
  for (let i = 0; i < 6; i++) tap($('#popAa [data-size="1"]'));
  ok(size() === 27 && $('#popAa [data-size="1"]').disabled, 'up to the largest');
  for (let i = 0; i < 6; i++) tap($('#popAa [data-size="-1"]'));
  ok(size() === 16 && $('#popAa [data-size="-1"]').disabled, 'and down to the smallest');
  tap($('#popAa [data-letters="plain"]'));
  ok(getComputedStyle($('.rvt')).fontFamily !== font, 'plain letters');
  const w = $('.reader-body').getBoundingClientRect().width;
  tap($('#popAa [data-line="long"]'));
  if (innerWidth > 700) ok($('.reader-body').getBoundingClientRect().width >= w, 'longer lines');
  tap($('#popAa [data-theme-pick="dark"]'));
  eq(document.documentElement.dataset.theme, 'dark', 'dark');
}, async () => {
  await openVerse('KJV', JOHN, 3);
  eq(getComputedStyle($('.rvt')).fontSize, '16px', 'the size');
  ok(!/Gentium/.test(getComputedStyle($('.rvt')).fontFamily), 'the letters');
  eq([document.documentElement.dataset.width, document.documentElement.dataset.theme], ['full', 'dark'], 'the line length and the colours');
  tap($('[data-panel="aa"]'));
  eq([...document.querySelectorAll('#popAa [aria-pressed="true"]')].map((b) => b.textContent), ['Plain', 'Long', 'Dark'], 'and the panel says so');
}], both);
test('follow_obsidian_tracks_the_host_theme', async () => {
  const now = () => document.documentElement.dataset.theme;
  setBibleSearchTheme('dark'); eq(now(), 'dark', 'as Obsidian');
  setBibleSearchTheme('light'); eq(now(), 'light', 'and again');
  await openVerse('KJV', JOHN, 3);
  tap($('[data-panel="aa"]'));
  eq($('#popAa [data-theme-pick][aria-pressed="true"]').textContent, 'Follow Obsidian', 'which is how it starts');
  tap($('#popAa [data-theme-pick="dark"]'));
  setBibleSearchTheme('light'); eq(now(), 'dark', 'a choice made here wins');
  tap($('#popAa [data-theme-pick="obsidian"]'));
  eq([now(), localStorage.getItem('bs-theme')], ['light', null], 'until it is given back');
});
test('place_translation_and_options_survive_a_reload', [async () => {
  await openVerse('KJV', JOHN, 3);
  tap($('[data-panel="tr"]')); tap($('#popTr [data-tr="BSB"]'));
  await until(() => /BSB/.test($('[data-panel="tr"]').textContent), 'BSB');
  $('.rv[data-v="20"]').scrollIntoView({ block: 'start', behavior: 'instant' });
  await sleep(500);
}, async () => {
  await until(() => $('.reader .ct') && $('.reader .ct').textContent === 'John 3', 'the chapter is open again');
  ok(/BSB/.test($('[data-panel="tr"]').textContent), 'in the same translation');
  await sleep(100);
  const top = $('.rv[data-v="20"]').getBoundingClientRect().top - $('.reader-head').getBoundingClientRect().bottom;
  ok(top > -2 && top < 60, 'at the same verse: ' + top);
  eq(chosenTrans(), 'BSB', 'which Obsidian opens links in too');
  go('explore');
}, async () => { ok(seen($('#explore')), 'Explore'); go('notes'); }, async () => { ok(seen($('#tool')) && source === 'marks', 'My notes'); go('map'); },
async () => { await until(() => seen($('.atlas')), 'the map'); go('home'); }, async () => { ok(seen($('#home')), 'and Home'); }], both);
test('broken_or_blocked_storage_does_not_break_the_page', [async () => {
  for (const [k, v] of Object.entries({ 'bs-place': 'attic', 'bs-trans': 'XYZ', 'bs-scope': '{', 'bs-pos': '{"b":99,"c":-1,"v":"x"}', 'bs-recent': '[{"b":7},null,{"b":7,"c":2},7]', 'bs-size': '900', 'bs-letters': 'wavy', 'bs-width': '?', 'bs-theme': 'pink', 'bs-searches': '{"a":1}' })) localStorage.setItem(k, v);
}, async () => {
  ok(seen($('#home')) && /Start reading/.test($('#home').innerText), 'nonsense is not used');
  eq(chosenTrans(), TRANS[0], 'and the first translation is');
  await openVerse('KJV', JOHN, 3);
  ok(['18px', '20px'].includes(getComputedStyle($('.rvt')).fontSize), 'at the usual size');
  Storage.prototype.setItem = Storage.prototype.getItem = Storage.prototype.removeItem = () => { throw new Error('blocked'); };
  tap($('[data-panel="tr"]')); tap($('#popTr [data-tr="BSB"]'));
  await until(() => /BSB/.test($('[data-panel="tr"]').textContent), 'nothing needs the storage');
  tap($('[data-panel="aa"]'));
  tap($('#popAa [data-theme-pick="dark"]')); eq(document.documentElement.dataset.theme, 'dark', 'a colour holds for now');
  tap($('#popAa [data-size="1"]')); ok(parseFloat(getComputedStyle($('.rvt')).fontSize) > 20 - 1, 'and a size');
  go('home');
  await until(() => /John 3/.test($('#home h1').textContent), 'and the place reached');
}]);
test('a_link_from_obsidian_wins_over_the_remembered_place', [async () => { await openVerse('KJV', 7, 2); await sleep(300); }, async () => {
  /* What openPassage() does as soon as the page is there, while the page is still
     reading the chapter it remembers. */
  const r = parseRef('John 3:16');
  await openVerse(chosenTrans(), r.bi, r.ch, r.v1);
  await sleep(400);
  eq([$('.reader .ct').textContent, $('.rv.studying').dataset.v], ['John 3', '16'], 'the link');
}], { now: true });
test('the_map_opens_beside_the_menu_and_goes_back_to_the_chapter', async () => {
  await openVerse('KJV', JOHN, 3);
  $('.rv[data-v="16"]').scrollIntoView({ block: 'start', behavior: 'instant' });
  await sleep(500);
  go('map');
  await until(() => seen($('.atlas')) && $('.atlas canvas').width > 0, 'the map');
  await Atlas.usable;
  await sleep(300);                                  // the row of places slides back in
  const m = $('.atlas').getBoundingClientRect(), n = $('#places').getBoundingClientRect();
  ok(innerWidth > 700 ? m.left === n.right && m.top === 0 : m.top === n.bottom && m.left === 0, `it fills the space the menu leaves: ${[m.left, m.top, n.right, n.bottom]}`);
  ok(Math.abs(m.right - innerWidth) < 1 && Math.abs(m.bottom - innerHeight) < 1, 'all of it');
  const back = $('.atlas .at-top button');
  ok(seen(back) && back.textContent.trim() === 'Back to John 3', 'and names the way back: ' + back.textContent);
  tap(back);
  await until(() => $('.reader .ct') && $('.reader .ct').textContent === 'John 3', 'the chapter');
  await sleep(100);
  const top = $('.rv[data-v="16"]').getBoundingClientRect().top - $('.reader-head').getBoundingClientRect().bottom;
  ok(top > -2 && top < 60, 'at the verse it was left: ' + top);
  go('home'); go('map'); await sleep(50);
  eq($('.atlas .at-top button').textContent.trim(), 'Back to Home', 'from Home it goes back to Home');
  $('.atlas .at-map').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  ok(seen($('#home')), 'and Escape does the same');
}, both);
test('a_chapter_left_for_the_map_keeps_its_own_way_back', async () => {
  go('search');
  await search('sentence');
  await openVerse('KJV', JOHN, 3);
  const said = $('.reader-close').textContent;
  ok(/Back to your search/.test(said), said);
  showOnMap('book', '42,3');
  await mapShows();
  eq(mapBackSays(), 'Back to John 3', 'the map knows the chapter');
  tap($('.atlas .at-top button'));
  await until(() => $('.reader .ct') && $('.reader .ct').textContent === 'John 3', 'the chapter');
  eq($('.reader-close').textContent, said, 'which still knows the search');
  tap($('.reader-close'));
  ok(seen($('#results')) && source === 'bible' && $('#q').value === 'sentence', 'and goes back to it');
  // A chapter opened from the map, and the map opened again from there.
  go('home'); go('map');
  await openVerse('KJV', JOHN, 3);
  showOnMap('book', '42,3');
  await mapShows();
  eq(mapBackSays(), 'Back to John 3', 'the chapter that was being read');
  tap($('.atlas .at-top button'));
  await until(() => $('.reader .ct'), 'it');
  $('.reader-close').click();
  ok(seen($('#home')), 'and then where the first map was opened');
});
test('a_page_opened_at_its_top_shows_the_places', async () => {
  await openVerse('KJV', JOHN, 3);
  scrollTo({ top: 400, behavior: 'instant' });
  await until(() => document.body.classList.contains('tuck'), 'the row slides away');
  await openVerse('KJV', JOHN, 2, null, -1);
  await sleep(100);
  ok(!document.body.classList.contains('tuck'), 'and is back at the top of another chapter');
  scrollTo({ top: 400, behavior: 'instant' });
  await until(() => document.body.classList.contains('tuck'), 'away again');
  await openVerse('KJV', JOHN, 3, 1);
  await sleep(100);
  ok(scrollY <= 80 && !document.body.classList.contains('tuck'), 'and at a first verse: ' + scrollY);
}, { sizes: [phone] });
test('leaving_the_map_finds_a_list_where_it_was', async () => {
  go('search');
  await search('sentence');
  document.querySelector('#results').style.minHeight = '3000px';
  scrollTo({ top: 500, behavior: 'instant' });
  await sleep(100);
  go('map');
  await mapShows();
  const real = window.scrollTo, asked = []; window.scrollTo = (o) => { asked.push([o.top, !!$('#results [data-open]')]); real.call(window, o); };
  tap($('.atlas .at-top button'));
  await sleep(300);
  window.scrollTo = real;
  eq(asked[asked.length - 1], [500, true], 'scrolled once the list was there');
});
test('leaving_the_map_finds_the_book_still_open', async () => {
  for (const [place, id] of [['home', '#home'], ['read', '#start']]) {
    go(place);
    if (place === 'read' && !$reader.hidden) { closeReader(); showPlace('read'); }
    $(id + ' [data-book="42"]').click();
    ok($(id + ' [data-of="42"]'), 'John is open');
    go('map');
    await mapShows();
    tap($('.atlas .at-top button'));
    await until(() => seen($(id)), 'back at the books');
    eq($(id + ' [data-book="42"]').getAttribute('aria-expanded'), 'true', place + ': John is still open');
    ok($(id + ' [data-of="42"][data-chapter="3"]'), 'with its chapters');
  }
}, both);
test('the_box_of_the_maps_search_stays_while_its_lists_load', async () => {
  const real = window.bibleSearchLoadData, held = [];
  STUDY.hm = STUDY.al = 1;                         // the sample has no lists of its own
  window.bibleSearchLoadData = (id) => /^(hm|al|pl)$/.test(id) ? new Promise((yes, no) => held.push(() => no(new Error('not here')))) : real(id);
  go('map');
  await mapShows();
  tap($('.atlas [data-door="search"]'));
  await until(() => $('.at-find'), 'the search box');
  await until(() => held.length, 'its lists are asked for');
  const box = $('.at-find');
  box.focus(); box.value = 'Jerusalem'; box.dispatchEvent(new Event('input', { bubbles: true }));
  box.setSelectionRange(3, 3);
  held.forEach((f) => f());
  await sleep(200);
  ok(box.isConnected && document.activeElement === box, 'the same box, so a phone keeps its keyboard up');
  eq([box.value, box.selectionStart], ['Jerusalem', 3], 'with the words and the place in them');
  ok(/Jerusalem/.test($('.at-list').textContent), 'and what it found');
}, both);
test('old_search_words_are_marked_only_in_what_the_search_opened', async () => {
  go('search');
  await search('sentence');
  await openVerse('KJV', JOHN, 3);
  const marked = () => $('.reader-body').innerHTML.includes(highlight('sentence', ['sentence']));
  ok(marked(), 'a chapter opened from the search shows them');
  tap($('.reader-close'));
  go('home');
  await openVerse('KJV', JOHN, 3);
  ok(!marked(), 'one opened from Home does not');
  openNote('topics', 0);
  ok(!marked(), 'nor a note followed from there');
  closeReader();
  go('search');
  await search('');
  await openVerse('KJV', JOHN, 3);
  ok(!marked(), 'nor one opened after the box was emptied');
});
/* iOS 15.0 to 15.3 does not know :focus-visible, and drops every rule that names it. */
test('the_map_shows_where_the_focus_is_without_focus_visible', async () => {
  go('map'); await until(() => document.querySelectorAll('.atlas button').length > 5, 'the map is up');
  const drop = (list) => { for (let i = list.cssRules.length - 1; i >= 0; i--) { const r = list.cssRules[i]; if (/:focus-visible/.test(r.selectorText || '')) list.deleteRule(i); else if (r.cssRules && !r.selectorText) drop(r); } };
  for (const s of document.styleSheets) drop(s);
  const stops = [...document.querySelectorAll('.atlas button, .atlas a[href], .atlas input, .atlas [tabindex="0"]')].filter((e) => seen(e) && !e.disabled);
  ok(stops.length > 5, stops.length + ' stops');
  for (const e of stops) {
    e.focus(); if (document.activeElement !== e) continue;
    const o = getComputedStyle(e);
    ok(o.outlineStyle === 'solid' && parseFloat(o.outlineWidth) >= 2, `${e.className || e.tagName} “${e.textContent.trim().slice(0, 30)}” has an outline: ${o.outline}`);
  }
}, both);
test('closing_a_chapter_from_home_finds_the_book_open_and_the_focus_on_it', async () => {
  go('home');
  $('#home [data-book="42"]').click();
  const ch = $('#home [data-of="42"][data-chapter="3"]');
  ch.focus(); ch.click();
  await until(() => $('.reader .ct'), 'the chapter');
  closeReader();
  eq($('#home [data-book="42"]').getAttribute('aria-expanded'), 'true', 'John is still open');
  eq([document.activeElement.dataset.of, document.activeElement.dataset.chapter], ['42', '3'], 'on the same chapter');
});
// The small maps of a chapter and of a verse read the same places file; the map had taken that for having been opened.
test('the_map_opens_at_the_birth_of_jesus_after_a_small_map', [async () => {
  await openVerse('KJV', JOHN, 3);
  await until(() => $('.reader .at-small') , 'the box for the small map of the chapter');
  if ($('.chmap summary')) tap($('.chmap summary'));
  await until(() => $('.reader .at-small canvas') && $('.reader .at-small canvas').width > 0, 'the small map of the chapter');
  go('map');
  await until(() => seen($('.at-era-t')) && /birth of Jesus/.test($('.at-era-t').textContent), 'the birth of Jesus');
}, async () => {
  await openVerse('KJV', JOHN, 3, 23);
  tap($('#studytab-mp') || $('.study [data-tab="mp"]'));
  await until(() => $('.study .at-small canvas') && $('.study .at-small canvas').width > 0, 'the small map of a verse');
  go('map');
  await until(() => seen($('.at-era-t')) && /birth of Jesus/.test($('.at-era-t').textContent), 'the birth of Jesus again');
}], both);
test('settings_shows_only_when_the_plugin_offers_it', async () => { ok(![...document.querySelectorAll('[data-settings]')].some(seen), 'an older plugin: no button'); go('explore'); ok(![...document.querySelectorAll('[data-settings]')].some(seen), 'anywhere'); });
test('settings_opens_the_plugins_settings', async () => {
  let n = 0; window.bibleSearchOpenSettings = () => { n++; };
  if (innerWidth < 700) go('explore');
  const b = [...document.querySelectorAll('[data-settings]')].filter(seen);
  eq(b.length, 1, 'one button'); tap(b[0]); eq(n, 1, 'and it asks the plugin');
}, { ...both, settings: true });
test('touch_targets_are_44px_on_a_phone', async () => {
  localStorage.setItem('bs-marks', JSON.stringify(MARKS_SAMPLE)); await loadMarks();
  const small = (where) => [...where.querySelectorAll('button,a[href],input,select')].filter(seen).filter((e) => !e.closest('.atlas')).map((e) => {
    const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after');
    const h = Math.max(r.height, a.content !== 'none' && a.position === 'absolute' ? parseFloat(a.height) || 0 : 0);
    return h < 43.5 ? `${e.textContent.trim().slice(0, 20) || e.getAttribute('aria-label')} ${Math.round(h)}` : r.width < 43.5 && !/^(Job|Luke|Mark|Acts|Ezra|Amos|Joel|Ruth|Jude)$/.test(e.textContent.trim()) ? `${e.textContent.trim() || e.getAttribute('aria-label')} is ${Math.round(r.width)} wide` : '';
  }).filter(Boolean);
  await openVerse('KJV', JOHN, 3); eq(small(document.body), [], 'the reader');
  for (const p of ['books', 'tr', 'aa']) { tap($(`[data-panel="${p}"]`)); eq(small(document.body), [], 'panel ' + p); }
  for (const p of ['home', 'notes', 'explore', 'search']) { go(p); await sleep(100); if (p === 'home') tap($('#home [data-book="0"]')); eq(small(document.body), [], p); }
}, { sizes: [phone] });
test('church_history_and_the_map_s_own_buttons_are_44px_on_a_phone', async () => {
  const low = (l) => l.filter(seen).map((e) => [e.textContent.trim().slice(0, 24), Math.round(e.getBoundingClientRect().height)]).filter((x) => x[1] < 44);
  go('explore'); selectSource('churchhistory', true); await until(() => $('#chFamBtn'), 'the tree');
  eq(low([...$('#results').querySelectorAll('.ch-fambtn, summary')]), [], 'church history');
  Atlas.goTo('more'); go('map'); await mapShows(); await until(() => $('.atlas [data-drop="places"]'), 'More');
  eq(low([$('.atlas [data-drop="places"]'), $('.atlas [data-get="plates"]')]), [], 'the map');
}, { sizes: [phone], shelf: { places: { has: true, shown: true } } });
test('text_contrast_is_at_least_4_5_in_both_themes', async () => {
  localStorage.setItem('bs-marks', JSON.stringify(MARKS_SAMPLE)); await loadMarks();
  const lum = (c) => { const f = (x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const rgba = (s) => { const m = s.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] === undefined ? 1 : m[3]]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const ground = (e) => { const all = []; for (let x = e; x; x = x.parentElement) all.push(rgba(getComputedStyle(x).backgroundColor)); return all.reverse().reduce((g, c) => over(c, g), [255, 255, 255, 1]); };
  const low = () => {
    const bad = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      const e = n.parentElement;
      if (!n.textContent.trim() || !seen(e) || e.closest('.atlas,.chd-frame,[disabled],[aria-hidden="true"],.sr-only')) continue;
      const g = ground(e), ink = lum(over(rgba(getComputedStyle(e).color), g)), under = lum(g), r = (Math.max(ink, under) + .05) / (Math.min(ink, under) + .05);
      if (r < 4.5) bad.push(`“${n.textContent.trim().slice(0, 24)}” ${r.toFixed(2)}`);
    }
    return [...new Set(bad)];
  };
  for (const theme of ['light', 'dark']) {
    setBibleSearchTheme(theme);
    go('home'); await sleep(150); eq(low(), [], theme + ' home');
    await openVerse('KJV', JOHN, 3); eq(low(), [], theme + ' reader');
    tap($('.rv[data-v="16"]')); await sleep(200); eq(low(), [], theme + ' verse card');
    for (const p of ['books', 'tr', 'aa']) { tap($(`[data-panel="${p}"]`)); eq(low(), [], `${theme} ${p}`); }
    for (const p of ['notes', 'explore', 'search']) { go(p); await sleep(100); eq(low(), [], `${theme} ${p}`); }
    await search('verse'); eq(low(), [], theme + ' results');
    for (const s of ['words', 'prayers', 'onthisday', 'timeline', 'topics', 'commentary', 'translations']) { selectSource(s); await sleep(100); eq(low(), [], `${theme} ${s}`); }
  }
}, both);

/* ── the verse card ── */
test('a_verse_card_has_the_five_actions_and_a_note', async () => {
  localStorage.setItem('bs-marks', JSON.stringify({ v: 1, sets: MARKS.sets, hl: {}, bm: {}, nt: {} })); await loadMarks();
  await openVerse('KJV', JOHN, 3);
  tap($('.rv[data-v="16"]'));
  const card = $('.study'), named = (n) => [...card.querySelectorAll('button')].filter(seen).find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === n);
  eq($('.study h2').textContent, 'John 3:16', 'the card says which verse');
  for (const n of ['Yellow', 'Amber', 'Rose', 'Plum', 'Indigo', 'Edit colours', 'Bookmark', 'Copy', 'Compare', 'Look up', 'Close']) ok(named(n), 'a button for ' + n);
  ok(card.getAttribute('aria-label') === 'John 3:16' && /^(region|dialog)$/.test(card.getAttribute('role')), 'the card has a name');
  const x = named('Close').getBoundingClientRect();
  ok(x.width >= 44 && x.height >= 44, 'the close button is 44 px: ' + x.width + ' × ' + x.height);
  tap(named('Rose'));
  const k = verseKey(JOHN, 3, 16);
  eq([MARKS.hl[k], $('.rv[data-v="16"]').classList.contains('hl'), named('Rose').getAttribute('aria-pressed')], ['s3', true, 'true'], 'a colour');
  tap(named('Rose'));
  eq([MARKS.hl[k], named('Rose').getAttribute('aria-pressed')], [undefined, 'false'], 'pressed again it goes');
  tap(named('Amber')); tap(named('Remove highlight'));
  eq(MARKS.hl[k], undefined, 'and there is a button that takes it off');
  tap(named('Bookmark'));
  ok(MARKS.bm[k] === 1 && $('.mk-bm').getAttribute('aria-pressed') === 'true', 'a bookmark');
  const box = $('.mk-note');
  eq($(`label[for="${box.id}"]`).textContent, 'Your note on John 3:16', 'the note is labelled');
  box.value = 'So loved.'; box.dispatchEvent(new Event('input', { bubbles: true }));
  await until(() => $('.mk-said').textContent === 'Saved' && MARKS.nt[k].t === 'So loved.', 'a note saves by itself');
  tap(named('Close'));
  ok(!$('.study') && document.activeElement === $('.rv[data-v="16"] .rvn'), 'closed, the verse has the focus');
}, both);
test('colours_with_names_of_their_own_show_them', async () => {
  localStorage.setItem('bs-marks', JSON.stringify(MARKS_SAMPLE)); await loadMarks();
  await openVerse('KJV', JOHN, 3, 3);
  const b = $('.mk-pick [data-set="s1"]');
  ok(/Promises/.test(b.innerText) && b.getAttribute('aria-pressed') === 'true', 'the name a person gave is on the button: ' + b.innerText);
}, both);
test('the_card_is_at_the_side_or_a_sheet_and_the_verse_stays_in_sight', async () => {
  await openVerse('KJV', JOHN, 3);
  for (const v of [2, 16, 36]) {
    const p = $(`.rv[data-v="${v}"]`);
    p.scrollIntoView({ block: 'end', behavior: 'instant' });
    tap(p); await sleep(350);
    const c = $('.study').getBoundingClientRect(), r = p.getBoundingClientRect(), wide = innerWidth > 1000;
    if (wide) ok(c.left >= r.right && Math.round(c.right) === document.documentElement.clientWidth, 'beside the chapter');
    else ok(Math.round(c.bottom) === innerHeight && c.left === 0 && c.top >= innerHeight * .3, 'at the foot of the screen, with room above: ' + Math.round(c.top));
    ok(r.top >= $('.reader-head').getBoundingClientRect().bottom - 1 && r.bottom <= (wide ? innerHeight : c.top), `verse ${v} is in sight: ${Math.round(r.top)}–${Math.round(r.bottom)}`);
  }
}, both);
test('a_long_card_scrolls_inside_itself', async () => {
  await openVerse('KJV', JOHN, 3, 16);
  tap($('.mk-colours')); await sleep(350);
  const c = $('.study').getBoundingClientRect(), y = scrollY, b = $('.study-body');
  ok(c.top > 90 && c.bottom <= innerHeight + 1, 'it stays on the screen');
  b.scrollTop = 1e4;
  const e = $('.mk-said').getBoundingClientRect();
  ok(e.bottom <= innerHeight && scrollY === y, 'its end can be reached');
}, { sizes: [phone, [820, 700]] });
test('compare_shows_the_verse_in_every_bible', async () => {
  await openVerse('BSB', JOHN, 3, 16);
  const compare = [...document.querySelectorAll('.study button')].find((b) => b.textContent.trim() === 'Compare');
  tap(compare);
  await until(() => document.querySelectorAll('.cmp section').length === 2 && !/Loading/.test($('.cmp').textContent), 'both Bibles');
  const [a, b] = document.querySelectorAll('.cmp section');
  ok(/Berean Standard Bible/.test(a.textContent) && /reading now/.test(a.textContent) && /one and only Son/.test(a.textContent), 'the one being read is first');
  ok(/King James Version/.test(b.textContent) && /only begotten Son/.test(b.textContent), 'then the other');
  eq(document.querySelectorAll('.cmp .scr').length, 2, 'one verse of each');
  eq($('.study h2').textContent, 'Compare John 3:16', 'under its name');
  eq([scope, readTrans, Object.keys(_dcache)], ['BSB', 'BSB', ['BSB']], 'and the other Bible is let go again');
  tap($('.study-up'));
  ok($('.mk-note') && document.activeElement.textContent.trim() === 'Compare', 'back, at the button it came from');
  tap(document.activeElement);
  await until(() => $('[data-readin="KJV"]'), 'again');
  eq($('[data-readin="KJV"]').textContent, 'Read the chapter in KJV', 'a way into the chapter');
  tap($('[data-readin="KJV"]'));
  await until(() => curNav.t === 'KJV' && $('.rv.studying'), 'the chapter in the other Bible');
  eq($('.rv.studying').dataset.v, '16', 'at the same verse');
}, both);
test('compare_says_when_a_bible_leaves_the_verse_out', async () => {
  await openVerse('KJV', JOHN, 2, 25);
  tap([...document.querySelectorAll('.study button')].find((b) => b.textContent.trim() === 'Compare'));
  await until(() => /not in this Bible/.test($('.cmp section:last-child').textContent), 'it says so');
  ok(!$('[data-readin="KJV"]'), 'and the one being read offers no way to itself');
});
test('look_up_finds_the_words_behind_the_verse', async () => {
  await openVerse('KJV', JOHN, 3, 16);
  tap([...document.querySelectorAll('.study button')].find((b) => b.textContent.trim() === 'Look up'));
  await until(() => document.querySelectorAll('.lk-pick button').length >= 3, 'the words of the verse');
  const words = [...document.querySelectorAll('.lk-pick button')].map((b) => b.textContent);
  ok(words.includes('God') && words.includes('loved') && !words.includes('the'), 'the ones that carry meaning: ' + words);
  ok(/θεός/.test($('.lk-word').textContent) && /a deity/.test($('.lk-word').textContent), 'the plainest word first, with what it means: ' + $('.lk-word').textContent);
  tap([...document.querySelectorAll('.lk-pick button')].find((b) => b.textContent === 'loved'));
  await until(() => /ἀγαπάω/.test($('.lk').textContent), 'the Greek word');
  ok(/agapáō/.test($('.lk').textContent) && /to love/.test($('.lk').textContent), 'how it sounds and what it means');
  ok(!/אָהַב/.test($('.lk').textContent), 'a New Testament verse looks in the Greek');
  tap([...document.querySelectorAll('.lk-pick button')].find((b) => b.textContent === 'world'));
  await until(() => /κόσμος/.test($('.lk').textContent), 'another word');
  await openVerse('KJV', 18, 23, 1);
  tap([...document.querySelectorAll('.study button')].find((b) => b.textContent.trim() === 'Look up'));
  await until(() => $('.lk-pick button'), 'an Old Testament verse');
  tap([...document.querySelectorAll('.lk-pick button')].find((b) => b.textContent === 'shepherd'));
  await until(() => /רָעָה/.test($('.lk').textContent), 'looks in the Hebrew');
}, both);
test('verses_are_reached_marked_and_left_by_keyboard', async () => {
  const press = (key, extra) => { const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra }); document.activeElement.dispatchEvent(e); return e; };
  await openVerse('KJV', JOHN, 3);
  const stops = [...document.querySelectorAll('.rvn')].filter((b) => b.tabIndex === 0);
  eq(stops.map((b) => b.textContent), ['1'], 'one stop for the whole chapter');
  stops[0].focus();
  press('ArrowDown'); press('ArrowDown'); press('ArrowUp'); press('ArrowDown');
  const n = document.activeElement;
  eq([n.textContent, n.tabIndex, stops[0].tabIndex], ['3', 0, -1], 'up and down move between the verses');
  ok(/^Verse 3\b/.test(n.getAttribute('aria-label')) && n.getAttribute('aria-expanded') === 'false', 'a verse says its number: ' + n.getAttribute('aria-label'));
  n.click();
  eq(n.getAttribute('aria-expanded'), 'true', 'it says it is open');
  ok($('.study').contains(document.activeElement), 'and the focus is in the card');
  tap($('.mk-pick [data-set]')); tap($('.mk-bm'));
  ok(/highlighted yellow/i.test(n.getAttribute('aria-label')) && /bookmarked/.test(n.getAttribute('aria-label')), 'it says how it is marked: ' + n.getAttribute('aria-label'));
  tap([...document.querySelectorAll('.study button')].find((b) => b.textContent.trim() === 'Compare'));
  press('Escape');
  ok($('.study .mk-note'), 'Escape leaves the comparison first');
  press('Escape');
  ok(!$('.study') && document.activeElement === n && !$('#reader').hidden, 'then the card, back at the verse');
  eq(n.getAttribute('aria-expanded'), 'false', 'which is closed');
  press('Escape');
  ok($('#reader').hidden, 'and then the chapter');
}, both);
test('the_arrow_keys_keep_the_verse_clear_of_the_sheet', async () => {
  await openVerse('KJV', JOHN, 3, 10);
  await sleep(100);
  const n = $('.rv[data-v="10"] .rvn'); n.focus();
  for (let i = 0; i < 5; i++) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  const r = $('.rv[data-v="15"]').getBoundingClientRect();
  ok(document.activeElement.textContent === '15' && r.bottom <= $('.study').getBoundingClientRect().top, 'verse 15 is above it');
}, { sizes: [phone] });

/* Real words where a case needs them; null is a verse that Bible leaves out. The dictionary's rows are Strong's. */
const REAL = {
  KJV: { 'John 3': { 16: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.' },
    'Psalms 23': { 1: 'The LORD is my shepherd; I shall not want.' } },
  BSB: { 'John 3': { 16: 'For God so loved the world that He gave His one and only Son, that everyone who believes in Him shall not perish but have eternal life.' },
    'John 2': { 25: null }, 'Psalms 23': { 1: 'The LORD is my shepherd; I shall not want.' } },
};
const LEX = [
  ['H157', 'אָהַב', 'ʼâhab', 'aw-hab', 'to have affection for', '(be-)love(-d, -ly, -r), like, friend', 'a primitive root', ''],
  ['H7462', 'רָעָה', 'râʻâh', 'raw-aw', 'to tend a flock; i.e. pasture it', 'feed(-er), herdman, keep (sheep), pastor, shepherd', 'a primitive root', 'to pasture, tend, graze'],
  ['G25', 'ἀγαπάω', 'agapáō', 'ag-ap-ah-o', 'to love (in a social or moral sense)', '(be-)love(-ed)', 'perhaps from ἄγαν', ''],
  ['G2316', 'θεός', 'theós', 'theh-os', 'figuratively, a magistrate; by Hebraism, very', 'X exceeding, God, god(-ly, -ward).', 'of uncertain affinity; a deity, especially (with G3588) the supreme Divinity', ''],
  ['G2318', 'θεοσεβής', 'theosebḗs', 'theh-os-eb-ace', 'reverent of God, i.e. pious', 'worshipper of God.', 'from G2316 and G4576', ''],
  ['G2889', 'κόσμος', 'kósmos', 'kos-mos', 'orderly arrangement, i.e. decoration; by implication, the world', 'adorning, world', 'probably from the base of κομίζω', ''],
];

test('enter_opens_a_reference', async () => {
  go('search');
  const ask = async (q) => { $q.focus(); $q.value = q; $q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await sleep(400); };
  await ask('john 3 16');
  await until(() => !$reader.hidden && $('.study'), 'the verse opens');
  eq([curNav.bi, curNav.ch, $('.rv.target').dataset.v], [JOHN, 3, '16'], 'the one that was typed');
  tap($('.reader-close'));
  ok($reader.hidden && $q.value === 'john 3 16', 'and the way back is to the search');
  await ask('Psalm 23');
  await until(() => !$reader.hidden, 'a chapter opens');
  eq([curNav.bi, curNav.ch, !!$('.study')], [18, 23, false], 'with no verse picked');
  go('search');
  for (const q of ['Psalm 199', 'John 3:99', 'shepherd']) {
    await ask(q);
    ok($reader.hidden, q + ' stays in the search');
  }
}, both);
test('typing_a_reference_shows_the_verse_at_once', async () => {
  go('search');
  $q.value = 'John 3:16'; await run();
  ok($reader.hidden && /For God so loved the world/.test($res.textContent), 'the verse is there without opening anything');
  ok(/Read John 3/.test($res.textContent) && /Open in Obsidian/.test($res.textContent), 'with the chapter and the note a tap away');
}, both);
test('no_exact_match_shows_the_closest_verses_and_says_so', async () => {
  go('search');
  for (const [t, words] of [['BSB', /For God so loved the world/], ['KJV', /only begotten Son/]]) {
    scope = t;
    $q.value = 'for god so loved the earth'; await run();
    ok(/come close/i.test($('#status').textContent) && /No verse has all of those words/.test($('#status').textContent), t + ' says they are only close: ' + $('#status').textContent);
    const first = $res.querySelector('.hit-verse');
    ok(words.test(first.textContent), t + ' finds the verse: ' + first.textContent);
    ok(/5 of 6 words match/.test(first.textContent), 'and says how close: ' + first.textContent);
    eq([...first.querySelectorAll('mark')].map((m) => m.textContent.toLowerCase()).slice(0, 4), ['for', 'god', 'so', 'loved'], 'the words that match are marked');
  }
}, both);
test('a_misspelt_word_finds_the_right_one', async () => {
  go('search');
  for (const [t, bad, good] of [['BSB', 'shepard', 'shepherd'], ['KJV', 'shepard', 'shepherd'], ['BSB', 'beleives', 'believes'], ['KJV', 'beleiveth', 'believeth']]) {
    scope = t;
    $q.value = bad; await run();
    ok($('#status').textContent.includes('“' + good + '”') && $('#status').textContent.includes('No verse has “' + bad + '”'), `${t} ${bad}: ${$('#status').textContent}`);
    ok(new RegExp(good, 'i').test($res.querySelector('.hit-verse mark').textContent), 'the verses have the right word');
  }
  $q.value = 'the lord is my shepard'; await run();
  ok(/“the lord is my shepherd”/.test($('#status').textContent) && $res.querySelectorAll('.hit-verse').length === 1, 'a phrase with one slip: ' + $('#status').textContent);
});
test('nothing_close_says_what_to_do_next', async () => {
  go('search');
  scope = 'BSB';
  $q.value = 'zebra crossing'; await run();
  ok(/Nothing close to “zebra crossing” in the BSB/.test($('#status').textContent), $('#status').textContent);
  const press = (re) => tap([...$res.querySelectorAll('button')].find((b) => re.test(b.textContent)));
  press(/Search the KJV/);
  await until(() => /in the KJV/.test($('#status').textContent), 'the other Bible is searched');
  eq([scope, $q.value], ['KJV', 'zebra crossing'], 'with the same words');
  press(/Choose a book/);
  ok(seen($('#start')), 'or the books');
}, both);
test('exact_matches_are_never_mixed_with_close_ones', async () => {
  go('search');
  scope = 'BSB';
  $q.value = 'loved world'; await run();
  ok(/^1 verse has all these words/.test($('#status').textContent) && !/close/.test($('#status').textContent), $('#status').textContent);
  eq($res.querySelectorAll('.hit-verse').length, 1, 'only the verse that has them');
});
test('a_close_match_waits_until_the_typing_rests', async () => {
  go('search');
  scope = 'BSB';
  let asked = 0; const real = closeVerses; closeVerses = (...a) => { asked++; return real(...a); };
  const text = 'for god so loved the earth';
  for (let i = 20; i <= text.length; i++) { $q.value = text.slice(0, i); $q.dispatchEvent(new Event('input', { bubbles: true })); await sleep(190); }
  eq(asked, 0, 'nothing is looked for between the letters');
  await until(() => /come close/i.test($('#status').textContent), 'then the close verses come by themselves');
  eq(asked, 1, 'once');
  closeVerses = real;
});
test('your_own_notes_are_found_by_the_search', async () => {
  await openVerse('BSB', JOHN, 3, 3);
  const box = $('.mk-note'); box.value = 'Read this at the graveside'; box.dispatchEvent(new Event('input', { bubbles: true })); await sleep(700);
  go('search');
  $q.value = 'graveside'; await run();
  const own = $('#res .own') || $('.own');
  ok(own && /Your notes/.test(own.textContent) && /John 3:3/.test(own.textContent) && own.querySelector('mark').textContent === 'graveside', 'a word from a note');
  tap(own.querySelector('button'));
  await until(() => !$reader.hidden && $('.study'), 'opens its verse');
  eq([curNav.ch, $('.rv.target').dataset.v], [3, '3'], 'the right one');
}, both);

/* ── My notes ── */
test('a_card_that_fills_late_does_not_cover_its_verse', async () => {
  renderStudyBody = async (box) => { box.innerHTML = '<p>Loading…</p>'; await sleep(300); box.innerHTML = '<div style="height:700px">Late</div>'; };
  await openVerse('KJV', JOHN, 3, 16);
  await sleep(700);
  const verse = $('.rv.studying').getBoundingClientRect(), sheet = $('.study').getBoundingClientRect();
  ok(sheet.height > 300, 'the sheet has grown: ' + sheet.height);
  ok(verse.bottom <= sheet.top + 1, `the verse is still above it: ${verse.bottom} against ${sheet.top}`);
}, { sizes: [phone] });
test('two_verses_wanted_from_one_bible_both_arrive', async () => {
  setReadTrans('KJV');
  await openVerse('KJV', JOHN, 3, 16);
  const real = window.bibleSearchLoadData;
  window.bibleSearchLoadData = async (id) => { await sleep(80); return real(id); };
  const got = await Promise.all([verseIn('BSB', JOHN, 3, 16), verseIn('BSB', 7, 1, 16), verseIn('BSB', JOHN, 3, 17)].map((p) => p.catch((e) => 'failed: ' + e.message)));
  ok(got.every((x) => x && !/^failed/.test(x)), JSON.stringify(got));
});
test('enter_on_a_reference_does_not_follow_someone_who_has_left', async () => {
  go('search');
  await search('John 3:16');
  const real = run; run = async () => { await sleep(200); };
  $('#q').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await sleep(30);
  go('home');
  await sleep(500);
  run = real;
  ok($reader.hidden && seen($('#home')), 'Home stays');
}, both);
test('the_dictionary_opened_from_a_verse_leads_back_to_it', async () => {
  go('search');
  await openVerse('KJV', JOHN, 3, 16);
  await until(() => $('.study [data-sub="words"]'), 'the card');
  await toDictionary();
  ok(/John 3/.test($('#toolBack').textContent), 'the way back is named: ' + $('#toolBack').textContent);
  tap($('#toolBack'));
  await until(() => !$reader.hidden && $('.study'), 'the chapter and its card');
  eq([$('.reader .ct').textContent, $('.rv.studying').dataset.v], ['John 3', '16'], 'at the same verse');
  await until(() => document.activeElement === $('.rv.studying .rvn'), 'with the keyboard on it');
  tap($('.study-close')); closeReader();
  eq(document.body.dataset.place, 'search', 'and behind it what was there before');
  go('explore'); selectSource('words', true);
  ok(/Explore/.test($('#toolBack').textContent), 'from Explore it goes back to Explore');
}, both);
test('two_trips_to_the_dictionary_and_a_map_behind_them_all_lead_back', async () => {
  go('map'); await mapShows();
  await openVerse('KJV', JOHN, 3, 16);
  await until(() => $('.study [data-sub="words"]'), 'the card');
  await toDictionary();
  await openVerse('KJV', 7, 1, 16);
  await until(() => $('.study [data-sub="words"]'), 'the second card');
  await toDictionary();
  ok(/Ruth 1/.test($('#toolBack').textContent), 'back to the second verse first');
  tap($('#toolBack'));
  await until(() => !$reader.hidden && $('.study'), 'Ruth');
  tap($('.study-close')); closeReader();
  ok(source === 'words' && /John 3/.test($('#toolBack').textContent), 'then the dictionary still leads to the first: ' + $('#toolBack').textContent);
  tap($('#toolBack'));
  await until(() => !$reader.hidden && $('.reader .ct').textContent === 'John 3' && $('.study'), 'John 3');
  tap($('.study-close')); closeReader();
  eq([document.body.dataset.place, mapBackSays()], ['map', 'Back to Home'], 'and behind that the map, with its own way back');
}, both);
test('a_bible_that_is_slow_to_arrive_holds_up_only_itself', async () => {
  setReadTrans('KJV');
  await openVerse('KJV', JOHN, 3, 16);
  const real = window.bibleSearchLoadData; let on;
  window.bibleSearchLoadData = async (id) => { await new Promise((f) => { on = f; }); return real(id); };
  const slow = verseIn('BSB', JOHN, 3, 16);
  await sleep(30);
  ok(await Promise.race([verseIn('KJV', JOHN, 3, 16), sleep(300)]), 'the Bible being read answers at once');
  on(); ok(await slow, 'and the slow one when it comes');
});
test('the_tab_of_the_card_that_is_on_can_be_seen', async () => {
  const real = studyTabsFor;
  studyTabsFor = (bi) => real(bi).slice(0, 1).concat([['a1', 'A long tab'], ['a2', 'Another long tab'], ['a3', 'One more long tab'], ['a4', 'The last tab']]);
  renderStudyBody = async (box) => { box.textContent = 'x'; };
  studyTab = 'a4';
  await openVerse('KJV', JOHN, 3, 16);
  await sleep(400);
  const on = $('.study-tabs [aria-selected="true"]').getBoundingClientRect(), strip = $('.study-tabs').getBoundingClientRect();
  ok(on.right <= strip.right + 1 && on.left >= strip.left - 1, `${on.left} to ${on.right} within ${strip.left} to ${strip.right}`);
}, { sizes: [phone] });
test('my_notes_is_one_list_newest_first_with_filters', async () => {
  const k = (b, c, v) => (b * 256 + c) * 256 + v, day = 864e5, now = Date.now(), noon = new Date(); noon.setHours(12, 0, 0, 0);
  const both = k(JOHN, 3, 16), hl = k(18, 23, 1), bm = k(7, 1, 16), nt = k(JOHN, 3, 3), old = k(JOHN, 3, 17), gone = k(JOHN, 3, 19);
  localStorage.setItem('bs-marks', JSON.stringify({ v: 1, sets: [{ id: 's1', name: 'Promises', color: '#e0b34a' }],
    hl: { [both]: 's1', [hl]: 's1', [old]: 's1' }, bm: { [both]: 1, [bm]: 1 }, nt: { [nt]: { t: 'Born again.\nA second line.', m: +noon - day } } }));
  await loadMarks();
  // The device's own copy never brings dates with it; the notes in the vault do.
  Object.assign(MARKS.changed, { hl: { [both]: now - 9 * day, [hl]: now - 40 * day, [gone]: now }, bm: { [both]: now, [bm]: now - 20 * day } });
  go('notes');
  const items = () => [...document.querySelectorAll('#results [data-open="verse"]')], refs = () => items().map((e) => e.querySelector('.mkx-ref').textContent);
  await until(() => items().length, 'the list');
  eq(refs(), ['John 3:16', 'John 3:3', 'Ruth 1:16', 'Psalm 23:1', 'John 3:17'], 'each verse once, the newest mark first, the ones without a date last');
  const item = (n) => items()[n].textContent;
  ok(/Today/.test(item(0)) && /Promises/.test(item(0)) && /Bookmark/.test(item(0)) && /For God so loved the world|begotten Son/.test(item(0)), 'a verse with two marks says both: ' + item(0));
  ok(/Yesterday/.test(item(1)) && /Born again\./.test(item(1)) && /Note/.test(item(1)), 'a note, in full: ' + item(1));
  ok(/\d+ [A-Z][a-z]+/.test(items()[2].querySelector('.mkx-when').textContent), 'older ones have their date');
  ok(!items()[4].querySelector('.mkx-when').textContent, 'and one that was never dated has none');
  const show = async (n) => { tap($(`#showMarks [data-marks="${n}"]`)); await sleep(150); return refs(); };
  eq($('#showMarks').getAttribute('role') + $('#showMarks').getAttribute('aria-label'), 'groupShow', 'the filter has a name');
  eq(await show('notes'), ['John 3:3'], 'notes');
  eq(await show('highlights'), ['John 3:16', 'Psalm 23:1', 'John 3:17'], 'highlights, by their own date');
  eq(await show('bookmarks'), ['John 3:16', 'Ruth 1:16'], 'bookmarks');
  eq([...document.querySelectorAll('#showMarks [aria-pressed="true"]')].map((b) => b.dataset.marks), ['bookmarks'], 'the one that is on says so');
  tap(items()[1]);
  await until(() => !$reader.hidden && $('.study'), 'an entry opens its verse');
  tap($('.reader-close'));
  await until(() => items().length === 2, 'and the way back is to the same list');
  go('home'); go('notes');
  await until(() => items().length === 5, 'opened from the menu it shows everything again');
  if (innerWidth < 700) ok($('#showMarks').getBoundingClientRect().width > innerWidth - 60, 'the filter is as wide as the phone');
}, both);
test('nothing_marked_yet_says_how_to_begin', async () => {
  localStorage.setItem('bs-marks', JSON.stringify({ v: 1, sets: [], hl: {}, bm: {}, nt: {} })); await loadMarks();
  go('notes'); await sleep(100);
  ok(/tap a verse|click a verse/i.test($('#results').textContent), $('#results').textContent);
  tap($('#showMarks [data-marks="bookmarks"]')); await sleep(100);
  ok(/bookmark/i.test($('#results').textContent), 'each filter says its own: ' + $('#results').textContent);
}, both);

/* ── what is not in the vault yet, and what is ── The plugin says which Bibles and extras
   there are; the page offers them where a reader would look. */
test('explore_offers_what_is_not_there_with_its_size', async () => {
  go('explore');
  const off = () => [...document.querySelectorAll('#explore .off')].filter(seen);
  eq(off().map((e) => e.querySelector('b').textContent), ['Dictionary', 'Prayers', 'On this day', 'Church history'], 'the extras that are not there');
  ok(!$('#explore [data-exp="words"]') && !$('#explore [data-exp="timeline"]'), 'none of them opens, and what cannot be had is not named');
  const b = $('#explore [data-get="words"]');
  eq([b.textContent.trim(), b.getAttribute('aria-label')], ['3.1 MB', 'Download Dictionary, 3.1 MB'], 'the button says how large');
  ok(b.getBoundingClientRect().height >= (innerWidth < 700 ? 44 : 36), 'and is easy to press');
  let end; ADD = (key, say) => { ADDED.push(key); say('Downloading…'); return new Promise((r) => { end = r; }); };
  tap(b);
  await until(() => /Downloading…/.test(off()[0].textContent), 'it says what is going on');
  ok(!$('#explore [data-get="words"]'), 'and cannot be pressed twice');
  go('home'); go('explore');
  ok(/Downloading…/.test(off()[0].textContent), 'also after looking elsewhere');
  end({ done: false, message: 'There is no internet connection. Nothing is lost.' });
  await until(() => /no internet connection/.test(off()[0].textContent), 'why it stopped');
  eq($('#explore [data-get="words"]').textContent.trim(), 'Try again', 'and what to do');
  ADD = async (key) => { ADDED.push(key); return { done: false, message: '' }; };
  tap($('#explore [data-get="words"]'));
  await until(() => $('#explore [data-get="words"]').textContent.trim() === '3.1 MB', 'stopped by the reader: as it was');
  eq(ADDED, ['words', 'words'], 'asked for twice');
}, { ...both, bare: true, shelf: {} });
test('an_older_plugin_or_none_offers_nothing_it_cannot_do', async () => {
  go('explore');
  ok(!$('#explore .off') && !$('[data-get]'), 'no download');
  go('map'); await sleep(100);
  ok(/not in your vault yet/.test($('#results').textContent) && !$('[data-get]'), $('#results').textContent);
}, { bare: true });
test('an_extra_switched_off_is_not_listed_as_missing', async () => {
  go('explore');
  const b = $('#explore [data-get="prayers"]');
  eq(b.textContent.trim(), 'Show', 'it is there, and can be shown again');
}, { bare: true, shelf: { prayers: { has: true, shown: false } } });
test('the_map_that_is_not_there_can_be_had_from_the_map', async () => {
  go('map');
  await until(() => $('#results [data-get="places"]'), 'the button');
  ok(/The maps are not in your vault yet/.test($('#results').textContent), 'in words');
  eq($('#results [data-get="places"]').textContent.trim(), 'Download, 1.7 MB', 'with the size');
  tap($('#results [data-get="places"]')); await sleep(50);
  eq(ADDED, ['places'], 'asked of the plugin');
}, { ...both, bare: true, shelf: {} });
test('the_dictionary_that_is_not_there_can_be_had_from_a_verse', async () => {
  await openVerse('KJV', JOHN, 3, 16);
  tap($('.study [data-sub="words"]'));
  await until(() => $('.study [data-get="words"]'), 'the button');
  ok(/not in your vault yet/.test($('.study-body').textContent), 'in words');
  eq($('.study [data-get="words"]').textContent.trim(), 'Download, 3.1 MB', 'with the size');
}, { ...both, bare: true, shelf: {} });
test('compare_offers_the_bibles_that_are_not_there', async () => {
  await openVerse('KJV', JOHN, 3, 16);
  tap($('.study [data-sub="compare"]'));
  await until(() => document.querySelectorAll('.cmp section').length === 3 && !/Loading/.test($('.cmp').textContent), 'three Bibles');
  const last = document.querySelectorAll('.cmp section')[2];
  ok(/World English Bible/.test(last.textContent) && /Not in your vault yet/.test(last.textContent), last.textContent);
  eq(last.querySelector('[data-get="WEB"]').textContent.trim(), 'Download, 9 MB', 'with the size');
  tap(last.querySelector('[data-get="WEB"]')); await sleep(50);
  eq(ADDED, ['WEB'], 'asked of the plugin');
}, { ...both, shelf: {} });
test('what_is_there_can_be_removed_where_it_is_used', async () => {
  go('explore'); selectSource('prayers', true);
  await until(() => seen($('#own')), 'the line at the foot');
  ok(/In your vault, 0\.1 MB/.test($('#own').textContent), $('#own').textContent);
  tap($('#own [data-drop]')); await sleep(50);
  eq(DROPPED, ['prayers'], 'the plugin is asked, and asks again itself');
  selectSource('topics'); ok(!seen($('#own')), 'a reader’s own notes have no such line');
  selectSource('bible'); ok(!seen($('#own')), 'nor has the search');
}, { ...both, shelf: { prayers: { has: true, shown: true } } });
test('the_maps_of_the_map_can_be_added_and_removed', async () => {
  Atlas.goTo('more'); go('map'); await mapShows();
  await until(() => $('.atlas [data-get="plates"]'), 'old maps that are not there');
  ok(/Old maps/.test($('.atlas [data-shelf="plates"]').parentNode.textContent), 'named');
  eq($('.atlas [data-get="plates"]').textContent.trim(), 'Download, 5.7 MB', 'with the size');
  tap($('.atlas [data-get="plates"]')); await sleep(50);
  eq(ADDED, ['plates'], 'asked of the plugin');
  tap($('.atlas [data-drop="places"]')); await sleep(50);
  eq(DROPPED, ['places'], 'and the maps can go');
}, { ...both, shelf: { places: { has: true, shown: true } } });

/* ── when something cannot be read ── */
test('a_file_that_cannot_be_read_is_said_plainly_everywhere', async () => {
  const real = window.bibleSearchLoadData, RAW = /ENOENT|\.json|\/vault|payload|JSON|undefined/;
  const broken = [async () => { throw new Error("ENOENT: no such file or directory, open '/vault/Bible/search-data/x.json'"); }, async () => '{"half'];
  for (const load of broken) {
    window.bibleSearchLoadData = load; Object.keys(_dcache).forEach((k) => delete _dcache[k]); Object.keys(_pcache).forEach((k) => delete _pcache[k]);
    go('search'); await search('shepherd');
    await until(() => $('#results .fault'), 'the search says so');
    ok(!RAW.test(document.body.innerText), 'in words: ' + $('#results').textContent);
    ok(/King James|KJV|Berean|BSB/.test($('#results').textContent) && /sync/.test($('#results').textContent), 'which Bible, and why it may be: ' + $('#results').textContent);
    await openVerse('KJV', JOHN, 3, null);
    await until(() => $('#reader .fault'), 'the reader says so');
    ok(!RAW.test($('#reader').innerText), $('#reader').innerText);
    closeReader();
    go('explore'); selectSource('words'); await search('love');
    await until(() => $('#results .fault'), 'the dictionary says so');
    ok(!RAW.test($('#results').innerText) && /dictionary/i.test($('#results').innerText), $('#results').innerText);
  }
  window.bibleSearchLoadData = real;
  tap($('#results .fault [data-retry]'));
  await until(() => !$('#results .fault') && /love/i.test($('#results').textContent), 'and Try again tries again');
  window.bibleSearchLoadData = broken[0]; Object.keys(_dcache).forEach((k) => delete _dcache[k]);
  await openVerse('KJV', JOHN, 3, null);
  window.bibleSearchLoadData = real;
  tap($('#reader .fault [data-retry]'));
  await until(() => $('.rv[data-v="16"]'), 'in the reader too');
}, both);
test('words_the_plugin_wrote_for_the_reader_are_shown_as_they_are', async () => {
  window.bibleSearchLoadData = async () => { throw Object.assign(new Error('The King James Version could not be found in this vault. It may still be syncing.'), { plain: true }); };
  go('search'); await search('shepherd');
  await until(() => /could not be found in this vault/.test($('#results').textContent), 'as written');
});
test('a_map_that_cannot_be_read_can_be_tried_again', async () => {
  const real = window.bibleSearchLoadData;
  window.bibleSearchLoadData = async () => { throw new Error('ENOENT /vault/mp.json'); };
  go('map');
  await until(() => $('#results .fault'), 'said');
  ok(!/ENOENT|json/.test($('#results').innerText), $('#results').innerText);
  window.bibleSearchLoadData = real;
  tap($('#results .fault [data-retry]'));
  await mapShows();
});
test('marks_that_cannot_be_read_or_saved_are_said_plainly', async () => {
  window.bibleSearchLoadMarks = async () => { throw new Error('ENOENT /vault/marks.json'); };
  await loadMarks();
  ok(marksFrozen && !/ENOENT|json/.test(marksFrozen) && /could not be read/.test(marksFrozen) && /sync/.test(marksFrozen), marksFrozen);
  window.bibleSearchLoadMarks = async () => null; await loadMarks();
  window.bibleSearchSaveMarks = Object.assign(async () => { throw new Error('EACCES /vault/marks.json'); }, { merges: true });
  const said = await flushMarks();
  ok(said && !/EACCES|json/.test(said) && /could not be saved/.test(said), said);
});

/* ── the page is made again while it is being read ── */
test('the_page_comes_back_to_where_it_was', [async () => {
  await openVerse('BSB', JOHN, 3, 16);
  tap($('.study [data-sub="compare"]'));
  await until(() => $('.cmp'), 'comparing');
  sessionStorage.setItem('was', bibleSearchWhere());
}, async () => {
  await until(() => !$reader.hidden && $('.study .cmp'), 'the same verse, still comparing');
  eq([curNav.t, curNav.ch, $('.rv.studying').dataset.v], ['BSB', 3, '16'], 'in the same Bible');
  go('explore'); selectSource('words', true); await search('love');
  sessionStorage.setItem('was', bibleSearchWhere());
}, async () => {
  await until(() => seen($('#tool')) && source === 'words' && $q.value === 'love', 'a list, with what was typed');
  go('explore'); sessionStorage.setItem('was', bibleSearchWhere());
}, async () => {
  await until(() => seen($('#explore')), 'a place');
  Atlas.goTo('more'); go('map'); await mapShows();
  await until(() => $('.at-sheet h2') || $('.atlas h2'), 'More');
  sessionStorage.setItem('was', bibleSearchWhere());
}, async () => {
  await mapShows();
  await until(() => /Sources/.test($('.atlas').textContent) && seen([...document.querySelectorAll('.atlas h2')].find((h) => h.textContent === 'More')), 'and the map with its panel');
  sessionStorage.setItem('was', '{"place":"nonsense","read":{"b":999}}');
}, async () => { await sleep(100); ok(['home', 'start', 'explore', 'tool'].some((b) => seen(document.getElementById(b))) || !$reader.hidden, 'nonsense still opens the page'); }], { ...both, back: true });
test('a_note_being_written_is_not_interrupted', async () => {
  eq(bibleSearchBusy(), false, 'nothing is being written');
  await openVerse('KJV', JOHN, 3, 16);
  await until(() => $('.study .mk-note'), 'the card');
  $('.study .mk-note').focus();
  eq(bibleSearchBusy(), true, 'the note is in use');
  $('.study .mk-note').blur();
  eq(bibleSearchBusy(), false, 'and no longer');
});
test('a_choice_made_in_the_settings_shows_at_once', async () => {
  await openVerse('KJV', JOHN, 3, null);
  await until(() => $('.rv'), 'reading');
  localStorage.setItem('bs-size', '27'); localStorage.setItem('bs-theme', 'dark'); localStorage.setItem('bs-trans', 'BSB');
  bibleSearchReadingChanged();
  eq([getComputedStyle(document.documentElement).getPropertyValue('--fs').trim(), document.documentElement.dataset.theme], ['27px', 'dark'], 'size and colours');
  await until(() => curNav.t === 'BSB', 'and the translation');
  localStorage.removeItem('bs-theme'); bibleSearchReadingChanged();
  eq(document.documentElement.dataset.theme, 'light', 'back to following');
});

/* ── small things that were not true ── */
test('on_this_day_says_when_today_has_nothing', async () => {
  const day = otdTodayKey(), all = otd();
  delete all[day]; otdKeys = null;
  go('explore');
  ok(/^Next entry: \d+ [A-Z][a-z]+$/.test($('#explore [data-exp="onthisday"] small').textContent), $('#explore [data-exp="onthisday"] small').textContent);
  selectSource('onthisday');
  ok(/Nothing is listed for \d+ [A-Z][a-z]+\. The next entry is \d+ [A-Z][a-z]+\./.test($('#status').textContent), $('#status').textContent);
  all[day] = Object.values(all)[0]; otdKeys = null;
  selectSource('topics'); selectSource('onthisday');
  ok(/^Today/.test($('#status').textContent), $('#status').textContent);
  go('explore'); ok(/^Today: /.test($('#explore [data-exp="onthisday"] small').textContent), 'and Explore says what');
});
test('the_foot_of_explore_is_true_and_plain', async () => {
  go('explore');
  const about = $('#explore .about').textContent;
  ok(!/NLT|ESV|AMP\b|FAQ answers|payload|embed/.test(about), about);
  ok(/BSB/.test(about) && /KJV/.test(about), 'and names the Bibles that are there: ' + about);
});
test('no_paragraph_marks_and_no_plus_signs', async () => {
  const say = (t) => !/¶/.test(t);
  await openVerse('KJV', JOHN, 3, null); await until(() => $('.rv'), 'reading');
  ok(say($('#reader').textContent), 'no ¶ in a chapter');
  go('search'); await search('shepherd crook sentence');
  ok(!/”\s*\+\s*“|"\s*\+\s*"/.test($('#status').textContent), $('#status').textContent);
  await search('Verse sentence');
  ok(!/”\s*\+\s*“|"\s*\+\s*"/.test($('#status').textContent) && say($('#results').textContent), $('#status').textContent);
}, both);

/* The page's own tools, and the host. Runs before any script of the page. */
function host(cfg) {
  if (location.port === '') return;
  Object.assign(window, { asserted: 0, JOHN: 42, $: (s) => document.querySelector(s), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) });
  window.ok = (c, what) => { if (!c) throw new Error(what); asserted++; };
  window.eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
  window.until = async (fn, what) => { for (let i = 0; i < 200; i++) { let v; try { v = fn(); } catch (e) { v = false; } if (v) return ok(true); await sleep(20); } ok(false, 'never happened: ' + what); };
  window.seen = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  window.tap = (e) => { if (!e) throw new Error('nothing to press'); e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); };
  // A place is chosen with its own button: the menu's, or on a phone the header's for searching.
  window.go = (p) => { const b = [...document.querySelectorAll(`#places [data-place="${p}"], .reader-head [data-place="${p}"], #home [data-place="${p}"]`)].find(seen); if (b) tap(b); else if (p === 'search') { go('home'); go('search'); } else throw new Error('no button for ' + p); };
  window.search = (q) => { const b = document.getElementById('q'); b.value = q; b.dispatchEvent(new Event('input', { bubbles: true })); return sleep(320); };
  window.mapShows = () => until(() => seen($('.atlas')) && $('.atlas canvas').width > 0, 'the map');
  window.mapBackSays = () => $('.atlas .at-top button').textContent.trim();
  // The word list of the sample is small: the button that leads on from it is put there by hand.
  window.toDictionary = async () => {
    tap($('.study [data-sub="words"]')); await sleep(300);
    const b = document.createElement('button'); b.dataset.dict = 'love'; $('.study-body').append(b); tap(b);
    await until(() => $reader.hidden && source === 'words', 'the dictionary');
  };
  const key = (b, c, v) => (b * 256 + c) * 256 + v;
  window.MARKS_SAMPLE = { v: 1, sets: [{ id: 's1', name: 'Promises', color: '#e0b34a' }], hl: { [key(42, 3, 3)]: 's1' }, bm: { [key(42, 3, 16)]: 1 }, nt: { [key(42, 3, 3)]: { t: 'Born again: a new start.', m: 2000 }, [key(7, 1, 16)]: { t: 'Ruth stays.', m: 1000 } } };
  addEventListener('load', () => {
    window.bibleSearchLoadData = async (id) => { const r = await fetch('/data/' + id); if (!r.ok) throw new Error('no ' + id); return r.text(); };
    if (cfg.settings) window.bibleSearchOpenSettings = () => {};
    if (cfg.shelf) {
      Object.assign(window, { ADDED: [], DROPPED: [], ADD: async (key) => { ADDED.push(key); return { done: true, message: '' }; } });
      const thing = (kind, key, name, size, what) => ({ kind, key, name, size, what, has: false, shown: false, ...cfg.shelf[key] });
      window.bibleSearchShelf = () => JSON.stringify([thing('bible', 'BSB', 'Berean Standard Bible', '9 MB'), thing('bible', 'KJV', 'King James Version', '9 MB'), thing('bible', 'WEB', 'World English Bible', '9 MB'),
        thing('extra', 'words', 'Dictionary', '3.1 MB', 'Look up words'), thing('extra', 'places', 'Maps', '1.7 MB', 'See where a chapter happened'), thing('extra', 'plates', 'Period maps', '5.7 MB', 'Ten old maps'),
        thing('extra', 'prayers', 'Prayers', '0.1 MB', '80 prayers'), thing('extra', 'churchhistory', 'Church history', '0.2 MB', 'A family tree'), thing('extra', 'onthisday', 'On this day', '0.1 MB', 'Church calendar')]);
      window.bibleSearchAdd = (key, say) => ADD(key, say);
      window.bibleSearchRemove = async (key) => { DROPPED.push(key); return { done: false, message: '' }; };
    }
    if (cfg.back && sessionStorage.getItem('was')) window.bibleSearchReturn(sessionStorage.getItem('was'));
    window.bibleSearchHostReady();
    window.__ready = true;
  });
}

(async () => {
  const say = 'and this is a sentence long enough to wrap onto a second line on a phone, as most verses do.';
  const data = path.resolve(path.dirname(TEMPLATE), '..', 'data'), read = (f) => fs.readFileSync(path.join(data, f), 'utf8'), notes = {};
  const chapter = (book, ch, n) => { for (const [t, suffix] of [['KJV', ''], ['BSB', ' (BSB)']]) notes[`Bible/${t}/${book}/${book} ${ch}${suffix}.md`] = Array.from({ length: n }, (_, i) => [i + 1, (REAL[t][`${book} ${ch}`] || {})[i + 1]]).filter(([, w]) => w !== null).map(([v, w]) => `**${v}** ${t === 'KJV' && v === 2 ? '¶ ' : ''}${w || `Verse ${v} of ${book} ${ch}, ${say}`} ^${v}`).join('\n\n') + '\n'; };
  chapter('John', 1, 51); chapter('John', 2, 25); chapter('John', 3, 36); chapter('Ruth', 1, 22); chapter('Ruth', 2, 23); chapter('Psalms', 23, 6); chapter('Genesis', 1, 31);
  for (const b of ['3 John', 'Jude', 'Revelation']) chapter(b, 1, 20);
  const vault = H.makeVault({
    ...notes,
    'Bible/bible-search-template.html': fs.readFileSync(TEMPLATE, 'utf8'),
    'Topics/Shepherding.md': '# Shepherding\n\nThe shepherd’s crook guides the flock.\n', 'Topics/Grace.md': '# Grace\n\nGiven freely.\n',
    'FAQ/Who wrote Hebrews.md': '# Who wrote Hebrews?\n\nNobody knows.\n', 'Prayers/For the morning.md': '# For the morning\n\nThank you for this day.\n',
    'Bible History/Sources/Josephus.md': '# Josephus\n\nA historian.\n', 'Teaching/Articles/Baptism.md': '---\ntitle: Baptism\n---\n# Baptism\n\nInto one body.\n',
    'Bible/on-this-day.json': read('on-this-day.json'), 'Bible/church-history.json': read('church-history.json'),
    'Bible/search-data/lex-meta.json': '{"n":14197,"hebrew":8674,"greek":5523}', 'Bible/search-data/lex.json': JSON.stringify(LEX), 'Bible/search-data/cmx-meta.json': '{"n":1}', 'Bible/search-data/cmx.json': '[]',
    'Bible/search-data/mp.json': read('places-map.json'), 'Bible/search-data/bm.json': read('basemap.json'), 'Bible/search-data/em.json': read('em.json'),
    'Bible/search-data/bx.json': '{}', 'Bible/search-data/xr.json': '{}', 'Bible/search-data/cm-42.json': '{}',
  });
  await T.buildSearchIndex({ vault }, 'Bible Search.html');
  // The same Bibles in a vault with no extras and no notes.
  const bare = H.makeVault({ ...notes, 'Bible/bible-search-template.html': fs.readFileSync(TEMPLATE, 'utf8') });
  await T.buildSearchIndex({ vault: bare }, 'Bible Search.html');
  const server = http.createServer((req, res) => {
    const page = /^\/(page|bare)\.html$/.test(req.url), from = req.url === '/bare.html' ? bare : vault, body = from._store.get(page ? 'Bible Search.html' : 'Bible/search-data/' + req.url.replace('/data/', '') + '.json');
    res.writeHead(body === undefined ? 404 : 200, { 'content-type': (page ? 'text/html' : 'text/plain') + '; charset=utf-8' });
    res.end(body || '');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/page.html`, only = process.argv[2];
  const todo = cases.filter((c) => !only || c.name.includes(only)), said = [];
  let bad = 0, asserted = 0;
  // Three browsers side by side: the cases share nothing, storage included.
  const worker = async () => {
    const page = await openPage(BROWSER, 'about:blank');
    try {
      await page.send('Page.enable');
      for (let c; (c = todo.shift());) {
        const load = async () => {
          await page.send('Page.navigate', { url: c.host.bare ? url.replace('page.html', 'bare.html') : url });
          // `now`: act the moment the page is wired, as a link from Obsidian does.
          for (let i = 0; i < 400 && !(await page.run('location.port !== "" && !!window.__ready').catch(() => false)); i++) await new Promise((r) => setTimeout(r, 10));
          if (!c.host.now) await page.run('sleep(60)');
        };
        let script;
        try {
          await page.send('Emulation.setDeviceMetricsOverride', { width: c.size[0], height: c.size[1], deviceScaleFactor: 1, mobile: false });
          await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
          await page.send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'local_storage' });
          script = (await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${host})(${JSON.stringify(c.host)})` })).identifier;
          for (const step of c.steps) { await load(); await page.run(`(${step})()`); const n = await page.run('asserted'); asserted += n; }
          said.push('ok   ' + c.name);
        } catch (e) { bad++; said.push(`FAIL ${c.name} — ${String(e.message).split('\n').slice(0, process.env.TRACE ? 6 : 1).join('\n')}`); }
        console.log(said[said.length - 1]);
        await page.run('sessionStorage.clear()').catch(() => {});
        if (script) await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
        await page.send('Page.navigate', { url: 'about:blank' });
      }
    } finally { await page.close(); }
  };
  try { await Promise.all([worker(), worker(), worker()]); } finally { server.close(); }
  console.log(bad ? `${bad} failed` : `PASS — Every place opens, shows something and is remembered (${asserted} assertions).`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
