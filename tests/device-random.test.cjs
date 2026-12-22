'use strict';
/* Guard: saves that fail at random lose, hide or glue no note. Three devices with the
   real plugin and up to two panes each, clocks that are wrong, a sync that replaces
   marks.json whole or takes it away, device files that come late, restarts, and writes
   of marks.json, of the device's own file or of both that fail, once or several times
   in a row. Sometimes a save leaves while one that will fail is still under way.

     node tests/device-random.test.cjs                    a fixed set of runs
     node tests/device-random.test.cjs older 123          one run, with its steps
     BIBLE_SEARCH_RUNS=5000 BIBLE_SEARCH_SEED=100000 …    that many, from that seed on

   What must hold, once every device has everything:
     kept    a note whose save succeeded is shown whole, unless somebody who had seen it
             changed or deleted it
     shown   a note is there on a page opened right after its save
     whole   what is shown is made of whole notes somebody wrote, with the usual line
             between them
     same    all devices show the same, and stop writing
   A change that is undone before it was ever saved is no change: the note is the one it
   was. Two rules of the merge are allowed for, each by an exact condition, and counted:
     clock   a removal beats a note with the very words it removed when its time is not
             earlier, and neither of the two was made with sight of the other
     same    a note deleted and written again in the very same words, while on another
             device somebody who had those words in front of them changed or deleted them
   One known limit is kept out, and how often is counted: a device with nothing at all, no
   marks.json and no device's file, starts anew and makes a small marks.json. So marks.json
   does not disappear from a device that has no device's file.
   Counted, and no failure: a note shown again after the reader undid or removed it. */
const H = require('./helpers/harness.cjs');
const D = require('./helpers/device.cjs');
H.stubObsidian(D.obsidianStubs);
globalThis.window = { setTimeout: () => 0, clearTimeout() {}, localStorage: D.storage() };
const M = require('./helpers/marks.cjs');
const { SETS, MAIN, FOLDER, copy } = M;
const mod = M.plugin();
const { NOTE_JOIN: JOIN } = mod.__testables;

const IDS = ['aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc'];
const KINDS = ['current', 'older', 'mixed'];
const VERSES = ['1', '2', '3'];
const TIME_MAX = 8.64e15;
const realNow = Date.now, realSet = globalThis.setTimeout, realClear = globalThis.clearTimeout;
const parts = (text) => (text ? text.split(JOIN) : []);

/* The two kinds of page, with what the search page does about marks and no screen.
   `note(k, text)` is the reader leaving `text` in the note field of verse k. */
