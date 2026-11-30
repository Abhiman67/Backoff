"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { onWorkspaceChange, WorkspaceReads, workspaceFetch } from "@/lib/workspace/requests";

const WorkspaceData = createContext<typeof workspaceFetch>(workspaceFetch);

export function WorkspaceDataProvider({ children }: { children: React.ReactNode }) {
  const reads = useState(() => new WorkspaceReads())[0];
  useEffect(() => {
    const stop = onWorkspaceChange(reads.clear);
    const stopDesktop = window.vidyasarthiDesktop?.onUpdate(reads.clear);
    window.addEventListener("focus", reads.clear);
    const visible = () => { if (document.visibilityState === "visible") reads.clear(); };
    document.addEventListener("visibilitychange", visible);
    return () => {
      stop(); stopDesktop?.(); reads.clear();
      window.removeEventListener("focus", reads.clear);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [reads]);
  return <WorkspaceData.Provider value={reads.fetch}>{children}</WorkspaceData.Provider>;
}

export function useWorkspaceFetch() { return useContext(WorkspaceData); }
