'use strict';
/* Guard: every file the plugin downloads is, at the tag it downloads from, the file it
   has the checksum of. A release moves VAULT_TAG and PINNED_SHA256 together; moving one
   without the other would make every download fail.

     node tests/pins.test.cjs

   Reads the public files at that tag, about 9 MB. Without a connection this test FAILS: a
   test that did not run has not passed. BIBLE_SEARCH_MAIN names another main.js. */
const path = require('path');
const crypto = require('crypto');
const H = require('./helpers/harness.cjs');
H.stubObsidian();
const { VAULT_TAG, RAW, PINNED_SHA256 } = require(process.env.BIBLE_SEARCH_MAIN ? path.resolve(process.env.BIBLE_SEARCH_MAIN) : '../main.js').__testables;

const wrong = [], unreached = [];
async function look([rel, pin]) {
  let body;
  try {
    const res = await fetch(`${RAW}/${rel}`, { signal: AbortSignal.timeout(60000) });
    if (res.status === 404) return void wrong.push(`${rel} is not in ${VAULT_TAG}`);
    if (!res.ok) return void unreached.push(`${rel}: HTTP ${res.status}`);
    body = Buffer.from(await res.arrayBuffer());
  } catch (e) { return void unreached.push(`${rel}: ${(e.cause && e.cause.code) || e.message}`); }
  const got = crypto.createHash('sha256').update(body).digest('hex');
  if (got !== pin) wrong.push(`${rel} at ${VAULT_TAG} is ${got}, pinned is ${pin}`);
}
(async () => {
  const pins = Object.entries(PINNED_SHA256), todo = pins.slice();
  if (!pins.length || !RAW.endsWith('/' + VAULT_TAG)) wrong.push(`${pins.length} pins, downloads come from ${RAW}, the tag is ${VAULT_TAG}`);
  await Promise.all([1, 2, 3, 4].map(async () => { while (todo.length) await look(todo.shift()); }));
  for (const m of wrong) console.log('FAIL ' + m);
  if (unreached.length) console.log(`NOT CHECKED — ${unreached.length} of ${pins.length} files could not be read from GitHub, so this has not passed. Check the connection and run it again.\n     ${unreached.join('\n     ')}`);
  if (wrong.length || unreached.length) process.exit(1);
  console.log(`PASS — All ${pins.length} pinned files are the ones at ${VAULT_TAG}.`);
})();
