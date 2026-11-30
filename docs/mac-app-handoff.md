# Mac app continuation prompt

This is the historical input handoff. The continuation has since implemented phases 6–9. Read [the current verification record](mac-app-verification.md), [desktop setup](desktop.md), and the live code before using the remaining-work list below. Signed distribution and deployed-service checks remain external dependencies.

Prepared on 27 November 2026 from the current working tree and this implementation chat. Verification below records previous runs; it was not rerun while preparing this handoff.

Copy the following prompt into a new Codex chat opened on this repository.

```text
Continue implementing VidyaSarthi's Electron Mac app in:
/Users/abhishek/Downloads/AgentHub

This is a continuation of authorized implementation. Complete the remaining work, verify it, and update documentation. Start with inspection and implementation, not another requirements interview. Make reasonable reversible decisions independently. Do not stop at a plan or ask whether to proceed after each phase. If an external release input is missing, finish independent implementation and report precisely what still requires that input. Do not claim a signed release or live provider verification without evidence.

READ FIRST
1. AGENTS.md and git status --short.
2. electron-mac-app-plan.md, especially Implementation progress and accepted decisions.
3. docs/desktop.md and docs/privacy.md.
4. desktop/ and src/lib/desktop/ before extending their contracts.
5. Relevant installed Next.js guides in node_modules/next/dist/docs/ BEFORE writing Next.js code. This is Next 16.3.4 with repository-specific rules, not assumed older Next behavior.
6. Applicable installed skills. Use the TypeScript skill when reading/editing TypeScript. Follow current session rules on agent delegation.

The plan's introductory paragraph has stale wording saying project work remains planned. Its phase 5 progress entry and docs/desktop.md correctly record the implemented folder workflow. Reconcile that wording during documentation updates.

ACCEPTED PRODUCT
- Electron app for Apple silicon M1 and later, minimum macOS Sequoia 15.
- Both a normal full-workspace window and a menu bar Today panel.
- Hosted workspace by default; local development connects to an already-running local service. Do not assume the app bundles an offline Next server/database.
- User-provided Gemini API key stored on the Mac using OS-protected encryption.
- Direct installed Codex CLI subprocess, using its existing login. This is not a promise of offline/local-model inference: Codex may contact its configured cloud model provider.
- One account-scoped default between Gemini and Codex for supported AI features.
- Local project review/proposals always explicitly use Codex, even when Gemini is the chat default.
- Folder selection, command opt-in, reviewable isolated changes, native approval before applying.
- Direct Mac download; no Intel or older macOS requirement for the first version.
- Preserve hosted accounts, workspace data, approval ownership, and durable results.

WORKING TREE CAUTION
There are substantial UNCOMMITTED changes and untracked files from previous work. Do not reset, clean, overwrite, or indiscriminately commit them. Inspect the current diff and preserve unrelated user work. In particular, earlier AI/tools/files/workspace-plan edits are not automatically disposable desktop changes.

At handoff, modified tracked paths include .DS_Store, .env.example, README.md, bun.lock, docs/README.md, docs/privacy.md, package-lock.json, package.json, src/app/api/conversations/[id]/route.ts, both agents pages, src/app/app/files/page.tsx, src/auth.ts, ClassroomDashboard.tsx, RunPanel.tsx, LoginForm.tsx, chat-context.ts, chat-turn.ts, orchestrator.ts, workflow.integration.test.ts, workspace-plan.ts, ai.ts, jobs/queue.ts, retrieval.ts, tools/internal.ts, and tsconfig.tsbuildinfo.

Untracked paths include design.md, desktop/, docs/desktop.md, electron-mac-app-plan.md, src/app/api/desktop/, src/app/desktop/, src/components/DesktopChatProgress.tsx, src/lib/agents/turn-records.ts, and src/lib/desktop/. This handoff document is also new. Recheck status instead of treating this list as permanent.

Do not read/display actual .env secrets, modify the student's normal database, or stop the user's normal localhost:3000 service for tests. Use disposable service data and SQLite databases. No new implementation was completed after the user asked to finish all remaining areas: that turn was interrupted after inspection.

ALREADY IMPLEMENTED
1. Electron foundation:
   - desktop/main.cjs, config.cjs, preload.cjs, workspace-preload.cjs.
   - Native menus, tray launcher, single-instance lock, hide on close, reopen, explicit quit, sleep cancellation and resume refresh.
   - Separate development/release sessions and account/service-scoped settings.
   - Trusted origin/main-frame validation, sandboxed renderers, context isolation, no Node integration.
   - Tray is currently a launcher menu. The actual Today panel remains to build.

2. Account connection:
   - System-browser pairing with random verifier/challenge, short expiry, atomic single-use redemption through Auth.js desktop Credentials provider.
   - src/app/api/desktop/{session,pairings,turns,workspace-turns}/route.ts.
   - src/app/desktop/connect/ and src/lib/desktop/pairing.ts.
   - No copying the normal browser's auth cookies.

3. AI Connections:
   - desktop/connections.cjs, providers.cjs, process.cjs, ui/.
   - Gemini key encryption through Electron async safeStorage; returned model discovery and selected model validation.
   - Account/service-scoped saved provider default and optional explicit Codex executable path.
   - Installed Codex version/auth checks, direct exec without shell interpolation, prompts over stdin, cancellation and timeouts.
   - Tested host versions were Electron 45.5.0 and Codex CLI 0.172.0 on macOS 15.7.1 arm64. Recheck installed versions; do not assume future CLI compatibility.

4. Workspace chat:
   - Both agent chat screens, Classroom questions, Files questions, and chat study-plan requests route through the saved desktop provider when inside Electron.
   - Client routing: src/lib/desktop/submit-turn.ts, chat-contract.ts, DesktopChatProgress.tsx.
   - Server context/turns: workspace-turns.ts, agents/chat-context.ts, agents/turn-records.ts, chat-turn.ts.
   - Main runner: desktop/workspace-chat.cjs, streaming.cjs, turn-journal.cjs.
   - Gemini SSE, Codex JSONL assistant progress, explicit completion detection, server-authorized context and citations.
   - Desktop retrieval uses lexical matching to avoid calling hosted embedding services for chat context.
   - Server validates structured study plans and retains proposal/approval authority.
   - Shared per-conversation lock with hosted turns; desktop jobs excluded from hosted workers.
   - 90-second desktop lease renewed every 20 seconds, interrupted state on expiry, no silent hosted fallback.
   - Completed replies saved in encrypted local journal before finalization. Same-account restart/reconnect can resend the saved reply without inference. Finalization supports at most 24 hours and rejects superseded/stale claims.
   - Remote bridge currently exposes ONLY submit, snapshot, recover, cancel, and update subscription. It has no keys, arbitrary shell/filesystem access, or project picker.
   - Separate initial study-prompt diagnostic exists but does not have the workspace journal's recovery guarantees.

5. Local project workflow:
   - desktop/projects.cjs, project-files.cjs, projects.check.cjs, codex-permissions.cjs and local settings UI.
   - Native folder picker only in packaged local UI. Folder grant is account-bound, in memory, revoked at sign-out; reselect after restart.
   - Non-Git folders support read-only review. Proposals require the exact Git repository root.
   - Separate snapshots rather than linked Git worktrees. Copies permitted staged/unstaged/untracked text without changing the original Git index.
   - Explicit per-run consent for commands and copied context reaching Codex's model.
   - Commands get a narrow named filesystem profile, network disabled, approval_policy never, user config/rules disabled, no bypass flags. Chat is read-only in an empty temp folder; project proposals can write their isolated copy. Git/Codex metadata paths in the copy are denied.
   - Common secret filenames, ignored untracked files, dependency/build directories, symlinks and binary files excluded. Filename filters do not detect secrets embedded in ordinary source.
   - Snapshot limits: 2,000 text files, 20 MiB total, 1 MiB per file; proposal limits: 200 changed paths and 1 MiB diff.
   - Frozen proposal bytes and rendered diff before native apply approval. SHA/mode, HEAD/index, canonical path, symlink and case/Unicode conflict checks.
   - Atomic replacement per file, NOT atomic across all files. External editors are not locked; do not overclaim race immunity.
   - Encrypted pre-mutation recovery state. After interrupted multi-file apply, restoration checks all affected files and refuses unknown newer edits. Explicit keep-current-files path deletes recovery copies without rewriting source.
   - Source snapshots are PLAINTEXT in private restrictive app-data directories. Metadata/results/diffs are encrypted. Copies removed on review completion, successful apply/restore, or explicit discard. Sign-out retains proposal data but revokes access. Empty newly created directories can remain after restoration.

REMAINING WORK, IN ORDER

A. Finish remaining AI feature coverage.
- Inventory ALL real AI entry points and document an explicit capability/provider map. Do not assume chat migration covered everything.
- Known paths to inspect:
  src/lib/ai-study.ts
  src/app/api/files/[id]/study/route.ts
  src/app/api/assignments/[id]/practice/route.ts
  src/lib/agents/workspace-plan.ts
  src/lib/agents/orchestrator.ts
  src/lib/responsibilities.ts
  src/app/api/responsibilities/[id]/trigger/route.ts
  src/lib/jobs/processors.ts
  src/lib/jobs/queue.ts
  src/lib/ai.ts
  src/lib/embeddings.ts
  src/lib/pdf-ai-transcription.ts
  src/app/api/files/route.ts
- File study/practice currently call generateStudyMaterial with server env credentials. Workspace planning currently calls streamAi on the server. Migrate supported interactive desktop actions to the saved Mac provider.
- Extend existing claim/lease/finalize/recovery patterns where appropriate. Server owns context authorization, structured-output validation, persistence and execution of approved workspace mutations. Renderer output cannot confer authority.
- Preserve browser hosted behavior. Desktop failures or missing bridge must fail visibly instead of silently using server keys.
- Decide and implement explicit behavior for scheduled routines when desktop execution is selected: app availability, offline/missed/expired state, no hidden cloud fallback. Avoid pretending the hosted worker can spawn a student's CLI.
- Inventory embeddings and AI PDF transcription as separate ingestion capabilities. Label their actual service/provider path and limits; do not imply the chat default reroutes all ingestion. Inspect actual current code before changing policy.
- Preserve existing personalized resume/planning behavior and approval enforcement in the dirty workspace-plan and orchestrator files.
- Validate cross-account isolation, malformed structured output, cancellation, duplicate/late finalization, missing bridge/provider, and no hidden fallback. Exercise UI entry points, not just adapters.

B. Build the menu bar Today panel.
- Inspect src/app/app/today/page.tsx and src/components/TodayPlan.tsx.
- Existing full Today page uses server-local start/end dates and open-only task queries. Do not blindly reuse those as the accepted timezone-aware progress definition.
- Share correct server query semantics between full Today and bounded desktop summary. Use the student's timezone, correct local-day boundaries and DST where applicable.
- Show overdue tasks separately, due-today tasks, revision sessions, completed/total progress for today's non-cancelled due tasks INCLUDING completed tasks in the denominator, last refresh, workspace shortcut.
- Bound list payloads, but compute progress from full eligible counts. Do not summarize the first page of /api/tasks.
- Native tray opens a secure packaged panel. Maintain narrowly validated IPC and avoid credential exposure. Show signed-out, unavailable, empty and stale states clearly.
- Refresh on opening, relevant task changes, reconnect and resume; avoid leaking prior account data.
- Verify midnight/day boundaries, timezone/DST, completed/cancelled tasks, long lists, sign-out/account change, sleep/reconnect and agreement with full Today.

C. Package a reviewable Mac build.
- package.json currently has desktop:dev and test:desktop only. No release packaging configuration is implemented.
- Add reproducible macOS arm64 build scripts/config, app icon, stable app identity, minimum OS 15, appropriate hardened runtime and signing/notarization configuration, and direct-download installation documentation.
- Current serviceConfig intentionally requires a service URL for packaged apps. Supply an explicit trusted build-time hosted origin rather than shipping a blank URL or developer localhost default. The real hosted origin has not been supplied in this handoff.
- Do not bundle test harnesses, test keys, .env, source snapshots, normal database, or unnecessary server dependencies into the app. Keep development and release data separated.
- CLI remains separately installed; check executable discovery with GUI PATH and signed app constraints.
- Build and inspect an unsigned local artifact if signing inputs are unavailable. Clearly label its status; no bypassing Gatekeeper or claiming notarization.
- Apple Developer signing identity, notarization credentials, actual hosted service URL, download destination and distribution access are external release inputs, not known facts. Prepare everything possible before requesting only missing inputs.
- Updates were mentioned in the previous release checklist but a specific auto-update product requirement was not selected. Define/document a sensible first-download manual update path without silently adding a new distribution service.

D. Obtain honest live/release evidence.
- Prior AI inference/model-discovery smoke responses were fixtures. Do not describe them as live Gemini/Codex verification.
- Verify a bounded real Gemini request if a suitable user-configured key is available, and a bounded read-only Codex inference. Never print credentials or use private student project files as test input.
- Verify Google OAuth/account handoff against the configured deployed service where feasible. Do not request or enter account passwords on behalf of the user; use supported manual login handoff if needed.
- Verify downloaded artifact installation on M1/Sequoia and another supported newer OS when those environments exist. Record unavailable environments honestly.
- Installed Codex auth readiness and native sandbox operations HAVE been checked, but these do not prove model inference, universal filesystem isolation, or all OS versions.
- Separate implementation completion, automated fixture evidence, native checks, live provider evidence and signed distribution status in your final report.

E. Finish documentation and delivery.
- Reconcile electron-mac-app-plan.md, docs/desktop.md, docs/privacy.md, README and docs index with actual final behavior.
- Include setup, provider capability map/data flow, CLI compatibility, local storage, recovery, packaging, signing, installation/update and rollback guidance.
- Update progress as each verified unit completes. Preserve evidence and known limits instead of replacing them with optimistic claims.
- End with concrete artifact paths, checks actually run, remaining external inputs and unverified release steps.

VERIFICATION BASELINE
Previous completed phase recorded:
- npm run test:desktop: 15 passing checks, including six project checks.
- npm run typecheck: passed.
- npx eslint desktop: passed.
- git diff --check: passed.
- Earlier workspace integration phase: 15 database integration tests and 3 client-routing tests passed, before the later project additions. Do not add historical counts together as if a new full suite was just run.
- Real Electron smoke passed browser consent/account handoff, protected storage, provider settings, installed Codex ready status, single-instance and hide/reopen behavior, restricted remote bridge, actual workspace composer, fixture streaming, dropped-save recovery without inference, and sign-out.
- Extended Electron smoke also passed native folder IPC, rejected absent command consent, isolated fixture proposal, rendered diff, approval cancellation preserving originals, approved application preserving dirty content and Git index, and no remote projectChoose exposure. Native dialogs/provider responses are mocked in this smoke; Electron windows, IPC, storage, Git/filesystem and service routes run for real.
- Native Codex permission probe separately passed tested read-only boundaries plus isolated write permission, Git-metadata creation denial, and outside-file read denial without inference.

RUN CHECKS SAFELY
- npm run test:desktop
- npm run typecheck
- Targeted ESLint for touched files and git diff --check.
- npm run test:integration uses scripts/test-integration.sh, creates a temp SQLite DB, applies migrations, and runs vitest.integration.config.ts. Read the script/config first; it currently uses bunx and requires sqlite3.
- src/lib/desktop/submit-turn.test.ts is a client routing check; use the repository Vitest configuration to run it.
- node desktop/sandbox-smoke.cjs needs normal macOS native execution. Nested tool sandboxes may block launching it; use the environment's approval mechanism if required, without weakening the app's sandbox.
- desktop/smoke.cjs REQUIRES a disposable loopback Next service with empty migrated DB, desktop endpoints and credentials signup enabled. Never aim it at a real student service/database.
- Launch Electron smoke using absolute temp VIDYASARTHI_USER_DATA and VIDYASARTHI_SERVICE_URL=http://127.0.0.1:<isolated-port>. It creates disposable users/tasks.
- VIDYASARTHI_SMOKE_HOSTED_MOCK=true enables the optional browser SSE check ONLY when the disposable server is explicitly forced to use its mock provider. Blank API-key environment variables alone did not reliably override all loaded env behavior in the previous harness; a temp source fixture forced provider=undefined in temp src/lib/ai.ts. Never apply that fixture to real project code or edit actual .env.
- Prior optional disposable setup pointer /tmp/vidyasarthi-desktop-proof-path referred to /tmp/vidyasarthi-desktop-proof.cC3B94. It might no longer exist. Inspect/recreate instead of relying on it. That setup used port 3137 and its own test.db/storage. The isolated server was stopped after verification; normal localhost:3000 was left alone.
- The Electron project smoke requires a compatible signed-in Codex status even though inference is stubbed. Its project fixture must be a sibling outside VIDYASARTHI_USER_DATA because the engine rejects app-data source selections.
- A prior isolated Next run logged an optional @valkey/valkey-glide module warning from BullMQ while the smoke still passed. Investigate only if relevant to current verification rather than rewriting unrelated job infrastructure.

START NOW
Inspect current state, inventory the remaining AI entry points, implement the desktop path in a coherent verifiable unit, then continue to Today and packaging. Keep the app functional, preserve existing user changes, and do all independently achievable work without repeatedly seeking permission to continue.
```

