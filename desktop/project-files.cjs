const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createHash, randomUUID } = require('node:crypto');
const { homedir } = require('node:os');
const path = require('node:path');
const exec = promisify(execFile);
const limits = { files: 2000, bytes: 20 * 1024 * 1024, fileBytes: 1024 * 1024, diffBytes: 1024 * 1024 };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const excludedParts = new Set(['__proto__', 'constructor', 'prototype', '.git', '.codex', '.aws', '.ssh', '.gnupg', 'node_modules', '.next', 'dist', 'build', '.cache', 'coverage', '.venv', 'venv', '__pycache__', '.pytest_cache', '.ruff_cache', '.mypy_cache', '.gradle', 'target', 'out', '.turbo']);
function permitted(relative) {
  if (!relative || path.isAbsolute(relative) || /[\\\x00-\x1f\ufffd]/.test(relative)) return false;
  const parts = relative.split('/');
  return parts.every(part => part && !['.', '..'].includes(part) && !excludedParts.has(part.toLowerCase()) && !/^\.env|^\.npmrc$|^\.netrc$|^\.pypirc$|^(?:credentials|secrets|service-account)(?:[.-]|$)|^id_(?:rsa|ed25519)|\.(?:pem|p12|pfx|key)$/i.test(part));
}
function inside(root, target) { const relative = path.relative(root, target); return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative)); }
async function safePath(root, relative, createParents = false) {
  if (!permitted(relative)) throw new Error('The proposal contains an unsupported file path.');
  const canonical = await fs.realpath(root);
  if (canonical !== root || !(await fs.lstat(root)).isDirectory()) throw new Error('The selected folder moved or changed. Select it again.');
  let current = root;
  const parts = relative.split('/');
  for (let i = 0; i < parts.length; i++) {
    const names = await fs.readdir(current).catch(error => { if (error.code === 'ENOENT') return []; throw error; });
    const folded = parts[i].normalize('NFC').toLowerCase();
    if (names.some(name => name.normalize('NFC').toLowerCase() === folded && name !== parts[i])) throw new Error(`A case or Unicode filename collision affects ${relative}.`);
    current = path.join(current, parts[i]);
    try {
      const info = await fs.lstat(current);
      if (info.isSymbolicLink()) throw new Error(`Symlinks are unsupported: ${relative}`);
      if (i < parts.length - 1 && !info.isDirectory()) throw new Error(`A parent is not a directory: ${relative}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      if (i < parts.length - 1 && createParents) await fs.mkdir(current, { mode: 0o755 });
    }
  }
  if (!inside(root, current)) throw new Error('Path is outside the selected folder.');
  return current;
}
async function readRegular(root, relative) {
  const target = await safePath(root, relative);
  let handle;
  try {
    handle = await fs.open(target, constants.O_RDONLY | constants.O_NOFOLLOW);
    const before = await handle.stat();
    if (!before.isFile() || before.size > limits.fileBytes) throw new Error(`Unsupported or oversized file: ${relative}`);
    const bytes = await handle.readFile();
    const after = await handle.stat();
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) throw new Error(`File changed while reading: ${relative}`);
    return { bytes, hash: digest(bytes), mode: before.mode & 0o777 };
  } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  finally { await handle?.close(); }
}
function isText(bytes) {
  if (bytes.includes(0)) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); return true; } catch { return false; }
}
async function git(args, cwd, acceptDiff = false) {
  try {
    const result = await exec('/usr/bin/git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.attributesFile=/dev/null', '-c', 'core.autocrlf=false', ...args], {
      cwd, encoding: 'buffer', maxBuffer: 3 * 1024 * 1024, timeout: 15000,
      env: { HOME: homedir(), PATH: '/usr/bin:/bin', LANG: 'en_US.UTF-8', GIT_CONFIG_NOSYSTEM: '1', ...(args.includes('--exclude-standard') ? {} : { GIT_CONFIG_GLOBAL: '/dev/null' }), GIT_PAGER: 'cat', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    });
    return new TextDecoder('utf-8', { fatal: true }).decode(result.stdout);
  } catch (error) {
    if (acceptDiff && error.code === 1) return new TextDecoder('utf-8', { fatal: true }).decode(error.stdout);
    throw error;
  }
}
async function gitInfo(root) {
  let top;
  try { top = await git(['rev-parse', '--show-toplevel'], root); }
  catch (error) { if (error.code === 128) return null; throw new Error('Git is unavailable or its metadata could not be read.'); }
  let head = null;
  try { head = (await git(['rev-parse', '--verify', 'HEAD'], root)).trim(); } catch (error) { if (error.code !== 128) throw error; }
  return { root: await fs.realpath(top.trim()), head, index: digest(await git(['ls-files', '--stage', '-z'], root)) };
}
async function listFiles(root, useGit, signal) {
  if (useGit) return [...new Set((await git(['ls-files', '--cached', '--others', '--exclude-standard', '-z'], root)).split('\0').filter(Boolean))].sort();
  const result = [];
  let visited = 0;
  async function visit(dir, prefix = '') {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      signal?.throwIfAborted();
      if (++visited > 20000 || prefix.split('/').length > 64) throw new Error('This folder has too many entries or nested directories.');
      const name = prefix + entry.name;
      if (!permitted(name)) continue;
      if (entry.isDirectory()) await visit(path.join(dir, entry.name), name + '/');
      else result.push(name);
      if (result.length > 10000) throw new Error('This folder is too large. Select a smaller source folder.');
    }
  }
  await visit(root); return result.sort();
}
async function snapshot(root, destination, info, signal) {
  const names = await listFiles(root, Boolean(info), signal), manifest = Object.create(null), folded = new Set();
  let bytes = 0, skipped = 0;
  await fs.mkdir(destination, { recursive: true, mode: 0o700 });
  for (const name of names) {
    signal?.throwIfAborted();
    if (!permitted(name)) { skipped++; continue; }
    const target = path.join(root, name);
    const stat = await fs.lstat(target).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
    if (!stat || !stat.isFile() || stat.isSymbolicLink() || stat.size > limits.fileBytes) { skipped++; continue; }
    const content = await readRegular(root, name);
    if (!content || !isText(content.bytes)) { skipped++; continue; }
    const collision = name.normalize('NFC').toLowerCase();
    if (folded.has(collision)) throw new Error('This folder contains ambiguous filenames.');
    folded.add(collision); bytes += content.bytes.length;
    if (Object.keys(manifest).length >= limits.files || bytes > limits.bytes) throw new Error('The text snapshot exceeds 2,000 files or 20 MB. Select a smaller project.');
    const output = await safePath(destination, name, true);
    await fs.writeFile(output, content.bytes, { mode: content.mode }); await fs.chmod(output, content.mode);
    manifest[name] = { hash: content.hash, mode: content.mode };
  }
  if (JSON.stringify(await gitInfo(root)) !== JSON.stringify(info)) throw new Error('Git state changed while copying. Try again.');
  return { manifest, skipped, bytes };
}
async function collectProposal(baseline, work, frozen, manifest) {
  const after = Object.create(null), changes = [];
  let bytes = 0;
  const names = await listFiles(work, false);
  for (const name of names) {
    const target = path.join(work, name), stat = await fs.lstat(target);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Codex produced a symlink or unsupported file. Discard this proposal.');
    const content = await readRegular(work, name);
    if (!content || !isText(content.bytes)) { if (manifest[name]) throw new Error('An existing text file became binary. Regenerate a text-only proposal.'); else continue; }
    bytes += content.bytes.length;
    if (Object.keys(after).length >= limits.files || bytes > limits.bytes) throw new Error('The generated project exceeds the snapshot limit.');
    const mode = manifest[name]?.mode ?? 0o644;
    if (manifest[name] && content.mode !== mode) throw new Error('File permission changes are unsupported. Regenerate without chmod changes.');
    after[name] = { hash: content.hash, mode };
  }
  await fs.mkdir(frozen, { recursive: true, mode: 0o700 });
  let diff = '';
  for (const name of [...new Set([...Object.keys(manifest), ...Object.keys(after)])].sort()) {
    const before = manifest[name] || null, next = after[name] || null;
    if (before?.hash === next?.hash && before?.mode === next?.mode) continue;
    if (next) {
      const content = await readRegular(work, name);
      if (!content || content.hash !== next.hash) throw new Error('The isolated copy changed while preparing its diff.');
      await fs.writeFile(await safePath(frozen, name, true), content.bytes, { mode: next.mode });
    }
    const output = await git(['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--no-color', '--', before ? path.join(baseline, name) : '/dev/null', next ? path.join(frozen, name) : '/dev/null'], path.dirname(baseline), true);
    const label = JSON.stringify(name);
    diff += output.split('\n').map(line => line.startsWith('diff --git ') ? `diff --git a/${label} b/${label}` : line.startsWith('--- ') ? `--- ${before ? 'a/' + label : '/dev/null'}` : line.startsWith('+++ ') ? `+++ ${next ? 'b/' + label : '/dev/null'}` : line).join('\n') + '\n';
    if (Buffer.byteLength(diff) > limits.diffBytes || changes.length >= 200) throw new Error('The proposal is too large to review. Ask for a smaller change.');
    changes.push({ path: name, before, after: next });
  }
  return { changes, diff };
}
function matches(current, expected) { return expected === null ? current === null : Boolean(current && current.hash === expected.hash && current.mode === expected.mode); }
async function replace(root, relative, bytes, mode, expected) {
  const target = await safePath(root, relative, true), parent = path.dirname(target), temp = path.join(parent, `.vidyasarthi-${randomUUID()}.tmp`);
  try {
    const handle = await fs.open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, mode);
    try { await handle.writeFile(bytes); await handle.chmod(mode); await handle.sync(); } finally { await handle.close(); }
    if (await fs.realpath(parent) !== parent) throw new Error('A parent folder changed during apply.');
    await safePath(root, relative);
    if (expected !== undefined && !matches(await readRegular(root, relative), expected)) throw new Error(`Concurrent edit detected before writing: ${relative}.`);
    await fs.rename(temp, target);
  } finally { await fs.unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
}
module.exports = { limits, digest, permitted, inside, safePath, readRegular, git, gitInfo, snapshot, collectProposal, matches, replace };