const blank = (changed) => ({ v: 1, sets: copy(SETS), hl: {}, bm: {}, nt: {}, ...(changed ? { changed: { hl: {}, bm: {}, nt: {}, sets: {} } } : {}) });
function normalize(raw, changed) {
  const out = blank(changed);
  if (!raw) return out;
  if (Array.isArray(raw.sets) && raw.sets.length) out.sets = raw.sets.map(({ id, name, color }) => ({ id, name, color }));
  if (changed) for (const kind of Object.keys(out.changed)) Object.assign(out.changed[kind], (raw.changed || {})[kind]);
  Object.assign(out.hl, raw.hl);
  Object.assign(out.bm, raw.bm);
  for (const [k, n] of Object.entries(raw.nt || {})) {
    const gone = changed ? out.changed.nt[k] : undefined;
    out.nt[k] = { t: n.t, m: Math.max(n.m || 0, gone === undefined ? 0 : gone + 1) };
  }
  return out;
}
// A page from an older template: its whole copy, no times, and no ear for changes on disk.
function olderPage() {
  const p = { marks: blank(), dirty: false };
  p.win = {
    normalizeMarks: (raw) => normalize(raw),
    readLocalMarks: () => null,
    bibleSearchHostReady: () => (p.opened = (async () => {
      const text = await p.win.bibleSearchLoadMarks();
      p.marks = normalize(text === null ? null : JSON.parse(text));
    })()),
  };
  p.note = (k, text) => { if (text) p.marks.nt[k] = { t: text, m: Date.now() }; else delete p.marks.nt[k]; p.dirty = true; };
  p.highlight = (k, id) => { if (id) p.marks.hl[k] = id; else delete p.marks.hl[k]; p.dirty = true; };
  p.save = async () => {
    try { await p.win.bibleSearchSaveMarks(JSON.stringify(p.marks)); } catch (e) { return e; }
    p.dirty = false;
    return null;
  };
  return p;
}
// Today's page: every change dated when it is made, and the answer to a save shown.
function currentPage() {
  let from = {}, seed = null;
  const p = { marks: blank(true), dirty: false };
  const show = (raw) => {
    p.marks = normalize(raw, true);
    seed = raw ? { sets: [], changed: { sets: { ...p.marks.changed.sets } } } : copy(p.marks);
  };
  const after = (m) => Math.min(TIME_MAX, Math.max(Date.now(), (m === undefined ? -1 : m) + 1));
  p.win = {
    bibleSearchHostReady: () => (p.opened = (async () => {
      const text = await p.win.bibleSearchLoadMarks();
      show(text === null ? null : JSON.parse(text));
    })()),
    bibleSearchMarksChanged: () => { p.heard = true; },
  };
  p.note = (k, text) => {
    const a = p.marks.nt[k], gone = p.marks.changed.nt;
    if ((a ? a.t : '') === text) return;
    if (!(k in from)) from[k] = a ? { t: a.t, m: a.m } : null;
    if (text) p.marks.nt[k] = { t: text, m: Math.max(after(a && a.m), after(gone[k])) };
    else { delete p.marks.nt[k]; if (from[k]) gone[k] = from[k].m; }
    p.dirty = true;
  };
  p.highlight = (k, id) => {
    if (id) p.marks.hl[k] = id; else delete p.marks.hl[k];
    p.marks.changed.hl[k] = after(p.marks.changed.hl[k]);
    p.dirty = true;
  };
  p.save = async () => {
    const sent = from;
    from = {};
    let text;
    try { text = await p.win.bibleSearchSaveMarks(JSON.stringify(p.marks), JSON.stringify({ nt: sent, seed })); }
    catch (e) {
      from = sent;
      for (const k of Object.keys(sent)) if (sent[k] && !p.marks.nt[k]) p.marks.changed.nt[k] = sent[k].m;
      return e;
    }
    p.dirty = false;
    show(JSON.parse(text));
    return null;
  };
  return p;
}

/* One run. Every note written and every deletion is an event with a bit of its own, and
   `knows` of a device, a pane or a file is the bits of the events it takes in, so that
   "had seen it" is a fact here and not a guess from times. */
