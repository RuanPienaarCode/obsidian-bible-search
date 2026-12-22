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

async function makeDevice(mod, H, file, others = {}) {
  const vault = H.makeVault(file === undefined ? { ...others } : { ...others, [MARKS]: file });
  const leaves = [];
  const plugin = new mod();
  plugin.app = { vault, workspace: { getLeavesOfType: () => leaves, on() {}, onLayoutReady() {} } };
  await plugin.onload();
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
module.exports = { makeDevice, obsidianStubs, MARKS };
