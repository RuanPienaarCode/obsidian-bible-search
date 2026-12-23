'use strict';
/* Portable bare-node test harness for an Obsidian plugin.
 *
 * Copy this into <plugin>/tests/helpers/harness.cjs and require it from every
 * guard test. It carries only the parts that are the SAME for every plugin:
 *
 *   stubObsidian()   swaps the `obsidian` module for a stub before any src/
 *                    file is required, so modules that import setIcon / TFile /
 *                    Modal / Plugin load in plain node with no Electron.
 *
 *   makeVault(files) an in-memory vault implementing the slice of app.vault
 *                    that plugin code actually touches. `files` is a plain
 *                    { 'path/to/file.md': 'contents' } map.
 *
 * Everything plugin-specific — how you build the context object your modules
 * receive, which modules you register and in what order — goes in a per-plugin
 * makeCtx() beneath these. See references/worked-examples.md in the
 * obsidian-guard-test skill for a real one.
 *
 * No dependencies, no package.json, no test runner. `node tests/x.test.cjs`.
 */

const Module = require('module');

/* ------------------------------ vault types ------------------------------ */
class TFile {
  constructor(p, vault) {
    this.path = p;
    this.vault = vault;
    const base = p.split('/').pop();
    const dot = base.lastIndexOf('.');
    this.basename = dot > 0 ? base.slice(0, dot) : base;
    this.extension = dot > 0 ? base.slice(dot + 1) : '';
    this.name = base;
  }
}
class TFolder {
  constructor(p) {
    this.path = p;
    this.name = p.split('/').pop();
    this.children = [];
  }
}

/* ------------------------------ obsidian stub ---------------------------- */
/* Must run BEFORE the first require() of any src/ module. Idempotent, so
   several test files in one process are fine.

   Extend `extra` when your plugin imports a symbol not listed here — an
   unstubbed import surfaces as `X is not a constructor`, which is a harness
   gap, not a plugin bug. Keep the stub minimal: the more behaviour you
   simulate, the more you are testing your own mirror instead of the plugin. */
let stubbed = false;
function stubObsidian(extra = {}) {
  if (stubbed) return { TFile, TFolder };
  const origLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'obsidian') {
      return {
        setIcon() {},
        // Mirrors the real normalizePath closely enough for path tests:
        // backslashes to slashes, collapsed and trimmed slashes, NFC. The NFC
        // step matters — macOS hands back decomposed filenames.
        normalizePath: p => String(p).replace(/\\/g, '/').replace(/\/+/g, '/')
          .replace(/^\/|\/$/g, '').normalize('NFC'),
        Notice: class {},
        Modal: class {},
        Setting: class {},
        PluginSettingTab: class {},
        ItemView: class {},
        Plugin: class {},
        Component: class {},
        MarkdownRenderer: { render() {}, renderMarkdown() {} },
        requestUrl: async () => ({ status: 200, text: '', json: {} }),
        TFile,
        TFolder,
        ...extra,
      };
    }
    return origLoad.call(this, request, ...rest);
  };
  stubbed = true;
  return { TFile, TFolder };
}

/* ------------------------------ fake vault ------------------------------- */
/* Implements the vault surface plugin code reaches for. Folder membership is
   rebuilt on every mutation so getFolderByPath().children is always right —
   tests that create files and then walk a folder depend on that.

   Three behaviours are copied from Obsidian because plugin faults have hidden
   behind a stand-in that lacked them:
     · process() reads first, and when the callback returns the same text it writes
       nothing and fires no "modify";
     · modify() writes without reading;
     · create() refuses a path that exists on disk, even one the vault has not
       listed yet.
   Test controls: _unreadable (paths whose read fails), _hideFromIndex(path) (on
   disk, not listed), _external(path, text) (a sync service writing the file),
   _writes (every path written, in order). */