async function trial(kind, seed) {
  let s = (seed * 2654435761 + KINDS.indexOf(kind) * 97 + 1) % 4294967296;
  // mulberry32
  const rnd = (n) => { s = (s + 0x6D2B79F5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) % n; };
  const log = [], problems = [], count = { clock: 0, same: 0, again: 0, kept: 0, avoided: 0, blind: 0, overlap: 0 };
  const say = (...a) => log.push(a.join(' '));
  let clock = 100000, bits = 0n, words = 0, on = null;
  const bit = () => { bits = bits ? bits << 1n : 1n; return bits; };
  const versions = [], changes = [];
  const timers = new Map();
  globalThis.setTimeout = (fn) => { const id = {}; timers.set(id, { fn, on }); return id; };
  globalThis.clearTimeout = (id) => { timers.delete(id); };
  Date.now = () => clock + (on ? on.skew : 0);
  // `over` holds what did away with a note; empty while it counts.
  const write = (k, text, sees) => {
    const v = { k, text, bit: bit(), sees, over: new Set(), saved: false, m: -1 };
    versions.push(v);
    return v;
  };

  try {
    const first = M.marks();
    // Notes from before there were device files, on some verses.
    for (const k of VERSES) if (rnd(2)) { const text = 'old' + ++words; first.nt[k] = { t: text, m: 50 }; Object.assign(write(k, text, 0n), { saved: true, m: 50 }); }
    const start = rnd(4) ? JSON.stringify(first) : null;
    const known = start === null || !bits ? 0n : (bits << 1n) - 1n;   // every note so far
    if (start === null) versions.length = 0;
    const server = new Map(start === null ? [] : [[MAIN, { text: start, knows: known }]]);
    const devices = [];
    for (let i = 0; i < 3; i++) {
      const plain = await D.makeDevice(mod, H, start === null ? undefined : start, {}, D.storage(IDS[i]));
      const d = { ...plain, i, name: 'ABC'[i], own: FOLDER + IDS[i] + '.json', skew: [0, rnd(3) ? 0 : 5000, rnd(3) ? 0 : -3000][i], panes: [], fail: '', during: false, knows: known, file: new Map(), synced: new Map(), older: kind === 'older' || (kind === 'mixed' && i === 1) };
      if (start !== null) { d.synced.set(MAIN, start); d.file.set(MAIN, known); }
      const { process, create } = d.vault, store = d.vault._store;
      const fails = (path) => (path === MAIN ? d.fail === 'main' || d.fail === 'both' : d.fail === 'own' || d.fail === 'both' || (d.fail === 'once' && !(d.fail = '')));
      // `knows` of a file moves on when the plugin writes it.
      d.vault.process = async (f, fn) => {
        if (f.path === MAIN && d.during) { d.during = false; arrive(d, MAIN); }
        if (fails(f.path)) { fn(store.get(f.path)); throw new Error('disk full'); }
        const was = store.get(f.path), text = await process(f, fn);
        if (text !== was) d.file.set(f.path, d.knows);
        return text;
      };
      d.vault.create = async (path, text) => {
        if (fails(path)) throw new Error('disk full');
        const f = await create(path, text);
        d.file.set(path, d.knows);
        return f;
      };
      devices.push(d);
    }
    // One file of the server's reaches a device, whole, whatever was there.
    const arrive = (d, path) => {
      const theirs = server.get(path);
      if (!theirs || d.vault._store.get(path) === theirs.text) return;
      d.vault._external(path, theirs.text);
      d.synced.set(path, theirs.text);
      d.file.set(path, theirs.knows);
      d.knows |= theirs.knows;
      say(`   ${path === MAIN ? 'marks.json' : 'the file of ' + 'ABC'[IDS.findIndex((id) => path.includes(id))]} arrives at ${d.name}`);
    };
    const sync = (d, late) => {
      for (const path of [MAIN, d.own]) {
        const text = d.vault._store.get(path);
        if (text !== undefined && text !== d.synced.get(path)) { server.set(path, { text, knows: d.file.get(path) }); d.synced.set(path, text); }
        else if (path === MAIN && !(late && rnd(4) === 0)) arrive(d, path);
      }
      for (const path of server.keys()) if (path !== MAIN && path !== d.own && !(late && rnd(3) === 0)) arrive(d, path);
    };
    const stored = (d, path) => { const text = d.vault._store.get(path); return text === undefined ? {} : JSON.parse(text); };
    const last = (k) => versions.filter((v) => v.k === k);

    // What a pane or a device shows. A part nobody wrote is glued.
    const check = (nt, where, d) => {
      for (const k of VERSES) for (const part of parts(nt[k] && nt[k].t)) {
        if (last(k).some((v) => v.text === part)) continue;
        problems.push(`glued: ${where} shows ${JSON.stringify(part)} on verse ${k}`);
        write(k, part, 0n).over.add('told');   // told once
      }
    };
    const look = (d, p) => { check(p.marks.nt, `${d.name}${p.n}`, d); p.sees |= d.knows; };
    const save = async (d, p, twice) => {
      const knew = d.knows, writes = d.vault._writes.length;
      d.knows |= p.sees;
      let error;
      if (twice) {
        d.fail = 'once';
        const one = p.save(), two = p.save();
        if (await one) { count.overlap++; say(`   ${d.name}${p.n} saves twice at once, the first fails`); }
        error = await two;
        if (d.fail === 'once') d.fail = '';
      } else error = await p.save();
      if (d.vault._writes.length === writes && error) d.knows = knew;
      const own = stored(d, d.own), main = stored(d, MAIN);
      if (!error && p.mine.some((v) => own.saw && own.saw[v.k] && 'main' in own.saw[v.k])) count.blind++;
      for (const v of p.mine) {
        const n = [own, main].map((f) => (f.nt || {})[v.k]).find((x) => x && parts(x.t).includes(v.text));
        if (n) v.m = Math.max(v.m, n.m);
        if (!error) v.saved = true;
      }
      for (const e of p.gone) if (!error) e.saved = true;
      for (const e of p.gone) if (e.removal && own.changed && own.changed.nt && e.k in own.changed.nt) e.m = Math.max(e.m, own.changed.nt[e.k]);
      say(`   ${d.name}${p.n} saves: ${error ? error.message : 'ok'}`);
      // What an older page does not show is in the files all the same.
      for (const f of [own, main]) check(f.nt || {}, `${d.name}, after a save,`, d);
      // What was just saved shows, on a page opened right after.
      if (!error) {
        const now = JSON.parse(await d.plugin.marksFiles.load());
        for (const v of p.mine) if (!v.over.size && !parts((now.nt[v.k] || {}).t).includes(v.text)) problems.push(`hidden: ${JSON.stringify(v.text)} right after its save on ${d.name}`);
      }
      if (!error) { p.mine = []; p.gone = []; p.from = {}; if (!p.older) look(d, p); }
      return error;
    };
    const open = async (d) => {
      const p = d.older ? olderPage() : currentPage();
      Object.assign(p, { older: d.older, n: ++d.count || (d.count = 1), sees: 0n, mine: [], gone: [], from: {}, was: {} });
      p.view = d.open({ contentWindow: p.win, contentDocument: { addEventListener() {} } });
      await p.opened;
      d.panes.push(p);
      say(`${d.name}${p.n} opens`);
      look(d, p);
      return p;
    };
    // The timer after a change on disk: pages that listen save, and so catch up.
    const hear = async (d) => {
      for (const [id, x] of [...timers]) if (x.on === d) { timers.delete(id); x.fn(); }
      for (const p of d.panes) if (p.heard) { p.heard = false; await save(d, p); }
    };
    const close = async (d, p) => {
      // A page saves what it has when it is hidden. If that fails too, a change that did
      // reach the device's file in an earlier save stands, and undoing it was never saved.
      if (p.dirty && await save(d, p)) {
        for (const f of Object.values(p.from)) if (f.bits.some((b) => d.knows & b)) for (const v of f.on) v.over.add(f);
      }
      d.panes.splice(d.panes.indexOf(p), 1);
      const leaves = d.plugin.app.workspace.getLeavesOfType();
      leaves.splice(leaves.findIndex((x) => x.view === p.view), 1);
      say(`${d.name}${p.n} closes`);
    };
    const fresh = (k) => {
      const all = last(k).filter((v) => v.text.length < 24), any = all.length ? all[rnd(all.length)].text : '';
      const how = rnd(4);
      if (any && how === 0) return any + String.fromCharCode(97 + rnd(26)) + ++words;   // begins as another note does
      return ['s', 'so', 'the', 'a'][rnd(4)] + (how === 1 && !last(k).length ? '' : ++words);
    };
    const edit = async (d, p, k) => {
      const a = p.marks.nt[k] ? p.marks.nt[k].t : '', was = p.was[k] || (p.was[k] = []);
      const older = was.filter((x) => x && x !== a);
      let text, what, roll = rnd(100);
      if (!a && was.length && roll < 65) { text = was.filter(Boolean).pop() || fresh(k); what = 'types again'; }
      else if (!a) { text = fresh(k); what = 'adds'; }
      else if (roll < 25) { text = ''; what = 'deletes'; }
      else if (older.length && roll < 60) { text = older[older.length - 1]; what = 'puts back'; }
      else if (roll < 75) { text = a + ' ' + ++words; what = 'extends to'; }
      else { text = fresh(k); what = 'changes to'; }
      was.push(a);
      say(`${d.name}${p.n} verse ${k}: ${what} ${JSON.stringify(text)}, was ${JSON.stringify(a)}`);
      if (text === a) return;
      // What this page started from: `on` is the notes it showed at its last good save.
      const f = p.from[k] || (p.from[k] = { text: a, m: p.marks.nt[k] ? p.marks.nt[k].m : -1, on: last(k).filter((v) => parts(a).includes(v.text) && (p.sees & v.bit)), drafts: [], bits: [] });
      for (const v of f.drafts) v.over.add(f);
      const now = parts(text), stays = f.on.filter((v) => now.includes(v.text));
      for (const v of f.on) if (stays.includes(v)) v.over.delete(f); else v.over.add(f);
      const e = { k, bit: bit(), sees: p.sees, words: f.on.filter((v) => !stays.includes(v)).map((v) => v.text), removal: !text, m: f.m, saved: false };
      // Only the last of these counts: what is undone before a save was no change.
      for (const x of p.gone) if (x.k === k) x.words = [];
      if (e.words.length) f.bits.push(e.bit);
      changes.push(e); p.gone.push(e); p.sees |= e.bit;
      p.note(k, text);
      f.drafts = now.filter((part) => !stays.some((v) => v.text === part)).map((part) => write(k, part, p.sees));
      for (const v of f.drafts) { v.m = p.marks.nt[k].m; p.mine.push(v); p.sees |= v.bit; }
    };

    for (let step = 0; step < 26; step++) {
      const d = on = devices[rnd(3)];
      clock += 1 + rnd(40);
      // A sync takes marks.json away for a while, or the app restarts. See the known limit above.
      const has = (path) => d.vault._store.has(path), some = IDS.some((id) => has(FOLDER + id + '.json'));
      if (rnd(12) === 0 && has(MAIN)) {
        if (!some) count.avoided++;
        else {
          await d.vault.delete({ path: MAIN });
          d.synced.delete(MAIN);
          say(`${d.name}: marks.json disappears`);
        }
      }
      if (rnd(15) === 0) {
        while (d.panes.length) await close(d, d.panes[0]);
        const files = d.plugin.marksFiles;
        d.plugin.marksFiles = new files.constructor(d.plugin.app);
        d.plugin.marksFiles.name = files.name;
        say(`${d.name}: restarts`);
      }
      const roll = rnd(100);
      if (roll < 8) { d.fail = d.fail ? '' : ['main', 'main', 'own', 'both'][rnd(4)]; say(`${d.name}: ${d.fail ? 'writes fail: ' + d.fail : 'writes work again'}`); continue; }
      if (roll < 28) { say(`${d.name} syncs`); sync(d, true); if (rnd(2)) await hear(d); continue; }
      if (roll < 33) { await hear(d); continue; }
      if (!d.panes.length || (d.panes.length < 2 && roll < 45)) { await open(d); if (roll < 45) continue; }
      const p = d.panes[rnd(d.panes.length)];
      if (roll < 50) { await close(d, p); continue; }
      if (roll < 57) { await save(d, p); continue; }
      if (rnd(8) === 0) d.during = true;
      if (rnd(8) === 0) { p.highlight(String(90 + rnd(3)), rnd(3) ? 's' + (1 + rnd(2)) : null); say(`${d.name}${p.n} highlights`); await save(d, p); continue; }
      // Often a failed save and what the reader does about it, on one verse.
      const k = VERSES[rnd(VERSES.length)], trouble = rnd(3) === 0;
      if (trouble) { d.fail = ['main', 'main', 'own', 'both'][rnd(4)]; say(`${d.name}: writes fail: ${d.fail}`); }
      await edit(d, p, k);
      await save(d, p, !d.fail && rnd(6) === 0);
      if (rnd(3) === 0) await hear(d);
      d.during = false;
      if (!trouble) continue;
      for (let more = rnd(3); more; more--) {
        clock += 1 + rnd(20);
        if (rnd(3) === 0) await edit(d, p, k);
        await save(d, p);
      }
      if (rnd(3)) { d.fail = ''; say(`${d.name}: writes work again`); }
      if (rnd(3) === 0) { say(`${d.name} syncs`); sync(d, true); }
      const q = d.panes.find((x) => x !== p);
      if (q && rnd(3)) await save(d, q);
      else if (rnd(3) === 0) await hear(d);
      clock += 1 + rnd(20);
      if (d.panes.includes(p) && rnd(4)) { await edit(d, p, k); await save(d, p); }
    }

    say('the end: writes work, pages save what they have and close, and everything syncs');
    for (const d of devices) {
      on = d; clock += 10; d.fail = ''; d.during = false;
      for (const p of d.panes.slice()) {
        if (p.dirty) { const e = await save(d, p); if (e) problems.push(`stuck: ${d.name}${p.n} cannot save: ${e.message}`); }
        await close(d, p);
      }
    }
    let ends = [], writes = [];
    for (let pass = 0; pass < 6; pass++) {
      writes = devices.map((d) => d.vault._writes.length);
      ends = [];
      for (const d of devices) { on = d; sync(d); const text = await d.plugin.marksFiles.load(); ends.push(text === null ? M.marks() : JSON.parse(text)); }
      timers.clear();
    }
    const plain = (m) => JSON.stringify(['hl', 'nt'].map((x) => Object.entries(m[x] || {}).map(([k, v]) => [k, v.t || v]).sort()));
    if (new Set(ends.map(plain)).size > 1) problems.push('differ: ' + ends.map(plain).join(' | '));
    if (devices.some((d, i) => d.vault._writes.length !== writes[i])) problems.push('busy: still writing after five rounds');
    check(ends[0].nt, 'the end', null);
    for (const k of VERSES) {
      const shown = parts(ends[0].nt[k] && ends[0].nt[k].t);
      for (const part of new Set(shown)) if (last(k).every((v) => v.text !== part || v.over.size)) count.again++;
      for (const v of last(k)) {
        if (!v.saved || v.over.size) continue;
        if (shown.includes(v.text)) { count.kept++; continue; }
        // Dated by a clock that runs ahead, a removal also beats a note its reader never
        // saw. Only with the same words, and not when the note was written knowing of it.
        if (v.m >= 0 && changes.some((e) => e.k === k && e.removal && e.words.includes(v.text) && !(e.sees & v.bit) && !(v.sees & e.bit) && e.m >= v.m)) { count.clock++; continue; }
        if (changes.some((e) => e.k === k && e.saved && e.words.includes(v.text) && !(e.sees & v.bit) && !(v.sees & e.bit))) { count.same++; continue; }
        problems.push(`lost: ${JSON.stringify(v.text)} on verse ${k}, shown is ${JSON.stringify(shown)}`);
      }
    }
  } catch (e) { problems.push('error: ' + (e.stack || e)); }
  finally { Date.now = realNow; globalThis.setTimeout = realSet; globalThis.clearTimeout = realClear; }
  return { problems, log, count };
}

