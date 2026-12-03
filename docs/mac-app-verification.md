# Mac app verification and release status

## Current local workspace build — 2 December 2026

The current package bundles the signed-in Next.js workspace and serves it from loopback. A packaged-server sweep returned HTTP 200 for all 31 `/app` routes. The stable unsigned package at `release/VidyaSarthi-1.0.0-arm64-unsigned.zip` launched with bundle ID `com.vidyasarthi.desktop`; its signed-in Overview rendered from `127.0.0.1`. The review package also opened Today, agents, Tasks, Projects, Learning, Knowledge, Career, Routines, Settings, Usage, Profile, Audit, and Integrations. The native titlebar spacing was checked in the rebuilt window.

Continued package inspection found that the generated standalone tree included a `.env` file with populated database, Auth.js, Google, OpenAI, and Gemini settings. The initial unsigned archive (`818cfe8e…`) was replaced; treat any copy of it as sensitive. `desktop/package.cjs` now filters environment files, `desktop/inspect-package.cjs` rejects them, and the local server receives an environment allowlist plus a fresh per-launch Auth.js secret. The rebuilt review app passed its packaged smoke: settings and Today loaded, and its local `/app` page rendered from loopback without the hosted service configured. No credential values were displayed. The current unsigned ZIP checksum is `14549be1102598782cd479473ba88b20aa405e7c1be06aa6ce9d0641f311afe2`.

Prior source checks passed: `npm test` (114), `npm run test:integration` (48), `npm run test:desktop` (17), targeted lint, TypeScript, desktop Webpack build, and package inspection. On 2 December, the Finder-facing `release/VidyaSarthi.app` opened the signed-in Overview; Electron's background utility process served the local workspace without a separate `exec` app in the running-app inventory. Its ad hoc code seal passed `codesign --verify --deep --strict`. Synthetic live Gemini (`gemini-3.5-flash-lite`) and Codex CLI (`0.172.0`) requests each returned the required marker on 2 December. These provider checks used no student content. Production deployment `dpl_6RhZZNMj9ZUruHtJiYy1aVZ1Vx2B` became Ready and took the public aliases. The Mac app rendered populated Overview, Settings, and Today pages against that service. A live Today failure exposed Prisma's 5-second interactive transaction timeout; the deployed 20-second limit resolved it in the packaged app. Fresh deployment reachability could not be checked because DNS resolution failed in this environment. `security find-identity -v -p codesigning` returned zero valid signing identities, so Developer ID signing and notarization cannot yet run on this Mac.

### Packaged UI flows checked with disposable data — 2 December

Using a separate test app profile, temporary SQLite database, local service, and synthetic account, the packaged renderer and `/api/*` gateway passed task create/reschedule/delete; project create, detail task edit, and delete; note create/edit/search/delete and JSON backup export; and career goal create/detail edit/delete. File upload reached a ready state, and the new authenticated download route returned the exact original bytes with an attachment response through the packaged gateway. Assignment detail loaded and saved its source link. No data from the existing student account was used.

The assignment quiz action was not invoked because the packaged workspace requires a saved Gemini or Codex connection; this disposable profile had no provider credential. Routines, approvals, notification actions, long Today lists, large projects, calendar-populated parity, OAuth callbacks, expired-session recovery, and billing navigation still need live-flow checks. Raw file download is now implemented in the workspace and API, but its route must be deployed before the production-paired app can use it. The current local ZIP checksum is `14549be1102598782cd479473ba88b20aa405e7c1be06aa6ce9d0641f311afe2`.

On 3 December, the unchanged source passed 114 unit tests, 48 disposable SQLite integration tests, 17 desktop checks, TypeScript, targeted file-page and download-route lint, and `git diff --check`. Both stable and review ZIP manifests passed package inspection; the stable ZIP checksum above was independently rechecked. An additional disposable navigation run was interrupted before its final result, so its partial page visits are not counted as a pass.

After the Vercel build generated a PostgreSQL Prisma client locally, the isolated SQLite integration suite initially failed because its launcher reused that client. `scripts/test-integration.sh` now regenerates the SQLite client before applying its disposable migrations. The suite then passed all 48 tests; 114 unit and 17 desktop checks also passed on the current source.

The sections below record earlier phases and artifacts; their older statements about a remote-rendered workspace and unverified Gemini inference do not describe the current local workspace build. See [the current parity audit](../.audit/mac-parity.md) for route and interaction status.

Implementation and verification ran on 27 November–2 December 2026. The development host is an Apple M1 MacBook Air running macOS 15.7.1. Electron is 45.5.0; the installed Codex CLI is 0.172.0. A newer macOS test environment and a downloaded signed release were not available as separately verified targets.

