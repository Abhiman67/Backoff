# Data handling in the current codebase

This page records behavior implemented in the repository. It is not a retention guarantee or a substitute for the public privacy policy. Check the relevant route and storage driver before making user-facing claims.

## Data the app stores

The database stores account and profile data, workspace content, notes, files and extracted text, agent conversations and runs, approvals, audit events, integration metadata, notification preferences, and usage records. Google access and refresh tokens are encrypted before the app stores them.

Configured AI providers receive the prompts and selected context sent by the app. The app does not control a provider's retention or training settings. Review the provider configuration and terms before production use.

## File deletion

Deleting a file removes its stored bytes through the configured storage driver, removes its chunks, clears extracted text, and marks the database row as `deleted`. The repository has no scheduled hard-delete job for file metadata.

The S3-compatible storage driver implements remote writes, reads, and deletes. Production use still requires a configured bucket and a verified upload, read, and delete cycle. When no bucket is configured, production uploads require `LOCAL_STORAGE_DIR`; ephemeral local storage is not suitable for durable production files.

## Account deletion

The account deletion route deletes each stored file object before deleting the user row. If object deletion fails, the route stops before deleting the account, though earlier objects in that batch may already be gone. Database relations cascade according to `prisma/schema.prisma`. Audit events use `onDelete: SetNull`, so their records can remain without an owner ID. The repository does not define an audit-event retention schedule. Provider backups and hosted-service logs may follow separate retention periods.

## Integration disconnect

Disconnecting an integration removes VidyaSarthi's saved token record. The current disconnect route does not call Google's token revocation endpoint.

## Backups and external services

The repository does not configure a production backup schedule or a backup retention period. Set those policies with the database and storage providers, then run restore drills. See [`backups.md`](backups.md).

Email sends require `RESEND_API_KEY` and `EMAIL_FROM`. The current code sends password-reset and workspace-invitation emails. Google Classroom, Drive, and Calendar use OAuth scopes documented in the root README.

## Mac app data

The Electron app stores the student's Gemini key using OS-protected encryption, separately from hosted workspace data. Direct Gemini requests send the selected chat prompt, authorized context, and history to Google. Codex CLI uses its own authentication and may send context to its configured cloud provider. A local CLI does not imply offline inference.

An encrypted local journal holds an unfinished desktop chat's claim proof and, after generation completes, its response until it is synced or explicitly discarded. This state is scoped to the service and account. Signing out clears the desktop service session while retaining the same account's encrypted connections and recovery state. Conversation messages, source references, job context, and usage remain in the hosted database under the normal workspace behavior.

Local project review and proposals copy permitted text into private Mac app-data directories. Codex can send this source to its configured model service. Common secret filenames, ignored untracked files, binaries, symlinks, dependencies, and build output are excluded, but secrets inside ordinary source text are not detected. Project source is not uploaded to the hosted workspace by this workflow.

Project source copies are plaintext with restrictive filesystem permissions. Project metadata, results, diffs, and recovery records use OS-protected encryption. Copies remain until review completes, a proposal is applied or restored, or the student discards recovery state. Sign-out revokes the current folder grant while retaining saved proposal data for the same account. Selecting the folder again is required after restart.

Desktop file study, assignment practice, workspace planning, and Career cover-letter drafts send server-authorized source excerpts or workspace context to the saved Mac provider. Career letters include an optional selected resume and remain editable drafts. The hosted service retains structured results, source context and turn records. Keys remain on the Mac. Routines use the hosted service's configured provider, as labeled in the Routines view. Upload parsing, OCR, optional OpenAI embeddings and separately consented Gemini PDF transcription are ingestion capabilities independent of the Mac default. See [the capability map](desktop-capabilities.md) for limits.

The account profile stores an IANA timezone used by both Today views. The menu bar panel requests bounded task and revision lists with full counts. It holds its displayed summary in memory and clears item data when the account cannot be verified. It does not persist an offline Today database.
