'use strict';
/* Guard: Bible Search reads and writes vault files through the Vault API, never
   vault.adapter, and rewrites a file that already exists with vault.process.

   The fake vault's adapter THROWS on any touch, so a regression to adapter.read /
   adapter.write fails loudly here instead of silently working on desktop.

   Negative control (proves the test is load-bearing): in main.js revert
   writeVaultText's `app.vault.process(f, () => text)` to `app.vault.modify(f, text)`,
   or readVaultText's `app.vault.read(f)` to `app.vault.adapter.read(path)`. */
const H = require('./helpers/harness.cjs');
H.stubObsidian();
const mod = require('../main.js');
const T = mod.__testables;
const t = H.counter();

(async () => {
  const vault = H.makeVault({ 'Bible/on-this-day.json': JSON.stringify({ '03-07': { label: 'March 7', entries: [] } }), 'Bible/search-data/lex-meta.json': JSON.stringify({ n: 3, hebrew: 1, greek: 2 }), 'Bible/search-data/lex.json': '[]' });
  vault.adapter = new Proxy({}, { get() { throw new Error('vault.adapter was touched'); } });
  const log = [];
  for (const m of ['process', 'create', 'modify']) {
    const real = vault[m] && vault[m].bind(vault);
    if (real) vault[m] = async (...a) => { log.push([m, a[0] && a[0].path || a[0]]); return real(...a); };
  }
  if (!vault.process) {
    vault.process = async (f, fn) => { log.push(['process', f.path]); const next = fn(await vault.read(f)); await vault.modify(f, next); return next; };
    const rawModify = vault.modify; vault.modify = async (f, c) => rawModify(f, c);
  }
  const app = { vault };

  t.eq(await T.readVaultText(app, 'Bible/on-this-day.json') !== null, true, 'readVaultText reads a listed file');
  t.eq(await T.readVaultText(app, 'Bible/nope.json'), null, 'readVaultText is null for an unlisted path');

  const otd = await T.buildOnThisDayFromVault(app);
  t.eq(Object.keys(otd), ['03-07'], 'On This Day pack read without the adapter');
  const lex = await T.readLexiconMeta(app);
  t.eq(lex && lex.n, 3, 'lexicon meta read without the adapter');

  log.length = 0;
  await T.writeVaultText(app, 'Bible/on-this-day.json', 'rewritten');
  t.eq(log[0], ['process', 'Bible/on-this-day.json'], 'an existing file is rewritten with vault.process');
  t.eq(await T.readVaultText(app, 'Bible/on-this-day.json'), 'rewritten', 'and the text landed');
  log.length = 0;
  await T.writeVaultText(app, 'Bible/new.json', 'fresh');
  t.eq(log.map((c) => c[0]), ['create'], 'a new file is created');

  t.done('Bible Search vault access stays on the Vault API');
})().catch((e) => { console.error(e); process.exit(1); });
