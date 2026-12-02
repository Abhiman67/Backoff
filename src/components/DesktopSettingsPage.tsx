"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { workspaceFetch } from "@/lib/workspace/requests";
import { NotificationPreferences } from "@/components/NotificationPreferences";
import { PauseAllRoutines } from "@/components/PauseAllRoutines";

const settingsSchema = z.object({
  profile: z.object({ user: z.object({ name: z.string(), email: z.string(), profile: z.object({ institution: z.string().nullable() }).nullable() }) }),
  agents: z.object({ agents: z.array(z.unknown()) }), taskCount: z.number(),
  usage: z.object({ plan: z.string(), files: z.number() }),
});
type SettingsData = z.infer<typeof settingsSchema>;
const taskPageSchema = z.object({ tasks: z.array(z.unknown()), nextCursor: z.string().nullable() });

async function countTasks(signal?: AbortSignal) {
  let count = 0;
  let cursor: string | null = null;
  let firstPage = true;
  do {
    const query = new URLSearchParams({ take: "100" });
    if (firstPage) query.set("view", "count");
    if (cursor) query.set("cursor", cursor);
    const response = await workspaceFetch(`/api/tasks?${query}`, { cache: "no-store", signal });
    if (!response.ok) throw new Error("Task count could not be loaded.");
    const body: unknown = await response.json();
    const total = z.object({ count: z.number().int().nonnegative() }).safeParse(body);
    if (total.success) return total.data.count;
    const page = taskPageSchema.parse(body);
    count += page.tasks.length;
    cursor = page.nextCursor;
    firstPage = false;
  } while (cursor);
  return count;
}

export default function DesktopSettingsPage() {
  const [data, setData] = useState<SettingsData | null>(null);
  const [error, setError] = useState("");
  async function load(signal?: AbortSignal) {
    try {
      const paths = ["/api/profile", "/api/agents?view=roster", "/api/usage"];
      const [responses, taskCount] = await Promise.all([Promise.all(paths.map(path => workspaceFetch(path, { cache: "no-store", signal }))), countTasks(signal)]);
      if (responses.some(response => !response.ok)) throw new Error("Settings data could not be loaded.");
      const bodies: unknown[] = await Promise.all(responses.map(response => response.json()));
      const parsed = settingsSchema.parse({ profile: bodies[0], agents: bodies[1], usage: bodies[2], taskCount });
      if (!signal?.aborted) { setData(parsed); setError(""); }
    } catch (cause) { if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Settings data could not be loaded."); }
  }
  useEffect(() => { const controller = new AbortController(); queueMicrotask(() => { if (!controller.signal.aborted) void load(controller.signal); }); return () => controller.abort(); }, []);
  if (error) return <main className="p-8" role="alert"><h1>Workspace Settings</h1><p>{error}</p><button className="button secondary" onClick={() => void load()}>Try again</button></main>;
  if (!data) return <main className="p-8" aria-live="polite">Loading settings…</main>;
  const user = data.profile.user;
  const cards = [
    { title: "Profile & Academic Context", desc: "Manage your name, university, degree, current semester, and career goals.", href: "/app/settings/profile", icon: "◈", color: "yellow", badge: user.profile?.institution || "Not configured" },
    { title: "Agent Memory & Knowledge", desc: "Inspect active context sharing and manage conversation retention per agent.", href: "/app/settings/memory", icon: "◎", color: "lav", badge: `${data.agents.agents.length} active agents` },
    { title: "Plan, Quotas & Usage", desc: "View your active plan, message counts, file storage, and approval metrics.", href: "/app/usage", icon: "◧", color: "blue", badge: data.usage.plan === "Student Pro" ? "pro" : "Free plan" },
    { title: "Privacy, Export & Security", desc: "Download your entire workspace data in JSON format or delete your account.", href: "/app/settings/privacy", icon: "⚿", color: "green", badge: "Privacy controls" },
    { title: "Security Activity", desc: "Review password reset and approval events recorded for your account.", href: "/app/settings/audit", icon: "◷", color: "blue", badge: "Audit log" },
    { title: "Connected Integrations", desc: "Connect live Google sync for Drive, Classroom, and Calendar. GitHub, Notion, and Gmail agent actions are preview only.", href: "/app/settings/integrations", icon: "◍", color: "peach", badge: "OAuth" },
    { title: "Background Routines", desc: "Scheduled agent checks. Pause everything instantly, or manage each routine.", href: "/app/responsibilities", icon: "◔", color: "green", badge: "Routines", action: "pause-all" },
  ];
  return <div style={{ maxWidth: 760, margin: "0 auto", paddingBottom: 40 }}>
    <div className="page-head"><div><h1>Workspace Settings</h1><p>Control your personal profile, agent memory, quotas, and privacy.</p></div></div>
    <div className="panel" style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 20 }}><div style={{ width: 50, height: 50, borderRadius: "50%", background: "#d9d4f1", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 18 }}>{user.name.slice(0, 2).toUpperCase()}</div><div className="grow"><h2 style={{ fontSize: 18, margin: "0 0 2px" }}>{user.name}</h2><p style={{ margin: 0, fontSize: 12, color: "var(--color-muted)" }}>{user.email} · {data.taskCount} tasks · {data.usage.files} files uploaded</p></div><Link href="/app/settings/profile" className="button secondary sm">Edit profile</Link></div>
    <div className="panel" style={{ marginBottom: 20 }}><h2 style={{ fontSize: 16 }}>Workspace</h2><p style={{ fontSize: 13, color: "var(--color-muted)", marginTop: 6 }}>Your personal workspace is ready for future team members and shared project access.</p></div>
    <div style={{ marginBottom: 20 }}><NotificationPreferences /></div>
    <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>{cards.map(card => <div key={card.href} className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}><div><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}><div className={`agent-icon ${card.color}`} style={{ margin: 0, fontSize: 17 }}>{card.icon}</div><span className="tag">{card.badge}</span></div><h3 style={{ fontSize: 16, margin: "0 0 6px" }}>{card.title}</h3><p style={{ fontSize: 13, color: "var(--color-muted)", margin: 0, lineHeight: 1.5 }}>{card.desc}</p></div><div style={{ marginTop: 16, display: "flex", gap: 12, alignItems: "center" }}><Link href={card.href} className="button secondary sm">Configure</Link>{"action" in card && card.action === "pause-all" && <PauseAllRoutines />}</div></div>)}</div>
  </div>;
}
