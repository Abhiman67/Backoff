const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, rm, readdir, readFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createWorkspaceChat } = require('./workspace-chat.cjs');
const providers = require('./providers.cjs');
const safeStorage = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async text => Buffer.from(text.split('').reverse().join('')),
  decryptStringAsync: async bytes => ({ result: bytes.toString().split('').reverse().join(''), shouldReEncrypt: false }),
};
test('a completed but unsynced reply survives a runner restart and recovers without inference', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'vidyasarthi-recovery-'));
  const original = providers.gemini;
  let calls = 0, unavailable = true, task, userId = 'alice';
  const requests = [];
  const options = {
    root, origin: 'https://workspace.test', safeStorage,
    account: async () => ({ id: userId }), connections: { read: async id => id === 'bob' ? { provider: 'gemini', models: [] } : ({ provider: 'gemini', key: 'encrypted', models: [{ id: 'test' }], model: 'test' }), decrypt: async () => 'test-key' },
    service: async (_route, value) => {
      requests.push(value);
      if (value.action === 'prepare') return { input: { system: 'Study', message: 'Explain recursion', history: [] } };
      if (value.action === 'finalize' && unavailable) throw new Error('Connection dropped');
      return { turn: { id: value.turnId, status: value.action === 'finalize' ? 'completed' : 'dead_letter' } };
    },
    available: () => {}, setActive: value => { task = value.promise; }, emit: () => {}, refresh: () => {},
  };
  providers.gemini = async ({ onText }) => { calls++; onText('Durable answer'); return 'Durable answer'; };
  try {
    const first = createWorkspaceChat(options);
    const value = { conversationId: 'conversation', request: { kind: 'chat', turnId: randomUUID(), message: 'Explain recursion' } };
    await first.submit(value); await task;
    const files = await readdir(path.join(root, 'pending-turns'));
    const bytes = await readFile(path.join(root, 'pending-turns', files[0]));
    assert.ok(!bytes.toString().includes('Durable answer'));
    const restarted = createWorkspaceChat(options);
    assert.equal((await restarted.snapshot('conversation')).phase, 'pending_sync');
    userId = 'bob';
    assert.equal(await restarted.snapshot('conversation'), null);
    await assert.rejects(first.submit({ conversationId: 'bob-conversation', request: { kind: 'chat', turnId: randomUUID(), message: 'A new account request' } }), /Gemini key/);
    await task;
    assert.equal(await first.snapshot('conversation'), null);
    userId = 'alice';
    unavailable = false;
    await restarted.recover('conversation'); await task;
    assert.equal(calls, 1);
    assert.equal(requests.filter(item => item.action === 'prepare').length, 1);
    assert.equal(requests.filter(item => item.action === 'finalize').length, 2);
    assert.equal(await restarted.snapshot('conversation'), null);
  } finally { providers.gemini = original; await rm(root, { recursive: true, force: true }); }
});
