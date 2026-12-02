"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import AppShell from "@/components/AppShell";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { DESKTOP_SESSION_EXPIRED_EVENT } from "@/lib/workspace/requests";

const accountResponse = z.object({ user: z.object({ id: z.string(), name: z.string(), email: z.string() }) });
type Account = z.infer<typeof accountResponse>["user"];
type State = { kind: "loading" } | { kind: "ready"; user: Account } | { kind: "signed-out" } | { kind: "error"; message: string };

export default function DesktopWorkspaceLayout({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    let sessionExpired = false;
    const expired = () => { sessionExpired = true; setState({ kind: "signed-out" }); };
    window.addEventListener(DESKTOP_SESSION_EXPIRED_EVENT, expired);
    void fetch("/api/desktop/session", { cache: "no-store", signal: controller.signal }).then(async response => {
      if (response.status === 401) { expired(); return; }
      if (!response.ok) throw new Error("Could not check the VidyaSarthi account.");
      const { user } = accountResponse.parse(await response.json());
      if (!sessionExpired) setState({ kind: "ready", user: { id: user.id, name: user.name, email: user.email } });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ kind: "error", message: error instanceof Error ? error.message : "Workspace service unavailable." });
    });
    return () => { controller.abort(); window.removeEventListener(DESKTOP_SESSION_EXPIRED_EVENT, expired); };
  }, []);

  if (state.kind === "ready") return <AppShell account={state.user} desktop><ErrorBoundary>{children}</ErrorBoundary></AppShell>;
  if (state.kind === "loading") return <main className="p-8" aria-live="polite">Loading your workspace…</main>;
  if (state.kind === "signed-out") return <main className="p-8"><h1>Connect your VidyaSarthi account</h1><p>Approve this Mac app in your browser to open your workspace.</p><button className="button primary" onClick={() => { void window.vidyasarthiDesktop?.connect(); }}>Connect in browser</button></main>;
  return <main className="p-8" role="alert"><h1>Workspace unavailable</h1><p>{state.message}</p><button className="button secondary" onClick={() => window.location.reload()}>Try again</button></main>;
}
