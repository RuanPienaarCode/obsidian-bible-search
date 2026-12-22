'use strict';
/* One device: a stand-in vault, the real plugin loaded onto it, and panes whose page
   talks to the plugin's real bridge. Runs in node and in a browser alike. */
const MARKS = 'Bible/search-data/marks.json';

// Obsidian's classes, as much of them as loading the plugin needs.
const obsidianStubs = {
  ItemView: class { constructor(leaf) { this.leaf = leaf; } },
  Plugin: class {
    registerView() {} addRibbonIcon() {} addCommand() {} addSettingTab() {} registerObsidianProtocolHandler() {} registerEvent() {}
    async loadData() { return { onboarded: true, htmlPath: 'Bible Search.html' }; }
    async saveData() {}
  },
};

/* `storage` is the device's own browser storage, where the plugin keeps the name of its
   marks file: see storage(). Without it the plugin uses whatever the test runs in. */
async function makeDevice(mod, H, file, others = {}, storage) {
  const vault = H.makeVault(file === undefined ? { ...others } : { ...others, [MARKS]: file });
  const leaves = [];
  const plugin = new mod();
  plugin.app = { vault, workspace: { getLeavesOfType: () => leaves, on() {}, onLayoutReady() {} } };
  await plugin.onload();
  if (storage && plugin.marksFiles) {
    const was = window.localStorage;
    window.localStorage = storage;
    plugin.marksFiles.deviceName();
    window.localStorage = was;
  }
  return {
    vault, plugin,
    // A pane showing `iframe`, wired as the plugin wires it when a page has loaded.
    open(iframe) {
      const view = new mod.BibleSearchView({}, plugin);
      view.app = plugin.app;
      view.frame = iframe;
      leaves.push({ view });
      view.wireBridge(iframe);
      return view;
    },
    marks: () => JSON.parse(vault._store.get(MARKS)),
    text: () => vault._store.get(MARKS),
    sync: (text) => vault._external(MARKS, typeof text === 'string' ? text : JSON.stringify(text)),
    writes: () => vault._writes.length,
  };
}
const storage = (name) => {
  const held = new Map(name ? [['bible-search-device', name]] : []);
  return { getItem: (k) => (held.has(k) ? held.get(k) : null), setItem: (k, v) => { held.set(k, String(v)); } };
};
module.exports = { makeDevice, storage, obsidianStubs, MARKS };
