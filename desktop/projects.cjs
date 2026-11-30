const fs = require('node:fs/promises');
const path = require('node:path');
const { homedir } = require('node:os');
const { createHash, randomUUID } = require('node:crypto');
const { z } = require('zod');
const files = require('./project-files.cjs');
const fingerprint = z.object({ hash: z.string().regex(/^[a-f0-9]{64}$/), mode: z.number().int().min(0).max(0o777) });
const change = z.object({ path: z.string(), before: fingerprint.nullable(), after: fingerprint.nullable() });
const stateSchema = z.object({
  id: z.string().uuid(), root: z.string(), createdAt: z.number(),
  kind: z.enum(['running', 'reviewed', 'proposal', 'applying', 'interrupted', 'applied', 'restored']),
  operation: z.enum(['review', 'propose']),
  git: z.object({ root: z.string(), head: z.string().nullable(), index: z.string() }).nullable(),
  baseline: z.record(z.string(), fingerprint).default({}), skipped: z.number().default(0),
  changes: z.array(change).max(200).default([]), diff: z.string().max(1100000).default(''), result: z.string().max(24000).default(''), error: z.string().default(''),
});
const pendingKinds = ['running', 'proposal', 'applying', 'interrupted'];
function createProjects({ root: dataRoot, origin, safeStorage, runCodex, progress = () => {} }) {
  require('node:fs').mkdirSync(dataRoot, { recursive: true, mode: 0o700 });
  dataRoot = require('node:fs').realpathSync(dataRoot);
  let selected = null;
  const scope = userId => createHash('sha256').update(`${origin}:${userId}`).digest('hex');
  const directory = userId => path.join(dataRoot, 'projects', scope(userId));
  const stateFile = userId => path.join(directory(userId), 'state.encrypted');
  const workspace = (userId, state) => path.join(directory(userId), state.id);
  async function read(userId) {
    let bytes;
    try { bytes = await fs.readFile(stateFile(userId)); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('Unlock the Mac keychain to recover the project proposal.');
    const { result } = await safeStorage.decryptStringAsync(bytes);
    return stateSchema.parse(JSON.parse(result));
  }
  async function write(userId, value) {
    const state = stateSchema.parse(value), file = stateFile(userId), temporary = `${file}.${randomUUID()}.tmp`;
    if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('Protected project storage is unavailable.');
    await fs.mkdir(directory(userId), { recursive: true, mode: 0o700 });
    const bytes = await safeStorage.encryptStringAsync(JSON.stringify(state));
    try {
      const handle = await fs.open(temporary, 'wx', 0o600);
      try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
      await fs.rename(temporary, file);
    } finally { await fs.unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
    return state;
  }
  async function select(userId, chosen) {
    const canonical = await fs.realpath(chosen);
    if (!(await fs.stat(canonical)).isDirectory() || canonical === path.parse(canonical).root || canonical === homedir() || files.inside(canonical, dataRoot) || files.inside(dataRoot, canonical)) throw new Error('Select a source project folder, not your home folder, disk root, or app data.');
    const previous = await read(userId);
    if (previous && pendingKinds.includes(previous.kind) && previous.root !== canonical) throw new Error('Discard or recover the existing proposal before selecting another project.');
    selected = { userId, root: canonical, git: await files.gitInfo(canonical) };
    return status(userId);
  }
  function grant(userId, state) {
    if (!selected || selected.userId !== userId || (state && selected.root !== state.root)) throw new Error('Choose this project folder again to grant access for the current account.');
    return selected;
  }
  async function status(userId) {
    const state = await read(userId), current = selected?.userId === userId ? selected : null;
    return {
      folder: current?.root ?? null, canPropose: Boolean(current?.git && current.git.root === current.root),
      saved: state ? { id: state.id, kind: state.kind === 'running' ? 'interrupted' : state.kind, name: path.basename(state.root), needsFolder: !current || current.root !== state.root, count: Object.keys(state.baseline).length, skipped: state.skipped, changes: state.changes.map(item => ({ path: item.path, kind: !item.before ? 'add' : !item.after ? 'delete' : 'edit' })), diff: state.diff, result: state.result, error: state.kind === 'running' ? 'The previous run stopped. Discard the isolated copy before retrying.' : state.error } : null,
    };
  }
  async function generate(userId, { mode, message, allowCommands }, signal) {
    if (!allowCommands) throw new Error('Allow Codex commands in the isolated copy before starting.');
    const current = grant(userId);
    const previous = await read(userId);
    if (previous && pendingKinds.includes(previous.kind)) throw new Error('Review, discard, or recover the pending proposal first.');
    const info = await files.gitInfo(current.root);
    if (mode === 'propose' && (!info || info.root !== current.root)) throw new Error('Choose the root of a Git repository to propose changes. Non-Git folders support review only.');
    if (previous) await fs.rm(workspace(userId, previous), { recursive: true, force: true });
    let state = await write(userId, { id: randomUUID(), root: current.root, git: info, createdAt: Date.now(), kind: 'running', operation: mode });
    const base = workspace(userId, state), baseline = path.join(base, 'before'), work = path.join(base, 'work'), frozen = path.join(base, 'proposal');
    try {
      progress('Copying permitted project text files…'); signal?.throwIfAborted();
      const copy = await files.snapshot(current.root, baseline, info, signal);
      if (!Object.keys(copy.manifest).length) throw new Error('This folder has no supported text files to review.');
      state = await write(userId, { ...state, baseline: copy.manifest, skipped: copy.skipped });
      await fs.cp(baseline, work, { recursive: true, dereference: false, preserveTimestamps: false });
      signal?.throwIfAborted();
      progress(mode === 'review' ? 'Codex is reviewing the isolated source snapshot…' : 'Codex is preparing changes in the isolated copy…');
      const result = await runCodex({ ownerId: userId, cwd: work, writable: mode === 'propose', signal,
        message: `${message}\n\nThis is an isolated text snapshot of a student's project. It includes permitted dirty and untracked source files; ignored files, secrets, symlinks, binaries, and build folders are absent. Do not request broader access or network. Do not modify file permissions or create symlinks. ${mode === 'review' ? 'Review and explain; do not change files.' : 'Make the requested text changes in this copy. Do not initialize Git, commit, publish, or install packages. Finish with a short explanation of the changes and checks actually performed.'}`,
        onText: text => progress(text),
      });
      signal?.throwIfAborted();
      if (mode === 'review') {
        await write(userId, { ...state, kind: 'reviewed', result });
        await fs.rm(base, { recursive: true, force: true });
      } else {
        progress('Freezing the proposal and preparing its diff…');
        const proposal = await files.collectProposal(baseline, work, frozen, state.baseline);
        if (!proposal.changes.length) {
          await write(userId, { ...state, kind: 'reviewed', result: `${result}\n\nNo supported text changes were proposed.` });
          await fs.rm(base, { recursive: true, force: true });
        } else await write(userId, { ...state, kind: 'proposal', ...proposal, result });
      }
    } catch (error) {
      await write(userId, { ...state, kind: 'interrupted', error: signal?.aborted ? 'The Codex run was interrupted. The original folder is unchanged.' : error.message });
      throw error;
    }
    return status(userId);
  }
  async function validateSource(state) {
    const info = await files.gitInfo(state.root);
    if (JSON.stringify(info) !== JSON.stringify(state.git)) throw new Error('The repository HEAD or index changed. Generate a fresh proposal.');
  }
  async function apply(userId, proposalId, signal, onMutation = () => {}) {
    let state = await read(userId);
    if (!state || state.kind !== 'proposal' || state.id !== proposalId || !state.changes.length) throw new Error('The reviewed proposal is no longer available.');
    grant(userId, state); await validateSource(state);
    const base = workspace(userId, state), frozen = path.join(base, 'proposal');
    for (const change of state.changes) {
      if (!files.matches(await files.readRegular(state.root, change.path), change.before)) throw new Error(`The original file changed: ${change.path}. Regenerate the proposal.`);
      if (change.after && !files.matches(await files.readRegular(frozen, change.path), change.after)) throw new Error('The saved proposal changed. Discard it and generate again.');
    }
    signal?.throwIfAborted();
    state = await write(userId, { ...state, kind: 'applying', error: '' });
    try {
      for (const change of state.changes) {
        signal?.throwIfAborted(); await validateSource(state);
        if (!files.matches(await files.readRegular(state.root, change.path), change.before)) throw new Error(`Concurrent edit detected: ${change.path}.`);
        if (change.after) {
          const proposed = await files.readRegular(frozen, change.path);
          if (!files.matches(proposed, change.after)) throw new Error('The proposal bytes changed during apply.');
          await files.replace(state.root, change.path, proposed.bytes, change.after.mode, change.before);
        } else await fs.unlink(await files.safePath(state.root, change.path));
        await onMutation(change.path);
      }
      await write(userId, { ...state, kind: 'applied', error: '' });
    } catch (error) {
      await write(userId, { ...state, error: 'Apply stopped. Restore the snapshot or keep the current files after reviewing them.' });
      throw error;
    }
    await fs.rm(base, { recursive: true, force: true }).catch(() => {});
    return status(userId);
  }
  async function restore(userId, proposalId, signal) {
    const state = await read(userId);
    if (!state || state.kind !== 'applying' || state.id !== proposalId) throw new Error('There is no interrupted apply to restore.');
    grant(userId, state); await validateSource(state);
    const base = workspace(userId, state), baseline = path.join(base, 'before');
    for (const change of state.changes) {
      const current = await files.readRegular(state.root, change.path);
      if (!files.matches(current, change.before) && !files.matches(current, change.after)) throw new Error(`Keep this student edit intact and resolve it manually: ${change.path}.`);
      if (change.before && !files.matches(await files.readRegular(baseline, change.path), change.before)) throw new Error('The saved baseline changed. Restore cannot proceed.');
    }
    for (const change of [...state.changes].reverse()) {
      signal?.throwIfAborted();
      const current = await files.readRegular(state.root, change.path);
      if (files.matches(current, change.before)) continue;
      if (!files.matches(current, change.after)) throw new Error(`Concurrent edit detected while restoring: ${change.path}.`);
      if (change.before) {
        const original = await files.readRegular(baseline, change.path);
        await files.replace(state.root, change.path, original.bytes, change.before.mode, change.after);
      } else await fs.unlink(await files.safePath(state.root, change.path));
    }
    await write(userId, { ...state, kind: 'restored', error: '' });
    await fs.rm(base, { recursive: true, force: true });
    return status(userId);
  }
  async function discard(userId, proposalId, keepCurrent = false) {
    const state = await read(userId);
    if (!state || state.id !== proposalId) throw new Error('The saved proposal changed. Refresh first.');
    if (state.kind === 'applying' && !keepCurrent) throw new Error('Restore the interrupted apply or explicitly keep the current files first.');
    await fs.rm(workspace(userId, state), { recursive: true, force: true });
    await fs.unlink(stateFile(userId));
    return status(userId);
  }
  return { select, status, generate, apply, restore, discard, revoke: () => { selected = null; } };
}
module.exports = { createProjects };
