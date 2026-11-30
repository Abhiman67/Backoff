# Desktop login deployment prepared on 28 November 2026

Latest local testing build (28 November): `release/navigation-ready/VidyaSarthi-darwin-arm64/VidyaSarthi.app`, with `release/navigation-ready/VidyaSarthi-1.0.0-arm64-unsigned.zip`. This supersedes the workspace-first local artifact and includes the shutdown race fix. See [navigation and shutdown verification](navigation-verification.md) for hosted deployment, test scope and checksum. The build remains unsigned and not notarized.

The user's website is `https://vidyasaarthin.vercel.app`. Its login page returns HTTP 200, but both `/api/desktop/session` and `/api/desktop/pairings` return HTTP 404 HTML. Public Auth.js providers include Google and credentials, with matching URLs on this origin; the desktop provider is absent.

The Vercel alias belongs to the linked `vidyasarthi` project. Its current production deployment is `dpl_EJNfMUmp7bsb2HLTZ3ifJEZVoLyS`, created 26 November 2026. Existing Vercel CLI access is available. Production environment variable names do not include `DESKTOP_APP_ENABLED`. No secret values or real `.env` files were read or changed.

## Prepared changes

- The Mac app now distinguishes a disconnected review build from an outdated hosted service. It disables sign-in with a clear explanation in both cases.
- Removed stale settings copy saying Today and file study routing were still planned.
- Built a separate unsigned app with the actual origin at `release/hosted-login/VidyaSarthi-darwin-arm64/VidyaSarthi.app` and its ZIP at `release/hosted-login/VidyaSarthi-1.0.0-arm64-unsigned.zip`.
- Package inspection passed. Native Electron verification against the actual public service passed for detecting the missing endpoints and displaying the required service update. No login or student database mutation occurred.
- The current backend passed an isolated `npm run build:vercel` with dummy PostgreSQL credentials. The prepared source includes its required static prototype HTML and its own copied dependencies. No real database was used for that build. Vercel dry-run inspection found 367 deployment files and confirmed that `.env`, local databases, `node_modules`, `.next` and local Vercel metadata are excluded. Nothing was uploaded or deployed.

## Production operation requiring approval

The initial implementation request explicitly said not to modify the normal student database. The user approved the following production changes on 28 November 2026:

1. Enabling `DESKTOP_APP_ENABLED=true` on the existing Vercel project.
2. Applying the additive PostgreSQL migration `20261127120000_profile_timezone`. It adds `Profile.timeZone` with default `UTC`; it does not delete rows or rewrite student content.
3. Building and deploying the prepared backend to this existing production project, then verifying the desktop pairing endpoints and provider. Keep the preceding deployment ID for application rollback. The additive timezone column can remain if the application is rolled back.

The service update includes the current desktop implementation and preserves the existing working-tree server behavior. It does not publish the Electron review package or local Mac credentials. The local `.env`, ordinary development database, and localhost:3000 service remain untouched.

A usable sign-in flow must be verified after the deployment. Google authentication itself requires the user to sign in and approve the connection in the system browser; the agent does not enter passwords.

## Completed production update

- Enabled `DESKTOP_APP_ENABLED=true` on the existing production project.
- The first deployment used the original uploaded build command and skipped the intended migration. It was rolled back to `dpl_EJNfMUmp7bsb2HLTZ3ifJEZVoLyS`. The uploaded configuration was corrected before the next deployment.
- Added `scripts/deploy-desktop-migration.cjs`. Its preflight verified that all prior migrations were applied and only `20261127120000_profile_timezone` was pending. The approved timezone migration applied successfully at 08:39:10 UTC on 28 November 2026. It added no unrelated schema changes.
- Built the corrected deployment with public-domain promotion disabled, verified its endpoints through authenticated Vercel requests, then promoted `dpl_AtZJ8sNHfGLJVDdSty4R99xaeYHJ` to the existing public aliases.
- Public checks after promotion passed: `/api/auth/providers` returned HTTP 200 and included `desktop`; `/api/desktop/session` returned HTTP 401 JSON with `UNAUTHORIZED`; an invalid empty pairing request returned HTTP 400 JSON with `INVALID_PAIRING`. No diagnostic account or pairing was created in production.
- Closed the disconnected Review app and opened the actual hosted-login VidyaSarthi app on the user's Mac. Native UI inspection showed the real service origin, “No account connected,” and an enabled **Connect in browser** button. The user must now sign in and approve their own connection. Personal Google OAuth and inference through that account have not yet been claimed as verified.

Current local test app: `release/hosted-login/VidyaSarthi-darwin-arm64/VidyaSarthi.app`. Current ZIP: `release/hosted-login/VidyaSarthi-1.0.0-arm64-unsigned.zip`. SHA-256: `c3d01527eb6ae19218cba934750ff1509324a6d134db12db34b1282eae03c0d7`. This is an unsigned local testing build, not a notarized distribution release.

The one-time migration build configuration was applied only in the isolated deployment directory. The root `vercel.json`, real `.env` files, ordinary local SQLite database and localhost:3000 service were not changed. Existing unrelated working-tree changes remain preserved.

## Workspace-first launch follow-up

On 28 November, the native flow was updated so successful pairing opens the full workspace and hides account setup. Saved-session launches, Dock activation and second launches return to the workspace. AI Connections remains available explicitly from the app menu, and native sign-out shows setup. Failed workspace loading leaves setup available for retry.

An old-build shutdown exception exposed an activation handler reading a destroyed Today window. The updated build guards shutdown activation and destroyed-window blur events. The complete disposable Electron smoke passed with assertions for login hiding setup, workspace visibility, settings-menu access, Dock reopen and sign-out. It also injected a late activation during Quit and exited successfully without an uncaught exception. All 17 desktop checks, targeted lint and whitespace checks passed.

The updated local app is `release/workspace-first/VidyaSarthi-darwin-arm64/VidyaSarthi.app`; its ZIP is `release/workspace-first/VidyaSarthi-1.0.0-arm64-unsigned.zip`, SHA-256 `434094a10b67bb20a043e5c03cc8f08839627b9a865c410defec50dc49f38c32`. Package inspection passed. The previous running instance did not exit cleanly; only its identified process was stopped. The updated executable was then launched and native UI inspection confirmed the signed-in workspace, using the existing account session, with setup hidden. No provider preference or account data was reset. No backend deployment was needed for this window-flow change.
