import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { localDayBounds } from "./time-zone";

export async function todaySummary(ownerId: string, limit = 20, now = new Date()) {
  const profile = await db.profile.findUnique({ where: { userId: ownerId }, select: { timeZone: true } });
  const timeZone = profile?.timeZone ?? "UTC";
  const { date, start, end } = localDayBounds(now, timeZone);
  return db.$transaction(async tx => {
    const open = { ownerId, status: { notIn: ["done", "completed", "cancelled"] } };
    const today = { ownerId, status: { not: "cancelled" }, dueDate: { gte: start, lt: end } };
    const tasks = (where: Prisma.TaskWhereInput) => tx.task.findMany({ where, take: limit, orderBy: [{ dueDate: "asc" }, { id: "asc" }], select: { id: true, title: true, dueDate: true, priority: true, status: true, externalUrl: true, subject: { select: { name: true } }, project: { select: { name: true } } } });
    const [overdue, dueToday, sessions, total, completed, overdueTotal, dueOpenTotal, sessionTotal, calendar] = await Promise.all([
      tasks({ ...open, dueDate: { lt: start } }), tasks({ ...open, dueDate: { gte: start, lt: end } }),
      tx.revisionSession.findMany({ where: { ownerId, status: "planned", scheduledFor: { lt: end } }, take: limit, orderBy: [{ scheduledFor: "asc" }, { id: "asc" }], select: { id: true, title: true, subjectId: true, scheduledFor: true, durationMin: true, subject: { select: { name: true } } } }),
      tx.task.count({ where: today }), tx.task.count({ where: { ...today, status: { in: ["completed", "done"] } } }),
      tx.task.count({ where: { ...open, dueDate: { lt: start } } }), tx.task.count({ where: { ...open, dueDate: { gte: start, lt: end } } }),
      tx.revisionSession.count({ where: { ownerId, status: "planned", scheduledFor: { lt: end } } }),
      tx.integrationAccount.findUnique({ where: { ownerId_provider: { ownerId, provider: "calendar" } }, select: { accessTokenEncrypted: true } }),
    ]);
    const serialize = (items: typeof overdue) => items.map(t => ({ id: t.id, title: t.title, dueDate: t.dueDate!.toISOString(), priority: t.priority, externalUrl: t.externalUrl, subjectName: t.subject?.name ?? null, projectName: t.project?.name ?? null }));
    return { date, timeZone, start: start.toISOString(), end: end.toISOString(), refreshedAt: now.toISOString(), progress: { completed, total }, overdue: serialize(overdue), dueToday: serialize(dueToday), sessions: sessions.map(s => ({ id: s.id, title: s.title, subjectId: s.subjectId, scheduledFor: s.scheduledFor!.toISOString(), durationMin: s.durationMin, subjectName: s.subject.name })), counts: { overdue: overdueTotal, dueToday: dueOpenTotal, sessions: sessionTotal }, calendarConnected: Boolean(calendar?.accessTokenEncrypted) };
  }, { timeout: 20_000 });
}
