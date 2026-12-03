const { execFileSync } = require('node:child_process');
const { readFile, stat, readdir } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const path = require('node:path');
const assert = require('node:assert/strict');
const { runtimeFiles, uiFiles } = require('./package.cjs');
async function inspect(manifestPath) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const { listPackage, extractFile } = await import('@electron/asar');
  const archive = path.join(manifest.app, 'Contents/Resources/app.asar');
  const files = listPackage(archive);
  assert.ok(!files.some(file => /(?:^|\/)\.env(?:$|\.)/i.test(file)), 'Packaged app must not contain environment files.');
  const allowed = new Set(['/package.json', '/desktop/release-config.json', ...runtimeFiles.map(f => `/desktop/${f}`), ...uiFiles.map(f => `/desktop/ui/${f}`)]);
  for (const file of files) {
    if (['/desktop', '/desktop/ui', '/desktop/web', '/node_modules'].includes(file) || file.startsWith('/desktop/web/') || file === '/node_modules/zod' || file.startsWith('/node_modules/zod/')) continue;
    assert.ok(allowed.has(file), `Unexpected packaged file: ${file}`);
  }
  for (const file of allowed) assert.ok(files.includes(file), `Missing packaged file: ${file}`);
  const config = JSON.parse(extractFile(archive, 'desktop/release-config.json').toString());
  assert.equal(config.origin, manifest.origin);
  assert.equal(config.appBundleId, manifest.appBundleId);
  assert.equal(config.localWorkspace, true);
  assert.ok(files.includes('/desktop/web/server.js'), 'Bundled Next.js server is missing.');
  const plist = path.join(manifest.app, 'Contents/Info.plist');
  const property = key => execFileSync('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plist], { encoding: 'utf8' }).trim();
  assert.equal(property('LSMinimumSystemVersion'), '15.0');
  assert.equal(property('CFBundleIdentifier'), manifest.appBundleId);
  assert.equal(execFileSync('/usr/bin/lipo', ['-archs', path.join(manifest.app, 'Contents/MacOS', property('CFBundleExecutable'))], { encoding: 'utf8' }).trim(), 'arm64');
  assert.ok((await stat(path.join(manifest.app, 'Contents/Resources', property('CFBundleIconFile')))).size > 10000);
  assert.deepEqual(await readFile(path.join(manifest.app, 'Contents/Resources', property('CFBundleIconFile'))), await readFile(path.join(__dirname, 'assets/AppIcon.icns')), 'Packaged icon differs from the generated app icon.');
  const frameworks = path.join(manifest.app, 'Contents/Frameworks');
  for (const name of await readdir(frameworks)) if (name.endsWith('.app')) {
    const min = execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print :LSMinimumSystemVersion', path.join(frameworks, name, 'Contents/Info.plist')], { encoding: 'utf8' }).trim();
    assert.equal(min, '15.0');
  }
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', manifest.app], { stdio: 'pipe' });
  assert.equal(createHash('sha256').update(await readFile(manifest.zip)).digest('hex'), manifest.sha256);
  console.log(JSON.stringify({ inspected: manifest.app, arch: 'arm64', minimumOS: '15.0', allowlist: 'passed', icon: 'passed', sha256: manifest.sha256, developerIDSigned: manifest.signed, notarized: manifest.notarized }));
}
inspect(process.argv[2] || 'release/VidyaSarthi-Review-1.0.0-arm64-unsigned.zip.json').catch(error => { console.error(error.message); process.exitCode = 1; });
