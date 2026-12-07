# Build and install the Mac app

Latest local release candidate (7 December): open `~/Downloads/app/VidyaSarthi.app` in Finder. The archive is `~/Downloads/app/VidyaSarthi-1.0.0-arm64-unsigned.zip`; its SHA-256 is `20062bee735e1a4553e60ec1e97c20ac6c3de5fb4ca8c249c3a8da35a6d18de5`. The copied app launched and its ZIP checksum verified. The package inspector passed on the original build before copying; the current `release/` directory in this worktree no longer contains that build. Its bundled Next.js server runs as an Electron utility process and serves `/app` over loopback, without a second `exec` Dock app. The ZIP has no Developer ID signature or notarization; it is for local review, not public distribution. The candidate includes Gemini text-model filtering; Google account linking and Classroom, Drive, and Calendar connection buttons open the hosted settings pages in the system browser. Hosted desktop-turn finalization received a longer transaction timeout in deployed commit `b523baf`; the profile browser handoff source is deployed in `2118ab5`.

On 7 December, the packaged app was paired to the Google-linked website account. Its local workspace returned HTTP 200 from `/api/integrations` with Classroom connected. The Classroom status endpoint reported connected with no recorded sync error, and its courses endpoint returned HTTP 200 with five courses. Invoking the packaged browser handoff returned success while the workspace stayed on loopback `/app`. Drive initially appeared connected but its saved access had expired; after browser reauthorization, the packaged app's Drive file list returned HTTP 200 with 20 files. No Drive file was imported or changed. Google Calendar authorization remains deferred at the user's request.

For local review, `~/Downloads/app/VidyaSarthi.app` and the ZIP in that folder are copies of this release candidate. `~/Downloads/app/source` is a snapshot of commit `f258804`, not a live mirror of this repository. The website and Mac app remain in this combined source repository; the copied source must be refreshed explicitly after later changes. Verify the ZIP from inside the copy with `shasum -a 256 -c VidyaSarthi-1.0.0-arm64-unsigned.zip.sha256`.

VidyaSarthi targets Apple silicon M1 and later on macOS Sequoia 15 or later. It bundles the signed-in Next.js workspace and serves its pages locally. Account data, sign-in, integrations, and APIs still use the configured hosted service. It does not bundle a database, an offline model, or Codex CLI.

## Build an unsigned review artifact

On an Apple silicon Mac, install dependencies from the committed npm lockfile and build:

```sh
npm ci
npm run desktop:package:review
npm run desktop:inspect
```

The packaging script pins Electron 45.5.0 and Electron Packager 20.3.0. It stages an explicit runtime allowlist plus Zod, generates the icon from `desktop/icon.cjs`, and creates an arm64 app and ZIP under `release/`. App resources exclude service source, `.env*` files, databases, test scripts, user settings, keys, and project snapshots. `desktop:inspect` rejects any `.env` or `.env.*` path in the package. The bundled Next server receives only an environment allowlist and a fresh per-launch Auth.js secret; it does not inherit hosted database, OAuth, or AI-provider credentials. The manifest and SHA-256 file accompany the ZIP.

This is a reproducible build process with pinned inputs. ZIP timestamps and signatures can vary; it is not a claim of bit-identical archives. `desktop:inspect` checks the staged runtime allowlist, frozen origin, app identity, main binary architecture, app and helper minimum OS, icon, code signature, and archive checksum.

The review app uses `com.vidyasarthi.desktop.review`, separate app data, the name **VidyaSarthi Review**, and `https://release-review.invalid`. That placeholder cannot connect to an account. The artifact is for package inspection, not student distribution. It has no Developer ID signature or notarization. Electron tooling can add ad-hoc signatures needed for native execution; those are not a distribution signature.

## Build for the hosted service

Deploy the service's desktop routes and database migrations first, including `20261127120000_profile_timezone`. The newest desktop Overview, task count, and Google profile linking changes also require their hosted API routes to be deployed. Set `DESKTOP_APP_ENABLED=true` on that service and configure its authentication origin. Do not run migration commands against a development student's database merely to build the Mac bundle.

