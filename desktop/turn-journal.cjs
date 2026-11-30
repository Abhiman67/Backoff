const { createHash, randomUUID } = require('node:crypto');
const { mkdir, readFile, open, rename, unlink } = require('node:fs/promises');
const path = require('node:path');
const { z } = require('zod');
const reference = {
  conversationId: z.string(), turnId: z.string().uuid(), token: z.string().regex(/^[a-f0-9]{64}$/), createdAt: z.number(),
};
const recordSchema = z.discriminatedUnion('stage', [
  z.object({ ...reference, stage: z.literal('pending') }),
  z.object({ ...reference, stage: z.literal('completed'), reply: z.string().min(1).max(24000) }),
]);
function createTurnJournal({ root, origin, safeStorage }) {
  const filename = userId => path.join(root, 'pending-turns', `${createHash('sha256').update(`${origin}:${userId}`).digest('hex')}.encrypted`);
  async function read(userId) {
    let bytes;
    try { bytes = await readFile(filename(userId)); } catch (error) { if (error.code === 'ENOENT') return null; throw new Error('Could not read the pending chat.'); }
    if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('Unlock your Mac keychain to recover the pending chat.');
    const { result } = await safeStorage.decryptStringAsync(bytes);
    return recordSchema.parse(JSON.parse(result));
  }
  async function write(userId, value) {
    const data = recordSchema.parse(value), file = filename(userId), temp = `${file}.${randomUUID()}.tmp`;
    if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('Unlock your Mac keychain before starting a desktop chat.');
    const bytes = await safeStorage.encryptStringAsync(JSON.stringify(data));
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    try { const handle = await open(temp, 'wx', 0o600); try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); } await rename(temp, file); }
    finally { await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  }
  async function remove(userId) { await unlink(filename(userId)).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  return { read, write, remove };
}
module.exports = { createTurnJournal };
