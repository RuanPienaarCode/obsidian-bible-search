'use strict';
/* Guard: the little models on the map. Which of them move, when they do and when they rest,
   and what shows in a vault with older files.

     BIBLE_SEARCH_TEMPLATE=<bible-search-template.html> \
     BIBLE_SEARCH_BROWSER=<a Chromium or chrome-headless-shell program> \
     node tests/map-models.test.cjs [part of a case name]

   Both come from outside, as in page-reading.test.cjs; without them this FAILS. The map files are
   those of the template's own repository, in its data folder. */
const fs = require('fs');
const http = require('http');
const path = require('path');
const TEMPLATE = process.env.BIBLE_SEARCH_TEMPLATE, BROWSER = process.env.BIBLE_SEARCH_BROWSER;
for (const [name, file] of Object.entries({ BIBLE_SEARCH_TEMPLATE: TEMPLATE, BIBLE_SEARCH_BROWSER: BROWSER })) {
  if (!file || !fs.existsSync(file)) {
    console.error(`NOT RUN — ${name} ${file ? 'names no file: ' + file : 'is not set'}. See the top of tests/map-models.test.cjs.`);
    process.exit(1);
  }
}
const H = require('./helpers/harness.cjs');
const { openPage } = require('./helpers/browser.cjs');
H.stubObsidian();
const T = require('../main.js').__testables;

const cases = [];
/* `without`: files the vault does not hold. `broken`: files that are not whole. */
const test = (name, fn, on = {}) => cases.push({ name, fn, on: { without: [], broken: [], ...on } });

