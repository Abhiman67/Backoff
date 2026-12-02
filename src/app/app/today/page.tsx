import Link from "next/link";
import { redirect } from "next/navigation";
import { TodayPlan } from "@/components/TodayPlan";
import { getCurrentUser } from "@/lib/current-user";
import { todaySummary } from "@/lib/today";
import DesktopTodayPage from "@/components/DesktopTodayPage";

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ limit?: string }> }) {
  if (process.env.NEXT_PUBLIC_VIDYASARTHI_DESKTOP === "1") return <DesktopTodayPage />;
  const requested = Number((await searchParams).limit);
  const limit = Number.isSafeInteger(requested) && requested >= 50 ? Math.min(requested, 1000) : 50;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const summary = await todaySummary(user.id, limit);
  return <><TodayPlan key={`${limit}:${summary.refreshedAt}`} summary={summary} calendarConnected={summary.calendarConnected} tasks={[...summary.overdue, ...summary.dueToday]} sessions={summary.sessions} />
    {(summary.counts.overdue > limit || summary.counts.dueToday > limit || summary.counts.sessions > limit) && limit < 1000 && <Link className="button secondary sm" href={`/app/today?limit=${limit + 50}`} scroll={false}>Show more due items</Link>}
  </>;
}
