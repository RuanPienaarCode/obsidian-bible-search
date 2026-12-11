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
   tests that create files and then walk a folder depend on that. */
function makeVault(files = {}) {
  const store = new Map(Object.entries(files));
  const nodes = new Map();   // path -> TFile | TFolder

  const vault = {
    async cachedRead(f) { return store.get(f.path); },
    async read(f) { return store.get(f.path); },
    async modify(f, content) { store.set(f.path, content); },
    async create(p, content) { store.set(p, content); rebuild(); return nodes.get(p); },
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
    on: () => ({}),
    _store: store,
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
      const f = new TFile(p, vault);
      nodes.set(p, f);
      parent.children.push(f);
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

module.exports = { stubObsidian, makeVault, counter, TFile, TFolder };
