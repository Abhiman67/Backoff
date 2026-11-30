# VidyaSarthi Mac App and AI Connections

Build an Electron app for Apple silicon Macs, including M1, running macOS Sequoia (15) or later. Students get the full workspace, a menu bar Today panel, Gemini with their own key, and direct Codex CLI integration for selected project folders.

Accepted by the user on 27 November 2026. This brief records the agreed product scope and technical approach. The first-phase proof, desktop foundation, and AI Connections setup are implemented; workspace chat routing, streaming, and encrypted recovery are implemented; file study, assignment practice, workspace planning and local project workflows are implemented. The Today panel and unsigned review packaging are implemented; signed distribution and deployment checks remain external release work. See [desktop setup and limits](docs/desktop.md).

## Agreed scope

- Full VidyaSarthi workspace in a normal Electron window.
- Menu bar panel showing today's tasks and progress, with a shortcut to the workspace.
- Hosted workspace service by default; a development option connects to an already-running local Next.js instance.
- Direct download for macOS arm64, targeting M1 and later Apple silicon on macOS 15 or later.
- Gemini as the initial cloud provider, using a student-provided key stored securely on the Mac. Gemini requests go directly from the Mac to Google.
- Direct Codex CLI integration, including work in a student-selected local project folder.
- One app-wide default AI connection, changeable in Settings between Gemini and Codex CLI.
- An ordered implementation plan with verification outcomes.

## Corrections from the earlier plan

**Codex CLI is a local process; model inference may still use a cloud service.** Present it as “Codex CLI on this Mac.” Its own authentication and model provider determine where inference happens. This release does not promise offline models or an offline workspace.

**The hosted service cannot execute a CLI on the student's Mac or use a key that stays there.** The existing server-owned chat jobs need an explicit desktop execution path. Changing only the provider selector would leave the main integration unfinished.

**Selecting a folder does not prove complete filesystem isolation.** A working directory, write sandbox, and read restrictions are different controls. Never claim that Codex cannot read outside a folder without verifying that property for the supported CLI and OS. Use constrained execution and an isolated working copy to protect original project files.

**Signing and release packaging follow the AI integration.** The old sequence packaged the app before implementing its main AI features. The revised sequence proves authentication and desktop execution early, then packages the complete flow.

## Recommended architecture

```mermaid
flowchart TD
  UI[Workspace and Today panel] --> API[Hosted authenticated workspace API]
  UI --> B[Validated desktop bridge]
  API --> DB[Workspace data and run records]
  B --> M[Electron main process]
  M --> K[Protected key storage on Mac]
  M --> G[Gemini API]
  M --> C[Direct Codex CLI process]
  C --> P[Selected project and isolated working copy]
  C --> CP[Codex configured model provider]
```

### Ownership and trust

Keep accounts, source context, conversations, tasks, approvals, and durable run records in the existing service. Keep Gemini credentials, CLI discovery, folder grants, and process management on the Mac. The diagram shows requests and ownership; it does not imply unrestricted access between these parts.

Load the trusted workspace origin in a sandboxed renderer with Node integration disabled and context isolation enabled. Permit only typed operations through a narrow preload bridge; validate the sender frame, trusted origin, account binding, and every payload in the main process. Do not expose arbitrary shell commands, filesystem paths, network URLs, or raw IPC primitives to the renderer. Put credential entry in a packaged settings view with no remote scripts. Never return a saved key through the bridge.

Use Electron's supported OS-protected storage API in the main process and persist encrypted key data in the app's private data directory. Scope preferences to the signed-in account and service environment. Disconnect removes its saved key; sign-out cancels active work and clears access to the account's folder grants. Development and production use separate sessions and settings.

### Desktop AI execution

Extend the existing run/job model with an explicit executor: hosted service or connected desktop. A desktop turn follows this proposed flow:

1. The authenticated server validates access to the conversation and selected sources, saves the user request, and creates a desktop-assigned turn with an idempotency key.
2. The initiating desktop claims that turn with a bounded lease and receives only its authorized prompt context. It freezes the provider choice for this turn.
3. The main process runs Gemini directly or starts Codex CLI, then streams typed progress and text events to the UI. Keys and Codex credentials remain local.
4. The desktop sends the result to the authenticated service. The service validates its structure and atomically finalizes the turn once, saves the assistant message, citations, and usage, and creates any required proposals.
5. Expired leases become interrupted runs. Retain completed but unsynced results locally for idempotent finalization after reconnecting. Reopening the app offers an explicit retry; never rerun uncertain Codex work automatically. Hosted workers and queued-job recovery must exclude desktop-owned jobs. Preserve one active turn per conversation and set separate deadlines for long project runs.

Desktop output is untrusted input. The server still owns validation, ownership checks, and approval enforcement. Generated text must never grant permissions or directly execute workspace mutations.

The shared provider interface should cover streaming, cancellation, errors, and structured JSON output. Gemini and Codex have separate adapters; feature support is explicit. Unsupported features display an explanation instead of silently calling another provider.

