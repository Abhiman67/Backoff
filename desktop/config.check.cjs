const { test } = require('node:test');
const assert = require('node:assert/strict');
const { serviceConfig, trustedSender, operations } = require('./config.cjs');
const { execute } = require('./providers.cjs');

test('release rejects insecure or credential-bearing origins; dev permits loopback only', () => {
  for (const serviceUrl of ['http://example.com', 'http://localhost:3000', 'https://user:secret@example.com', 'https://example.com/path', 'file:///tmp/test']) assert.throws(() => serviceConfig({ packaged: true, serviceUrl }));
  assert.equal(serviceConfig({ packaged: false }).origin, 'http://localhost:3000');
  assert.throws(() => serviceConfig({ packaged: false, serviceUrl: 'http://192.168.1.2:3000' }));
  const release = serviceConfig({ packaged: true, serviceUrl: 'https://example.com' });
  const dev = serviceConfig({ packaged: false, serviceUrl: 'https://example.com' });
  assert.notEqual(release.partition, dev.partition);
});
test('privileged IPC rejects subframes and other renderers', () => {
  const mainFrame = { url: 'file:///settings.html' };
  const webContents = { mainFrame };
  const window = { isDestroyed: () => false, webContents };
  assert.equal(trustedSender({ sender: webContents, senderFrame: mainFrame }, window, mainFrame.url), true);
  assert.equal(trustedSender({ sender: webContents, senderFrame: { url: mainFrame.url } }, window, mainFrame.url), false);
  assert.equal(trustedSender({ sender: {}, senderFrame: mainFrame }, window, mainFrame.url), false);
  assert.equal(operations.run.safeParse({ provider: 'codex', message: 'hello', model: '../bad' }).success, false);
  assert.equal(operations.saveKey.safeParse({ key: 'k'.repeat(24), command: 'whoami' }).success, false);
});
test('CLI execution uses stdin as data, and cancellation terminates a real child', async () => {
  const payload = '$(touch /tmp/vidyasarthi-should-never-exist)';
  const output = await execute(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], { input: payload });
  assert.equal(output, payload);
  const controller = new AbortController();
  const running = execute(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { signal: controller.signal });
  setTimeout(() => controller.abort(), 40);
  await assert.rejects(running, /cancelled/);
});
test('CLI timeouts are reported and an already cancelled request never launches', async () => {
  await assert.rejects(execute(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 30 }), /timed out/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(execute('/not-an-executable', [], { signal: controller.signal }), /cancelled/);
});