(async () => {
  const [, , only, one] = process.argv;
  if (one !== undefined) {
    const r = await trial(only, +one);
    console.log(r.log.join('\n') + '\n' + (r.problems.join('\n') || 'nothing wrong'));
    process.exit(r.problems.length ? 1 : 0);
  }
  const runs = +process.env.BIBLE_SEARCH_RUNS || 700, from = +process.env.BIBLE_SEARCH_SEED || 0;
  let bad = 0;
  for (const kind of KINDS) {
    if (only && only !== kind) continue;
    const total = {}, kinds = {}, failed = [];
    for (let i = from; i < from + runs; i++) {
      const r = await trial(kind, i);
      for (const [k, n] of Object.entries(r.count)) total[k] = (total[k] || 0) + n;
      if (r.problems.length) { failed.push([i, r]); for (const x of new Set(r.problems.map((p) => p.split(':')[0]))) kinds[x] = (kinds[x] || 0) + 1; }
    }
    const counts = `${total.kept} notes kept; allowed for: ${total.clock} by the clock rule, ${total.same} in the same words; ${total.again} shown again after being undone; ${total.blind} saves without sight of marks.json; ${total.overlap} failed with another on its way; known limit kept out ${total.avoided} times`;
    if (!failed.length) { console.log(`ok   random-failed-saves-${kind}-page (seeds ${from} to ${from + runs - 1}: ${counts})`); continue; }
    bad++;
    console.log(`FAIL random-failed-saves-${kind}-page — ${failed.length} of ${runs} runs: ${JSON.stringify(kinds)} (${counts})`);
    const [seed, r] = failed.sort((a, b) => a[1].log.length - b[1].log.length)[0];
    console.log(`     the shortest: node tests/device-random.test.cjs ${kind} ${seed}\n       ${r.log.join('\n       ')}\n     ${r.problems.join('\n     ')}`);
    if (process.env.BIBLE_SEARCH_LIST) for (const [i, x] of failed) console.log(`     ${i}: ${x.problems.join(' ; ').slice(0, 230)}`);
  }
  if (bad) process.exit(1);
  console.log(`PASS — Failed saves lose no note (${KINDS.length} kinds of page, ${runs} runs each).`);
})();
