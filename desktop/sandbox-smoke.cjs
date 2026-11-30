const { mkdtemp, writeFile, readFile, access, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { codexPermissions } = require('./codex-permissions.cjs');
const exec = promisify(execFile);
(async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'vidyasarthi-permissions-'));
  try {
    const cwd = path.join(root, 'workspace'); await require('node:fs/promises').mkdir(cwd);
    const outside = path.join(root, 'private.txt'); await writeFile(outside, 'isolated-test-private');
    const inside = path.join(cwd, 'reference.txt'); await writeFile(inside, 'isolated-test-public');
    const binary = await require('./providers.cjs').findCodex();
    if (!binary) throw new Error('Codex CLI is not installed.');
    const overrides = await codexPermissions(cwd, binary);
    const run = command => exec(binary, ['sandbox', '--permission-profile', 'vidyasarthi_chat', ...overrides, '-C', cwd, '--', ...command], { timeout: 10000 });
    const version = await run([binary, '--version']);
    if (!version.stdout.includes('codex-cli')) throw new Error('Codex runtime could not execute inside its profile.');
    const allowed = await run(['/bin/cat', inside]);
    if (allowed.stdout.trim() !== 'isolated-test-public') throw new Error('Allowed read failed');
    let outsideDenied = false, writeDenied = false;
    try { await run(['/bin/cat', outside]); } catch (error) { outsideDenied = error.code !== 0 && /not permitted|denied/i.test(error.stderr); }
    try { await run(['/usr/bin/touch', path.join(cwd, 'write.txt')]); } catch (error) { writeDenied = error.code !== 0 && /not permitted|denied/i.test(error.stderr); }
    if (!outsideDenied || !writeDenied) throw new Error('Native sandbox did not enforce both boundaries');
    try { await access(path.join(cwd, 'write.txt')); throw new Error('Write unexpectedly exists'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const editOverrides = await codexPermissions(cwd, binary, { writable: true });
    const edit = command => exec(binary, ['sandbox', '--permission-profile', 'vidyasarthi_chat', ...editOverrides, '-C', cwd, '--', ...command], { timeout: 10000 });
    await edit(['/usr/bin/touch', path.join(cwd, 'proposal.txt')]);
    let metadataDenied = false, originalDenied = false;
    try { await edit(['/bin/mkdir', path.join(cwd, '.git')]); } catch (error) { metadataDenied = error.code !== 0 && /not permitted|denied/i.test(error.stderr); }
    try { await edit(['/bin/cat', outside]); } catch (error) { originalDenied = error.code !== 0 && /not permitted|denied/i.test(error.stderr); }
    if (!metadataDenied || !originalDenied) throw new Error('Project profile did not protect metadata and outside sources');
    console.log('PASS: read-only profile enforced its tested boundaries; project profile allowed an isolated write while denying .git creation and outside reads. No inference was run.');
  } finally { await rm(root, { recursive: true, force: true }); }
})().catch(error => { console.error(error.message); if (error.stderr) console.error(error.stderr.slice(0, 2000)); process.exit(1); });
