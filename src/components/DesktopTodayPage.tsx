"use client";

import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { TodayPlan } from "@/components/TodayPlan";
import { workspaceFetch } from "@/lib/workspace/requests";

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
  const [limit, setLimit] = useState(50);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await workspaceFetch(`/api/desktop/today?limit=${limit}`, { cache: "no-store", signal });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const detail = z.object({ error: z.union([z.string(), z.object({ message: z.string() })]) }).safeParse(body);
        const message = detail.success ? typeof detail.data.error === "string" ? detail.data.error : detail.data.error.message : `The service returned ${response.status}.`;
        throw new Error(`Today’s plan could not be loaded. ${message}`);
      }
      const value = summarySchema.parse(await response.json());
      if (!signal?.aborted) { setSummary(value); setError(""); }
    } catch (cause) { if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Today’s plan could not be loaded."); }
  }, [limit]);
  useEffect(() => { const controller = new AbortController(); queueMicrotask(() => { if (!controller.signal.aborted) void load(controller.signal); }); return () => controller.abort(); }, [load]);
  if (error) return <main className="p-8" role="alert"><h1>Today</h1><p>{error}</p><button className="button secondary" onClick={() => void load()}>Try again</button></main>;
  if (!summary) return <main className="p-8" aria-live="polite">Loading today’s plan…</main>;
  const tasks = [...summary.overdue, ...summary.dueToday];
  const hasMore = summary.counts.overdue > limit || summary.counts.dueToday > limit || summary.counts.sessions > limit;
  return <><TodayPlan key={`${limit}:${summary.refreshedAt}`} summary={summary} calendarConnected={summary.calendarConnected} tasks={tasks} sessions={summary.sessions} onRefresh={() => void load()} />
    {hasMore && limit < 1000 && <button type="button" className="button secondary sm" onClick={() => setLimit(current => Math.min(current + 50, 1000))}>Show more due items</button>}
  </>;
}
