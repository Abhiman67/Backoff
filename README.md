# VidyaSarthi

VidyaSarthi is a student workspace for coursework, notes, projects, and career preparation. The website supplies accounts and data. The Mac app runs the signed-in workspace pages locally and calls the same hosted APIs.

Created and maintained by **Abhishek** ([Abhiman67](https://github.com/Abhiman67)).

## Start here

| If you want to… | Read |
| --- | --- |
| Run the website locally | [Run locally](#run-locally) |
| Configure the hosted service | [PostgreSQL and Vercel](#postgresql-and-vercel) |
| Build or install the Mac app | [Mac release guide](docs/desktop-release.md) |
| Download the Mac review build | [Unsigned prerelease](https://github.com/Abhiman67/VidyaSarthi/releases/tag/v1.0.0-unsigned-review) |
| Check what passed and what remains | [Mac verification record](docs/mac-app-verification.md) |

## System architecture

The website and Mac app share the signed-in workspace pages. The Mac app serves those pages from a bundled Next.js server on `127.0.0.1`; Electron forwards `/api/*` requests through its paired session to the hosted service. The Mac app does not hold a copy of the production database.

```mermaid
flowchart LR
    Browser[Web browser] --> Web[Next.js website on Vercel]
    Mac[Electron window and menu bar] --> Local[Bundled Next.js workspace on 127.0.0.1]
    Local --> Proxy[Electron API proxy]
    Proxy --> API[Hosted API on Vercel]
    Web --> API
    API --> DB[(PostgreSQL via Prisma)]
    API --> Files[(Object storage)]
    API --> Google[Google Classroom, Drive, Calendar]
    Mac --> AI[Gemini API or local Codex CLI]
    Mac --> Folder[Selected local project folder]
```

The hosted service owns sign-in, authorization, data, file ingestion, scheduled routines, and persistence. Electron owns the local window, menu bar Today panel, AI provider connection, and selected-folder project work. The [capability map](docs/desktop-capabilities.md) records which side runs each study action.

## Download the Mac app

The [unsigned Mac prerelease](https://github.com/Abhiman67/VidyaSarthi/releases/tag/v1.0.0-unsigned-review) has an [arm64 ZIP](https://github.com/Abhiman67/VidyaSarthi/releases/download/v1.0.0-unsigned-review/VidyaSarthi-1.0.0-arm64-unsigned.zip) and its [SHA-256 file](https://github.com/Abhiman67/VidyaSarthi/releases/download/v1.0.0-unsigned-review/VidyaSarthi-1.0.0-arm64-unsigned.zip.sha256). It targets Apple silicon and macOS 15 or later. **It is not Developer ID signed or notarized.** macOS may block a downloaded copy, and a downloaded installation has not been verified. Use it as a review build, not a general release. See the [release guide](docs/desktop-release.md) and [verification record](docs/mac-app-verification.md).

## Product scope

The current codebase includes:

- A student workspace with agents, tasks, projects, career goals, routines, approvals, and progress views.
- A knowledge workspace with Markdown notes, folders, tags, wikilinks, backlinks, a graph, templates, revision history, and JSON import and export.
- Study actions for explaining, summarizing, quizzing, flashcards, and study plans. File study actions use the selected file as context.
- Google Classroom course and assignment sync, published course materials, and task reminders. Drive attachments can be imported separately when Google Drive is connected.
- Assignment workspaces link each task to notes and files, a next action, source-backed practice, concept mastery, and follow-up revision. Classroom coursework opens the same workspace.
- Read-only Google Calendar event sync and read-only Drive access. GitHub, Notion, and Gmail actions are previews and do not call those providers.
- Approval records for supported external actions, ownership checks on API routes, audit events, and encrypted integration tokens.

## Current limits

This is an active project, not a fully operated SaaS. Before a public launch, configure and verify production OAuth, database migrations, AI credentials, scheduled jobs, email delivery, backups, and monitoring.

- Billing is a stub. The app does not charge users.
- Production uploads require S3-compatible storage. Configure the bucket, endpoint, region, and credentials, then verify a put/get/delete round trip against the target provider before accepting live student files. Existing local uploads are not migrated automatically.
- The default job mode runs jobs inline. Redis workers need a configured Redis service and a running worker process.
- Uploaded file chunks use OpenAI `text-embedding-3-small` when `OPENAI_API_KEY` is configured. Without it, search uses source text matching. Existing files need reindexing to gain embeddings; notes remain searchable from their Markdown text. The app stores vectors in JSON and scores them in the app, so scale testing is still needed for large libraries.
- Assignment practice uses an AI provider when configured and falls back to extractive active recall from the selected excerpt. Results are student self-checks against visible answer keys; they are not automatically graded.
- Google OAuth is a separate Cloud Console setup. Classroom material access needs the `classroom.courseworkmaterials.readonly` scope. Importing attachment contents also needs the separate Drive connection.
- Some college domains deny the standalone Classroom materials endpoint even when assignment attachments are readable. The materials view keeps accessible assignment attachments and reports restricted courses. A live attachment import still requires a separate Drive connection.
- Email sends password-reset and workspace-invitation messages only when `RESEND_API_KEY` and `EMAIL_FROM` are configured.

## Run locally

You need Node.js 20 or newer and Bun or npm. SQLite is the default local database.

```bash
cp .env.example .env
bun install
bunx prisma migrate dev
bun run db:seed
bun run dev
```

Open <http://localhost:3000>. Set `AUTH_SECRET` in `.env` before signing in. `ALLOW_MOCK_AI="true"` allows local use without an AI provider. Set it to `false` after you configure a supported provider.

## Mac app and release status

Electron bundles the signed-in Next.js workspace and serves it on loopback. The hosted service supplies account data and authenticated APIs. The app has browser account pairing, a menu bar Today panel, Gemini API-key and Codex CLI options, and a selected-folder project workflow.

This repository contains both the website and Mac app source. `desktop/` holds Electron and packaging code. `src/` holds shared pages and hosted APIs. The current local package is in `~/Downloads/app` on the build Mac, with its checksum and a source snapshot. That snapshot does not sync with this repository.

The current Mac ZIP is an unsigned review prerelease. Read the [release guide](docs/desktop-release.md) for signing and manual updates, and the [capability map](docs/desktop-capabilities.md) for the local and hosted execution boundary.

## Google integrations

Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then enable the Classroom API, Drive API, and Calendar API in the same Google Cloud project. Add the callback URLs from `.env.example` to the OAuth client. Add the Classroom material read-only scope to the OAuth consent configuration:

```text
https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly
```

Reconnect Classroom after adding the scope. Connect Drive separately if students need to import attachment contents. Google may limit OAuth access to listed test users while the consent screen remains in testing.

## PostgreSQL and Vercel

The repository keeps separate migration histories for SQLite and PostgreSQL. For a new empty PostgreSQL database, set `DATABASE_URL` and run:

```bash
npm run db:pg-bootstrap
```

For an existing database that was initialized from the PostgreSQL baseline, verify its schema first, mark `20261118000000_baseline` as applied, and deploy later migrations with `npm run db:pg-deploy`. Do not mark the baseline as applied on an empty database.

Vercel uses `npm run build:vercel` through `vercel.json`. Set `DATABASE_URL`, `AUTH_SECRET`, `NEXTAUTH_URL`, OAuth credentials, `CRON_SECRET`, and S3 credentials in the Vercel project. The scheduled route runs the daily responsibility tick, including Classroom sync. Check the Classroom connection status for its last successful sync. Redis jobs need a separately running worker.

## Useful commands

| Command | Purpose |
| --- | --- |
| `bun run dev` | Start the development server |
| `bun run build` | Generate the local Prisma client and build the app |
| `bun run build:vercel` | Sync the PostgreSQL schema and build for Vercel |
| `bun run typecheck` | Check TypeScript types |
| `bun run test` | Run the Vitest suite |
| `bun run test:integration` | Run the integration suite |
| `bun run lint` | Run ESLint |
| `bun run worker` | Start the background worker |
| `npm run db:pg-deploy` | Apply PostgreSQL migrations |

## Repository map

| Path | Contents |
| --- | --- |
| `src/app` | Public pages, student workspace, and API routes |
| `src/components` | Shared UI and workspace components |
| `src/lib/agents` | Agent planner, run orchestration, and state transitions |
| `src/lib/integrations` | Google OAuth, Classroom, Drive, Calendar, and provider adapters |
| `src/lib/jobs` | Inline and Redis job queues and processors |
| `src/lib/storage` | File storage interface and current local storage driver |
| `desktop` | Electron shell, menu bar Today panel, packaging and package inspection |
| `release` | Local Mac builds and ZIPs; ignored by Git |
| `prisma/schema.prisma` | SQLite schema |
| `prisma/migrations` | SQLite migration history |
| `prisma/postgres` | PostgreSQL schema and migration history |

## Documentation

See the [documentation index](docs/README.md) for active guides and archived plans. `design.md` records product and visual intent. The code remains the implementation reference.

## License

Copyright © 2026 Abhishek. This project uses the ISC License. See `package.json`.