The subsequent [navigation verification](navigation-verification.md) records the 28 November performance fixes and their separate fixture evidence.

## Follow-up verification — 30 November 2026

The Career analysis, cover-letter safeguards, memory cleanup, and public Status page received follow-up changes after the checks below. Verification on the current worktree:

- `npm test`: 114 tests passed in 22 files.
- `npm run test:integration`: 48 tests passed in 8 files.
- `npm run test:desktop`: 17 checks passed.
- `npm run lint`, `npm run typecheck`, targeted ESLint, and `git diff --check` passed.
- `npm run build -- --webpack` passed with dummy auth settings and a disposable migrated SQLite database. Next.js emitted a non-fatal warning that the optional `@valkey/valkey-glide` package is not installed. The default Turbopack build could not spawn its CSS worker in this sandbox; the supported webpack build completed and enumerated all app and API routes.
- The Status page was opened in a browser against both the disposable development service and the optimized production build. Both displayed a live connected database check plus an unconfigured queue; the production run exercised the validated health response schema.
- `desktop/navigation-smoke.cjs` passed against the current code on an isolated development service: ten sidebar destinations, 21 nested workspace routes, and 14 public pages. It checked populated task/project/subject/note views, one UI project creation, revisit persistence/cache behavior, the signed-out `/app` redirect, and no unexpected API failures across 91 authenticated API requests. Classroom's disconnected page displayed its expected recovery state; the two `CLASSROOM_NOT_CONNECTED` API responses were expected. The 14 public pages had zero API failures. Google-authorized course contents remain an external check.
- The deployed public health endpoint returned `healthy`, with the database connected and Redis not configured, during a read-only check on 30 November. This confirms current service/database reachability; it does not verify historical uptime, every page, or a Mac pairing flow.

The temporary browser service, account, Electron profile, and database were removed. This does not replace the hosted account, OAuth, live Gemini, or signed-download checks below.

## Implemented behavior

- Saved Mac provider routing for chat, file summary/flashcards/quiz, assignment practice and workspace planning. The service validates authorized context and structured outputs, persists results, and retains workspace approval authority.
- Existing static placeholder resume behavior remains free of inference and workspace context retrieval. Personalized resume planning remains available through the selected provider.
- Explicitly hosted routines; unsupported desktop scheduling is rejected. Upload extraction, OCR, embeddings and optional PDF transcription have separately documented provider paths.
- Shared timezone-aware Today queries, account timezone settings, bounded menu bar lists, full completed/total counts, overdue tasks, revision sessions, connection states and refresh lifecycle.
- Apple silicon packaging with macOS 15 minimum, generated icon, separate review identity, frozen trusted service origin, runtime allowlist, signing/notarization configuration, manual installation/update/rollback instructions and package inspection.

See [the capability map](desktop-capabilities.md) and [release guide](desktop-release.md) for the actual provider and storage boundaries.

## Automated checks

| Check actually run | Result |
| --- | --- |
| `npm test` | 114 tests passed in 22 files (including the subsequent navigation checks) |
| `npm run test:integration` | 48 tests passed in 8 files, disposable migrated SQLite database and temporary storage |
| `npm run test:desktop` | 17 checks passed, including project conflicts/recovery, stream parsing, account-scoped settings and Today isolation |
| `npm run typecheck` | Passed |
| Targeted ESLint for desktop, new desktop APIs/contracts, Today, provider-routing UI and touched supporting files | Passed |
| `git diff --check` | Passed |

Integration checks include cross-account isolation, malformed study/practice/planning output, duplicate and late finalization, claims and leases, source changes, hosted-worker exclusion, server-owned approvals, and full progress counts beyond list limits. Unit checks include Kolkata local-day rollover, New York 23-hour and 25-hour DST days, extreme timezone task dates, missing bridge and provider failure without hosted fallback.

These automated checks use fixtures for model outputs. They do not establish live Gemini or Codex inference by themselves.

## Native and live evidence

The native Codex permission probe passed with disposable files. It checks that the resolved CLI binary can execute inside its runtime grant, reference reads work, outside reads and read-only writes fail, and the project profile permits an isolated write while denying Git metadata creation. It is a test of those operations, not a universal filesystem isolation proof.

A bounded live Codex request passed using the existing login and only public synthetic input. The actual CLI returned the required connectivity marker on 27 November 2026 at 16:04:57 UTC. No student project or workspace content was supplied. Earlier attempts failed before inference because the CLI was launched through a symlink outside its granted runtime path. Resolving the executable to its real path fixed the failure without expanding filesystem permissions. The native probe was rerun after that fix.

