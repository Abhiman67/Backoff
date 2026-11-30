const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createProjects } = require('./projects.cjs');
const { permitted } = require('./project-files.cjs');
const exec = promisify(execFile);
const safeStorage = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async value => Buffer.from(value.split('').reverse().join('')),
  decryptStringAsync: async value => ({ result: value.toString().split('').reverse().join(''), shouldReEncrypt: false }),
};
async function fixture(runCodex) {
  const temp = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'vidyasarthi-project-test-')));
  const source = path.join(temp, 'source'), data = path.join(temp, 'data');
  await fs.mkdir(source); await fs.mkdir(data);
  const git = (...args) => exec('/usr/bin/git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-C', source, ...args], { env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } });
  await git('init', '--quiet'); await git('config', 'core.excludesFile', '/dev/null');
  await fs.writeFile(path.join(source, 'main.js'), 'const count = 1;\n');
  await fs.writeFile(path.join(source, 'keep.txt'), 'keep\n');
  await git('add', '--all'); await git('-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '--quiet', '-m', 'baseline');
  await fs.writeFile(path.join(source, 'main.js'), 'const count = 2; // staged student edit\n'); await git('add', 'main.js');
  await fs.appendFile(path.join(source, 'main.js'), '// unstaged student edit\n');
  await fs.writeFile(path.join(source, 'draft.txt'), 'untracked student note\n');
  await fs.writeFile(path.join(source, '.env'), 'TEST_PRIVATE_KEY=not-real\n');
  const index = (await git('ls-files', '--stage', '-z')).stdout;
  const options = { root: data, origin: 'https://workspace.test', safeStorage, runCodex };
  const projects = createProjects(options);
  await projects.select('alice', source);
  return { temp, source, projects, options, git, index, cleanup: () => fs.rm(temp, { recursive: true, force: true }) };
}
test('proposals include dirty and untracked source, exclude secrets, and apply only after review without staging', async () => {
  const f = await fixture(async ({ cwd }) => {
    assert.match(await fs.readFile(path.join(cwd, 'main.js'), 'utf8'), /unstaged student edit/);
    assert.equal(await fs.readFile(path.join(cwd, 'draft.txt'), 'utf8'), 'untracked student note\n');
    await assert.rejects(fs.access(path.join(cwd, '.env')));
    await fs.writeFile(path.join(cwd, 'main.js'), 'const count = 3; // proposed\n');
    await fs.writeFile(path.join(cwd, 'new.txt'), 'new source\n');
    return 'Changed two text files.';
  });
  try {
    const before = await fs.readFile(path.join(f.source, 'main.js'), 'utf8');
    const proposal = await f.projects.generate('alice', { mode: 'propose', message: 'Change count', allowCommands: true });
    assert.equal(proposal.saved.kind, 'proposal'); assert.equal(proposal.saved.changes.length, 2);
    assert.ok(proposal.saved.diff.includes('const count = 3'));
    assert.equal(await fs.readFile(path.join(f.source, 'main.js'), 'utf8'), before);
    await fs.writeFile(path.join(f.source, 'keep.txt'), 'unrelated concurrent edit\n');
    await f.projects.apply('alice', proposal.saved.id);
    assert.equal(await fs.readFile(path.join(f.source, 'main.js'), 'utf8'), 'const count = 3; // proposed\n');
    assert.equal(await fs.readFile(path.join(f.source, 'keep.txt'), 'utf8'), 'unrelated concurrent edit\n');
    assert.equal((await f.git('ls-files', '--stage', '-z')).stdout, f.index);
  } finally { await f.cleanup(); }
});
test('concurrent edits reject apply; revoking or switching accounts removes folder authority', async () => {
  const f = await fixture(async ({ cwd }) => { await fs.writeFile(path.join(cwd, 'main.js'), 'proposed\n'); return 'Proposal'; });
  try {
    const proposal = await f.projects.generate('alice', { mode: 'propose', message: 'Edit', allowCommands: true });
    await fs.writeFile(path.join(f.source, 'main.js'), 'new student edit\n');
    await assert.rejects(f.projects.apply('alice', proposal.saved.id), /original file changed/);
    assert.equal(await fs.readFile(path.join(f.source, 'main.js'), 'utf8'), 'new student edit\n');
    assert.equal((await f.projects.status('bob')).folder, null);
    await assert.rejects(f.projects.generate('bob', { mode: 'review', message: 'Review', allowCommands: true }), /Choose this project/);
    f.projects.revoke(); await assert.rejects(f.projects.apply('alice', proposal.saved.id), /Choose this project/);
  } finally { await f.cleanup(); }
});
test('an interrupted multi-file apply is recoverable after restart and preserves newer edits', async () => {
  const f = await fixture(async ({ cwd }) => { await fs.writeFile(path.join(cwd, 'main.js'), 'proposed\n'); await fs.writeFile(path.join(cwd, 'draft.txt'), 'changed note\n'); return 'Proposal'; });
  try {
    const before = await fs.readFile(path.join(f.source, 'draft.txt'), 'utf8');
    const proposal = await f.projects.generate('alice', { mode: 'propose', message: 'Edit', allowCommands: true });
    await assert.rejects(f.projects.apply('alice', proposal.saved.id, undefined, () => { throw new Error('Simulated process stop'); }), /Simulated/);
    const restarted = createProjects(f.options);
    assert.equal((await restarted.status('alice')).saved.kind, 'applying');
    await assert.rejects(restarted.restore('alice', proposal.saved.id), /Choose this project/);
    await restarted.select('alice', f.source);
    await fs.writeFile(path.join(f.source, 'draft.txt'), 'student edited after interruption\n');
    await assert.rejects(restarted.restore('alice', proposal.saved.id), /student edit/);
    assert.equal(await fs.readFile(path.join(f.source, 'draft.txt'), 'utf8'), 'student edited after interruption\n');
    await fs.writeFile(path.join(f.source, 'draft.txt'), 'changed note\n');
    await restarted.restore('alice', proposal.saved.id);
    assert.equal(await fs.readFile(path.join(f.source, 'draft.txt'), 'utf8'), before);
    assert.equal((await f.git('ls-files', '--stage', '-z')).stdout, f.index);
  } finally { await f.cleanup(); }
});
test('symlinks and traversal cannot become applied changes', async () => {
  assert.equal(permitted('../outside'), false); assert.equal(permitted('.GIT/config'), false); assert.equal(permitted('.env.local'), false);
  const f = await fixture(async ({ cwd }) => { await fs.symlink(path.join(fSource, 'main.js'), path.join(cwd, 'escape.js')); return 'Bad proposal'; });
  const fSource = f.source;
  try {
    await assert.rejects(f.projects.generate('alice', { mode: 'propose', message: 'Edit', allowCommands: true }), /symlink/);
    assert.equal((await f.projects.status('alice')).saved.kind, 'interrupted');
  } finally { await f.cleanup(); }
});