Supply the actual trusted HTTPS origin at build time:

```sh
VIDYASARTHI_RELEASE_ORIGIN=https://your-deployed-service.example npm run desktop:package
```

The packaged app reads its frozen `desktop/release-config.json`; a launch-time environment variable cannot redirect it to another service. Development uses `VIDYASARTHI_SERVICE_URL` and separate persistent sessions. The release identity is `com.vidyasarthi.desktop`, and its minimum OS is 15.0 for the app and helper apps. Keep that identity and the signing team stable across updates. The package contains a local Next.js standalone server; Electron starts it on loopback and proxies `/api/*` through the paired session.

## Sign and notarize

Install the Developer ID Application signing identity in the build Mac's Keychain. Store notarization credentials with Apple's `xcrun notarytool store-credentials` under a named Keychain profile. Do not commit private keys, passwords or App Store Connect key files.

```sh
VIDYASARTHI_RELEASE_ORIGIN=https://your-deployed-service.example \
VIDYASARTHI_SIGN_IDENTITY='Developer ID Application: Your Organization (TEAMID)' \
VIDYASARTHI_NOTARY_PROFILE=vidyasarthi-release \
npm run desktop:release
```

The build enables hardened runtime with the JIT entitlement required by Electron. It uses Electron Packager's signing and notarization integration, verifies the signature, validates the stapled ticket, and runs Gatekeeper assessment before writing the distribution ZIP. No release credentials were supplied during implementation, so this path is configured but has not been exercised with a real signing identity.

The app does not request App Sandbox entitlements. Renderers use Electron sandboxing, context isolation and narrow IPC; Codex commands use a separate named filesystem profile. These are different controls. The separately installed CLI must remain executable on the signed app's host; verify this with the final signed artifact.

