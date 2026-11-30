# Mac desktop app

VidyaSarthi provides a full workspace window and a menu bar Today panel on Apple silicon with macOS 15 or later. Interactive chat, file study actions, assignment practice and workspace planning use the saved Mac AI connection. Selected-folder project work uses Codex with isolated proposals and native apply approval.

See the [capability and data map](desktop-capabilities.md), [packaging and installation guide](desktop-release.md), and [current verification record](mac-app-verification.md). Historical checkpoints below record earlier implementation slices; they do not imply signed distribution.

## Run locally

Use macOS Sequoia (15) or later on Apple silicon. Install the project dependencies with npm or Bun. Electron downloads its native binary on first launch if it is not already installed.

Enable the proof endpoints in the Next.js service environment:

```dotenv
DESKTOP_APP_ENABLED="true"
```

Restart the Next.js development server after changing its environment. Run it normally in one terminal:

```sh
npm run dev
```

Launch Electron in another terminal:

```sh
npm run desktop:dev
```

It defaults to `http://localhost:3000`. To target another service:

```sh
VIDYASARTHI_SERVICE_URL=https://your-service.example npm run desktop:dev
```

Use the actual trusted service origin. HTTP is accepted only for loopback development. Its `NEXTAUTH_URL` (or `AUTH_URL`) must match the origin Electron connects to. The target service must include the desktop routes and enable `DESKTOP_APP_ENABLED`. Existing deployments need these changes deployed before they can pair.

## Connect and run

Successful browser pairing automatically opens the full workspace and hides the setup window. Later launches, Dock activation and second launches return to the workspace using the saved session. Open **VidyaSarthi → AI Connections** when you need provider settings or local project controls. Native sign-out returns to account setup. If workspace loading fails, settings remain visible with a retry message.

1. Click **Connect in browser**. Sign in using the existing account flow, and approve the connection only if you initiated it.
2. Return to Electron. The account identity should appear in its connection view.
3. For Gemini, enter and save your key, then click **Check key & load models**. The app asks Google for models supporting text generation. Select a returned model; the check does not generate content or confirm remaining quota.
4. For Codex, install the CLI and run `codex login` in Terminal, then click **Check Codex connection**. The app checks its version, execution options, and login status without starting inference. Use **Choose executable…** for an installation outside the usual locations. This flow was verified with CLI 0.172.0.
5. Click **Use this connection by default** to persist your selected provider for this account and service. The main process uses that saved default; the renderer cannot choose an arbitrary provider or model for an individual run.
6. Submit a study prompt. Electron obtains an authorized snapshot of up to five open task titles, executes AI, and saves the response. Open the workspace to find the new Study Coach conversation.

The saved provider is used by both existing workspace chat screens when opened in Electron, including questions sent from Classroom and Files and study-plan drafts within chat. Ordinary browser sessions keep their hosted provider behavior. File study, assignment practice and workspace planning also use that saved desktop provider. Routines remain explicitly hosted; ingestion uses the separate service capabilities documented in the capability map. Desktop chat never silently falls back to a hosted provider.

## Boundaries

