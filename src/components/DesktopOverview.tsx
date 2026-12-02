"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { workspaceFetch } from "@/lib/workspace/requests";
import { ClassroomDashboard } from "@/components/ClassroomDashboard";
import { FocusTask } from "@/components/FocusTask";
import { QuickCapture } from "@/components/QuickCapture";
import { Recommendations } from "@/components/Recommendations";

const taskSchema = z.object({ id: z.string(), title: z.string(), priority: z.string(), status: z.string(), dueDate: z.string().nullable() });
const projectSchema = z.object({ id: z.string(), name: z.string(), type: z.string(), tasks: z.array(z.object({ status: z.string() })) });
const overviewSchema = z.object({
  profile: z.object({ name: z.string() }), tasks: z.array(taskSchema), projects: z.array(projectSchema),
  agents: z.array(z.object({ id: z.string(), template: z.string() })),
  applications: z.array(z.object({ status: z.string() })),
  files: z.array(z.object({ id: z.string(), name: z.string(), status: z.string(), size: z.number() })),
  notes: z.array(z.object({ name: z.string() })),
  approvals: z.array(z.object({ id: z.string(), title: z.string(), description: z.string() })),
  activity: z.array(z.object({ id: z.string(), action: z.string(), createdAt: z.string() })),
  classroom: z.object({ connected: z.boolean() }),
});
type Overview = z.infer<typeof overviewSchema> & { loadedAt: number };
const monthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export default function DesktopOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");

  async function load(signal?: AbortSignal) {
    try {
      const paths = ["/api/profile", "/api/tasks?take=20", "/api/projects?take=3&view=overview", "/api/agents?view=roster", "/api/applications", "/api/files?take=5&view=overview", "/api/files?take=3&view=overview&mimeType=text%2Fmarkdown", "/api/approvals?status=pending&take=5", "/api/activity?take=4", "/api/integrations/classroom"];
      const responses = await Promise.all(paths.map(path => workspaceFetch(path, { cache: "no-store", signal })));
      if (responses.some(response => !response.ok)) throw new Error("Some workspace data could not be loaded.");
      const bodies: unknown[] = await Promise.all(responses.map(response => response.json()));
      const [profile, tasks, projects, agents, applications, files, notes, approvals, activity, classroom] = bodies;
      const parsed = overviewSchema.parse({
        profile: z.object({ user: z.object({ name: z.string() }) }).parse(profile).user,
        tasks: z.object({ tasks: z.array(taskSchema) }).parse(tasks).tasks,
        projects: z.object({ projects: z.array(projectSchema) }).parse(projects).projects,
        agents: z.object({ agents: z.array(z.object({ id: z.string(), template: z.string() })) }).parse(agents).agents.slice(0, 6),
        applications: z.object({ applications: z.array(z.object({ status: z.string() })) }).parse(applications).applications,
        files: z.object({ files: z.array(z.object({ id: z.string(), name: z.string(), status: z.string(), size: z.number() })) }).parse(files).files,
        notes: z.object({ files: z.array(z.object({ name: z.string(), mimeType: z.string() })) }).parse(notes).files.filter(file => file.mimeType === "text/markdown"),
        approvals: z.object({ approvals: z.array(z.object({ id: z.string(), title: z.string(), description: z.string() })) }).parse(approvals).approvals,
        activity: z.object({ activity: z.array(z.object({ id: z.string(), action: z.string(), createdAt: z.string() })) }).parse(activity).activity,
        classroom,
      });
      if (!signal?.aborted) { setData({ ...parsed, loadedAt: Date.now() }); setError(""); }
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Workspace data could not be loaded.");
    }
  }

  useEffect(() => { const controller = new AbortController(); queueMicrotask(() => { if (!controller.signal.aborted) void load(controller.signal); }); return () => controller.abort(); }, []);
  if (error) return <main className="p-8" role="alert"><h1>Overview unavailable</h1><p>{error}</p><button className="button secondary" onClick={() => void load()}>Try again</button></main>;
  if (!data) return <main className="p-8" aria-live="polite">Loading your workspace…</main>;

  const now = data.loadedAt;
  const activeTasks = data.tasks.filter(task => !["completed", "cancelled"].includes(task.status));
  const focus = activeTasks.slice(0, 4);
  const overdue = data.tasks.filter(task => task.dueDate && !["completed", "cancelled"].includes(task.status) && Date.parse(task.dueDate) < now).slice(0, 3);
  const deadlines = data.tasks.filter(task => task.dueDate && task.status !== "completed").sort((a, b) => Date.parse(a.dueDate!) - Date.parse(b.dueDate!)).slice(0, 3);
  const studyCoach = data.agents.find(agent => agent.template === "study-coach") ?? data.agents[0];
  const steps = [data.files.length > 0, data.tasks.length > 0, data.projects.length > 0];
  const completed = steps.filter(Boolean).length;
  const first = data.profile.name.trim().split(/\s+/)[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return <>
    <div className="welcome student-home-intro"><div><p className="student-home-greeting">{first ? `${greeting}, ${first}` : greeting}</p><h1>What’s your next step?</h1><p>What needs your attention today?</p></div><div className="date-pill">{new Date().toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div></div>
    <ClassroomDashboard studyCoachId={studyCoach?.id} isConnected={data.classroom.connected} />
    {!data.classroom.connected && <p style={{ fontSize: 12, color: "var(--color-muted)", margin: "8px 0 0" }}><Link href="/app/settings/integrations">Connect Google Classroom</Link> to pull courses and deadlines here.</p>}
    <section className="student-mission-card" aria-labelledby="mission-heading"><div><span className="student-home-kicker">Your next useful step</span><h2 id="mission-heading">{overdue.length ? `Start with ${overdue[0].title}` : deadlines.length ? `Prepare for ${deadlines[0].title}` : data.projects.length ? `Move ${data.projects[0].name} forward` : data.notes.length ? `Continue ${data.notes[0].name.replace(/\.md$/, "")}` : "Tell VidyaSarthi what you want to finish"}</h2><p>{overdue.length ? "This is overdue. VidyaSarthi can help you break it into a smaller recovery plan." : deadlines.length ? "Use your course context to make a focused plan before the deadline arrives." : data.notes.length ? "Turn your latest note into a quiz, revision session, or next action." : "Ask about an exam, assignment, project, or internship and turn it into an actionable plan."}</p></div><Link href={studyCoach ? `/app/agents/${studyCoach.id}?q=${encodeURIComponent(overdue[0]?.title ?? deadlines[0]?.title ?? (data.notes[0] ? `Turn my note ${data.notes[0].name} into a study plan` : "Help me choose my next student priority"))}` : "/app/agents"} className="button primary-orange">Make a plan ↗</Link></section>
    {data.approvals.length > 0 && <section className="panel" style={{ margin: "16px 0", borderColor: "var(--color-brand)" }}><div className="panel-head"><h2>Waiting for approval ({data.approvals.length})</h2><Link href="/app/approvals">Review all →</Link></div>{data.approvals.map(item => <div className="focus" key={item.id}><div className="focus-body"><b>{item.title}</b><p>{item.description.slice(0, 100)}</p></div><Link href="/app/approvals">Review →</Link></div>)}</section>}
    {completed === 3 ? <p style={{ fontSize: 12, color: "#2d6325", margin: "16px 0 0" }}>✓ Workspace setup complete — files, coach, and project ready.</p> :
      <section className="panel" style={{ margin: "16px 0", background: "linear-gradient(to right, var(--color-paper), #faf7f2)", borderRadius: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          <div><span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-muted)" }}>Workspace Setup</span><h2 style={{ fontSize: 16, fontWeight: 800, margin: "2px 0 0" }}>Getting Started Checklist</h2></div>
          <span className="tag" style={{ background: "#fef3c7", color: "#92400e", fontWeight: 700, fontSize: 11 }}>{completed} of 3 completed</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
          {[
            { href: "/app/files", title: "Upload Course Notes", description: "Attach lecture PDFs or slides for RAG.", done: steps[0] },
            { href: "/app/agents", title: "Consult Study Coach", description: "Ask questions and get study plans.", done: steps[1] },
            { href: "/app/projects/new", title: "Create Major Project", description: "Break project down into milestones.", done: steps[2] },
          ].map((step, index) => <Link href={step.href} key={step.href} style={{ textDecoration: "none", color: "inherit" }}><div style={{ padding: 12, borderRadius: 12, border: "1px solid var(--color-line)", background: step.done ? "var(--color-bg)" : "white", opacity: step.done ? 0.75 : 1 }}><div style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ fontSize: 14, color: step.done ? "#2d6325" : "var(--color-muted)" }}>{step.done ? "✓" : "○"}</span><b style={{ fontSize: 13, textDecoration: step.done ? "line-through" : "none" }}>{index + 1}. {step.title}</b></div><p style={{ fontSize: 11, color: "var(--color-muted)", margin: "4px 0 0 22px" }}>{step.description}</p></div></Link>)}
        </div>
      </section>}
    <div className="columns"><section className="panel"><div className="panel-head"><h2>Today&apos;s focus</h2><Link href="/app/tasks">View all tasks →</Link></div>{focus.length ? focus.map(task => <FocusTask key={task.id} id={task.id} title={task.title} priority={task.priority} status={task.status} dueLabel={task.dueDate ? new Date(task.dueDate).toLocaleDateString() : null} />) : <p>Nothing due. Add a task or ask Study Coach for a plan.</p>}</section><section className="panel"><div className="panel-head"><h2>Upcoming deadlines</h2><Link href="/app/tasks">Calendar →</Link></div>{!overdue.length && !deadlines.length && <p>No dated tasks. Add due dates in the planner.</p>}{overdue.map(task => <div className="deadline" key={task.id}><div><b>Overdue: {task.title}</b><span>Was due {new Date(task.dueDate!).toLocaleDateString()} · <Link href="/app/tasks">Reschedule →</Link></span></div></div>)}{deadlines.map(task => { const date = new Date(task.dueDate!); return <div className="deadline" key={task.id}><div className="deadline-date">{monthNames[date.getMonth()]}<br/><b>{date.getDate()}</b></div><div><b>{task.title}</b><span>Due {date.toLocaleDateString()}</span></div></div>; })}</section></div>
    <section className="panel" style={{ marginTop: 18 }}><div className="panel-head"><h2>Active projects</h2><Link href="/app/projects">View projects →</Link></div>{data.projects.length ? data.projects.slice(0, 2).map(project => { const percent = project.tasks.length ? Math.round(project.tasks.filter(task => task.status === "completed").length / project.tasks.length * 100) : 0; return <Link key={project.id} href={`/app/projects/${project.id}`} className="project"><div><h3>{project.name}</h3><p>{project.type} · {project.tasks.filter(task => task.status !== "completed").length} tasks remaining</p><div className="bar"><i style={{ width: `${percent}%` }}/></div></div><b>{percent}%</b></Link>; }) : <p>No projects yet — add your major project.</p>}</section>
    <section className="panel" style={{ margin: "16px 0" }}><div className="panel-head"><h2>Quick capture</h2></div><QuickCapture /></section>
    <section className="panel" style={{ margin: "16px 0" }}><div className="panel-head"><h2>Top priorities</h2><span style={{ fontSize: 11, color: "var(--color-muted)" }}>Suggested by your workspace</span></div><Recommendations compact /></section>
    <section className="panel" style={{ marginTop: 18 }}><div className="panel-head"><h2>Recent activity</h2><Link href="/app/files">Open files & notes →</Link></div>{!data.activity.length && !data.files.length && <p>Upload notes and Study Coach will build your first plan here.</p>}{data.activity.map(event => <div className="focus" key={event.id}><div className="focus-body"><b>{event.action.replace(/_/g, " ")}</b><p>{new Date(event.createdAt).toLocaleString()}</p></div></div>)}{data.files.slice(0, 2).map(file => <div className="focus" key={file.id}><div className="agent-icon yellow">◒</div><div className="focus-body"><b>{file.name}</b><p>{file.status} · {Math.round(file.size / 1024)} KB</p></div><Link href="/app/files">Open →</Link></div>)}</section>
  </>;
}
