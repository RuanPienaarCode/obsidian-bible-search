'use strict';
/* A headless Chromium over the DevTools protocol, with node's own WebSocket: no
   dependencies and no window. The browser comes from BIBLE_SEARCH_BROWSER. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

async function openPage(bin, url) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bible-search-test-'));
  const flags = ['--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--disable-gpu', '--mute-audio'];
  if (!/headless.shell/.test(path.basename(bin))) flags.unshift('--headless=new');
  const proc = spawn(bin, [...flags, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const exited = new Promise((r) => proc.on('exit', r));
  const close = async () => { proc.kill('SIGKILL'); await exited; fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); };
  try {
    const endpoint = await new Promise((resolve, reject) => {
      let log = '';
      proc.on('error', reject);
      proc.on('exit', () => reject(new Error('the browser did not start: ' + log.slice(-300))));
      proc.stderr.on('data', (d) => { log += d; const m = /ws:\/\/\S+/.exec(log); if (m) resolve(m[0]); });
    });
    const ws = new WebSocket(endpoint);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('no connection to the browser')); });
    const waiting = new Map();
    let id = 0, session;
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data), w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      waiting.set(++id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, sessionId: session }));
    });
    const { targetId } = await send('Target.createTarget', { url });
    session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    const run = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
      return r.result.value;
    };
    // `send` is the protocol itself, for a test that sets the screen size or takes a picture.
    return { run, send, close };
  } catch (e) { await close(); throw e; }
}
module.exports = { openPage };
