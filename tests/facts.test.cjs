'use strict';
/* Guard: the history facts, the credits, and every copy of them.

     BIBLE_SEARCH_TEMPLATE=<scripture-vault>/Bible/bible-search-template.html \
     node tests/facts.test.cjs

   The template and the packs live in the scripture-vault repository; the packs and
   documents are found beside the template. Without it this test FAILS: a test that
   did not run has not passed. */
const fs = require('fs');
const path = require('path');
const TEMPLATE = process.env.BIBLE_SEARCH_TEMPLATE;
if (!TEMPLATE || !fs.existsSync(TEMPLATE)) {
  console.error(`NOT RUN — BIBLE_SEARCH_TEMPLATE ${TEMPLATE ? 'names no file: ' + TEMPLATE : 'is not set'}. See the top of tests/facts.test.cjs.`);
  process.exit(1);
}
const VAULT = path.resolve(path.dirname(TEMPLATE), '..');
const vault = (f) => fs.readFileSync(path.join(VAULT, f), 'utf8');
const plugin = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const one = (list, what) => { if (list.length !== 1) throw new Error(`${what}: found ${list.length}, expected 1`); return list[0]; };

const church = JSON.parse(vault('data/church-history.json'));
const days = JSON.parse(vault('data/on-this-day.json'));
const map = JSON.parse(vault('data/history-map.json'));
const page = fs.readFileSync(TEMPLATE, 'utf8');
const main = plugin('main.js');

