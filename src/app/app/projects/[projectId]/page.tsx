"use client";
import { workspaceFetch } from "@/lib/workspace/requests";
import { useEffect, useState, useCallback, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/Dialog";
import Dropdown from "@/components/Dropdown";

type Task = { id: string; title: string; status: string; priority: string };
type Milestone = { id: string; title: string; status: string; dueDate: string | null; tasks: { id: string; status: string }[] };
type Risk = { id: string; title: string; severity: string; status: string; note: string };
type Agent = { id: string; name: string; template: string };
type Project = {
  id: string;
  name: string;
  description: string;
  type: string;
  status: string;
  linkedAgentIds: string[];
  members: string[];
  tasks: Task[];
  milestones: Milestone[];
  risks: Risk[];
};

export default function ProjectDetailPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newMilestone, setNewMilestone] = useState("");
  const [newRisk, setNewRisk] = useState("");
  const [loading, setLoading] = useState(true);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [pRes, aRes] = await Promise.all([
        workspaceFetch(`/api/projects/${projectId}`),
        workspaceFetch("/api/agents"),
      ]);
      if (pRes.ok) {
        const pData = await pRes.json();
        setProject(pData.project);
      }
      if (aRes.ok) {
        const aData = await aRes.json();
        setAgents(aData.agents ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  async function toggleTask(t: Task) {
    const nextStatus = t.status === "completed" ? "todo" : "completed";
    await workspaceFetch("/api/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: t.id, status: nextStatus }),
    });
    load();
  }

  async function addTask() {
    if (!newTaskTitle.trim()) return;
    await workspaceFetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newTaskTitle,
        projectId,
        priority: "medium",
      }),
    });
    setNewTaskTitle("");
    load();
  }

  async function addMilestone() {
    if (!newMilestone.trim()) return;
    await workspaceFetch(`/api/projects/${projectId}/milestones`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newMilestone.trim() }),
    });
    setNewMilestone("");
    load();
  }

  async function toggleMilestone(m: Milestone) {
    await workspaceFetch(`/api/projects/${projectId}/milestones`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: m.id, status: m.status === "completed" ? "todo" : "completed" }),
    });
    load();
  }

  async function addRisk() {
    if (!newRisk.trim()) return;
    await workspaceFetch(`/api/projects/${projectId}/risks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newRisk.trim() }),
    });
    setNewRisk("");
    load();
  }

  async function resolveRisk(r: Risk) {
    await workspaceFetch(`/api/projects/${projectId}/risks`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: r.id, status: r.status === "open" ? "resolved" : "open" }),
    });
    load();
  }

  async function updateStatus(status: string) {
    await workspaceFetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    load();
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    try {
      await workspaceFetch(`/api/projects/${projectId}`, { method: "DELETE" });
      router.push("/app/projects");
    } finally {
      setDeleting(false);
      setShowDeleteModal(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-8 animate-pulse">
        <div className="h-4 w-28 bg-neutral-200 dark:bg-neutral-800 rounded mb-6" />
        <div className="h-8 w-64 bg-neutral-200 dark:bg-neutral-800 rounded mb-3" />
        <div className="h-4 w-48 bg-neutral-200 dark:bg-neutral-800 rounded mb-8" />
        <div className="rounded-3xl border border-line bg-card p-6 h-64" />
      </main>
    );
  }
  if (!project) {
    return (
      <main className="mx-auto max-w-md p-12 text-center">
        <div className="text-3xl mb-2">▣</div>
        <h2 className="text-lg font-bold">Project not found</h2>
        <p className="text-sm text-muted mt-1">This project may have been removed or archived.</p>
        <Link href="/app/projects" className="button primary mt-4 inline-flex">
          Back to Projects
        </Link>
      </main>
    );
  }

  const agentMap = new Map<string, string>();
  agents.forEach((a) => {
    agentMap.set(a.id, a.name);
    agentMap.set(a.template, a.name);
  });

  const linked: string[] = Array.isArray(project.linkedAgentIds) ? project.linkedAgentIds : [];
  const linkedNames = linked.map((id) => agentMap.get(id) || id);
  const tasks = project.tasks ?? [];
  const done = tasks.filter((t) => t.status === "completed");
  const todo = tasks.filter((t) => t.status !== "completed");
  const pct = tasks.length ? Math.round((done.length / tasks.length) * 100) : 0;

  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <Link href="/app/projects" className="text-sm underline">← Back to projects</Link>
        <button
          type="button"
          onClick={() => setShowDeleteModal(true)}
          className="link-danger"
        >
          Delete project
        </button>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
        <div>
          <h1 className="text-3xl font-extrabold" style={{ margin: 0 }}>{project.name}</h1>
          <p className="text-sm text-muted" style={{ marginTop: 4 }}>
            {project.type} · {tasks.length} tasks total ({done.length} completed)
          </p>
        </div>

        <Dropdown
          value={project.status}
          options={[
            { value: "active", label: "Active" },
            { value: "paused", label: "Paused" },
            { value: "completed", label: "Completed" },
          ]}
          onChange={(v) => updateStatus(v)}
          label="Project status"
        />
      </div>

      <div style={{ marginTop: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
          <span>Overall Progress</span>
          <span>{pct}%</span>
        </div>
        <div style={{ width: "100%", height: 8, background: "var(--color-line)", borderRadius: 999, overflow: "hidden" }}>
          <div style={{ width: `${pct}%`, height: "100%", background: "var(--color-brand)", transition: "width 0.3s ease" }} />
        </div>
      </div>

      <p className="mt-4 text-sm" style={{ color: "var(--color-ink)", lineHeight: 1.6 }}>
        {project.description || "No description set. Ask Project Guide to help outline your milestone objectives."}
      </p>

      <section className="panel" style={{ marginTop: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <p className="font-bold" style={{ margin: 0 }}>Project Milestones & Tasks</p>
          <span className="tag">{todo.length} remaining</span>
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          <input
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addTask()}
            placeholder="Add milestone task to this project…"
            className="qa-control"
            style={{ flex: 1 }}
          />
          <button onClick={addTask} className="button sm">
            + Add
          </button>
        </div>

        {tasks.length === 0 ? (
          <p className="text-sm text-muted">No milestones yet. Add one above or ask Project Guide.</p>
        ) : (
          <div className="space-y-2">
            {tasks.map((t) => (
              <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--color-line)" }}>
                <button
                  onClick={() => toggleTask(t)}
                  className={`check${t.status === "completed" ? " done" : ""}`}
                  type="button"
                >
                  {t.status === "completed" ? "✓" : ""}
                </button>
                <span style={{ fontSize: 13, textDecoration: t.status === "completed" ? "line-through" : "none", color: t.status === "completed" ? "var(--color-muted)" : "inherit" }}>
                  {t.title}
                </span>
                <span className="tag" style={{ marginLeft: "auto" }}>
                  {t.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel" style={{ marginTop: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <p className="font-bold" style={{ margin: 0 }}>Milestones</p>
          <span className="tag">{(project.milestones ?? []).filter((m) => m.status !== "completed").length} open</span>
        </div>
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          <label className="sr-only" htmlFor="new-milestone">New milestone</label>
          <input
            id="new-milestone"
            value={newMilestone}
            onChange={(e) => setNewMilestone(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addMilestone()}
            placeholder="Add a milestone…"
            className="qa-control"
            style={{ flex: 1 }}
          />
          <button onClick={addMilestone} className="button sm">
            + Add
          </button>
        </div>
        {(project.milestones ?? []).length === 0 ? (
          <p className="text-sm text-muted">No milestones yet. Break the project into phases above.</p>
        ) : (
          <div className="space-y-2">
            {(project.milestones ?? []).map((m) => {
              const done = m.tasks.filter((t) => t.status === "completed").length;
              return (
                <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--color-line)" }}>
                  <button
                    onClick={() => toggleMilestone(m)}
                    className={`check${m.status === "completed" ? " done" : ""}`}
                    type="button"
                    aria-label={`Toggle ${m.title}`}
                  >
                    {m.status === "completed" ? "✓" : ""}
                  </button>
                  <span style={{ fontSize: 13, textDecoration: m.status === "completed" ? "line-through" : "none", color: m.status === "completed" ? "var(--color-muted)" : "inherit" }}>
                    {m.title}
                  </span>
                  <span className="tag" style={{ marginLeft: "auto" }}>
                    {m.tasks.length ? `${done}/${m.tasks.length} tasks` : m.status}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="panel" style={{ marginTop: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <p className="font-bold" style={{ margin: 0 }}>Risks</p>
          <span className="tag">{(project.risks ?? []).filter((r) => r.status === "open").length} open</span>
        </div>
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          <label className="sr-only" htmlFor="new-risk">New risk</label>
          <input
            id="new-risk"
            value={newRisk}
            onChange={(e) => setNewRisk(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addRisk()}
            placeholder="Flag a risk (scope, deadline, dependency)…"
            className="qa-control"
            style={{ flex: 1 }}
          />
          <button onClick={addRisk} className="button sm">
            + Add
          </button>
        </div>
        {(project.risks ?? []).length === 0 ? (
          <p className="text-sm text-muted">No risks flagged. Project Guide can help spot them — but only you mark them resolved.</p>
        ) : (
          <div className="space-y-2">
            {(project.risks ?? []).map((r) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--color-line)" }}>
                <span style={{ fontSize: 13, textDecoration: r.status !== "open" ? "line-through" : "none" }}>{r.title}</span>
                <span className="tag">{r.severity}</span>
                <button onClick={() => resolveRisk(r)} className="tag" style={{ marginLeft: "auto" }}>
                  {r.status === "open" ? "Resolve" : "Reopen"}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="panel" style={{ marginTop: 16 }}>
        <p className="font-bold">Linked agents</p>
        <p className="text-sm text-muted">
          {linkedNames.length ? linkedNames.join(", ") : "No agents linked yet. Link Project Guide or Code Mentor from the Projects directory."}
        </p>
      </div>

      <ConfirmDialog
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleConfirmDelete}
        title={`Delete "${project.name}"?`}
        description="Are you sure you want to delete this project? All associated milestones, checklists, and agent bindings will be permanently deleted."
        confirmText="Delete Project"
        cancelText="Cancel"
        variant="danger"
        loading={deleting}
      />
    </main>
  );
}
