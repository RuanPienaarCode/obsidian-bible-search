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
  const tabs = [...document.querySelectorAll('#srctabs [role="tab"]')].filter(seen);
  eq(tabs.map((b) => b.dataset.s), ['marks', 'bookmarks'], 'both lists of marks');
  tap(tabs[1]);
  ok(source === 'bookmarks' && document.body.dataset.place === 'notes', 'bookmarks');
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
  await until(() => document.querySelectorAll('#results [data-open="verse"]').length === 2, 'both notes');
  eq($('#q').value, '', 'and an empty box');
  await search('born');
  eq(document.querySelectorAll('#results [data-open="verse"]').length, 1, 'the box filters them');
  go('explore');
  selectSource('topics');
  eq($('#q').value, '', 'nor does it follow to Explore');
  go('notes');
  await until(() => document.querySelectorAll('#results [data-open="verse"]').length === 2, 'both notes again');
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
  await until(() => /Verse 16 of John 3/.test($('#home .hero').innerText), 'the words of the verse: ' + $('#home .hero').innerText);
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
  await until(() => /Verse 1 of Psalms 23/.test($('#home').innerText), 'the first words of each');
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
  const key = (b, c, v) => (b * 256 + c) * 256 + v;
  window.MARKS_SAMPLE = { v: 1, sets: [{ id: 's1', name: 'Promises', color: '#e0b34a' }], hl: { [key(42, 3, 3)]: 's1' }, bm: { [key(42, 3, 16)]: 1 }, nt: { [key(42, 3, 3)]: { t: 'Born again: a new start.', m: 2000 }, [key(7, 1, 16)]: { t: 'Ruth stays.', m: 1000 } } };
  addEventListener('load', () => {
    window.bibleSearchLoadData = async (id) => { const r = await fetch('/data/' + id); if (!r.ok) throw new Error('no ' + id); return r.text(); };
    if (cfg.settings) window.bibleSearchOpenSettings = () => {};
    window.bibleSearchHostReady();
    window.__ready = true;
  });
}

(async () => {
  const say = 'and this is a sentence long enough to wrap onto a second line on a phone, as most verses do.';
  const data = path.resolve(path.dirname(TEMPLATE), '..', 'data'), read = (f) => fs.readFileSync(path.join(data, f), 'utf8'), notes = {};
  const chapter = (book, ch, n) => { for (const [t, suffix] of [['KJV', ''], ['BSB', ' (BSB)']]) notes[`Bible/${t}/${book}/${book} ${ch}${suffix}.md`] = Array.from({ length: n }, (_, i) => `**${i + 1}** Verse ${i + 1} of ${book} ${ch}, ${say} ^${i + 1}`).join('\n\n') + '\n'; };
  chapter('John', 1, 51); chapter('John', 2, 25); chapter('John', 3, 36); chapter('Ruth', 1, 22); chapter('Ruth', 2, 23); chapter('Psalms', 23, 6); chapter('Genesis', 1, 31);
  for (const b of ['3 John', 'Jude', 'Revelation']) chapter(b, 1, 20);
  const vault = H.makeVault({
    ...notes,
    'Bible/bible-search-template.html': fs.readFileSync(TEMPLATE, 'utf8'),
    'Topics/Shepherding.md': '# Shepherding\n\nThe shepherd’s crook guides the flock.\n', 'Topics/Grace.md': '# Grace\n\nGiven freely.\n',
    'FAQ/Who wrote Hebrews.md': '# Who wrote Hebrews?\n\nNobody knows.\n', 'Prayers/For the morning.md': '# For the morning\n\nThank you for this day.\n',
    'Bible History/Sources/Josephus.md': '# Josephus\n\nA historian.\n', 'Teaching/Articles/Baptism.md': '---\ntitle: Baptism\n---\n# Baptism\n\nInto one body.\n',
    'Bible/on-this-day.json': read('on-this-day.json'), 'Bible/church-history.json': read('church-history.json'),
    'Bible/search-data/lex-meta.json': '{"n":14197,"hebrew":8674,"greek":5523}', 'Bible/search-data/lex.json': '[]', 'Bible/search-data/cmx-meta.json': '{"n":1}', 'Bible/search-data/cmx.json': '[]',
    'Bible/search-data/mp.json': read('places-map.json'), 'Bible/search-data/bm.json': read('basemap.json'), 'Bible/search-data/em.json': read('em.json'),
    'Bible/search-data/bx.json': '{}', 'Bible/search-data/xr.json': '{}', 'Bible/search-data/cm-42.json': '{}',
  });
  await T.buildSearchIndex({ vault }, 'Bible Search.html');
  const server = http.createServer((req, res) => {
    const page = req.url === '/page.html', body = vault._store.get(page ? 'Bible Search.html' : 'Bible/search-data/' + req.url.replace('/data/', '') + '.json');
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
          await page.send('Page.navigate', { url });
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
        if (script) await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
        await page.send('Page.navigate', { url: 'about:blank' });
      }
    } finally { await page.close(); }
  };
  try { await Promise.all([worker(), worker(), worker()]); } finally { server.close(); }
  console.log(bad ? `${bad} failed` : `PASS — Every place opens, shows something and is remembered (${asserted} assertions).`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
