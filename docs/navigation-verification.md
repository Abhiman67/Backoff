# Workspace navigation verification — 28 November 2026

The sidebar uses client navigation. Previously, mounting a list page always fetched its lists again, and Topbar restarted its approval query on every route change. Tasks, Projects and Career also treated some failed reads as empty lists or unhandled promise rejections.

## Changes

- The signed-in layout owns a memory-only read cache. Tasks, Projects, Learning, Knowledge, Career and Routines share recent list responses for at most 30 seconds. Identical requests share one network operation; callers receive independently readable responses.
- Hovering or keyboard-focusing those destinations prefetches their client route and list data. Server-rendered Overview, Today and Settings retain normal Next.js navigation, so prefetched task snapshots are not retained by this change.
- Client workspace page and component fetch callers use an explicit request wrapper. Writes expire retained reads before starting and after settling, including uncertain network outcomes. Returning focus to the app and desktop AI progress updates also expire retained reads. Live conversation polling, file bodies, provider credentials and AI execution are not cached.
- Cache instances belong to an account-keyed layout and are discarded on unmount. Errors are not retained; authorization failures clear retained reads. Aborting one caller does not cancel another caller's shared request.
- Topbar continues polling every 30 seconds and refreshing when notifications open, without restarting on each route change.
- Failed initial list reads on Tasks, Projects and Career show a retry action.

This is a bounded navigation cache, not offline support. External changes may be up to 30 seconds old on a quick revisit. Existing page drafts still follow their existing save behavior; this change does not retain unsaved editor state between routes.

## Evidence

- `npm test`: 112 passed in 22 files, including eight cache behavior tests.
- `npm run typecheck` and `npm run lint`: passed.
- Production-mode Next.js build: passed in a disposable source copy.
- `desktop/navigation-smoke.cjs`: passed against that production-mode loopback service using disposable accounts, database, storage and Electron user data. It visited all ten requested sidebar destinations, checked populated task/project/subject/note content, proved a Projects revisit did not issue another project-list request, created a project through the UI, and checked fresh data after switching tabs. No failed API responses were recorded.

The local service used migrated SQLite with a copy-only environment-validation seam to permit production-mode fixtures. The real production PostgreSQL requirement was unchanged. This verifies routing and cache behavior, not hosted database latency or a measured production speedup. No latency percentage is claimed.

## Rerun

Start an isolated loopback service with credentials auth, a disposable migrated database and temporary storage. For production-mode SQLite fixtures, use a disposable source/dependency copy; do not weaken the real production environment validator. Then run from the repository:

```sh
VIDYASARTHI_SERVICE_URL=http://127.0.0.1:3148 \
VIDYASARTHI_USER_DATA=/tmp/vidyasarthi-navigation-proof-new \
./node_modules/.bin/electron desktop/navigation-smoke.cjs
```

The script refuses a remote service or user-data directory outside `/tmp`. It creates fixture accounts and records under that service. Never point it at the normal student service/database.

## Hosted release

The navigation update was built and promoted to `https://vidyasaarthin.vercel.app` as deployment `dpl_4epwrFj7LQ4ZXAqtTR6nR6y633c3` on 28 November 2026. The prior live deployment is `dpl_AtZJ8sNHfGLJVDdSty4R99xaeYHJ` for rollback. No database migration was run for this update.

Staged checks returned login 200, auth providers 200 with desktop and Google present, and unauthenticated desktop session 401 JSON. The public login returned 200 after promotion. The existing native signed-in app opened Tasks, Projects and Learning after promotion, and reopened to Overview after restart. No live account records were created or edited by those native checks. This is functional evidence, not a production latency benchmark.

A separate native lifecycle issue was observed during the restart: Quit closed the windows but left the old main process running and holding its lock. That exact process was terminated with SIGTERM, after which the app reopened with its saved login. The packaged main source matched the repository source. The earlier disposable quit smoke had passed, so it did not establish reliable quitting for an already-running hosted session. The follow-up below records the additional race reproduction and fix.


## Shutdown follow-up

A delayed account read started by Dock activation could finish after shutdown closed the windows, then recreate a workspace window. The existing guard ran only before the account request. `showPrimaryWindow` now rechecks shutdown after that request; `openWorkspace` checks before creation and after loading; settings cannot reopen during shutdown.

The regression mode in `desktop/quit-smoke.cjs` holds termination briefly after windows close and lets a delayed activation settle. It failed on the prior source with “a delayed activation created a window during shutdown” and exit 1. It passes on the corrected source with natural exit 0. Direct Quit and native macOS Quit also passed in disposable signed-in sessions. `desktop/packaged-quit-smoke.cjs` passed the race in a disposable copy of the final package. That copy uses a temporary profile, distinct bundle identity and explicit copy-only loopback seams; the shipping bundle keeps HTTPS and its normal profile configuration.

The full Electron smoke passed again after the fix, including browser pairing, protected settings, streaming, recovery, project approvals, file study/practice/planning and Today. Provider responses in that smoke are fixtures. All 17 desktop checks and lint passed again. No new live inference was requested.

Latest local build:

- App: `release/navigation-ready/VidyaSarthi-darwin-arm64/VidyaSarthi.app`
- ZIP: `release/navigation-ready/VidyaSarthi-1.0.0-arm64-unsigned.zip`
- SHA-256: `4292d36c5cfda73fec65085be360921aebe62985ade571e029897a5478ce3a7d`
- Inspector: arm64, minimum macOS 15, runtime allowlist and icon passed. Unsigned; not notarized.

Rerun the shutdown regression against a disposable loopback service:

```sh
VIDYASARTHI_SERVICE_URL=http://127.0.0.1:3148 \
VIDYASARTHI_USER_DATA=/tmp/vidyasarthi-quit-proof-new \
VIDYASARTHI_QUIT_RACE=true \
./node_modules/.bin/electron desktop/quit-smoke.cjs

VIDYASARTHI_SERVICE_URL=http://127.0.0.1:3148 \
VIDYASARTHI_QUIT_RACE=true \
node desktop/packaged-quit-smoke.cjs \
  release/navigation-ready/VidyaSarthi-darwin-arm64/VidyaSarthi.app
```

The final `navigation-ready` executable was opened with the existing saved account and observed at Overview. Native clicks then opened Projects, Tasks and Projects again without a visible error. The older copy had to be force-stopped after it ignored graceful termination; the final app was confirmed running from the new artifact path. These native observations do not measure latency or establish that every possible shutdown failure is eliminated.
