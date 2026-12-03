const { mkdtemp, mkdir, cp, writeFile, readFile, rm } = require('node:fs/promises');
const { existsSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { serviceConfig } = require('./config.cjs');
const isEnvironmentFile = source => /(?:^|[\\/])\.env(?:$|\.)/i.test(source);
const runtimeFiles = ['main.cjs', 'config.cjs', 'local-workspace.cjs', 'connections.cjs', 'preload.cjs', 'workspace-preload.cjs', 'workspace-chat.cjs', 'workspace-data.cjs', 'turn-journal.cjs', 'providers.cjs', 'process.cjs', 'streaming.cjs', 'codex-permissions.cjs', 'projects.cjs', 'project-files.cjs', 'today.cjs', 'today-preload.cjs'];
const uiFiles = ['index.html', 'app.js', 'style.css', 'trayTemplate.png', 'trayTemplate@2x.png', 'today.html', 'today.js', 'today.css'];
async function build() {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('Build on an Apple silicon Mac.');
  const review = process.argv.includes('--review'), sign = process.argv.includes('--sign'), notarize = process.argv.includes('--notarize');
  if (review && (sign || notarize)) throw new Error('Review builds are unsigned and cannot be distributed.');
  if (notarize && !sign) throw new Error('Notarization requires signing.');
  if (!review && !process.env.VIDYASARTHI_RELEASE_ORIGIN) throw new Error('Set VIDYASARTHI_RELEASE_ORIGIN to the trusted hosted HTTPS origin, or use desktop:package:review for a disconnected unsigned artifact.');
  const origin = serviceConfig({ packaged: true, serviceUrl: review ? 'https://release-review.invalid' : process.env.VIDYASARTHI_RELEASE_ORIGIN }).origin;
  if (!review && new URL(origin).hostname.endsWith('.invalid')) throw new Error('Supply a real hosted origin for a release.');
  const identity = process.env.VIDYASARTHI_SIGN_IDENTITY;
  if (sign && !identity?.startsWith('Developer ID Application:')) throw new Error('Set VIDYASARTHI_SIGN_IDENTITY to your Developer ID Application identity.');
  const keychainProfile = process.env.VIDYASARTHI_NOTARY_PROFILE;
  if (notarize && !keychainProfile) throw new Error('Set VIDYASARTHI_NOTARY_PROFILE to a notarytool Keychain profile.');
  const pkg = require('../package.json'), electronVersion = require('electron/package.json').version;
  const workspaceCheck = process.env.VIDYASARTHI_WORKSPACE_CHECK === '1';
  if (workspaceCheck && review) throw new Error('Workspace-check builds must use the hosted service build path.');
  const name = review ? 'VidyaSarthi Review' : 'VidyaSarthi';
  const appBundleId = review ? 'com.vidyasarthi.desktop.review' : workspaceCheck ? 'com.vidyasarthi.desktop.workspacecheck' : 'com.vidyasarthi.desktop';
  const staging = await mkdtemp(path.join(tmpdir(), 'vidyasarthi-package-'));
  const out = path.resolve(process.env.VIDYASARTHI_PACKAGE_OUTPUT || path.join(__dirname, '../release'));
  try {
    const buildEnv = { ...process.env, VIDYASARTHI_DESKTOP_BUILD: '1', NEXT_PUBLIC_VIDYASARTHI_DESKTOP: '1', DATABASE_URL: process.env.DATABASE_URL || `file:${path.join(staging, 'desktop-build.db')}` };
    if (process.env.VIDYASARTHI_SKIP_DESKTOP_BUILD === '1') {
      if (!existsSync(path.join(__dirname, '../.next/standalone/server.js'))) throw new Error('The local Next.js build is missing; remove VIDYASARTHI_SKIP_DESKTOP_BUILD and package again.');
    } else execFileSync('npm', ['run', 'build:desktop'], { cwd: path.join(__dirname, '..'), env: buildEnv, stdio: 'inherit' });
    await mkdir(path.join(staging, 'desktop/ui'), { recursive: true });
    for (const file of runtimeFiles) await cp(path.join(__dirname, file), path.join(staging, 'desktop', file));
    for (const file of uiFiles) await cp(path.join(__dirname, 'ui', file), path.join(staging, 'desktop/ui', file));
    const web = path.join(staging, 'desktop/web');
    await cp(path.join(__dirname, '../.next/standalone'), web, { recursive: true, filter: source => !isEnvironmentFile(source) });
    await mkdir(path.join(web, '.next/static'), { recursive: true });
    await cp(path.join(__dirname, '../.next/static'), path.join(web, '.next/static'), { recursive: true });
    try { await cp(path.join(__dirname, '../public'), path.join(web, 'public'), { recursive: true, force: true }); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await mkdir(path.join(staging, 'node_modules'), { recursive: true });
    await cp(path.dirname(require.resolve('zod/package.json')), path.join(staging, 'node_modules/zod'), { recursive: true });
    const build = { origin, review, localWorkspace: true, appBundleId, ...(workspaceCheck && { appName: 'VidyaSarthi Workspace Check' }), version: pkg.version, electronVersion, minimumOS: '15.0', arch: 'arm64' };
    await writeFile(path.join(staging, 'desktop/release-config.json'), JSON.stringify(build, null, 2));
    await writeFile(path.join(staging, 'package.json'), JSON.stringify({ name: 'vidyasarthi-desktop', productName: name, version: pkg.version, main: 'desktop/main.cjs', private: true }, null, 2));
    await require('./icon.cjs').icon();
    const { packager } = await import('@electron/packager');
    const results = await packager({ dir: staging, out, name, appBundleId, appCategoryType: 'public.app-category.education', executableName: name, platform: 'darwin', arch: 'arm64', electronVersion, ...(process.env.VIDYASARTHI_ELECTRON_ZIP_DIR && { electronZipDir: process.env.VIDYASARTHI_ELECTRON_ZIP_DIR }), overwrite: true, asar: { unpackDir: 'desktop/web' }, prune: false, icon: path.join(__dirname, 'assets/AppIcon.icns'), darwinDarkModeSupport: true, extendInfo: { LSMinimumSystemVersion: '15.0', NSHumanReadableCopyright: 'Copyright © 2026 VidyaSarthi' }, extendHelperInfo: { LSMinimumSystemVersion: '15.0' }, ...(sign && { osxSign: { identity, optionsForFile: () => ({ hardenedRuntime: true, entitlements: path.join(__dirname, 'entitlements.plist') }) } }), ...(notarize && { osxNotarize: { keychainProfile } }) });
    const app = path.join(results[0], `${name}.app`);
    if (!sign) execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], { stdio: 'inherit' });
    if (notarize) { execFileSync('/usr/bin/xcrun', ['stapler', 'validate', app], { stdio: 'inherit' }); execFileSync('/usr/sbin/spctl', ['--assess', '--type', 'execute', '--verbose=2', app], { stdio: 'inherit' }); }
    const zip = path.join(out, `${name.replaceAll(' ', '-')}-${pkg.version}-arm64${sign ? notarize ? '-notarized' : '-signed' : '-unsigned'}.zip`);
    execFileSync('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, zip]);
    const sha256 = createHash('sha256').update(await readFile(zip)).digest('hex');
    const manifest = { ...build, signed: sign, notarized: notarize, app, zip, sha256, runtimeFiles, uiFiles, webBundle: 'desktop/web' };
    await writeFile(`${zip}.json`, JSON.stringify(manifest, null, 2) + '\n');
    await writeFile(`${zip}.sha256`, `${sha256}  ${path.basename(zip)}\n`);
    console.log(JSON.stringify(manifest, null, 2));
  } finally { await rm(staging, { recursive: true, force: true }); }
}
if (require.main === module) build().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { runtimeFiles, uiFiles };
