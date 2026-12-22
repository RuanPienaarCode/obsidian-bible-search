'use strict';
/* Devices and pages for the tests of the per-device marks files.

   plugin()   this repository's main.js, or the one BIBLE_SEARCH_MAIN names
   older(rev) the real main.js of an earlier revision, out of git. It throws when git
              cannot supply it: a test that needs an older version must not go on
              without one.
   page()     what the search page does with its marks, without the screen: it dates a
              change when it is made, and sends its whole copy with `base`
   Device     one device's marks.json and device files as plain values, for the pure
              functions */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const MAIN = 'Bible/search-data/marks.json', FOLDER = 'Bible/search-data/marks/';
const plugin = () => require(process.env.BIBLE_SEARCH_MAIN ? path.resolve(process.env.BIBLE_SEARCH_MAIN) : '../../main.js');

function older(rev) {
  let source;
  try { source = execFileSync('git', ['show', rev + ':main.js'], { cwd: __dirname, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { throw new Error(`NOT RUN — git cannot supply main.js at ${rev}. Fetch the whole history with its tags: git fetch --tags --unshallow`); }
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bible-search-older-')), 'main.js');
  fs.writeFileSync(file, source);
  try { return require(file); } finally { fs.rmSync(path.dirname(file), { recursive: true }); }
}

const SETS = [{ id: 's1', name: 'Yellow', color: '#e0b34a' }, { id: 's2', name: 'Rose', color: '#cf6f86' }];
const marks = (o = {}) => ({ v: 1, sets: SETS, hl: {}, bm: {}, nt: {}, ...o });
const copy = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* The page's marks and its edits. `clock` gives the time of each edit. */
function reader(clock = Date.now) {
  const p = {
    marks: null, from: {}, seed: null,
    show(raw) {
      const m = copy(raw) || marks();
      const ch = m.changed || {};
      p.marks = { v: 1, sets: m.sets && m.sets.length ? m.sets : copy(SETS), hl: m.hl || {}, bm: m.bm || {}, nt: {}, changed: { hl: {}, bm: {}, nt: {}, sets: {}, ...ch } };
      for (const [k, n] of Object.entries(m.nt || {})) p.marks.nt[k] = { t: n.t || n, m: Math.max(n.m || 0, k in (ch.nt || {}) ? ch.nt[k] + 1 : 0) };
      if (!raw) p.seed = copy({ ...p.marks, changed: undefined });
      return p;
    },
    after: (m) => Math.max(clock(), (m === undefined ? -1 : m) + 1),
    put(kind, k, v) {
      const ch = p.marks.changed[kind];
      if (v) p.marks[kind][k] = v; else delete p.marks[kind][k];
      ch[k] = p.after(ch[k]);
    },
    highlight: (k, set) => p.put('hl', k, set),
    colour(set) {
      p.marks.sets = p.marks.sets.filter((s) => s.id !== set.id).concat(set.name ? [set] : []);
      p.marks.changed.sets[set.id] = p.after(p.marks.changed.sets[set.id]);
      if (!set.name) for (const k of Object.keys(p.marks.hl)) if (p.marks.hl[k] === set.id) p.highlight(k, null);
    },
    note(k, text) {
      const a = p.marks.nt[k], gone = p.marks.changed.nt[k];
      if (!(k in p.from)) p.from[k] = a ? { t: a.t, m: a.m } : null;
      if (text) p.marks.nt[k] = { t: text, m: Math.max(p.after(a && a.m), p.after(gone)) };
      else { delete p.marks.nt[k]; if (p.from[k]) p.marks.changed.nt[k] = p.from[k].m; }
    },
    base: () => ({ nt: p.from, seed: p.seed }),
  };
  return p;
}

// A page in a pane, wired to a plugin's bridge the way the search page is.
function page(clock) {
  const p = reader(clock);
  let ready;
  p.opened = new Promise((r) => { ready = r; });
  const load = async () => { const text = await p.win.bibleSearchLoadMarks(); p.show(text === null ? null : JSON.parse(text)); };
  p.save = async () => {
    const from = p.from;
    p.from = {};
    let text;
    try { text = await p.win.bibleSearchSaveMarks(JSON.stringify(p.marks), JSON.stringify({ nt: from, seed: p.seed })); }
    catch (e) { p.from = { ...from, ...p.from }; throw e; }
    if (typeof text === 'string') p.show(JSON.parse(text));
  };
  p.win = {
    bibleSearchHostReady: () => load().then(ready, (e) => { p.error = e; ready(); }),
    bibleSearchMarksChanged: () => p.save().catch((e) => { p.error = e; }),
  };
  p.text = (k) => (p.marks.nt[k] ? p.marks.nt[k].t : null);
  return p;
}
async function openPage(device, clock) {
  const p = page(clock);
  p.view = device.open({ contentWindow: p.win, contentDocument: { addEventListener() {} } });
  await p.opened;
  return p;
}

// The plugin's pure functions and one device's files, with no vault.
class Device {
  constructor(T, id, main = null) { Object.assign(this, { T, id, main, files: {} }); }
  view() { return this.T.combineMarks(this.main, this.files); }
  see() { const v = this.view(); return v === null ? marks({ sets: [] }) : JSON.parse(v); }
  // One edit, on a page opened just now or on `open`, one from before.
  edit(at, fn, open) {
    const p = open || reader(() => at).show(this.view() === null ? null : this.see());
    fn(p);
    this.record(p.marks, p.base());
    return p;
  }
  record(mine, base) {
    const r = this.T.recordMarks(this.main, this.files, this.id, copy(mine), { ...copy(base), given: base.given });
    if (r.changed) this.files = { ...this.files, [this.id]: copy(r.own) };
    this.main = r.main;
    return r;
  }
  // `from`'s own file reaches this device.
  receive(from) { this.files = { ...this.files, [from.id]: copy(from.files[from.id]) }; }
}
module.exports = { plugin, older, reader, page, openPage, Device, marks, copy, wait, SETS, MAIN, FOLDER };
