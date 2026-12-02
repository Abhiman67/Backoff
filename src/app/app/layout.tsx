import AppShell from "@/components/AppShell";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { getCurrentUser } from "@/lib/current-user";
import { redirect } from "next/navigation";
import DesktopWorkspaceLayout from "@/components/DesktopWorkspaceLayout";
import { cookies } from "next/headers";

export default async function Layout({ children }: { children: React.ReactNode }) {
  if (process.env.NEXT_PUBLIC_VIDYASARTHI_DESKTOP === "1") return <DesktopWorkspaceLayout>{children}</DesktopWorkspaceLayout>;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const initialDismissed = (await cookies()).get("backoff_upgrade_dismissed")?.value === "true";
  return (
    <AppShell account={{ id: user.id, name: user.name, email: user.email }} initialDismissed={initialDismissed}>
      <ErrorBoundary>{children}</ErrorBoundary>
    </AppShell>
  );
}

