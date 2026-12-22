'use strict';
/* Guard: the large case, 1,100 notes and 3,300 highlights from five devices, opens and
   saves in at most 60 ms, reading and writing the stand-in vault included. The middle of
   15 runs counts. Run it on a machine that is not busy: it measures the clock on the wall. */
const os = require('os');
const H = require('./helpers/harness.cjs');
const D = require('./helpers/device.cjs');
H.stubObsidian(D.obsidianStubs);
globalThis.window = { setTimeout: () => 0, clearTimeout() {}, localStorage: D.storage() };
const M = require('./helpers/marks.cjs');
const mod = M.plugin();
const LIMIT = 60;
const IDS = ['aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc', 'dddddddddd', 'eeeeeeeeee'];
const T0 = 1766400000000;

function deviceFile(id, notes, highlights, from) {
  const f = { v: 1, sets: M.SETS.slice(0, 1), hl: {}, bm: {}, nt: {}, changed: { hl: {}, nt: {}, sets: {} }, saw: {} };
  for (let i = 0; i < highlights; i++) { f.hl[from + i] = 's1'; f.changed.hl[from + i] = T0 + i; }
  for (let i = 0; i < notes; i++) { f.nt[from + i] = { t: ('Note ' + i + ' from ' + id + '. ').padEnd(300, 'words and more '), m: T0 + i }; f.saw[from + i] = {}; }
  return JSON.stringify(f);
}
const files = {};
[[500, 1500, 1], [400, 1000, 3000], [100, 500, 6000], [0, 0, 1], [100, 300, 8000]].forEach(([n, h, from], i) => { files[M.FOLDER + IDS[i] + '.json'] = deviceFile(IDS[i], n, h, from); });
const device = (main, others) => D.makeDevice(mod, H, main, others, D.storage(IDS[0]));
const middle = (a) => a.sort((x, y) => x - y)[a.length >> 1];

test().catch((e) => { console.log('FAIL load-under-60-ms-large-case — ' + e.message); process.exit(1); });
async function test() {
  const first = await device('{}', files);
  await first.plugin.marksFiles.load();
  const main = first.text(), count = JSON.parse(main);
  if (Object.keys(count.nt).length !== 1100 || Object.keys(count.hl).length !== 3300) throw new Error('the case is not the size it should be');
  const times = { 'open, marks.json up to date': [], 'open, one device’s changes missing from marks.json': [], 'save a note': [] };
  const [opened, behind, saved] = Object.values(times);
  const clock = async (list, fn) => { const t0 = performance.now(); await fn(); list.push(performance.now() - t0); };
  const some = Object.fromEntries(Object.entries(files).filter(([p]) => !p.includes(IDS[1])));
  const old = await device('{}', some);
  await old.plugin.marksFiles.load();
  for (let i = 0; i < 15; i++) {
    const d = await device(main, files);
    await clock(opened, () => d.plugin.marksFiles.load());
    const e = await device(old.text(), files);
    await clock(behind, () => e.plugin.marksFiles.load());
    const p = await M.openPage(d);
    p.note('9999', 'new');
    await clock(saved, () => p.save());
    if (!d.marks().nt['9999'] || Object.keys(e.marks().nt).length !== 1100) throw new Error('the marks are not all there');
  }
  const load = os.loadavg()[0].toFixed(1) + ' on ' + os.cpus().length + ' cores';
  let slow = false;
  for (const [what, list] of Object.entries(times)) {
    const ms = middle(list);
    if (ms > LIMIT) slow = true;
    console.log(`     ${what}: ${ms.toFixed(1)} ms (fastest ${list[0].toFixed(1)}, slowest ${list[list.length - 1].toFixed(1)})`);
  }
  if (slow) throw new Error(`more than ${LIMIT} ms; the machine's load was ${load}`);
  console.log(`ok   load-under-60-ms-large-case (load ${load})\nPASS — The large case stays within ${LIMIT} ms (3 measurements).`);
}