## Optional focused prompts

Use the main continuation prompt first. These are smaller follow-ups when work is split across chats. Each new chat must read this handoff and recheck live state because earlier phases may already be complete.

### Remaining AI feature routing

```text
Read /Users/abhishek/Downloads/AgentHub/docs/mac-app-handoff.md and the live implementation progress. Complete remaining desktop AI feature routing: file study actions, assignment practice, workspace planning, and explicit scheduled/ingestion behavior. Inventory actual entry points, preserve browser behavior and server approvals, use the saved Mac provider for supported interactive actions, and reject hidden hosted fallback. Extend the existing validated claim/lease/finalize/recovery approach as needed. Verify user-visible behavior, update the capability map and documentation, and report exact checks and limits. Preserve the dirty working tree.
```

### Menu bar Today panel

```text
Read /Users/abhishek/Downloads/AgentHub/docs/mac-app-handoff.md and current progress. Implement the actual Electron menu bar Today panel, replacing launcher-only behavior with a secure bounded summary view and workspace shortcut. Share timezone-correct Today semantics with the full workspace. Show overdue items separately, today's tasks/revision sessions, completed/total due-today non-cancelled task progress, last refresh, and clear signed-out/offline/stale states. Verify day boundaries/DST, count accuracy beyond list limits, account isolation and sleep/reconnect. Preserve existing chat, settings, project approvals and recovery. Update docs and run appropriate checks.
```

### Packaging and release evidence

```text
Read /Users/abhishek/Downloads/AgentHub/docs/mac-app-handoff.md and inspect completed features. Prepare and build the Apple silicon macOS 15+ Electron release with reproducible packaging, stable identity/icon, explicit trusted hosted origin, signing/notarization hooks and installation/manual-update/rollback documentation. Exclude secrets, fixture code and local student data. Verify the built artifact and available live provider/account flows without exposing credentials. Finish an unsigned reviewable artifact if release credentials are absent; label it accurately. Request only the external inputs that remain after preparation, and distinguish fixture, native, live and signed-distribution evidence. Do not claim unsupported-device testing or publication that did not happen.
```
