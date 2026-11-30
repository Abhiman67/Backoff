# Desktop AI capability and data map

The Mac app saves one account and service scoped default, Gemini or Codex CLI. It applies to the interactive actions below. Local project work explicitly selects Codex. Browser sessions retain their hosted provider behavior.

| Entry point | Mac app execution | Service responsibility |
| --- | --- | --- |
| Both agent chat screens, Files questions, Classroom questions | Saved Mac provider, real streaming | Authorize conversation, history, assignment and file context; persist reply and citations |
| Chat assignment study plan | Saved Mac provider, structured JSON | Validate exactly three sessions; create an approval proposal |
| Files summary, flashcards, quiz | Saved Mac provider, structured JSON | Authorize ready file; bound text to 40,000 characters; validate output and unchanged source; retain result in the turn record |
| Assignment practice | Saved Mac provider, structured JSON | Select up to three authorized excerpts, validate source indices and unchanged text, persist questions with server-assigned IDs and source metadata |
| Agent workspace goal | Saved Mac provider, structured JSON | Authorize run and bounded workspace context; validate plan; create fixed tool steps; execute through existing orchestrator and approval gates |
| Career cover letter in the Mac app | Saved Mac provider, grounded draft using selected resume and application details | Authorize application and optional ready resume; verify both are unchanged; persist draft for editing. No message is sent. |
| Career cover letter in a browser | Fixed editable starter template | Uses application company and role; does not call an AI provider. |
| Explicit placeholder resume template | No model call or private context lookup | Build the existing static template and save a draft |
| Career cover letter in browser | Fixed editable starter template | Uses application company and role; does not call an AI provider |
| Selected local project | Codex CLI, isolated text copy, per-run command consent | No project source upload to the workspace; apply requires native approval on the Mac |
| Scheduled routines and Routines “Run now” | Hosted service only, explicitly labeled in Routines | Existing scheduler, server AI configuration, run status and notifications |
| File extraction and OCR | Hosted ingestion, independent of the Mac default | Parse supported text, DOCX and PDF; local OCR on the service; store extracted text |
| File indexing and semantic retrieval in browser | Hosted OpenAI embeddings when configured | `text-embedding-3-small`; missing or failed embeddings retain lexical search |
| AI PDF transcription | Separate hosted Gemini capability | Only the inline upload extraction path, explicit `allowAiTranscription=true`, failed extraction, configured Gemini key, provider not OpenAI, PDF at most 3 MiB; 45-second timeout and 20,000-character result limit |
| Retrieval for desktop chat and workspace planning | Lexical matching on the service | No hosted embedding request to prepare desktop inference context |
| Connection checks and diagnostic prompt | Native Gemini model listing or Codex version/login status; optional diagnostic prompt uses saved default | Model listing and login status do not prove inference |

## Interactive execution and recovery

Interactive actions share the desktop workspace turn protocol. The service owns context selection and validation. The Mac freezes its saved provider and selected model, renews a 90-second lease every 20 seconds, and journals a completed reply using OS-protected encryption before syncing it. Hosted workers cannot execute these turns. Missing bridges, missing credentials, interrupted streams and provider failures produce visible errors without hosted fallback.

File study, practice and workspace planning use a separate account-owned “Desktop study actions” conversation per agent. The feature result endpoint returns only the authenticated owner's persisted result, not the claim token or local credentials. Results do not appear as ordinary chat answers. The service counts accepted actions as message usage.

If saving fails, open AI Connections and choose **Recover saved state**. Recovery resends the existing output without inference. File results are retained in the turn record; retry the UI after recovery if needed. Practice questions reappear when the assignment reloads. A recovered workspace plan remains a server-owned run; refresh that run and resume execution. Invalid, expired or superseded outputs require explicit discard and a new action. A cancelled or changed run cannot accept a new plan. Source changes invalidate saved file or practice outputs.

## Routines policy

Desktop scheduling is unavailable in this release. Routine creation accepts only the hosted executor, and the UI explains that scheduled checks use the service's AI configuration even when the Mac is closed. The saved Mac default never changes a scheduled routine's executor. There is no desktop queue, missed-run replay or automatic hosted substitution for a desktop job.

Hosted schedules advance before execution. Failed runs remain failed and notify the student. They do not wait for a Mac to reconnect. A future desktop routine executor will need an explicit availability, expiry and missed-run policy before it can be selected.

## Ingestion limits

The Mac default does not reroute uploads, OCR, embeddings or PDF transcription. Uploaded originals and extracted text reach the configured workspace service. Filename and API limits do not guarantee that a document contains no private data.

The current Files upload UI does not request AI PDF transcription. Its optional API flag applies only when originals are not stored by the storage driver. The stored-original extraction worker does not call that AI fallback. Gemini transcription can return no result on an error; the upload then reports unreadable text. Do not advertise automatic model OCR for every uploaded PDF.

To regenerate the model-call inventory, run:

```sh
rg -n 'streamAi\(|generateStudyMaterial\(|embedTexts\(|transcribePdfWithAi\(|api.openai.com|generativelanguage.googleapis.com' src --glob '!*.test.ts'
```
