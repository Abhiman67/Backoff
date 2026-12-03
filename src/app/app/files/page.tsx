"use client";
import { workspaceFetch } from "@/lib/workspace/requests";
import { isDesktopWorkspace } from "@/lib/desktop/submit-turn";
import { submitDesktopFeature } from "@/lib/desktop/submit-feature";
import { submitConversationTurn } from "@/lib/desktop/submit-turn";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/Dialog";

type FileRow = { id: string; name: string; status: string; size: number; storageKey?: string | null; failureReason?: string | null };
type StudyAction = "summarize" | "flashcards" | "quiz";
const studyActions: { action: StudyAction; label: string }[] = [
  { action: "summarize", label: "Summarize" },
  { action: "flashcards", label: "Flashcards" },
  { action: "quiz", label: "Quiz" },
];

type StudyData = {
  mode?: "ai" | "desktop-ai" | "extractive" | "unavailable";
  source?: { id: string; label: string };
  summary?: string;
  points?: string[];
  cards?: { q: string; a: string }[];
  quiz?: { q: string; hint?: string; answer?: string }[];
};

function ext(name: string): [string, string] {
  const n = name.toLowerCase();
  if (n.endsWith(".pdf")) return ["PDF", "yellow"];
  if (n.endsWith(".md")) return ["MD", "blue"];
  if (n.endsWith(".docx")) return ["DOC", "lav"];
  return ["TXT", "green"];
}

