const { createHash, randomUUID } = require('node:crypto');
const { mkdir, readFile, writeFile, rename, unlink } = require('node:fs/promises');
const path = require('node:path');
const { z } = require('zod');
const model = z.object({ id: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/), name: z.string().max(200) });
const schema = z.object({
  provider: z.enum(['gemini', 'codex']).default('gemini'),
  model: z.string().default(''),
  models: z.array(model).max(200).default([]),
  key: z.string().optional(),
  checkedAt: z.string().optional(),
  codexExecutable: z.string().optional(),
});
function createConnections({ root, origin, safeStorage }) {
  const filename = userId => path.join(root, 'connections', `${createHash('sha256').update(`${origin}:${userId}`).digest('hex')}.json`);
  const legacyKey = userId => path.join(root, 'credentials', `${createHash('sha256').update(`${origin}:${userId}`).digest('hex')}.encrypted`);
  async function read(userId) {
    try { return schema.parse(JSON.parse(await readFile(filename(userId), 'utf8'))); }
    catch (error) {
      if (error.code !== 'ENOENT') throw new Error('Could not read AI connection settings.');
      const value = schema.parse({});
      try { value.key = (await readFile(legacyKey(userId))).toString('base64'); } catch (legacyError) { if (legacyError.code !== 'ENOENT') throw new Error('Could not read the saved Gemini key.'); }
      return value;
    }
  }
  async function write(userId, data) {
    const value = schema.parse(data), file = filename(userId), temporary = `${file}.${randomUUID()}.tmp`;
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    try { await writeFile(temporary, JSON.stringify(value), { mode: 0o600 }); await rename(temporary, file); }
    finally { await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
    await unlink(legacyKey(userId)).catch(error => { if (error.code !== 'ENOENT') throw error; });
    return value;
  }
  async function encryptionReady() {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('Protected storage is unavailable. Unlock your Mac keychain and try again.');
  }
  async function decrypt(userId, data) {
    if (!data.key) throw new Error('Save a Gemini API key first.');
    await encryptionReady();
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(Buffer.from(data.key, 'base64'));
    if (shouldReEncrypt) await write(userId, { ...data, key: (await safeStorage.encryptStringAsync(result)).toString('base64') });
    return result;
  }
  async function saveKey(userId, key) {
    await encryptionReady();
    return write(userId, { ...await read(userId), key: (await safeStorage.encryptStringAsync(key)).toString('base64'), models: [], model: '', checkedAt: undefined });
  }
  async function removeKey(userId) {
    return write(userId, { ...await read(userId), key: undefined, models: [], model: '', checkedAt: undefined });
  }
  function publicSettings(data) {
    return { provider: data.provider, model: data.model, models: data.models, keySaved: Boolean(data.key), checkedAt: data.checkedAt ?? null, codexExecutable: data.codexExecutable ?? null };
  }
  return { read, write, decrypt, saveKey, removeKey, publicSettings };
}
module.exports = { createConnections };
