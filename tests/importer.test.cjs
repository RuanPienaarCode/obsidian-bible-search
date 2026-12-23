'use strict';
/* Guard: a downloaded Bible reads as the source prints it. The source splits a verse where a
   footnote or a line of poetry is, and a part may hold nothing but the closing quote mark.
   The plugin and scripture-vault's tools/import-bible.js each put the parts together.

     node tests/importer.test.cjs

   BIBLE_SEARCH_TEMPLATE names scripture-vault's Bible/bible-search-template.html.
   The verses are the source's own (bible.helloao.org; the BSB and WEB are public domain). */
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');
const H = require('./helpers/harness.cjs');
H.stubObsidian();
const { apiVerseText } = require(process.env.BIBLE_SEARCH_MAIN ? path.resolve(process.env.BIBLE_SEARCH_MAIN) : '../main.js').__testables;

const TEMPLATE = process.env.BIBLE_SEARCH_TEMPLATE;
if (!TEMPLATE || !fs.existsSync(TEMPLATE)) { console.error('NOT RUN — BIBLE_SEARCH_TEMPLATE names no file. See the top of tests/importer.test.cjs.'); process.exit(1); }
const IMPORTER = path.resolve(path.dirname(TEMPLATE), '..', 'tools', 'import-bible.js');

const note = { noteId: 1 };
const CASES = [
  ['a closing quote after a footnote', ['Jesus replied,', { text: '“Truly, truly, I tell you, no one can see the kingdom of God unless he is born again.', wordsOfJesus: true }, note, { text: '”', wordsOfJesus: true }],
    'Jesus replied, “Truly, truly, I tell you, no one can see the kingdom of God unless he is born again.”'],
  ['a closing quote after lines of poetry', [{ text: 'He will crush your head,', poem: 1 }, { text: 'and you will strike his heel.', poem: 2 }, note, { text: '”', poem: 2 }],
    'He will crush your head, and you will strike his heel.”'],
  ['a bracket and a semicolon after a footnote', ['(the shekel is twenty gerahs', note, ');'], '(the shekel is twenty gerahs);'],
  ['a question mark after a footnote', ['“Why do you ask about my name, since it is incomprehensible', note, '?”'], '“Why do you ask about my name, since it is incomprehensible?”'],
  ['words after a footnote keep their space', ['and over all the earth itself', note, 'and every creature that crawls upon it.”'], 'and over all the earth itself and every creature that crawls upon it.”'],
  ['an opening quote keeps its space', ['spoken to Me by the LORD:', { lineBreak: true }, { text: '“You are My Son;', poem: 1 }], 'spoken to Me by the LORD: “You are My Son;'],
  ['the source’s own spaces stay', ['their registration numbered . . . 40,500.'], 'their registration numbered . . . 40,500.'],
];

// The Node importer is a script, so it is run as one, with its downloads answered from here.
function nodeImporter() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'importer-'));
  try {
    const answers = {
      'books.json': { books: [{ id: 'RUT', name: 'Ruth', numberOfChapters: 1 }] },
      '1.json': { chapter: { content: CASES.map(([, content], i) => ({ type: 'verse', number: i + 1, content })) } },
    };
    fs.writeFileSync(path.join(dir, 'answers.cjs'), `
      const { Readable } = require('stream'), answers = ${JSON.stringify(answers)};
      require('https').get = (url, done) => {
        const body = answers[url.split('/').pop()];
        done(Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { statusCode: 200 }));
        return { on() {} };
      };`);
    execFileSync(process.execPath, ['-r', path.join(dir, 'answers.cjs'), IMPORTER, dir, 'BSB', '--book', 'Ruth'], { stdio: 'pipe' });
    const text = fs.readFileSync(path.join(dir, 'Bible', 'BSB', 'Ruth', 'Ruth 1 (BSB).md'), 'utf8');
    return CASES.map((_, i) => (text.match(new RegExp(`^\\*\\*${i + 1}\\*\\* (.*) \\^${i + 1}$`, 'm')) || [])[1]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const node = nodeImporter();
H.runCases(CASES.flatMap(([name, content, want], i) => [
  [`plugin: ${name}`, () => assert.strictEqual(apiVerseText(content), want)],
  [`Node importer: ${name}`, () => assert.strictEqual(node[i], want)],
]));