- Electron's packaged local view owns credential entry. The trusted workspace main frame has a separate, restricted interactive AI bridge: submit, snapshot, recover, cancel, and response updates. It has no credential, shell, arbitrary filesystem, or Node API. Other frames and origins cannot invoke privileged operations.
- Provider defaults, selected Gemini model, returned model metadata, and an optional Codex executable location are stored atomically in the main process, scoped to the service origin and account. No key is stored in renderer localStorage. Existing first-phase encrypted key files are migrated when connection settings are next written.
- Gemini keys are encrypted using Electron's asynchronous OS-protected storage and written with restrictive filesystem permissions. They are scoped to service origin and account ID, and never sent to the workspace service. Remove the key to delete its encrypted file.
- Development data lives under `~/Library/Application Support/VidyaSarthi Development`. `VIDYASARTHI_USER_DATA` can redirect development data to an absolute temporary directory for checks. A stable signed app identity is needed for consistent Keychain behavior across release builds.
- Signing out removes the Electron service session and stops active work. Saved encrypted keys remain associated with the same account unless removed. Browser sign-in is a separate session.
- Browser pairing expires after five minutes. Only a client holding the original random verifier can redeem the approval, and redemption is atomic and single-use through the existing Auth.js credentials flow. No browser session cookie is copied by the app.
- Desktop proof turns use the `desktop.chat` job type and a five-minute expiry. Existing workers do not execute them. Finalization uses the authenticated account and a random turn token, and saves one assistant message at most.
- Codex chat runs in an empty temporary directory with user configuration/rules disabled and a named filesystem profile. Commands have minimal runtime reads and read access to that temporary directory, with network disabled and approvals set to never. The profile is not a project-folder grant. A native test verified a supplied read, an outside-file denial, and a write denial on this Mac; it is not a proof for every possible filesystem path. Codex itself may still contact its cloud model service.
- Closing a workspace or settings window hides it and leaves the app running in the menu bar. Reopen **AI Connections** or the workspace from that menu, or click the Dock icon to return to the workspace when signed in. Signed-out launches show account setup. Click the menu bar icon for Today, or right-click it for the native launcher menu. A second launch focuses the existing app. **Quit** cancels local processes and gives cleanup up to five seconds. Sleep cancels active inference and connection probes; resume refreshes account state.

## Verification

```sh
npm run typecheck
npm run test:desktop
```

`src/lib/desktop/connections.integration.test.ts` checks pairing proofs, ownership, expiry, replay rejection, desktop turn context, cancellation, and duplicate finalization against an isolated SQLite database through the integration configuration. Never point integration tests at a student database.

`desktop/smoke.cjs` is an opt-in real Electron check. Run it only against a disposable Next.js service with a migrated empty SQLite database, credentials signup enabled, and desktop endpoints enabled. Set `VIDYASARTHI_SERVICE_URL` to an HTTP `127.0.0.1` origin and `VIDYASARTHI_USER_DATA` to an absolute temporary directory, then run:

```sh
npx electron desktop/smoke.cjs
```

It creates a disposable student account and task, performs browser approval and Auth.js sign-in, saves/removes a test key using protected storage, checks model discovery and saved defaults, checks installed Codex status, verifies window hiding/reopening and single-instance behavior, confirms that the workspace has only the restricted chat bridge, submits through the actual composer, verifies streamed replies and dropped-save recovery, completes a desktop turn, and signs out. Gemini's model response is a deterministic fixture; this check does not call a live model or spend provider credits. `VIDYASARTHI_SCREENSHOT` optionally saves a screenshot to an absolute path. It does not verify live Google OAuth or live Gemini/Codex inference. The optional browser SSE check runs only with `VIDYASARTHI_SMOKE_HOSTED_MOCK=true`; enable that flag only when the disposable service is explicitly configured to use a mock hosted provider.

## Historical first-phase release gaps

At the first-phase checkpoint, Google OAuth in a configured deployment, a real Gemini request, and a real read-only Codex run remained unverified. The current verification record supersedes that checkpoint for Codex inference. Completed workspace chat responses are now saved in an encrypted local journal before finalization. The separate first-phase study-prompt proof remains a diagnostic flow without that journal.

## Recorded verification

On 27 November 2026, the prototype passed on macOS 15.7.1 / arm64 with Electron 45.5.0:

- TypeScript, targeted ESLint, and diff whitespace checks.
- Three desktop boundary/process tests, including real child-process cancellation.
- Five database integration tests using a disposable SQLite database.
- Real Electron smoke flow: browser consent page, single-use account handoff, protected key save/decrypt/remove, one desktop-owned saved conversation, and sign-out. Gemini inference used a fixture; no live provider request was made.

At the first-phase checkpoint, live Google OAuth, live inference, Codex sandbox enforcement, and signing were unverified. The later workspace-chat check below supersedes that checkpoint for the tested native sandbox operations.

## Foundation and connection settings verification

The foundation and connections slice adds the menu bar launcher and provider setup. Six desktop tests cover isolation, process cancellation/timeouts, atomic settings persistence, and supported model discovery. The Electron smoke check exercises the actual installed Codex version/sign-in check, account handoff, protected key storage, saved defaults, isolated workspace, and window lifecycle. Model discovery and Gemini inference use fixtures in that smoke check. No live AI inference is claimed.