See the [Electron Packager options](https://electron.github.io/packager/main/interfaces/Options.html) and [Apple notarization guidance](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution) for the release services used by this script.

## Install a distributed release

GitHub has an [unsigned review prerelease](https://github.com/Abhiman67/VidyaSarthi/releases/tag/v1.0.0-unsigned-review) with the arm64 ZIP and its `.sha256` file. GitHub reports the uploaded ZIP's SHA-256 as `20062bee735e1a4553e60ec1e97c20ac6c3de5fb4ca8c249c3a8da35a6d18de5`. This is not a signed distribution release. A direct asset download timed out during this check, so downloaded installation and Gatekeeper behavior remain unverified. After Developer ID signing and notarization pass, publish a separate signed release and verify both files after downloading them from GitHub.

1. Download the signed, notarized arm64 ZIP from the published download location and verify its SHA-256 against the published checksum.
2. Expand the archive and move **VidyaSarthi.app** to Applications. Open it normally. A review or unsigned artifact is not a substitute for a Gatekeeper-approved release.
3. Choose **Connect in browser**, sign in yourself, and approve the pairing you initiated. The workspace opens automatically and the setup window hides. Later launches reopen the workspace using the saved session.
4. Open **VidyaSarthi → AI Connections** to configure Gemini or install Codex CLI and run `codex login` in Terminal. Check the connection in AI Connections and save the default.
5. In workspace Profile settings, select your IANA timezone or use the device timezone. Existing accounts default to UTC until configured.
6. Click the menu bar icon to open Today. Right-click it for workspace, settings and Quit.

Codex discovery checks `~/.local/bin/codex`, `~/.codex/bin/codex`, `/opt/homebrew/bin/codex` and `/usr/local/bin/codex`, or the chosen executable. It resolves symlinks to the real executable before applying runtime read permissions. The tested CLI is 0.172.0. The app checks required flags instead of assuming every future version is compatible.

## Update or roll back

Updates are manual in this release. No automatic update service or background downloader is configured. Finish or recover pending work, explicitly Quit from the menu, download and verify the next signed release, then replace the app in Applications. Account-scoped keys and encrypted recovery state stay in Application Support. Never copy development or review settings into the release directory.

To roll back, Quit and replace the app with a previously verified signed version from the same signing team and bundle identity. Keep a protected backup of local recovery state before changing versions. Do not delete or downgrade the hosted database as part of replacing the app. If an older version cannot read newer recovery state, retain that data and use the newer version to sync or discard it explicitly.

Before publishing, test a downloaded release on M1 with macOS 15 and on a newer supported macOS version. Exercise Google OAuth pairing, key save/remove across updates, GUI Codex discovery and inference, Today, sign-out, project approval and recovery, Gatekeeper, and a manual update. Those distribution and device tests remain external release work.

## If the review app cannot sign in

A window named **VidyaSarthi Review** uses a deliberately nonfunctional placeholder service address. `net::ERR_NAME_NOT_RESOLVED` in an older review build is a service-address failure before authentication, not a rejected password. Review builds now show an explicit notice and disable sign-in. A usable app must be rebuilt with the real trusted hosted origin, and that service must expose the desktop endpoints. Supplying a Gemini key or signing into Codex cannot fix a missing workspace service.

Use `VIDYASARTHI_PACKAGE_OUTPUT` to build into a separate directory when preserving an existing artifact or a running review app.

## Packaged production workspace check (6 December 2026)

A separate unsigned arm64 package was built from the current source with the production origin and a distinct `VidyaSarthi Workspace Check` identity. Package inspection passed. Its running app used `/Users/abhishek/Library/Application Support/VidyaSarthi Workspace Check`, separate from the normal app profile. A disposable production account connected in the packaged settings window; the signed-in workspace rendered from `127.0.0.1` while `/api/*` used the hosted service.

Through the packaged renderer's local API proxy, the test created a task, project, note and career goal. Their populated Tasks, Projects, Knowledge, Career and Today pages rendered the fixture data; Settings also rendered. The hosted account deletion returned success, and a subsequent profile lookup returned `user: null`. The temporary package, test credentials and separate app profile were removed. This check did not use the student's existing account or alter the release ZIP above.

That initial check proved a limited, populated production-paired packaged path. The later provider check below extends this evidence. Editing, downloads through the Mac save dialog, external integration callbacks, downloaded installation, and distribution signing still need verification. `security find-identity -v -p codesigning` still reported zero valid identities on 6 December.

## Live packaged provider and OAuth checks (6 December 2026)

A second disposable production account was used in an isolated arm64 package. The packaged settings reported Codex CLI 0.172.0 ready. A synthetic chat turn completed and its answer persisted on the hosted service. The packaged Files page displayed live Codex summary, flashcards, and quiz results for a synthetic TXT upload. An assignment detail page accepted that file as a source and generated two practice questions. The practice answer initially remained saved on the Mac while the hosted finalize request returned HTTP 500; `b523baf` raised the interactive transaction timeout to 20 seconds, and after Vercel reported the deployment successful, the packaged recovery action synced the saved answer without rerunning inference. The hosted assignment then contained two questions. A quiz also exercised successful recovery after an interrupted sync. The disposable account, credentials, package profile, and files were deleted.

The packaged Google-link form originally failed because Electron's `session.fetch` cancels manual redirects. An intermediate isolated build reached `accounts.google.com` inside Electron, but the user requested a browser handoff. The current Mac button opens the hosted profile in the system browser so the website can run its normal Google OAuth flow. The user completed Google linking on the website account and approved the Mac pairing; the packaged local profile then reported Google linked. Classroom and Drive OAuth callbacks subsequently completed in the browser, and their read-only course and file-list endpoints worked through the packaged app as recorded above. Imports remain unverified, and Calendar authorization is deferred. The normal app is not a signed distribution artifact. The build Mac still reported zero Developer ID identities and no `vidyasarthi-release` notarization profile when checked.
