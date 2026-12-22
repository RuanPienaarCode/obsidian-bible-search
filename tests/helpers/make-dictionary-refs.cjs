"use strict";
/* Writes dictionary-refs.json, beside this file, from the source and not from the dictionary.

     node tests/helpers/make-dictionary-refs.cjs <folder with StrongGreek.xml and StrongHebrew.xml>

   Both files are in github.com/openscriptures/strongs (public domain), as greek/StrongsGreekDictionaryXML_1.4/strongsgreek.xml
   and hebrew/StrongHebrewG.xml. Save them in one folder under the two names above.
   The source names the language of each number. Two corrections, for its own mistakes:
   - Greek ends at 5624, so a higher number is Hebrew where the entry says so.
   - G912, G2832 and G4567 say Hebrew and mean the Greek word with that number (Abba,
     Alphaeus, Satan). */
const fs = require("fs");
const path = require("path");
const S = process.argv[2] + "/";
const origins = require("crypto").createHash("sha256");
const NOT_HEBREW = ["G912", "G2832", "G4567"];
const at = (t, n) => (t.match(new RegExp(`\\s${n}="([^"]*)"`)) || [])[1];
const origin = {};
const out = { def: {}, kjv: {}, deriv: {} };
const add = (id, field, xml, own, always) => {
  const words = [...xml.matchAll(/<(strongsref|greek|w)\s[^>]*>/g)].map(([t, k]) => {
    if (k === "greek") return at(t, "unicode");
    const n = at(t, k === "w" ? "src" : "strongs");
    if (!n) return at(t, "lemma") || at(t, "xlit") || at(t, "POS");
    const heb = own === "H" || (at(t, "language") === "HEBREW" && !NOT_HEBREW.includes(id)) || (+n > 5624 && /(Hebrew|Chaldee) origin/.test(xml));
    return (heb ? "H" : "G") + +n;
  });
  if (field === "deriv") origin[id] = words.filter((w) => /^[GH]\d/.test(w)).join(" ");
  if (words.length && (field !== "deriv" || always || (own === "G" && words.some((w) => /^H\d/.test(w))))) out[field][id] = words;
};
for (const [, n, b] of fs.readFileSync(S + "StrongGreek.xml", "utf8").matchAll(/<entry strongs="(\d+)">([\s\S]*?)<\/entry>/g))
  for (const [f, t] of [["def", "strongs_def"], ["kjv", "kjv_def"], ["deriv", "strongs_derivation"]]) {
    const m = b.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); if (m && /<greek\b/.test(b)) add("G" + +n, f, m[1], "G");
  }
for (const [, n, b] of fs.readFileSync(S + "StrongHebrew.xml", "utf8").matchAll(/<div type="entry" n="(\d+)">([\s\S]*?)<\/div>/g))
  for (const [f, t] of [["def", "explanation"], ["kjv", "translation"], ["deriv", "exegesis"]]) {
    const m = b.match(new RegExp(`<note type="${t}">(.*)</note>\\s*\\n`)); if (m) add("H" + +n, f, m[1], "H", /x-typo/.test(m[1]) || /<w (?![^>]*lemma=)/.test(m[1]));
  }
// In the order of the dictionary: Hebrew first, then Greek, each by number.
for (const [lang, last] of [["H", 8674], ["G", 5624]]) for (let n = 1; n <= last; n++) if (origin[lang + n]) origins.update(`${lang}${n} ${origin[lang + n]}\n`);
// Another layout of the source would leave the lists short: stop, and keep the good file.
const found = Object.keys(origin).length;
if (found < 14000) throw new Error(`read only ${found} entries from the source; dictionary-refs.json is unchanged`);
const line = (o) => "{\n" + Object.entries(o).map(([k, v]) => `"${k}":${JSON.stringify(v)}`).join(",\n") + "\n}";
fs.writeFileSync(path.join(__dirname, "dictionary-refs.json"), `{"origins":"${origins.digest("hex")}",\n"def":${line(out.def)},\n"kjv":${line(out.kjv)},\n"deriv":${line(out.deriv)}}\n`);
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Object.keys(v).length])));
