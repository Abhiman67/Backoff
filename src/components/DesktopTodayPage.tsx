"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { TodayPlan } from "@/components/TodayPlan";

const taskSchema = z.object({ id: z.string(), title: z.string(), dueDate: z.string(), priority: z.string(), externalUrl: z.string().nullable().nullish().transform(value => value ?? null), subjectName: z.string().nullable().nullish().transform(value => value ?? null), projectName: z.string().nullable().nullish().transform(value => value ?? null) });
const summarySchema = z.object({
  date: z.string(), timeZone: z.string(), start: z.string(), end: z.string(), refreshedAt: z.string(),
  progress: z.object({ completed: z.number(), total: z.number() }),
  overdue: z.array(taskSchema), dueToday: z.array(taskSchema),
  sessions: z.array(z.object({ id: z.string(), title: z.string(), subjectId: z.string().nullish().transform(value => value ?? ""), scheduledFor: z.string(), durationMin: z.number(), subjectName: z.string() })),
  counts: z.object({ overdue: z.number(), dueToday: z.number(), sessions: z.number() }), calendarConnected: z.boolean().optional().default(false),
});

export default function DesktopTodayPage() {
  const [summary, setSummary] = useState<z.infer<typeof summarySchema> | null>(null);
  const [error, setError] = useState("");
  async function load(signal?: AbortSignal) {
    try {
      if (window.vidyasarthiDesktop) {
        const result = await window.vidyasarthiDesktop.today();
        if (!result.ok) throw new Error(result.error);
        const value = z.object({ state: z.string(), summary: z.unknown().optional(), error: z.string().optional() }).parse(result.value);
        if (value.state !== "ready" || !value.summary) throw new Error(value.error || "Today’s plan could not be loaded.");
        const data = summarySchema.parse(value.summary);
        if (!signal?.aborted) { setSummary(data); setError(""); }
        return;
      }
      const response = await fetch("/api/desktop/today", { cache: "no-store", signal });
      if (!response.ok) throw new Error("Today’s plan could not be loaded.");
      const value = summarySchema.parse(await response.json());
      if (!signal?.aborted) { setSummary(value); setError(""); }
    } catch (cause) { if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Today’s plan could not be loaded."); }
  }
  useEffect(() => { const controller = new AbortController(); queueMicrotask(() => { if (!controller.signal.aborted) void load(controller.signal); }); return () => controller.abort(); }, []);
  if (error) return <main className="p-8" role="alert"><h1>Today</h1><p>{error}</p><button className="button secondary" onClick={() => void load()}>Try again</button></main>;
  if (!summary) return <main className="p-8" aria-live="polite">Loading today’s plan…</main>;
  const tasks = [...summary.overdue, ...summary.dueToday];
  return <TodayPlan summary={summary} calendarConnected={summary.calendarConnected} tasks={tasks} sessions={summary.sessions} />;
}