Live Gemini inference remains unverified. No explicit live-test key and model were supplied to the diagnostic; real `.env` secrets and saved student credentials were not opened for testing. Model listing, Gemini streams and project inference in the Electron smoke are fixtures.

The complete real Electron smoke passed against a copied service with its own migrated database, dependency directory and temporary app data. It exercised system-browser consent and account handoff, protected key storage, saved defaults, installed Codex readiness, native project proposals and approval/apply, the actual chat composer, fixture streaming, dropped-save recovery without inference, file summary/flashcard/quiz buttons, assignment practice, the workspace planning form and server approval, tray opening, account timezone, task completion and Today/full-page count agreement, bridge separation, and sign-out. Provider responses and native approval dialogs in this smoke are fixtures. The native windows, IPC, service routes, Git operations and filesystem changes are real.

Sidebar navigation was used for Today and agent planning. The test opens the collapsed planning section and dispatches an input event on its real React form. Earlier incomplete smoke attempts exposed test focus assumptions and Next development compilation errors; their partial progress was not counted as a complete pass.

The packaged review executable launched locally with temporary review app data. Its settings and Today renderers loaded from ASAR, Node access remained absent, their IPC bridges stayed separate, and the placeholder service failed visibly. This is a local launch test. It is not a downloaded installation, Developer ID signing, notarization, Gatekeeper acceptance or update test.

## Artifact

The generated local review artifact is:

```text
release/VidyaSarthi Review-darwin-arm64/VidyaSarthi Review.app
release/VidyaSarthi-Review-1.0.0-arm64-unsigned.zip
release/VidyaSarthi-Review-1.0.0-arm64-unsigned.zip.json
release/VidyaSarthi-Review-1.0.0-arm64-unsigned.zip.sha256
```

SHA-256 of the final review ZIP:

```text
2f5f0bd7f2f9f1e7b227630d4fc3583e5a4e25121c79f75c51627a1c8754f21d
```

Package inspection passed for the runtime allowlist, icon, arm64 executable, app/helper minimum OS 15.0, frozen origin, bundle identity and archive checksum. The review app uses `https://release-review.invalid` and cannot connect to a real account. It has no Developer ID distribution signature and is not notarized. Electron tooling's ad-hoc native signatures do not make it a signed distribution release.

## Exact remaining external dependencies

1. A Developer ID Application signing identity and notarization Keychain profile. The signing/notarization path is configured but has not been exercised with release credentials.
2. A download destination and access to publish the signed archive and checksum.
3. A paired test account for Google Classroom, Drive, and Calendar consent/callback checks, and disposable workspace data for authenticated create, edit, upload, export, and dynamic-page checks.
4. A full Gemini and Codex turn through the packaged Mac interface with configured connections. Synthetic provider connectivity checks passed separately.
5. Downloaded-installation, Gatekeeper, manual update and rollback checks on M1/macOS 15 and a newer supported macOS environment.

The hosted service, desktop routes, timezone migration, and current database connectivity are deployed. The packaged app is paired to an account and rendered live Overview, Settings, and Today data. This does not prove all signed-in mutations or Mac interface inference flows. The build Mac currently has zero valid code-signing identities, so a Developer ID certificate must be installed before signing can begin.

The normal student database and real `.env` files were not changed. Existing unrelated uncommitted work remains. Native UI checks use a copied temporary service, its own database and app data, and port 3148; localhost:3000 is not stopped or repurposed.

## Verification limits and repeatability

The repository's integration script creates and removes its own database. The Electron smoke must use a disposable service and app-data directory. See `docs/desktop.md`; never aim it at a student's normal workspace.

The temporary service used webpack development mode because Turbopack rejected its external `node_modules` symlink. The initial dependency symlink also encountered transient development-manifest JSON errors. Native checks were moved to an isolated copy of the dependencies, with sequential route compilation. BullMQ emitted its existing optional `@valkey/valkey-glide` warning. These service-development observations do not establish deployed-service readiness. Vitest also warns about the future native config loader. No unrelated dependency upgrade or job-system rewrite was applied.

Packaging was run from this preserved working tree with pinned installed dependencies and a minimal staging directory. A clean-room `npm ci` build, production deployment, signed distribution and additional-device tests are not claimed.

## Hosted login follow-up

The real origin was supplied after the initial review delivery. See [the prepared login deployment](desktop-login-deployment.md) for the confirmed hosted endpoint failure, corrected app artifact, production build checks and the subsequently approved and completed production migration/deployment. The corrected hosted-login app artifact is available for personal login and pairing testing. The earlier review ZIP above remains a disconnected inspection artifact.
