'use strict';
/* Guard: every reference in the dictionary is there, and names the right language.

     BIBLE_SEARCH_TEMPLATE=<scripture-vault>/Bible/bible-search-template.html \
     node tests/dictionary.test.cjs

   The dictionary is found beside the template. Without it this test FAILS: a test that did
   not run has not passed.

   helpers/dictionary-refs.json lists what each field must name, in order. It was read from
   the source by helpers/make-dictionary-refs.cjs, not from the dictionary. It holds every definition and KJV line that
   names another word, every Greek origin that names a Hebrew one, and the Hebrew origins the
   dictionary once cut short. `origins` is the SHA-256 of the numbers in every origin. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const TEMPLATE = process.env.BIBLE_SEARCH_TEMPLATE;
if (!TEMPLATE || !fs.existsSync(TEMPLATE)) {
  console.error(`NOT RUN — BIBLE_SEARCH_TEMPLATE ${TEMPLATE ? 'names no file: ' + TEMPLATE : 'is not set'}. See the top of tests/dictionary.test.cjs.`);
  process.exit(1);
}
const raw = fs.readFileSync(path.resolve(path.dirname(TEMPLATE), '..', 'data', 'lexicon.json'), 'utf8');
const rows = JSON.parse(raw.replace(/^\uFEFF/, ''));
const refs = require('./helpers/dictionary-refs.json');
const FIELD = { def: 4, kjv: 5, deriv: 6 };
const LAST = { G: 5624, H: 8674 };
// The source gives these two a Greek number that does not exist, and does not say what it meant.
const NO_SUCH_WORD = ['G25 G5689', 'G3642 G6590'];

const numbers = (text) => text.match(/\b[GH]\d+/g) || [];
const none = (list, what) => { if (list.length) throw new Error(`${list.length} ${what}:\n     ${list.slice(0, 5).join('\n     ')}`); };

const cases = {
  'every reference the source has is there, in order': () => {
    const byId = new Map(rows.map((r) => [r[0], r])), wrong = [];
    for (const [field, i] of Object.entries(FIELD)) for (const [id, words] of Object.entries(refs[field])) {
      const text = byId.get(id)[i];
      const same = numbers(text).join() === words.filter((w) => /^[GH]\d/.test(w)).join();
      if (!same || !words.every((w) => text.includes(w))) wrong.push(`${id}, ${words.join(' ')}: ${text}`);
    }
    none(wrong, 'fields differ');
  },
  'no other entry names a word of the other language, or one the source does not name': () => {
    const wrong = [], origins = crypto.createHash('sha256');
    for (const r of rows) for (const [field, i] of Object.entries(FIELD)) {
      const found = numbers(r[i]);
      if (field === 'deriv' && found.length) origins.update(`${r[0]} ${found.join(' ')}\n`);
      if (!refs[field][r[0]] && (field === 'deriv' ? found.some((n) => n[0] !== r[0][0]) : found.length)) wrong.push(`${r[0]}: ${r[i]}`);
    }
    none(wrong, 'fields');
    if (origins.digest('hex') !== refs.origins) throw new Error('an origin names another word than the source does');
  },
  'no reference points past the end of its dictionary': () => {
    none(rows.flatMap((r) => Object.values(FIELD).flatMap((i) => numbers(r[i])).filter((n) => +n.slice(1) > LAST[n[0]]).map((n) => `${r[0]} ${n}`))
      .filter((x) => !NO_SUCH_WORD.includes(x)), 'references');
  },
  "no entry shows the source's correction notes": () => {
    none(rows.filter((r) => r.some((s) => /corrected to/.test(s))).map((r) => `${r[0]}: ${r[6]}`), 'entries');
  },
  'the dictionary is minified and has no byte order mark': () => {
    if (raw !== JSON.stringify(rows)) throw new Error('lexicon.json is not minified');
  },
};

let failed = 0;
for (const [name, fn] of Object.entries(cases)) {
  try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); }
}
console.log(`${Object.keys(cases).length - failed}/${Object.keys(cases).length} passed`);
process.exit(failed ? 1 : 0);