function fmt(size: number) {
  if (size > 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.round(size / 1024)} KB`;
}

function studyModeLabel(mode: StudyData["mode"]) {
  if (mode === "desktop-ai") return "Mac AI · source grounded";
  if (mode === "ai") return "AI · source grounded";
  if (mode === "extractive") return "Extracted from source";
  return "Text extraction needed";
}

function isUnreadablePreview(text: string) {
  const sample = text.slice(0, 500);
  if (!sample) return false;
  const readable = [...sample].filter((character) => /[A-Za-z0-9\s.,;:!?()'"/\-]/.test(character)).length;
  return readable / sample.length < 0.72;
}

function FlashcardDeck({ cards }: { cards: { q: string; a: string }[] }) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  if (cards.length === 0) return <p className="text-sm text-muted">No flashcards generated.</p>;

  const current = cards[index] ?? cards[0];

  return (
    <div className="mt-3 rounded-2xl border border-line bg-card p-4">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <span className="text-xs font-bold text-muted">
          Flashcard {index + 1} of {cards.length}
        </span>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            onClick={() => {
              setFlipped(false);
              setIndex((i) => (i > 0 ? i - 1 : cards.length - 1));
            }}
            className="tag"
            aria-label="Previous flashcard"
          >
            Prev
          </button>
          <button
            type="button"
            onClick={() => {
              setFlipped(false);
              setIndex((i) => (i < cards.length - 1 ? i + 1 : 0));
            }}
            className="tag"
            aria-label="Next flashcard"
          >
            Next
          </button>
        </div>
      </div>
      <div
        onClick={() => setFlipped(!flipped)}
        style={{
          minHeight: 110,
          background: "var(--color-paper)",
          border: "1px solid var(--color-line)",
          borderRadius: 14,
          padding: 16,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          cursor: "pointer",
          textAlign: "center",
        }}
      >
        <span style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--color-muted)", marginBottom: 6 }}>
          {flipped ? "Answer (Click to flip)" : "Question (Click to flip)"}
        </span>
        <p style={{ fontSize: 14, fontWeight: flipped ? 600 : 700, margin: 0, color: "var(--color-ink)" }}>
          {flipped ? current.a : current.q}
        </p>
      </div>
    </div>
  );
}

function QuizDeck({ questions }: { questions: { q: string; hint?: string; answer?: string }[] }) {
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const [hints, setHints] = useState<Record<number, boolean>>({});

  return (
    <div className="mt-3 space-y-3">
      {questions.map((q, i) => (
        <div key={i} className="rounded-2xl border border-line bg-card p-4">
          <p style={{ fontWeight: 700, fontSize: 13, margin: 0 }}>{q.q}</p>
          {hints[i] && q.hint && (
            <p style={{ fontSize: 12, background: "var(--color-paper)", border: "1px solid var(--color-line)", padding: 8, borderRadius: 8, marginTop: 8 }}>
              Hint: {q.hint}
            </p>
          )}
          {revealed[i] && q.answer && (
            <p style={{ fontSize: 12, background: "var(--color-paper)", border: "1px solid var(--color-line)", padding: 8, borderRadius: 8, marginTop: 8 }}>
              Answer: {q.answer}
            </p>
          )}
          <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
            {q.hint && (
              <button
                type="button"
                onClick={() => setHints((h) => ({ ...h, [i]: !h[i] }))}
                className="tag"
                aria-pressed={Boolean(hints[i])}
              >
                {hints[i] ? "Hide hint" : "Hint"}
              </button>
            )}
            {q.answer && (
              <button
                type="button"
                onClick={() => setRevealed((r) => ({ ...r, [i]: !r[i] }))}
                className="tag"
                aria-pressed={Boolean(revealed[i])}
              >
                {revealed[i] ? "Hide answer" : "Show answer"}
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function FilesPage() {
  const router = useRouter();
  const [files, setFiles] = useState<FileRow[]>([]);
  const [error, setError] = useState("");
  const [askingFileId, setAskingFileId] = useState("");
  const pendingAsk = useRef<{ fileId: string; agentId: string; conversationId: string; message: string; turnId: string } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [openPreview, setOpenPreview] = useState<string | null>(null);
  const [activeStudy, setActiveStudy] = useState<Record<string, string | null>>({});
  const [studyData, setStudyData] = useState<Record<string, StudyData>>({});
  const [studyLoading, setStudyLoading] = useState<Record<string, boolean>>({});
  const [studyErrors, setStudyErrors] = useState<Record<string, string>>({});
  const [fileToDelete, setFileToDelete] = useState<FileRow | null>(null);
  const [deletingFile, setDeletingFile] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const response = await workspaceFetch("/api/files");
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : data.error?.message ?? "Could not load your files.");
      setFiles(data.files ?? []);
      setLoadError("");
    } catch {
      setLoadError("We couldn't load your files.");
    } finally {
      setLoadingFiles(false);
    }
  }, []);

  async function askAgent(file: FileRow) {
    if (askingFileId) return;
    setAskingFileId(file.id);
    setError("");
    const message = `Please review the attached file “${file.name}”. Explain its key contents and answer with useful next steps. Use the file as your source and cite its name.`;
    try {
      let draft = pendingAsk.current;
      if (!draft || draft.fileId !== file.id) {
        let rosterResponse = await workspaceFetch("/api/agents?view=roster", { cache: "no-store" });
        if (!rosterResponse.ok) throw new Error("Could not load your agents.");
        let roster: { agents: { id: string; template: string }[] } = await rosterResponse.json();
        let coach = roster.agents.find((agent) => agent.template === "study-coach");
        if (!coach) {
          const setup = await workspaceFetch("/api/agents/ensure", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ goals: ["Study support"] }),
          });
          if (!setup.ok) throw new Error("Could not prepare Study Coach.");
          rosterResponse = await workspaceFetch("/api/agents?view=roster", { cache: "no-store" });
          if (!rosterResponse.ok) throw new Error("Could not load Study Coach.");
          roster = await rosterResponse.json();
          coach = roster.agents.find((agent) => agent.template === "study-coach");
        }
        if (!coach) throw new Error("Study Coach is unavailable. Try again.");
        const conversationResponse = await workspaceFetch("/api/conversations", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agentId: coach.id }),
        });
        if (!conversationResponse.ok) throw new Error("Could not start an agent conversation.");
        const { conversation }: { conversation: { id: string } } = await conversationResponse.json();
        draft = { fileId: file.id, agentId: coach.id, conversationId: conversation.id, message, turnId: crypto.randomUUID() };
        pendingAsk.current = draft;
      }

      const response = await submitConversationTurn(draft.conversationId, { kind: "chat", message: draft.message, attachmentIds: [file.id], turnId: draft.turnId });
      if (!response.ok) {
        const data: { error?: { message?: string } } = await response.json().catch(() => ({}));
        throw new Error(data.error?.message ?? "Could not send this file to Study Coach.");
      }
      pendingAsk.current = null;
      router.push(`/app/agents?${new URLSearchParams({ agent: draft.agentId, conversation: draft.conversationId })}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not ask an agent about this file.");
    } finally {
      setAskingFileId("");
    }
  }

  useEffect(() => {
    void load();
  }, [load]);

  async function uploadFile(f?: File) {
    if (!f) return;
    setError("");
    setUploading(true);
    const fd = new FormData();
    fd.append("file", f);
    try {
      const res = await workspaceFetch("/api/files", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : data.error?.message ?? "Upload failed. Please try again.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function upload(e: React.ChangeEvent<HTMLInputElement>) {
    void uploadFile(e.target.files?.[0]);
  }

  function handleDrop(e: React.DragEvent<HTMLElement>) {
    e.preventDefault();
    setDraggingFile(false);
    void uploadFile(e.dataTransfer.files?.[0]);
  }

  async function handleConfirmDelete() {
    if (!fileToDelete) return;
    setDeletingFile(true);
    try {
      await workspaceFetch(`/api/files/${fileToDelete.id}`, { method: "DELETE" });
      setFileToDelete(null);
      load();
    } finally {
      setDeletingFile(false);
    }
  }

  async function loadStudy(id: string, action: StudyAction) {
    const cacheKey = `${id}:${action}`;
    if (studyLoading[cacheKey]) return;
    setStudyLoading((current) => ({ ...current, [cacheKey]: true }));
    setStudyErrors((current) => ({ ...current, [cacheKey]: "" }));
    try {
      const response = isDesktopWorkspace() ? await submitDesktopFeature({ kind: "file_study", fileId: id, action, turnId: crypto.randomUUID() }) : await workspaceFetch(`/api/files/${id}/study`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error?.message ?? "Study material could not be generated. Please retry.");
      setStudyData((current) => ({ ...current, [cacheKey]: data }));
    } catch (cause) {
      setStudyErrors((current) => ({ ...current, [cacheKey]: cause instanceof Error ? cause.message : "Study material could not be generated. Please retry." }));
    } finally {
      setStudyLoading((current) => ({ ...current, [cacheKey]: false }));
    }
  }

  async function toggleStudy(id: string, action: StudyAction) {
    const current = activeStudy[id];
    if (current === action) {
      setActiveStudy((s) => ({ ...s, [id]: null }));
      return;
    }
    setActiveStudy((s) => ({ ...s, [id]: action }));
    const cacheKey = `${id}:${action}`;
    if (!studyData[cacheKey] && !studyLoading[cacheKey]) await loadStudy(id, action);
  }

  async function togglePreview(id: string) {
    if (openPreview === id) {
      setOpenPreview(null);
      return;
    }
    if (!previews[id]) {
      const res = await workspaceFetch(`/api/files/${id}`);
      const d = await res.json();
      setPreviews((p) => ({ ...p, [id]: d.file?.textContent ?? "No extracted text available." }));
    }
    setOpenPreview(id);
  }

  async function reprocessFile(id: string) {
    setError("");
    setPreviews((current) => ({ ...current, [id]: "Re-extracting readable text from this PDF…" }));
    try {
      const response = await workspaceFetch(`/api/files/${id}`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : data.error?.message ?? "Could not re-extract this file.");
      const preview = await workspaceFetch(`/api/files/${id}`);
      const previewData = await preview.json();
      setPreviews((current) => ({ ...current, [id]: previewData.file?.textContent ?? "No readable text was found in this PDF." }));
      setOpenPreview(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not re-extract this file.");
    }
  }

  return (
    <>
      <div className="page-head files-page-head">
        <div>
          <h1>Files & notes</h1>
          <p>Keep your study materials together and give your agents useful context.</p>
        </div>
        <button type="button" className="button primary sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
          {uploading ? "Uploading…" : "Upload a file"}
        </button>
      </div>

      <input ref={fileInputRef} className="file-input-hidden" type="file" onChange={upload} accept=".pdf,.txt,.md,.docx" aria-label="Choose a study file to upload" />

      <section
        className={`files-dropzone${draggingFile ? " is-over" : ""}${uploading ? " is-uploading" : ""}`}
        aria-label="Upload study materials"
        onDragEnter={(e) => { e.preventDefault(); setDraggingFile(true); }}
        onDragOver={(e) => { e.preventDefault(); setDraggingFile(true); }}
        onDragLeave={(e) => { e.preventDefault(); if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDraggingFile(false); }}
        onDrop={handleDrop}
      >
        <div className="files-dropzone-icon" aria-hidden="true">↥</div>
        <h2>{uploading ? "Uploading your file…" : draggingFile ? "Drop to upload" : "Add notes and study materials"}</h2>
        <p>{uploading ? "Keep this page open while we add it to your workspace." : "Drag a file here, or choose one from your device."}</p>
        <p className="text-sm text-muted">Extraction, OCR and search indexing run on the workspace service. Indexing may use its OpenAI embedding connection. Study actions use your saved Mac AI connection in the desktop app.</p>
        <button type="button" className="button secondary sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
          Browse files
        </button>
        <span className="files-dropzone-meta">PDF, TXT, MD or DOCX <span aria-hidden="true">·</span> up to 10 MB</span>
      </section>

      {error && <p className="files-error" role="alert">{error}</p>}

      <section className="panel files-list-panel">
        <div className="panel-head">
          <h2>Recent files</h2>
          <span className="tag">{files.length} files</span>
        </div>
        {loadingFiles && <p className="files-list-message">Loading your files…</p>}
        {!loadingFiles && loadError && <div className="files-list-message"><span>{loadError}</span><button type="button" className="files-retry" onClick={() => void load()}>Try again</button></div>}
        {!loadingFiles && !loadError && files.length === 0 && <div className="files-empty-state"><strong>No files yet</strong><span>Your uploaded notes and study materials will show up here.</span></div>}

        {!loadError && files.map((f) => {
          const [label, color] = ext(f.name);
          const activeAction = activeStudy[f.id];
          const currentStudy = activeAction ? studyData[f.id + ":" + activeAction] : undefined;
          const needsOcr = f.failureReason === "EMPTY_TEXT";

          return (
            <div key={f.id} style={{ borderBottom: "1px solid var(--color-line)", paddingBottom: 16, marginBottom: 16 }}>
              <div className="list-row" style={{ borderBottom: 0, paddingBottom: 6 }}>
                <div className={`agent-icon ${color}`} style={{ margin: 0, fontSize: 11, fontWeight: 800 }}>{label}</div>
                <div className="grow">
                  <b>{f.name}</b>
                  <small>{fmt(f.size)} · {needsOcr ? "scanned PDF" : f.status}</small>
                </div>
                <span className="tag">{needsOcr ? "OCR needed" : f.status}</span>
              </div>

              {needsOcr && (
                <p className="files-list-message">This PDF is image-only. Run OCR to extract text for preview and study tools.</p>
              )}
              <div className="file-actions" role="group" aria-label={`Actions for ${f.name}`}>
                {f.storageKey && <a className="file-action" href={`/api/files/${f.id}?download=1`} download={f.name}>Download</a>}
                {needsOcr ? (
                  <button type="button" className="file-action file-action-primary" onClick={() => void reprocessFile(f.id)}>Run OCR</button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => togglePreview(f.id)}
                      className="file-action"
                      aria-pressed={openPreview === f.id}
                    >
                      {openPreview === f.id ? "Close preview" : "Preview"}
                    </button>
                    {studyActions.map(({ action, label }) => (
                      <button
                        key={action}
                        type="button"
                        onClick={() => toggleStudy(f.id, action)}
                        className="file-action"
                        aria-pressed={activeAction === action}
                        disabled={Boolean(studyLoading[`${f.id}:${action}`])}
                      >
                        {studyLoading[`${f.id}:${action}`] ? action === "summarize" ? "Summarizing…" : action === "flashcards" ? "Making cards…" : "Making quiz…" : label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="file-action file-action-primary"
                      onClick={() => void askAgent(f)}
                      disabled={Boolean(askingFileId) || f.status !== "ready"}
                    >
                      {askingFileId === f.id ? "Sending to Study Coach…" : "Ask an agent"}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setFileToDelete(f)}
                  aria-label={`Delete ${f.name}`}
                  className="file-action file-action-danger"
                >
                  Delete
                </button>
              </div>

              {openPreview === f.id && (
                <div style={{ marginTop: 10, marginLeft: 46, padding: 12, background: "var(--color-paper)", borderRadius: 12, border: "1px solid var(--color-line)" }}>
                  {isUnreadablePreview(previews[f.id] ?? "") ? (
                    <div>
                      <p style={{ fontSize: 12, color: "var(--color-ink)", margin: "0 0 10px" }}>
                        This PDF needs a clean text extraction before it can be previewed or used by your study tools.
                      </p>
                      <button type="button" className="file-action" onClick={() => void reprocessFile(f.id)}>
                        Repair preview
                      </button>
                    </div>
                  ) : (
                    <p style={{ fontSize: 12, color: "var(--color-ink)", whiteSpace: "pre-wrap", maxHeight: 200, overflowY: "auto", margin: 0 }}>
                      {previews[f.id] || "Loading preview…"}
                    </p>
                  )}
                </div>
              )}

              {activeAction && (
                <div style={{ marginLeft: 46 }}>
                  {!currentStudy && studyLoading[`${f.id}:${activeAction}`] && <p role="status" aria-live="polite" className="files-list-message">{activeAction === "summarize" ? "Creating a source-grounded summary…" : activeAction === "flashcards" ? "Creating flashcards from this file…" : "Building a quiz from this file…"}</p>}
                  {!currentStudy && studyErrors[`${f.id}:${activeAction}`] && <div className="files-list-message" role="alert"><span>{studyErrors[`${f.id}:${activeAction}`]}</span><button type="button" className="files-retry" disabled={Boolean(studyLoading[`${f.id}:${activeAction}`])} onClick={() => void loadStudy(f.id, activeAction as StudyAction)}>Try again</button></div>}
                  {currentStudy?.mode === "unavailable" && <p className="files-list-message" role="status">{currentStudy.summary ?? "This file does not have enough extracted text yet. Run OCR or upload a text version before using study tools."}</p>}
                  {currentStudy && currentStudy.mode !== "unavailable" && <>
                  {activeAction === "summarize" && (
                    <div style={{ marginTop: 10, padding: 14, background: "var(--color-paper)", borderRadius: 14, border: "1px solid var(--color-line)" }}>
                      <p style={{ fontSize: 13, fontWeight: 700, margin: "0 0 6px" }}>Key Summary <span className="tag" style={{ marginLeft: 6 }}>{studyModeLabel(currentStudy.mode)}</span></p>
                      <p style={{ fontSize: 13, margin: "0 0 10px", lineHeight: 1.5 }}>{currentStudy.summary}</p>
                      {currentStudy.points && currentStudy.points.length > 0 && (
                        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--color-ink)", lineHeight: 1.6 }}>
                          {currentStudy.points.map((pt, idx) => (
                            <li key={idx}>{pt}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {activeAction === "flashcards" && (
                    <><span className="tag" style={{ marginLeft: 0 }}>{studyModeLabel(currentStudy.mode)}</span><FlashcardDeck cards={currentStudy.cards ?? []} /></>
                  )}

                  {activeAction === "quiz" && (
                    <><span className="tag" style={{ marginLeft: 0 }}>{studyModeLabel(currentStudy.mode)}</span><QuizDeck questions={currentStudy.quiz ?? []} /></>
                  )}
                  </>}
                </div>
              )}
            </div>
          );
        })}
      </section>

      <ConfirmDialog
        isOpen={Boolean(fileToDelete)}
        onClose={() => setFileToDelete(null)}
        onConfirm={handleConfirmDelete}
        title={`Delete "${fileToDelete?.name}"?`}
        description="Are you sure you want to delete this file? This will permanently remove it from your workspace, lecture context, and flashcard sets."
        confirmText="Delete File"
        cancelText="Cancel"
        variant="danger"
        loading={deletingFile}
      />
    </>
  );
}