/* ── the layer by itself ── `bench` gives it a map of its own. Everything below `test(` runs in the page. */
test('seven-kinds-move-and-three-stand-still', async () => {
  for (const [kind, moves] of Object.entries({ camp: 1, tabernacle: 1, altar: 1, army: 1, battle: 1, miracle: 1, voice: 1, city: 0, town: 0, temple: 0 })) for (const s of [10000, 30000]) for (const dark of [false, true]) {
    const b = await bench([[kind, 200, 200]], { s, dark });
    eq(b.m.drawn().live.length, moves, `${kind} at ${s}`);
    const seen = [b.over()];
    // A battle's light passes once in seven seconds.
    for (let i = 0; i < 15 && (!moves || new Set(seen).size < 2); i++){ skip(500); await frames(2); seen.push(b.over()); }
    eq(new Set(seen).size > 1, !!moves, `${kind} at ${s}, ${dark ? 'dark' : 'light'}: the picture changes`);
    b.m.rest();
  }
});
test('a-drawing-this-page-does-not-know-shows-its-kind-instead', async () => {
  const odd = await bench([['altar', 200, 200, 'lighthouse']], { s: 30000 }), had = [odd.map(), odd.over()]; odd.m.rest();
  const own = await bench([['altar', 200, 200]], { s: 30000 }); eq(own.m.drawn().live, ['e0']); eq(had[0], own.map(), 'on the map');
  const drawn = (b) => { b.state.group = ['e0']; const cv = b.m.views.models().flat(9).map((n) => n.querySelector('.am-pic')).find(Boolean); return hash(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data); };
  const it = drawn(own); ok(it !== 'empty', 'a picture'); eq(drawn(await bench([['altar', 200, 200, 'lighthouse']], { s: 30000 })), it, 'and in a list');
});
test('nothing-moves-far-out', async () => {
  const b = await bench([['altar', 200, 200], ['camp', 100, 100]], { s: 1500 });
  eq([b.m.drawn().level, b.m.drawn().live, b.m.drawn().moving], ['dot', [], false]);
  await quiet('far out');
  b.draw({ s: 30000 }); eq(b.m.drawn().live, [], 'closer in they first fade in'); skip(172); b.draw(); eq(b.m.drawn().live.length, 2, 'and move as soon as they are there');
  b.draw({ s: 1500 }); await quiet('far out again');
  eq(b.over(), 'empty', 'and nothing of them is left over the map');
});
test('at-most-eight-move-those-nearest-the-middle', async () => {
  const at = Array.from({ length: 24 }, (_, i) => ['altar', 60 + (i % 6) * 100, 60 + Math.floor(i / 6) * 100]);
  const b = await bench(at, { s: 30000, W: 620, H: 480 }), near = at.map(([, x, y], i) => [Math.hypot(x - 310, y - 480 * .45), 'e' + i]).sort((p, q) => p[0] - q[0]).slice(0, 8).map((q) => q[1]);
  eq([...b.m.drawn().live].sort(), near.sort());
  b.state.model = 'e23'; b.draw();
  eq([b.m.drawn().live.length, b.m.drawn().live.includes('e23')], [8, true], 'the open entry is one of them, wherever it stands');
});
test('what-is-off-the-map-does-not-move', async () => {
  const b = await bench([['altar', -20, 100], ['altar', 420, 100], ['altar', 200, 200]], { s: 30000 });
  eq(b.m.drawn().live, ['e2']);
});
test('they-rest-twenty-seconds-after-the-last-touch-and-wake-on-the-next', async () => {
  const b = await bench([['altar', 200, 200]], { s: 30000 });
  skip(19000); await frames(3); eq(b.m.drawn().moving, true, 'after 19 seconds they move');
  skip(1100); await frames(3); eq(b.m.drawn().moving, true, 'then they slow down');
  skip(2000); await frames(3); await quiet('after that');
  const rest = b.over(); skip(60000); await frames(3); eq([b.over() === rest, rest !== 'empty'], [true, true], 'they stay as they are');
  for (const kind of ['pointerdown', 'wheel', 'keydown']) {
    window.dispatchEvent(new Event(kind)); eq(b.m.drawn().moving, true, kind + ' wakes them');
    await frames(4); eq(b.over() !== rest, true, 'and they do move');
    skip(30000); await frames(3); await quiet('at rest again');
  }
  b.draw(); await quiet('a map drawn again without a touch leaves them at rest');
});
test('no-light-is-left-standing-on-a-blade', async () => {
  for (let i = 0; i < 14; i++){
    const b = await bench([['battle', 200, 200]], { s: 30000 });
    skip(i * 500); await frames(2); skip(30000); await frames(3);
    eq([b.m.drawn().moving, b.over()], [false, 'empty'], 'rested after ' + i * .5 + ' s'); b.m.rest();
  }
});
test('a-hidden-page-stops-them', async () => {
  const b = await bench([['altar', 200, 200]], { s: 30000 });
  hide(true); await quiet('hidden');
  b.draw(); await quiet('drawn while hidden');
  hide(false); eq(b.m.drawn().moving, true, 'back');
  hide(true); skip(40000); hide(false); await quiet('back after they would have come to rest');
});
test('covered-by-something-else-they-stop', async () => {
  const b = await bench([['altar', 200, 200]], { s: 30000 });
  b.state.covered = true; await frames(3); await quiet('covered');
  b.state.covered = false; b.m.wake(); eq(b.m.drawn().moving, true, 'uncovered');
});
test('scrolled-out-of-view-they-stop', async () => {
  const b = await bench([['altar', 200, 200]], { s: 30000 });
  await frames(3); b.box.style.top = '-3000px'; await until(() => !b.m.drawn().moving, 'out of view'); await quiet('out of view');
  b.box.style.top = '0'; await until(() => b.m.drawn().moving, 'in view again');
});
test('reduced-motion-is-a-finished-picture-also-when-it-is-switched-on-later', async () => {
  const still = await bench([['altar', 200, 200]], { s: 30000, still: true }), whole = still.map();
  eq([still.m.drawn().live, still.over()], [[], 'empty']); await quiet('still'); still.m.rest();
  const b = await bench([['altar', 200, 200]], { s: 30000 });
  await frames(3); eq(b.map() !== whole, true, 'while it moves, the fire is on the layer above');
  b.state.still = true; b.draw(); await quiet('switched on');
  eq([b.map() === whole, b.over()], [true, 'empty'], 'the same finished picture');
  b.state.still = false; b.draw(); eq(b.m.drawn().moving, true, 'switched off');
});
test('two-models-as-close-as-they-may-stand-do-not-cover-each-other', async () => {
  for (const l of AtlasModelsCore.LEVELS.filter((l) => l.cell)) for (const name of AtlasModelsInk.NAMES) {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), z = 300; c.canvas.width = c.canvas.height = z; c.scale(z / 100, z / 100);
    AtlasModelsInk.body(c, name, l.id === 'l', false);
    const d = c.getImageData(0, 0, z, z).data, xs = [], ys = []; for (let i = 3; i < d.length; i += 4) if (d[i] > 60) { xs.push((i >> 2) % z); ys.push(Math.floor((i >> 2) / z)); }
    const px = (v) => Math.round((v.reduce((m, n) => Math.max(m, n)) - v.reduce((m, n) => Math.min(m, n))) / z * l.cell);
    ok(px(xs) <= l.sx && px(ys) <= l.sy, `${name} at ${l.id} is ${px(xs)} by ${px(ys)}, and the next may stand at ${l.sx} by ${l.sy}`);
  }
});
test('put-away-nothing-runs-and-no-memory-is-held', async () => {
  const b = await bench([['altar', 200, 200]], { s: 30000 });
  await frames(2); b.m.rest(); await quiet('put away');
  window.dispatchEvent(new Event('pointerdown')); await quiet('a touch elsewhere');
  const o = b.box.querySelector('.am-live'); eq([o.width, o.height], [0, 0]);
  skip(60000); b.draw(); eq(b.m.drawn().moving, true, 'opened again, they move');
});
test('a-nearer-model-its-count-and-the-names-stay-in-front', async () => {
  const b = await bench([['altar', 200, 200], ['city', 200, 225]], { s: 30000, apart: true });
  await frames(3); const q = b.px();
  eq(b.m.drawn().live, ['e0']);
  const city = await bench([['city', 200, 225]], { s: 30000, still: true }), c = city.cx.getImageData(0, 0, 400, 400).data;
  let over = 0; for (let i = 3; i < c.length; i += 4) if (c[i] === 255 && q[i] > 8) over++;
  eq(over, 0, 'no fire over the solid part of the city in front');
});
/* ── the real page ── */
const shows = async () => {
  await nearJerusalem(); await moves('they move');
  ok(!asked.some((q) => q.startsWith('mi')), 'the page draws them itself: it asks for no pictures');
  ok(document.querySelector('.at-key[data-id^="model"],.at-key[data-id^="group"]'), 'a model can be reached'); eq(errors, [], 'no error');
};
test('the-models-need-no-picture-file', shows, { without: ['mi'] });
test('a-vault-that-still-has-the-older-pictures-shows-the-new-ones', shows);
test('older-pictures-that-are-not-whole-do-no-harm', shows, { broken: ['mi'] });
for (const [name, on] of [['without-the-list-of-models-the-map-opens-with-its-pins', { without: ['me'] }], ['a-list-that-is-not-whole-leaves-the-pins', { broken: ['me'] }]]) test(name, async () => {
  document.querySelector('#places [data-place="map"]').click(); await until(() => document.querySelector('.at-key'), 'the pins can be reached');
  await quiet('nothing moves'); eq([!!document.querySelector('.at-key[data-id^="model"]'), errors], [false, []]);
}, on);
test('changing-to-the-dark-map-redraws-the-open-panel', async () => {
  await fetch('/still?1'); document.documentElement.setAttribute('data-theme', 'light'); await nearJerusalem();
  document.querySelector('.at-key[data-id^="model"]').click(); await until(() => document.querySelector('.am-top .am-pic'), 'a panel');
  const picture = () => { const c = document.querySelector('.am-top .am-pic'); return hash(c.getContext('2d').getImageData(0, 0, c.width, c.height).data); }, light = picture();
  await sleep(200); eq(picture(), light, 'which stands still'); document.documentElement.setAttribute('data-theme', 'dark');
  await until(() => picture() !== light, 'its picture is the dark one');
});
test('leaving-the-map-stops-everything-and-coming-back-starts-it', async () => {
  await nearJerusalem(); await moves('they move');
  await offMap(); await quiet('another place');
  eq([...document.querySelectorAll('.am-live')].concat(window.liveWas).every((c) => !c.width), true);
  await openMap(); await moves('they move again');
});
test('a-chapter-or-an-old-map-over-the-map-stops-them', async () => {
  await nearJerusalem(); await moves('they move');
  await openVerse('KJV', 7, 1); await quiet('a chapter is open');
  closeReader(); await moves('closed again');
});
test('reduced-motion-switched-on-while-the-map-is-open', async () => {
  await nearJerusalem(); await moves('they move');
  await fetch('/still?1'); await quiet('reduced motion');
  await fetch('/still?0'); await moves('and go on when it is switched off');
});
test('the-picture-in-the-panel-moves-and-rests-too', async () => {
  await nearJerusalem(); const kind = [...document.querySelectorAll('.at-key[data-id^="model"]')].find((b) => /, (Altar|Camp|Miracle|Army|Tabernacle|Where God spoke),/.test(b.getAttribute('aria-label'))); kind.click();
  await until(() => document.querySelector('.am-top .am-pic'), 'its panel'); const seen = new Set();
  const picture = () => { const c = document.querySelector('.am-top .am-pic'); return hash(c.getContext('2d').getImageData(0, 0, c.width, c.height).data); };
  await until(() => seen.add(picture()).size > 3, 'the picture moves'); skip(30000); await sleep(300); await quiet('at rest');
  await fetch('/still?1'); await sleep(200); const calm = picture(); await sleep(300); eq(picture(), calm, 'reduced motion');
});
test('a-tap-and-the-keyboard-still-open-a-model', async () => {
  await openMap(); Atlas.look(31.768, 35.214, 60000); await until(() => Atlas.settled(), 'drawn');
  const live = document.querySelector('.am-live'); eq(getComputedStyle(live).pointerEvents, 'none', 'the layer takes no taps');
  eq(live.nextElementSibling.className, 'at-keys', 'and lies under the buttons for the keyboard');
  const b = document.querySelector('.at-key[data-id^="model"]'), said = b.getAttribute('aria-label'); b.click();
  await until(() => document.querySelector('.am-top h2'), 'its panel opens');
  ok(said.startsWith(document.querySelector('.am-top h2').textContent), said);
});

