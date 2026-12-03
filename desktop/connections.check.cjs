const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, rm, readFile, readdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createConnections } = require('./connections.cjs');
const providers = require('./providers.cjs');

const testStorage = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async value => Buffer.from(`encrypted:${value}`),
  decryptStringAsync: async value => ({ result: value.toString().slice(10), shouldReEncrypt: false }),
};
test('main-process connection settings persist across reopen and isolate accounts and origins', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'vidyasarthi-connections-'));
  try {
    const options = { root, origin: 'https://workspace.test', safeStorage: testStorage };
    const store = createConnections(options);
    await store.saveKey('alice', 'test-api-key');
    const data = await store.read('alice');
    await store.write('alice', { ...data, provider: 'codex', model: 'gemini-test', models: [{ id: 'gemini-test', name: 'Test' }] });
    const reopened = createConnections(options);
    const saved = await reopened.read('alice');
    assert.equal(saved.provider, 'codex');
    assert.equal(await reopened.decrypt('alice', saved), 'test-api-key');
    assert.equal(reopened.publicSettings(saved).key, undefined);
    assert.equal((await reopened.read('bob')).key, undefined);
    assert.equal((await createConnections({ ...options, origin: 'https://other.test' }).read('alice')).key, undefined);
    await reopened.saveKey('alice', 'replacement-key');
    assert.deepEqual((await reopened.read('alice')).models, []);
    await reopened.removeKey('alice');
    assert.equal((await reopened.read('alice')).key, undefined);
    assert.ok(!(await readFile(path.join(root, 'connections', (await readdir(path.join(root, 'connections')))[0]), 'utf8')).includes('test-api-key'));
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('Gemini discovery includes only supported text models and follows pagination without putting a key in URLs', async () => {
  const original = global.fetch;
  const requests = [];
  global.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    return Response.json(requests.length === 1 ? { models: [
      { name: 'models/gemini-2.5-flash-preview-tts', displayName: 'Speech', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-text', displayName: 'Text', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.5-flash-lite', displayName: 'Flash Lite', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.1-flash-lite-image', displayName: 'Image', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/embedding', supportedGenerationMethods: ['embedContent'] },
      { name: 'models/../../invalid', supportedGenerationMethods: ['generateContent'] },
    ], nextPageToken: 'next' } : { models: [{ name: 'models/gemini-other', supportedGenerationMethods: ['generateContent'] }] });
  };
  try {
    assert.deepEqual((await providers.geminiModels({ key: 'secret-test-key' })).map(item => item.id), ['gemini-3.5-flash-lite', 'gemini-text', 'gemini-other']);
    assert.equal(requests.length, 2);
    assert.ok(requests[1].url.includes('pageToken=next'));
    assert.ok(requests.every(request => !request.url.includes('secret-test-key') && request.options.headers['x-goog-api-key'] === 'secret-test-key'));
    global.fetch = async () => new Response('private provider diagnostic', { status: 403 });
    await assert.rejects(providers.geminiModels({ key: 'secret-test-key' }), error => !error.message.includes('private') && error.message.includes('403'));
  } finally { global.fetch = original; }
});