### AI feature coverage

| Feature | Recommended first-release behavior |
| --- | --- |
| Agent chat and assignment conversations | Use the selected desktop provider, with server-authorized context and persisted results. |
| Study plans, practice, and file study actions | Use the same provider interface and validate structured results on the server. |
| Workspace planning | Desktop can generate proposals; the server retains approval and execution ownership. |
| Local project work | Codex CLI only. Gemini remains the app default for other features if selected. Choosing project work explicitly selects Codex for that run. |
| Scheduled AI routines | Show that desktop execution requires the app to be running and connected. An expired desktop job becomes visibly interrupted or missed; no hidden cloud fallback. |
| Embeddings and AI PDF transcription | Separate ingestion capabilities. The desktop default must not imply that all ingestion has changed providers; inventory and label their existing behavior before release. |

The project-work exception above is an accepted qualification of the app-wide default. It avoids silently giving Gemini CLI or filesystem powers that its adapter does not implement.

### Codex CLI process and project work

Use the installed CLI as a separate process. Discover it from known installation locations or an explicit executable picker, since GUI apps can have a different PATH from the terminal. Check version and authentication, guide installation/sign-in when needed, and gate supported options by version. Use Codex's existing credential management rather than copying its credentials into VidyaSarthi.

Spawn the executable with an argument array and no shell interpolation. Send prompts over stdin; consume `codex exec --json` output as structured events. Track process exit, cancellation, timeout, truncated output, and unsupported event versions. Do not assume an interactive terminal approval prompt works inside non-interactive execution.

Recommend two project operations: explain/review in read-only mode, and propose changes in an isolated working copy. Support Git projects first for changes: capture the original revision and local changes, create a separate text snapshot, and show a diff before applying. Keep any command execution constrained and opt-in; disable bypass flags and unrelated inherited hooks or integrations. For non-Git folders, begin with read-only help until a safe change-review flow exists.

Before applying a reviewed diff, recheck the original files for concurrent changes, validate paths and symlinks, and reject conflicts rather than overwriting student work. Rejecting a proposal discards its isolated files; it does not reset the student's original working directory. A proof of concept must establish the supported sandbox's actual read/write and network boundaries. If direct CLI cannot enforce the intended workflow, report the constraint and revise the adapter rather than enabling unrestricted execution.

### Account and application lifecycle

Prove Google sign-in and integration OAuth early using the system browser and a short-lived, single-use account handoff bound to the initiating app instance. An external browser login does not automatically authenticate Electron's session. Validate redirect targets, expiry, replay protection, and sign-out behavior before building around a shared session.

Recommend closing the workspace window hides it while the menu bar process remains active. Explicit Quit stops child processes and cancels desktop turns. On sleep, resume, network loss, or account changes, reconcile run leases and refresh Today data. Display last refresh time and a signed-out or disconnected state rather than stale data that appears live.

### Today panel

Reuse the same server-side Today query semantics as the full workspace. Add a bounded summary endpoint using the student's timezone; avoid constructing a summary from the first page of `/api/tasks`.

Recommend showing overdue items separately, today's due tasks and revision sessions, and a simple “X of Y today's tasks completed” count. Define the denominator from due-today non-cancelled tasks, including completed tasks, rather than the existing open-only query. Refresh when the panel opens and after relevant task changes. This progress definition is accepted for the first release.

## Ordered implementation plan

| Step | Deliverable | Evidence required |
| --- | --- | --- |
| 1. Prove the difficult boundaries | Minimal planning spike for Electron auth, direct CLI structured output, cancellation, sandbox behavior, and a desktop-owned provider turn. | A real sign-in and one authorized turn can complete without sending the Gemini key to the hosted service; observed CLI limits are documented. |
| 2. Add desktop foundation | Separate desktop entry point, secure bridge, persistent session, environment separation, native menus and lifecycle. | Hosted and local development sessions remain separate; untrusted frames cannot call privileged operations. |
| 3. Add AI Connections settings | Protected Gemini key entry, connection checks, Codex installation/auth status, model selection from supported capabilities, app-wide default. | Add/test/disconnect works; key is absent from logs, synced data, and renderer-readable saved settings. |
| 4. Integrate desktop turns | Server claim/finalize contract, leases and idempotency, Gemini/Codex adapters, streaming, cancellation, persisted replies. | Same study prompt works through either adapter; dropped connections and duplicate finalization do not duplicate messages or actions. |
| 5. Add project workflow | Folder picker, read-only review, isolated Git change proposals, diff approval and conflict handling. | Original files remain intact before acceptance; rejection, concurrent edits, and cancellation preserve existing student changes. |
| 6. Cover existing AI features | Chat, study/practice, workspace planning, and explicit background/ingestion behavior through a capability map. | Every AI entry point has a documented provider path; unsupported operations cannot secretly use a different key or provider. |
| 7. Add menu bar Today panel | Bounded timezone-aware summary API, task/progress view, last refresh, workspace shortcut and lifecycle states. | Counts agree with the full Today view; day boundaries, empty states, sign-out, sleep and reconnect behave correctly. |
| 8. Package and release | macOS arm64 artifact with minimum OS 15, icon, signing, notarization and direct-download instructions. | Install a downloaded build on M1/Sequoia and a newer supported OS; verify sign-in, key storage, CLI discovery, Today and project workflow. |
| 9. Document operation | Setup, provider data flow, CLI compatibility, run recovery, developer setup, release and rollback steps. | Another developer can reproduce a build; a student can understand where their content goes and disconnect providers. |