The real Electron check reported Codex CLI as ready on this Mac and passed the second-instance, hide/reopen, default-selection, and remote-window isolation checks. It used temporary data and left the normal development database untouched.

## Workspace chat and recovery

In Electron, open either workspace chat screen and send normally. The server authorizes the conversation, selected files, assignment, and history. The Mac freezes the saved provider/model for that turn and performs inference. Source retrieval uses lexical matching for desktop requests, avoiding the server embedding provider. Citations are saved from authorized source metadata.

Gemini streams text through its SSE API. Codex emits progress and assistant text as its JSONL events make them available; the app does not simulate tokens. Partial streams without a completion event are interrupted rather than saved as completed answers. Structured study plans are validated by the server and produce approval proposals; chat cannot directly create study tasks.

Desktop workspace turns use `desktop.workspace-chat` records, a 90-second lease renewed every 20 seconds, and the same per-conversation lock as hosted turns. Hosted workers reject desktop records. Lease expiry exposes an interrupted state and does not trigger cloud fallback.

If generation finishes while saving is interrupted, the encrypted journal keeps the reply and claim proof on this Mac. Choose **Recover saved state** in the chat or AI Connections. Recovery resends the saved result with the original turn ID and does not rerun inference. This also works after restarting and reconnecting the same account. If generation itself was interrupted, recover its state and choose **Retry generation** explicitly. A new attempt rotates the claim proof and reuses the original user message.

A result can be finalized for up to 24 hours if no newer request exists. Expired, superseded, or invalid results can be discarded from AI Connections after confirmation. The server rejects stale tokens and duplicate results with different text, and saves each accepted answer at most once. The journal is isolated by service origin and account; credentials are never returned to the workspace renderer.

For a native Codex permission probe without inference:

```sh
node desktop/sandbox-smoke.cjs
```