function makeVault(files = {}) {
  const store = new Map(Object.entries(files));
  const nodes = new Map();   // path -> TFile | TFolder
  const unreadable = new Set();
  const unlisted = new Set();
  const handlers = [];
  const writes = [];
  const stats = new Map();
  let tick = 1;

  const fire = (name, f) => { for (const h of handlers.slice()) if (h.name === name) h.fn(f); };
  const readText = p => {
    if (unreadable.has(p)) throw new Error('EIO: read ' + p);
    if (!store.has(p)) throw new Error('ENOENT: ' + p);
    return store.get(p);
  };
  // What reaches disk, then what the vault tells its listeners about it.
  const put = (p, content) => {
    const known = nodes.get(p);
    store.set(p, content);
    unreadable.delete(p);
    stats.set(p, { mtime: ++tick, size: content.length === undefined ? content.byteLength : content.length });
    if (known instanceof TFile) { known.stat = stats.get(p); fire('modify', known); return; }
    unlisted.delete(p);
    rebuild();
    fire('create', nodes.get(p));
  };

  const vault = {
    async cachedRead(f) { return readText(f.path); },
    async read(f) { return readText(f.path); },
    async readBinary(f) { return new TextEncoder().encode(readText(f.path)).buffer; },
    async modify(f, content) { writes.push(f.path); put(f.path, content); },
    async process(f, fn) {
      const before = readText(f.path);
      const after = fn(before);
      if (after === before) return after;
      writes.push(f.path);
      put(f.path, after);
      return after;
    },
    async create(p, content) {
      if (store.has(p)) throw new Error('File already exists.');
      writes.push(p);
      put(p, content);
      return nodes.get(p);
    },
    async createFolder(p) { store.set(p + '/.folder', ''); rebuild(); },
    async modifyBinary(f, data) { store.set(f.path, data); },
    async createBinary(p, data) { store.set(p, data); rebuild(); },
    async trash(f) { store.delete(f.path); rebuild(); },
    async delete(f) { store.delete(f.path); rebuild(); },
    getAbstractFileByPath(p) { return nodes.get(p) || null; },
    // Typed getters (Obsidian 1.5+). Same null-on-miss contract as the
    // untyped one, PLUS null when something of the other kind sits at the
    // path — which is exactly why src/ should prefer them.
    getFileByPath(p) { const n = nodes.get(p); return n instanceof TFile ? n : null; },
    getFolderByPath(p) { const n = nodes.get(p); return n instanceof TFolder ? n : null; },
    getRoot() { return nodes.get('') || null; },
    getFiles() { return [...nodes.values()].filter(n => n instanceof TFile); },
    getMarkdownFiles() { return vault.getFiles().filter(f => f.extension === 'md'); },
    on(name, fn) { const h = { name, fn }; handlers.push(h); return h; },
    adapter: {
      async exists(p) { return store.has(p); },
      async read(p) { return readText(p); },
      async write(p, content) { writes.push(p); put(p, content); },
    },
    _store: store,
    _writes: writes,
    _unreadable: unreadable,
    _hideFromIndex(p) { unlisted.add(p); rebuild(); },
    _external(p, content) { put(p, content); },
  };

  function rebuild() {
    nodes.clear();
    const folders = new Map();
    const root = new TFolder('');
    folders.set('', root);
    nodes.set('', root);

    // Walk the whole ancestor chain, not just the immediate parent, so a file
    // at a/b/c.md creates both 'a' and 'a/b' with correct children arrays.
    const ensureFolder = dir => {
      let acc = '';
      for (const seg of dir ? dir.split('/') : []) {
        const child = acc ? acc + '/' + seg : seg;
        if (!folders.has(child)) {
          const fo = new TFolder(child);
          folders.set(child, fo);
          nodes.set(child, fo);
          folders.get(acc).children.push(fo);
        }
        acc = child;
      }
      return folders.get(dir);
    };

    for (const p of store.keys()) {
      const dir = p.split('/').slice(0, -1).join('/');
      const parent = ensureFolder(dir);
      if (p.endsWith('/.folder')) continue;   // folder marker, not a real file
      if (unlisted.has(p)) continue;
      const f = new TFile(p, vault);
      if (!stats.has(p)) stats.set(p, { mtime: tick, size: store.get(p).length });
      f.stat = stats.get(p);
      nodes.set(p, f);
      f.parent = parent; parent.children.push(f);
    }
  }
  rebuild();
  return vault;
}

/* --------------------------- assertion counter --------------------------- */
/* A guard test's last line should say how much it actually proved. A suite
   that silently ran zero assertions is indistinguishable from a green one. */
function counter() {
  const assert = require('assert');
  let n = 0;
  return {
    eq(a, b, msg) { assert.deepStrictEqual(a, b, msg); n++; },
    ok(c, msg) { assert.ok(c, msg); n++; },
    throws(fn, msg) { assert.throws(fn, msg); n++; },
    get count() { return n; },
    done(what) { console.log(`PASS — ${what} (${n} assertions).`); },
  };
}

/* Runs every named case, so one failure does not hide the rest, and exits 1 if any
   failed. */
async function runCases(cases) {
  let bad = 0;
  for (const [name, fn] of cases) {
    try { await fn(); console.log('ok   ' + name); }
    catch (e) { bad++; console.log('FAIL ' + name + ' — ' + String(e && e.message || e).split('\n').slice(0, 6).join(' ')); }
  }
  if (bad) { console.log(`${bad} of ${cases.length} failed`); process.exit(1); }
}

module.exports = { runCases, stubObsidian, makeVault, counter, TFile, TFolder };