Verification above describes future implementation acceptance criteria. The first-phase development prototype now passes an Electron smoke flow on macOS 15.7.1 / arm64, using a fixture for Gemini inference. Live OAuth, live inference and CLI sandbox enforcement remain verification dependencies; see docs/desktop.md. The current capability map and release evidence are in docs/desktop-capabilities.md and docs/mac-app-verification.md.

## Implementation progress

- Phase 1: account handoff and a desktop-owned study turn verified in Electron with fixture inference. Live OAuth and model inference still need deployment evidence; the later phase 4 native probe verifies the tested CLI filesystem operations.
- Phase 2: persistent menu bar launcher, native menus, single-instance handling, hide/reopen lifecycle, cancellation on sleep/quit, and separated sessions implemented.
- Phase 3: account-scoped main-process defaults, protected key save/remove, Gemini model discovery, and Codex version/sign-in checks with executable selection implemented. Model discovery is verified with fixtures; the installed Codex status is checked without inference.
- Phase 4: both workspace chat screens, Classroom questions, and Files questions route through the saved desktop provider. Chat study plans are validated and proposed for approval. Gemini SSE and Codex JSONL feed progress; an encrypted journal recovers completed results without inference. Other AI feature entry points remain phase 6.
- Phase 5: native folder selection, read-only review, isolated text snapshots, frozen Git proposals, diff approval, conflict checks, and interrupted-apply recovery implemented. Dirty and untracked text is included without changing the original Git index. Project unit checks and the Electron approval flow pass with fixture inference; native permission checks run separately without inference. See docs/desktop.md for limits and local storage behavior.
- Phase 6: interactive file summary/cards/quiz, assignment practice and workspace planning use the saved Mac provider through the existing lease/journal flow. Server validation, ownership and approvals remain authoritative. Explicit placeholder resumes retain their no-inference path. Routines are explicitly hosted; desktop scheduling is unavailable. Ingestion is separately labeled. See docs/desktop-capabilities.md.
- Phase 7: shared account-timezone Today queries, full progress counts, overdue lists and bounded native menu bar panel implemented. Profile timezone defaults to UTC and has a device-timezone selector. New disposable-database and DST tests pass.
- Phase 8: pinned arm64 packaging, generated icon, stable release/review identities, minimum macOS 15, hardened-runtime signing/notarization configuration, checksum and package inspection scripts implemented. An unsigned review artifact is available. Production hosted origin and signing/distribution inputs remain required.
- Phase 9: setup, capability/data map, release, installation, manual update and rollback guidance reconciled. Current evidence and remaining external checks are recorded in docs/mac-app-verification.md.

## Release dependencies and limits

- Supply the trusted hosted service URL, download location, Apple signing identity, and notarization credentials before distribution. These are release inputs, not reasons to block local development.
- Verify Electron and Codex versions on macOS 15 before pinning dependencies; CLI updates may change output formats and sandbox options.
- The chosen providers may require network access and separate provider entitlement or billing. Do not promise that an API key and Codex sign-in share billing or quotas.
- Workspace data and saved conversations remain hosted by default. Keeping a key on the Mac does not make selected prompts or saved replies local-only.

## Accepted technical decisions

- Use a desktop-assigned turn contract instead of attempting to execute local AI inside existing hosted jobs.
- Codex project actions explicitly use Codex even when Gemini is the app default.
- Initial change proposals require Git and an isolated working copy; non-Git folders begin with read-only assistance.
- Window close keeps the menu bar active; explicit Quit cancels local execution.
- Use the due-today task completion count described above for the Today panel.

## Sources and observed evidence

- Current repository: `src/lib/agents/chat-turn.ts`, `src/lib/jobs/processors.ts`, `src/lib/ai.ts`, `src/lib/ai-study.ts`, `src/lib/embeddings.ts`, `src/lib/pdf-ai-transcription.ts`, and `src/app/app/today/page.tsx`.
- Installed `codex-cli 0.172.0`: inspected `codex exec --help`; it exposes stdin prompts, JSON events, sandbox modes, working-directory options and separate local-model flags. No agent run was launched.
- [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security)
- [Electron protected storage](https://www.electronjs.org/docs/latest/api/safe-storage)
- [Codex non-interactive execution](https://developers.openai.com/codex/noninteractive)
- [Codex security](https://developers.openai.com/codex/security)