const branch = (id) => one(church.nodes.filter((n) => n.id === id), id).blurb;
const day = (date, title) => one(days[date].entries.filter((e) => e.title.includes(title)), title).blurb;
const timeline = (title) => one([...page.matchAll(/title: "([^"]+)",[^\n]*? note: "([^"]+)"/g)].filter((m) => m[1] === title), title)[2];
const between = (text, from, to) => { const a = text.indexOf(from), b = text.indexOf(to, a); if (a < 0 || b < 0) throw new Error('no text from: ' + from); return text.slice(a, b); };
const wordCard = between(page, 'function openWord(', '\n}\n').replace(/\\'/g, "'");
const emblemNote = between(page, "(_ch.emblems ? '", "chPerspectivesHtml()").replace(/'\s*\+\s*'/g, '').replace(/\\'/g, "'");

/* what is being said, the text, [what must be there], [what must be gone] */
const UK = /except in the UK/i;
const FACTS = [
  ['the Society of St Pius X, 2026', branch('sspx'), [/July 2026/, /four bishops/, /excommunicated/, /denies it is in schism/], [/remains irregular/]],
  ['the Coonan Cross split', branch('coonancross'), [/by 1663 most/, /Syriac Orthodox/, /Both/], [/a minority stayed with Rome/]],
  ['Cottesloe after Sharpeville', day('12-07', 'Cottesloe'), [/^Months after Sharpeville/], [/Weeks after/]],
  ['where the Azusa revival began', day('04-09', 'Azusa'), [/Bonnie Brae Street/, /within days/, /Azusa Street/], [/mission on Azusa Street, a revival/]],
  ['Erasmus and the printed Greek', timeline("Erasmus' Greek New Testament"), [/published/, /1514/, /later editions/], [/printed for the first time/, /every Reformation translation/]],
  ['the National Baptists and civil rights', branch('nbc'), [/many who led/, /divided/], [/that carried, and led,/]],
  ['when Cajetan wrote on the disputed books', timeline('Cajetan confronts Luther'), [/1532/, /edify/], [/turns out to agree/]],
  ['Bibles without the Apocrypha', timeline('The Apocrypha dropped'), [/one reason most Protestant Bibles/], [/which is why a Protestant Bible/, /66 books/]],
  ['where the Zionist churches come from', branch('aic'), [/Dowie/, /Zion, Illinois/], [/Zionist and Apostolic streams — now/]],
  ['who died at Jerusalem in 1099', day('07-15', 'crusaders'), [/Muslim and Jewish alike/], [/Eastern Christian alike/]],
  ['the Anglican Communion since 2025', branch('communion'), [/October 2025/, /Gafcon/, /Canterbury/, /secretary general/], []],
  ['the date of Christian Armenia', branch('armenian'), [/tradition/i, /301/, /314/], [/^Armenia became/]],
  ['the first Black-led denominations', branch('ame'), [/one of the first/], [/into the first/]],
  ['self-rule of the Orthodox Church in America', branch('oca'), [/Constantinople does not recogni[sz]e/], []],

  ['KJV in the wizard list', between(main, 'trans: "KJV"', 'trans: "BSB"'), [UK, /letters patent/], []],
  ['KJV on the setup window, which says it in the words above', between(main, 'class OnboardingWizard', 'renderAdvanced(c) {'), [/trans === "KJV"\)\.rights/], [/free to store/]],
  ['KJV in the setup checklist', between(main, 'is the anchor — it owns', '```').concat(main.split('is the anchor — it owns')[0].slice(-120)), [UK, /letters patent/], [/legal to store/]],
  ['KJV in the plugin README, setup', between(plugin('README.md'), '**Which translations?**', '\n\n'), [UK], []],
  ['KJV in the plugin README, licensing', between(plugin('README.md'), '**Offered:**', '\n\n'), [UK, /letters patent/], []],
  ['KJV in the vault README, setup', between(vault('README.md'), '**Which translations?**', '\n\n'), [UK], []],
  ['KJV in the vault README, licensing', between(vault('README.md'), '**Bible text.**', '\n\n'), [UK, /letters patent/], []],
  ['KJV in the tools README', between(vault('tools/README.md'), 'Every command takes', '\n\n'), [UK], []],
  ['KJV in the importer', between(vault('tools/import-bible.js'), '// Only import translations', 'const fs'), [UK], []],
  ['KJV in the starter guide, table', between(vault('docs/starter-kit-setup.html'), '<code>Bible/KJV/</code>', '</tr>'), [UK, /letters patent/], []],

  ['the dictionary credit on a word card', wordCard, [/Strong's Hebrew and Greek dictionaries/, /public domain/, /Open Scriptures/], []],
  ['the dictionary credit in the plugin README', plugin('README.md'), [/Strong's Hebrew and Greek dictionaries/, /github\.com\/openscriptures\/strongs/], []],
  ['the dictionary credit in the vault README', vault('README.md'), [/Strong's Hebrew and Greek dictionaries/, /github\.com\/openscriptures\/strongs/], []],
  ['emblems that may be trademarks', emblemNote, [/Adventist/, /Mennonite/, /Hussite/, /may be trademarks/, /not as any claim of endorsement/], [/emblems are public-domain/, /United Methodist/]],
];

const cases = FACTS.map(([name, raw, there, gone]) => [name, () => {
  const text = raw.replace(/\s+/g, ' ');   // a line break in a document is not a difference
  for (const re of there) if (!re.test(text)) throw new Error(`missing ${re} in: ${text.slice(0, 260)}`);
  for (const re of gone) if (re.test(text)) throw new Error(`still says ${re} in: ${text.slice(0, 260)}`);
}]);
const test = (name, fn) => cases.push([name, fn]);
const same = (a, b, what) => { if (a !== b) throw new Error(`${what} differs:\n     map:  ${a}\n     pack: ${b}`); };

test('every church on the map says what the tree says', () => {
  if (!map.ch.length) throw new Error('no churches on the map');
  for (const [id, name, when, , , , , blurb] of map.ch) {
    const n = one(church.nodes.filter((x) => x.id === id), id);
    same(name, n.name, id + ' name'); same(when, n.when, id + ' date'); same(blurb, n.blurb, id + ' text');
  }
});
test('every day on the map says what On This Day says', () => {
  if (!map.otd.length) throw new Error('no days on the map');
  for (const [date, title, year, , , , blurb] of map.otd) {
    const e = one(days[date].entries.filter((x) => x.title === title && String(x.year) === String(year)), date + ' ' + title);
    same(blurb, e.blurb, date + ' ' + title);
  }
});
test('no history text shows the brackets of a note link', () => {
  const texts = (x) => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(texts) : []);
  const left = texts([church, map, days]).filter((s) => /\[\[|\]\]/.test(s));
  if (left.length) throw new Error(`${left.length} texts, the first: ${left[0]}`);
});
test('the Azusa revival is pinned where it began, and its church where it met', () => {
  const [, , , lat, lng, place] = one(map.otd.filter((d) => d[0] === '04-09' && d[1] === 'The Azusa Street Revival begins'), 'the 9 April pin');
  same(place, 'Bonnie Brae Street, Los Angeles', '9 April place');
  // 216 North Bonnie Brae Street, by OpenStreetMap and the US Census address search.
  if (Math.abs(lat - 34.0671) > 0.0005 || Math.abs(lng + 118.2669) > 0.0005) throw new Error(`9 April is at ${lat}, ${lng}`);
  same(one(map.ch.filter((c) => c[0] === 'azusa'), 'azusa')[6], 'Azusa Street, Los Angeles', 'the church');
});
test('the Methodist family shows the symbol the page draws, not a logo', () => {
  if (!church.nodes.some((n) => n.family === 'methodist')) throw new Error('no Methodist branches in the tree');
  if (church.emblems.methodist) throw new Error('the pack still has a logo: ' + church.emblems.methodist.file);
  if (!/\n\s*methodist:'<path d="[^"]+"\/>/.test(between(page, 'const CH_ICON', '\n};'))) throw new Error('the page draws no Methodist symbol');
  for (const family of ['restoration', 'radical', 'forerunner']) if (!church.emblems[family]) throw new Error('the logo is gone for ' + family);
});
test('an emblem that needs a credit has one on the page', () => {
  const owed = Object.values(church.emblems).filter((e) => !/^(public domain|cc0)$/i.test(e.licence));
  if (!owed.some((e) => /Hussite/.test(e.file))) throw new Error('the Hussite emblem is still listed as ' + church.emblems.forerunner.licence);
  for (const e of owed) for (const s of [e.credit, e.licence, 'https://creativecommons.org/licenses/by-sa/4.0/']) {
    if (!emblemNote.includes(s)) throw new Error(`${e.file}: the page does not show "${s}"`);
  }
});
test('the packs are minified and have no byte order mark', () => {
  for (const f of ['church-history', 'history-map', 'on-this-day']) {
    const raw = vault(`data/${f}.json`);
    if (raw !== JSON.stringify(JSON.parse(raw))) throw new Error(f + '.json is not minified');
  }
});

let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
