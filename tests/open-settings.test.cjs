'use strict';
/* Guard: the page can open the plugin's settings, and the page fills its pane. */
const fs = require('fs');
const path = require('path');
const H = require('./helpers/harness.cjs');
const D = require('./helpers/device.cjs');
H.stubObsidian(D.obsidianStubs);
globalThis.window = { setTimeout: () => 0, clearTimeout() {} };
const mod = require('../main.js');
const t = H.counter();

(async () => {
  // the_bridge_offers_settings
  const device = await D.makeDevice(mod, H, undefined), win = {}, calls = [];
  device.open({ contentWindow: win, contentDocument: { addEventListener() {} } });
  t.eq(typeof win.bibleSearchOpenSettings, 'function', 'the page is given a way in');
  const app = device.plugin.app;
  device.plugin.manifest = { id: 'bible-search' };
  app.setting = { open: () => calls.push('open'), openTabById: (id) => calls.push(id) };
  win.bibleSearchOpenSettings('something', 'else');
  t.eq(calls, ['open', device.plugin.manifest.id], 'which opens this plugin’s own tab and nothing the page names');
  app.setting = undefined;
  win.bibleSearchOpenSettings();
  t.ok(true, 'and is harmless where Obsidian has no such window');

  // the_view_has_no_wasted_padding: Obsidian pads .view-content with two classes, so one is not enough.
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  t.ok(/\.workspace-leaf-content \.view-content\.bible-search-view\s*\{[^}]*padding:\s*0/.test(css), 'the rule outranks Obsidian’s own');
  t.done("The page can open the settings and fills its pane");
})().catch((e) => { console.error(e); process.exit(1); });
