"use client";
import { workspaceFetch } from "@/lib/workspace/requests";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ConfirmDialog } from "@/components/Dialog";

type Agent = { id: string; name: string; role: string; category: string };

export default function MemorySettings() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [clearingId, setClearingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string>("");
  const [targetAgent, setTargetAgent] = useState<Agent | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    workspaceFetch("/api/agents")
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load agents. Retry to manage their conversation history.");
        const data = await response.json();
        setAgents(data.agents ?? []);
        setLoadError("");
      })
      .catch((error: unknown) => setLoadError(error instanceof Error ? error.message : "Could not load agents."));
  }, []);

  async function handleConfirmClear() {
    if (!targetAgent) return;
    const agentId = targetAgent.id;
    const agentName = targetAgent.name;
    setClearingId(agentId);
    setFeedback("");
    try {
      const listResponse = await workspaceFetch(`/api/agents/${agentId}/conversations?take=100`);
      if (!listResponse.ok) throw new Error("Could not load this agent's conversations.");
      const list = await listResponse.json();
      if (list.nextCursor) throw new Error("This agent has more than 100 conversations. Delete them from the conversation list in smaller batches.");
      for (const conversation of list.conversations ?? []) {
        const response = await workspaceFetch(`/api/conversations/${conversation.id}`, { method: "DELETE" });
        if (!response.ok) throw new Error(`Stopped after deleting some conversations. Could not delete ${conversation.title}.`);
      }
      setFeedback(`Conversation history cleared for ${agentName}.`);
      setTargetAgent(null);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not clear conversation history.");
    } finally {
      setClearingId(null);
    }
  }

  return (
    <main style={{ maxWidth: 640, margin: "0 auto", paddingBottom: 40 }}>
      {/* Settings Breadcrumb */}
      <div style={{ marginBottom: 18 }}>
        <Link href="/app/settings" className="button secondary sm">
          Settings
        </Link>
      </div>

      <div className="page-head" style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div className="agent-icon lav" style={{ width: 44, height: 44, fontSize: 20 }}>
            ◎
          </div>
          <div>
            <h1>Agent memory and context</h1>
            <p>Review the project and conversation context agents can use. Clear an agent&apos;s conversation history here.</p>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 14, margin: "0 0 6px" }}>How VidyaSarthi memory works</h3>
        <p style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>
          Agents can receive project milestones, uploaded notes, and recent conversation history as context. Clearing history deletes conversations only. It does not delete projects, files, or other workspace data. Custom instructions do not override safety and approval rules.
        </p>
      </div>

      {loadError && <p role="alert">{loadError} <button type="button" onClick={() => { setLoadError(""); workspaceFetch("/api/agents").then(async response => { if (!response.ok) throw new Error("Could not load agents."); setAgents((await response.json()).agents ?? []); }).catch(() => setLoadError("Could not load agents. Retry.")); }}>Retry</button></p>}

      {feedback && (
        <div className="panel" style={{ marginBottom: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 700, margin: 0 }}>{feedback}</p>
        </div>
      )}

      <div className="panel">
        <div className="panel-head" style={{ marginBottom: 14 }}>
          <h2>Active Agents</h2>
          <span className="tag">{agents.length} configured</span>
        </div>

        {agents.length === 0 ? (
          <p className="text-sm text-muted">No agents found.</p>
        ) : (
          <div className="space-y-3">
            {agents.map((a) => (
              <div key={a.id} className="list-row">
                <div className="grow">
                  <b style={{ fontSize: 14 }}>{a.name}</b>
                  <p style={{ fontSize: 12, color: "var(--color-muted)", margin: "2px 0 0" }}>
                    {a.role} · {a.category}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setTargetAgent(a)}
                  disabled={clearingId === a.id}
                  className="link-danger"
                >
                  {clearingId === a.id ? "Clearing…" : "Clear history"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={Boolean(targetAgent)}
        onClose={() => setTargetAgent(null)}
        onConfirm={handleConfirmClear}
        title={`Reset memory for ${targetAgent?.name}?`}
        description={`Delete up to 100 conversations belonging to ${targetAgent?.name}? This does not delete projects, files, or other workspace data.`}
        confirmText="Clear Memory"
        cancelText="Cancel"
        variant="danger"
        loading={Boolean(clearingId)}
      />
    </main>
  );
}
