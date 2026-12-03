const { spawn } = require('node:child_process');
const { mkdtemp, rm, writeFile, readFile } = require('node:fs/promises');
const path = require('node:path');
const { tmpdir } = require('node:os');
const assert = require('node:assert/strict');
async function main() {
  const manifest = JSON.parse(await readFile(process.argv[2] || 'release/VidyaSarthi-Review-1.0.0-arm64-unsigned.zip.json', 'utf8'));
  assert.equal(manifest.review, true, 'This smoke is limited to the disconnected review artifact.');
  const root = await mkdtemp(path.join(tmpdir(), 'vidya-packaged-smoke-'));
  const port = 24000 + Math.floor(Math.random() * 10000);
  const child = spawn(path.join(manifest.app, 'Contents/MacOS/VidyaSarthi Review'), [`--remote-debugging-port=${port}`], { env: { ...process.env, VIDYASARTHI_USER_DATA: root }, stdio: 'ignore' });
  const sockets = [];
  try {
    let tabs;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) throw new Error(`Packaged app exited ${child.exitCode}.`);
      try { tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (tabs.some(t => t.url.endsWith('/ui/index.html')) && tabs.some(t => t.url.endsWith('/ui/today.html'))) break; } catch { /* Wait for startup. */ }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.ok(tabs?.some(t => t.url.endsWith('/ui/index.html')), 'Packaged settings did not load.');
    let workspaceTab;
    for (let attempt = 0; attempt < 100; attempt++) {
      tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      workspaceTab = tabs.find(tab => {
        try { const url = new URL(tab.url); return url.hostname === '127.0.0.1' && url.pathname === '/app'; }
        catch { return false; }
      });
      if (workspaceTab) break;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.ok(workspaceTab, 'Packaged local workspace did not open.');
    async function connect(tab) {
      const socket = new WebSocket(tab.webSocketDebuggerUrl); sockets.push(socket);
      await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
      let id = 0; const requests = new Map();
      socket.onmessage = event => { const value = JSON.parse(event.data); const request = requests.get(value.id); if (request) { clearTimeout(request.timer); requests.delete(value.id); value.error ? request.reject(new Error(value.error.message)) : request.resolve(value.result); } };
      return (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; const timer = setTimeout(() => { requests.delete(n); reject(new Error('Packaged inspection timed out.')); }, 20000); requests.set(n, { resolve, reject, timer }); socket.send(JSON.stringify({ id: n, method, params })); });
    }
    const settings = await connect(tabs.find(t => t.url.endsWith('/ui/index.html')));
    const evaluate = async (send, expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('Packaged JavaScript raised an exception.'); return r.result.value; };
    const workspace = await connect(workspaceTab);
    let workspaceState;
    for (let attempt = 0; attempt < 100; attempt++) {
      const serialized = await evaluate(workspace, 'JSON.stringify({ origin: location.origin, path: location.pathname, body: document.body?.innerText || "" })');
      if (serialized) { workspaceState = JSON.parse(serialized); if (workspaceState.body.length > 0) break; }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.ok(workspaceState?.body.length > 0, 'Packaged local workspace rendered an empty page.');
    assert.match(workspaceState.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal(workspaceState.path, '/app');
    assert.equal(await evaluate(settings, 'typeof require'), 'undefined');
    const state = await evaluate(settings, 'desktopProof.status()'); assert.equal(state.ok, true); assert.equal(state.value.user, null); assert.equal(state.value.origin, 'https://release-review.invalid'); assert.equal(state.value.review, true); assert.equal(state.value.serviceState, 'unconfigured');
    assert.equal(await evaluate(settings, 'document.getElementById("connect").disabled && !document.getElementById("build-notice").hidden'), true);
    const blocked = await evaluate(settings, 'desktopProof.connect()'); assert.equal(blocked.ok, false); assert.match(blocked.error, /review build cannot sign in/);
    assert.equal(await evaluate(settings, 'document.querySelector("h1").textContent.length > 0'), true);
    const today = await connect(tabs.find(t => t.url.endsWith('/ui/today.html')));
    assert.equal(await evaluate(today, 'typeof window.desktopProof'), 'undefined');
    assert.equal((await evaluate(today, 'todayPanel.refresh()')).state, 'unavailable');
    if (process.env.VIDYASARTHI_PACKAGE_SCREENSHOT) { const capture = await settings('Page.captureScreenshot', { format: 'png' }); await writeFile(process.env.VIDYASARTHI_PACKAGE_SCREENSHOT, Buffer.from(capture.data, 'base64')); }
    console.log('PASS: actual packaged arm64 review executable opened its loopback /app workspace, settings and Today loaded from ASAR, sandboxed bridges remained separate, and the placeholder service failed visibly. This is a local launch, not downloaded installation or Gatekeeper verification.');
  } finally { for (const socket of sockets) socket.close(); child.kill('SIGTERM'); await Promise.race([new Promise(resolve => child.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 3000))]); if (child.exitCode === null) child.kill('SIGKILL'); await rm(root, { recursive: true, force: true }); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
