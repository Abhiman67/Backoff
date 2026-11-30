// Copies a built app and instruments only that disposable copy for loopback shutdown checks.
const { mkdtemp, readFile, writeFile, copyFile, rm } = require('node:fs/promises');
const { execFileSync, spawn } = require('node:child_process');
const path = require('node:path');
async function main() {
  const appPath = path.resolve(process.argv[2] || '');
  const origin = process.env.VIDYASARTHI_SERVICE_URL;
  if (!appPath.endsWith('.app') || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin || '')) throw new Error('Supply an existing app and disposable loopback service.');
  const root = await mkdtemp('/tmp/vidya-packaged-quit-');
  const fixture = path.join(root, 'VidyaSarthi.app');
  try {
    execFileSync('/bin/cp', ['-cR', appPath, fixture]);
    const asar = await import('@electron/asar');
    const archive = path.join(fixture, 'Contents/Resources/app.asar');
    const unpacked = path.join(root, 'source');
    asar.extractAll(archive, unpacked);
    const desktop = path.join(unpacked, 'desktop');
    const mainPath = path.join(desktop, 'main.cjs');
    let source = await readFile(mainPath, 'utf8');
    source = source.replace(/^app\.setPath\('userData'.*$/m, "app.setPath('userData', process.env.VIDYASARTHI_USER_DATA);");
    await writeFile(mainPath, source);
    const configPath = path.join(desktop, 'config.cjs');
    await writeFile(configPath, (await readFile(configPath,'utf8')).replace('local && !packaged &&', 'local &&'));
    const releasePath = path.join(desktop, 'release-config.json');
    const release = JSON.parse(await readFile(releasePath,'utf8')); release.origin=origin;
    await writeFile(releasePath,JSON.stringify(release));
    await copyFile(path.join(__dirname,'quit-smoke.cjs'),path.join(desktop,'quit-smoke.cjs'));
    const harness=path.join(desktop,'quit-smoke.cjs');
    await writeFile(harness,(await readFile(harness,'utf8')).replace('packaged:false','packaged:app.isPackaged'));
    const pkgPath=path.join(unpacked,'package.json'), pkg=JSON.parse(await readFile(pkgPath,'utf8'));
    pkg.main='desktop/quit-smoke.cjs'; await writeFile(pkgPath,JSON.stringify(pkg));
    await asar.createPackage(unpacked, archive);
    // Separate macOS identity; the shipping app and normal user profile are untouched.
    execFileSync('/usr/libexec/PlistBuddy', ['-c','Set :CFBundleIdentifier com.vidyasarthi.fixture.quit',path.join(fixture,'Contents/Info.plist')]);
    const child=spawn(path.join(fixture,'Contents/MacOS/VidyaSarthi'),[],{stdio:'inherit',env:{...process.env,VIDYASARTHI_USER_DATA:path.join(root,'profile'),VIDYASARTHI_QUIT_NATIVE:'true'}});
    const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
    if (code !== 0) throw new Error(`Packaged shutdown failed: ${code}`);
    console.log('PASS: disposable packaged app exited naturally after native Quit.');
  } finally { await rm(root,{recursive:true,force:true}); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
