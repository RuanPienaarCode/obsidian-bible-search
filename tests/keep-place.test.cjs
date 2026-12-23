'use strict';
/* Guard: a page that is made again while it is open comes back where the reader was, and
   waits while a note is being written. */
const H = require('./helpers/harness.cjs');
const D = require('./helpers/device.cjs');
H.stubObsidian(D.obsidianStubs);
const timers = new Map(); let ids = 0;
const setT = (f, ms) => { timers.set(++ids, { f, ms }); return ids; }, clearT = (id) => timers.delete(id);
globalThis.window = { setTimeout: setT, clearTimeout: clearT };
globalThis.document = { body: { classList: { contains: () => false } } };
const mod = require('../main.js');
const t = H.counter();
// Runs what is due, once.
const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
const tick = (plugin) => { const e = timers.get(plugin._refreshTimer); timers.delete(plugin._refreshTimer); if (e) e.f(); return e && e.ms; };

(async () => {
  const device = await D.makeDevice(mod, H, undefined), { plugin } = device;
  const page = (o) => ({ contentWindow: { ...o }, contentDocument: { addEventListener() {} } });
  const calls = [];

  // the_place_goes_from_the_old_page_to_the_new_one
  const view = device.open(page({ bibleSearchWhere: () => '{"place":"map"}' }));
  t.ok(typeof view.keepPlace === 'function', 'the view can ask the page where the reader is');
  view.keepPlace();
  view.frame = null;
  view.keepPlace();   // rendered again before the new page was there
  view.frameLoaded(page({ bibleSearchReturn: (w) => calls.push(['return', w]), bibleSearchHostReady: () => { calls.push(['ready']); } }));
  t.eq(calls, [['return', '{"place":"map"}'], ['ready']], 'told before the page starts');
  calls.length = 0;
  view.frameLoaded(page({ bibleSearchReturn: (w) => calls.push(['return', w]), bibleSearchHostReady: () => { calls.push(['ready']); } }));
  t.eq(calls, [['ready']], 'once');

  // a_page_without_the_tools_is_left_alone
  view.frame = page({ bibleSearchWhere: () => { throw new Error('gone'); } });
  view.keepPlace();
  view.frameLoaded(page({ bibleSearchHostReady: () => { calls.push(['old']); } }));
  t.eq(calls, [['ready'], ['old']], 'an older page starts as it always did');

  // a_note_being_written_is_waited_for
  Object.assign(globalThis, { setTimeout: setT, clearTimeout: clearT });
  try {
    let busy = true, renders = 0;
    view.frame = page({ bibleSearchBusy: () => busy });
    view.render = () => { renders++; };
    plugin.app.workspace.getLeavesOfType = () => [{ view }];
    plugin.refreshViews(); tick(plugin);
    t.eq(renders, 0, 'not while someone is writing');
    t.ok(timers.has(plugin._refreshTimer), 'but it is not forgotten');
    busy = false; tick(plugin);
    t.eq(renders, 1, 'when they are done');
    busy = true; plugin.refreshViews(); tick(plugin);
    plugin.onunload();
    t.ok(!timers.has(plugin._refreshTimer), 'and a plugin switched off stops waiting');
  } finally { Object.assign(globalThis, real); }
  t.done('The page comes back where the reader was');
})().catch((e) => { console.error(e); process.exit(1); });