function toolkit() {
  Object.assign(window, { asserted: 0, errors: [], asked: [], liveWas: [] });
  addEventListener('error', (e) => errors.push(e.message)); addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
  // A clock that can be put forward, and a count of the frames and short waits still booked.
  const later = setTimeout.bind(window), never = clearTimeout.bind(window), now = performance.now.bind(performance), raf = requestAnimationFrame.bind(window), caf = cancelAnimationFrame.bind(window), due = new Set(); let skew = 0, quick = false;
  performance.now = () => now() + skew; window.skip = (ms) => { skew += ms; };
  window.requestAnimationFrame = (f) => { const id = raf(() => { due.delete(id); f(performance.now()); }); due.add(id); return id; };
  window.cancelAnimationFrame = (id) => { due.delete(id); caf(id); };
  window.setTimeout = (f, ms = 0, ...a) => { const id = later(() => { due.delete('t' + id); f(...a); }, quick ? Math.min(ms, 1) : ms); if (ms < 1000) due.add('t' + id); return id; };
  window.clearTimeout = (id) => { due.delete('t' + id); never(id); };
  window.sleep = (ms) => new Promise((r) => later(r, ms));
  window.frames = async (n) => { for (let i = 0; i < n * 3; i++) await new Promise((r) => raf(r)); };        // a wait and a frame for each drawing
  window.ok = (c, what) => { if (!c) throw new Error(what); asserted++; };
  window.eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what || ''}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
  window.until = async (fn, what) => { for (let i = 0; i < 200; i++) { let v; try { v = fn(); } catch (e) { v = false; } if (v) return ok(true); await sleep(20); } ok(false, 'never happened: ' + what); };
  // What the page itself had booked may run out first. Something that goes on never leaves a gap of 300 ms.
  window.quiet = async (what) => { const gap = quick ? 60 : 300; let from = now(); for (const end = now() + gap * 4; now() < end; await sleep(5)) { if (due.size) from = now(); else if (now() - from > gap) return ok(true); } ok(false, `${what}: something is still booked`); };
  const live = () => { const o = document.querySelector('.am-live'); return o && o.width ? hash(o.getContext('2d').getImageData(0, 0, o.width, o.height).data) : 'empty'; };
  window.moves = async (what) => { const seen = new Set(); await until(() => { const p = live(); if (p !== 'empty') seen.add(p); return seen.size > 3; }, what); };
  window.hide = (yes) => { Object.defineProperty(document, 'hidden', { configurable: true, value: yes }); document.dispatchEvent(new Event('visibilitychange')); };
  // The map opens in the days Jesus was born, with only the models of those days. A reader leaves that era to see them all.
  window.nearJerusalem = async () => { await openMap(); const era = document.querySelector('.at-era'); if (era && !era.hidden) era.querySelector('[aria-label="Leave this era"]').click(); Atlas.look(31.82, 35.25, 30000); await until(() => Atlas.settled(), 'the map is drawn'); };
  window.openMap = async () => { document.querySelector('#places [data-place="map"]').click(); await until(() => document.querySelector('.atlas').dataset.models === 'on' && Atlas.settled(), 'the map is ready'); };
  window.offMap = async () => { liveWas = [...document.querySelectorAll('.am-live')]; document.querySelector('#places [data-place="home"]').click(); await sleep(50); };
  window.bibleSearchLoadData = async (id) => { const r = await fetch('/data/' + id), t = await r.text(); asked.push(id + ':' + (r.ok ? 'ok' : r.status)); if (!r.ok) throw new Error('no ' + id); return t; };
  window.bibleSearchLoadMarks = async () => null; window.bibleSearchSaveMarks = async () => {};
  const hash = window.hash = (d) => { let n = 0, a = 0; for (let i = 0; i < d.length; i++) { n = (Math.imul(n, 31) + d[i]) | 0; if (i % 4 === 3) a += d[i]; } return a ? String(n) : 'empty'; };
  window.bench = async (at, { s, dark = false, still = false, W = 400, H = 400 } = {}) => {
    quick = true;
    document.querySelectorAll('.bench').forEach((e) => e.remove());
    const state = { model: null, group: null, still, covered: false }, box = document.createElement('div'), cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    box.className = 'bench'; box.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;z-index:99`; box.append(cv); document.body.append(box); cv.width = W; cv.height = H;
    const h = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); e.append(...kids.flat(9).filter(Boolean)); return e; };
    const none = () => {}, m = AtlasModels({ h, btn: () => h('button'), head: () => h('h2'), row: (title, sub, go, picture) => h('div', {}, picture), sect: () => h('h3'), note: () => h('p'), serif: 'serif', sans: 'sans-serif', get still() { return state.still; },
      need: none, refresh: none, openPlace: none, open: none, fly: none, verse: none, refName: String, dark: () => dark, over: (e) => box.append(e), hidden: () => state.covered,
      state: () => ({ model: state.model, group: state.group, era: null, bi: null, ch: null, quiet: false }) });
    // Far apart in the model's own units, so that no two are drawn as one.
    const P = at.map(([, x, y], i) => ({ i, n: 'Place ' + i, x: i * 10, y: 0, sx: x, sy: y, refs: [] }));
    m.use({ v: 1, n: P.length, h: 'p', at: P.map((p, i) => ['p' + i, i]), e: at.map(([k, , , a], i) => ({ id: 'e' + i, k, ...a && { a }, t: 'Entry ' + i, p: i, g: 0, r: [], e: [], w: '', n: '' })), x: [] }, P, 'p');
    let scale = s;
    const draw = (o = {}) => { scale = o.s || scale; cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, W, H); const late = [];
      m.stage({ cx, W, H, dpr: 1, s: scale, at: (e) => [e.p.sx, e.p.sy], free: () => false, text: none, taken: [], hits: [], late, pal: { ink: '#000', halo: '#fff', ring: '#fff', sel: '#a00' } }); late.forEach((f) => f()); };
    draw(); skip(400); draw();                    // once they have faded in
    const px = () => { const o = box.querySelector('.am-live'); return o && o.width ? o.getContext('2d').getImageData(0, 0, o.width, o.height).data : new Uint8ClampedArray(4); };
    return { m, box, cx, draw, state, px, over: () => hash(px()), map: () => hash(cx.getImageData(0, 0, W, H).data) };
  };
}

(async () => {
  const data = path.resolve(path.dirname(TEMPLATE), '..', 'data'), packs = {};
  for (const f of T.MAP_PACK_FILES) { const file = path.join(data, path.basename(f.url)); if (fs.existsSync(file)) packs[path.basename(f.path, '.json')] = fs.readFileSync(file, 'utf8'); }
  const template = fs.readFileSync(TEMPLATE, 'utf8');
  const site = async (on) => {
    const held = Object.fromEntries(Object.entries(packs).filter(([id]) => !on.without.includes(id)));
    const vault = H.makeVault({ 'Bible/KJV/Ruth/Ruth 1.md': '**1** Now it came to pass ^1\n', 'Bible/bible-search-template.html': template,
      ...Object.fromEntries(Object.entries(held).map(([id, text]) => [`Bible/search-data/${id}.json`, text])) });
    await T.buildSearchIndex({ vault }, 'Bible Search.html');
    return (rel) => vault._store.get(rel);
  };
  let page, read, on;
  const still = (yes) => page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: yes ? 'reduce' : 'no-preference' }] });
  const server = http.createServer(async (req, res) => {
    let body = '', id = /^\/data\/(.+)$/.exec(req.url);
    if (req.url === '/page.html') body = read('Bible Search.html');
    else if (/^\/still/.test(req.url)) await still(req.url.endsWith('1'));
    else if (id) { id = id[1]; body = read(`Bible/search-data/${id}.json`); if (body && on.broken.includes(id)) body = body.slice(0, 5000); }
    res.writeHead(body === undefined ? 404 : 200, { 'content-type': (req.url === '/page.html' ? 'text/html' : 'text/plain') + '; charset=utf-8' });
    res.end(body || '');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  page = await openPage(BROWSER, 'about:blank');
  let bad = 0, asserted = 0;
  try {
    await page.send('Page.enable'); await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${toolkit})()` });
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 800, deviceScaleFactor: 1, mobile: false });
    const sites = {};
    for (const c of cases) {
      if (process.argv[2] && !c.name.includes(process.argv[2])) continue;
      try {
        on = c.on; const key = on.without.join(); read = sites[key] = sites[key] || await site(on);
        await still(false); await page.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/page.html` });
        for (let i = 0; i < 200 && !(await page.run('location.port !== "" && document.readyState === "complete" && !!window.bibleSearchHostReady').catch(() => false)); i++) await new Promise((r) => setTimeout(r, 25));
        await page.run(typeof c.fn === 'string' ? c.fn : `(${c.fn})()`); console.log('ok   ' + c.name);
      } catch (e) { bad++; console.log('FAIL ' + c.name + ' — ' + String(e.message).split('\n')[0].slice(0, 300)); }
      asserted += await page.run('asserted').catch(() => 0);
    }
    if (bad) console.log(`${bad} failed`);
    else console.log(`PASS — The map’s models move and rest as they should (${asserted} assertions).`);
  } finally { await page.close(); server.close(); }
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