Run it on a normal macOS development session; nested operating-system sandboxes can prevent the probe from starting. It uses only disposable test files. The named profile format follows the [Codex filesystem profile tests](https://github.com/openai/codex/blob/main/codex-rs/cli/src/debug_sandbox.rs).

## Workspace integration verification

On macOS 15.7.1 / arm64, the workspace integration passed 15 database integration tests, 3 client-routing tests, and 9 desktop tests, plus type and targeted lint checks. The Electron smoke flow verified the real workspace composer, Gemini fixture streaming, a blocked finalization request followed by recovery with no additional inference, and preserved browser SSE using an isolated mock provider. A native Codex permission probe verified the named profile's tested read/write boundaries without running a model.

The tests also cover source ownership, citation persistence, lease renewal/expiry, stale-token rejection, shared conversation locking, late-result rejection, account-isolated snapshots, and failure without hosted fallback when the desktop bridge is missing. Live Google OAuth and live model inference remain separate deployment checks.

## Review and change a local project

1. Open **AI Connections** and check the Codex connection.
2. In **Local projects**, choose a source folder with the native folder picker.
3. Enter a review question or a requested change. Enable the command consent checkbox for this run.
4. Choose **Review folder** for an explanation, or **Propose text changes** for a diff. Change proposals require the Git repository root. Non-Git folders support review only.
5. Read the result and every file change. Choose **Apply reviewed changes** and confirm the native dialog to write the proposal. Discard deletes its private copies without changing the selected folder.

Project runs always use Codex CLI, even when Gemini is the chat default. Codex executes commands against a separate source snapshot. Its configured model can receive copied source text. Command network access is disabled, and the app never requests broader command permissions.

The snapshot includes permitted staged, unstaged, and untracked text files. Git ignore rules apply to untracked files. The app excludes common secret paths, Git metadata, dependency and build folders, symlinks, and binary files. These filename exclusions are not a secret scanner: credentials embedded in ordinary source text can still reach Codex. Limits are 2,000 text files, 20 MiB total, 1 MiB per file, 200 changed paths, and a 1 MiB diff. New binary outputs are omitted; changing existing text into binary or changing its permissions rejects the proposal.

The app freezes proposed bytes before displaying the diff. Apply checks repository HEAD, index, affected file content, permissions, and paths. It preserves the Git index and rejects detected conflicts. Writes replace individual files atomically; the whole proposal is not an atomic transaction. External editors are not locked, so avoid editing affected files during apply.

If apply stops between files, recovery state persists across app restarts. Select the same folder again, then choose **Restore interrupted apply** and confirm **Restore snapshot** to restore affected files to their pre-apply contents. Restore refuses newer edits. Alternatively, review the files yourself and choose **Keep current files** to delete recovery copies without changing the source. Restoring new files can leave empty directories behind.

Folder access lasts only for the current account session. Signing out revokes access and stops active work. After restarting, choose the folder again before applying or restoring. The remote workspace chat bridge has no folder selection or project mutation methods.

Project metadata, results, diffs, and recovery records use OS-protected encryption. Source snapshots and frozen proposal files are plaintext inside private app-data directories with restrictive permissions. They remain while a proposal or interrupted run needs recovery. Review completion, successful apply or restore, and explicit discard remove those copies. Project source is not uploaded to the hosted workspace by this workflow.

## Project workflow verification

The project checks use disposable Git repositories with staged, unstaged, and untracked files. They cover conflict rejection, unchanged index, account grants, non-Git review, path traversal, symlinks, and an interrupted multi-file apply followed by restart and restoration. Run `npm run test:desktop` to repeat all 15 desktop checks.

The real Electron smoke also verifies folder IPC, rejected missing consent, isolated Codex proposal execution, rendered diff, native approval cancellation, approved apply, and unchanged Git index. Both provider responses in this smoke use fixtures; no live inference is requested. The native permission probe separately verified an allowed write in the isolated copy, denied Git metadata creation, and denied reads outside the granted runtime and copy paths.

## Today panel and timezone

Choose an IANA timezone in **Settings → Profile**, or use the device timezone button. Existing accounts use UTC until configured. The full Today page and menu bar panel share the same server query and timezone. Days begin at local midnight and end at the next local midnight, including 23-hour and 25-hour daylight-saving days.

Progress counts all non-cancelled tasks due that local day, including completed tasks in the denominator. Overdue open tasks appear separately. Planned revision sessions due before the day ends include older unfinished sessions. The panel shows up to 20 entries in each group and full group counts. The full page starts at 50 per group and can show more. Neither view computes progress from its visible list.

Today refreshes when opened, every minute, at the next local midnight, after relevant successful task/session/profile changes in the workspace, on reconnect and on Mac resume. It shows service and saved-provider connection state, last refresh, and shortcuts to the workspace and AI Connections. It hides prior items when signing out, sleeping, or unable to verify the account; connection failures are labeled stale or unavailable. The panel has only refresh and navigation IPC. It cannot read keys, run models or select project folders.

## Database update

The service needs the additive Profile timezone migration before running this version. Deploy through the service's normal migration workflow. Tests use newly migrated disposable databases. Packaging does not migrate the student's normal database.

## Final continuation verification

The current continuation passed the full Electron UI smoke, including file summary/cards/quiz, assignment practice, server-approved workspace planning, tray opening and Today/full-page timezone and progress agreement. Its model responses and native approval dialogs are fixtures. A separate bounded Codex CLI 0.172.0 request completed live using public synthetic input. The final review executable also launched from its packaged ASAR with separate sandboxed windows. See [the verification record](mac-app-verification.md) for exact counts, checksum, limits and external release dependencies.

For a disposable native smoke service, copy source/config files without any `.env` or normal database, apply migrations to a new SQLite file, and use a temporary `LOCAL_STORAGE_DIR`. Give the copied service its own dependencies rather than a symlink to the active development service. Set its own `AUTH_SECRET`, `AUTH_URL` and `NEXTAUTH_URL`, enable desktop endpoints, and use a separate loopback port. Leave optional `CHAT_AI_PROVIDER` unset rather than the invalid empty-string enum value. For the optional browser SSE fixture, force mock selection only in the copied `src/lib/ai.ts`, set both provider keys empty, and enable `ALLOW_MOCK_AI`. Compile its routes before running the native smoke to avoid concurrent development-manifest writes. Never apply that fixture override to the real source.