test('non-Git folders are review-only and source state stays unchanged after review', async () => {
  const f = await fixture(async ({ cwd, writable }) => {
    assert.equal(writable, false);
    assert.ok((await fs.readFile(path.join(cwd, 'draft.txt'), 'utf8')).includes('student note'));
    return 'Read-only review of copied text.';
  });
  try {
    await fs.rm(path.join(f.source, '.git'), { recursive: true, force: true });
    const projects = createProjects(f.options); await projects.select('alice', f.source);
    await assert.rejects(projects.generate('alice', { mode: 'propose', message: 'Edit', allowCommands: true }), /root of a Git repository/);
    const reviewed = await projects.generate('alice', { mode: 'review', message: 'Review', allowCommands: true });
    assert.equal(reviewed.saved.kind, 'reviewed');
    assert.equal(await fs.readFile(path.join(f.source, 'draft.txt'), 'utf8'), 'untracked student note\n');
  } finally { await f.cleanup(); }
});
test('a new staged edit rejects apply, and injected parent symlinks cannot redirect a proposal', async () => {
  const f = await fixture(async ({ cwd }) => { await fs.mkdir(path.join(cwd, 'nested')); await fs.writeFile(path.join(cwd, 'nested/new.js'), 'source\n'); return 'New nested source'; });
  try {
    const proposal = await f.projects.generate('alice', { mode: 'propose', message: 'Edit', allowCommands: true });
    await fs.writeFile(path.join(f.source, 'keep.txt'), 'new staged edit\n'); await f.git('add', 'keep.txt');
    await assert.rejects(f.projects.apply('alice', proposal.saved.id), /HEAD or index changed/);
    await f.git('reset', '--quiet', 'HEAD', '--', 'keep.txt');
    const outside = path.join(f.temp, 'outside'); await fs.mkdir(outside);
    await fs.symlink(outside, path.join(f.source, 'nested'));
    await assert.rejects(f.projects.apply('alice', proposal.saved.id), /Symlinks/);
    await assert.rejects(fs.access(path.join(outside, 'new.js')));
  } finally { await f.cleanup(); }
});
