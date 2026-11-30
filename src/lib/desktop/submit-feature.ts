"use client";
import { z } from "zod";
import { isDesktopWorkspace, submitConversationTurn } from "./submit-turn";
import type { ConversationTurnRequest } from "./chat-contract";

type Feature = Extract<ConversationTurnRequest, { kind: "file_study" | "practice" | "workspace_plan" | "career_letter" }>;
export async function submitDesktopFeature(request: Feature, agentId?: string): Promise<Response> {
  if (!isDesktopWorkspace() || !window.vidyasarthiDesktop) throw new Error("The desktop AI connection is unavailable. Reopen the workspace from the Mac app.");
  const response = await fetch("/api/desktop/feature-thread", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agentId }) });
  const thread = await response.json();
  if (!response.ok) throw new Error(thread.error?.message ?? "Could not prepare the desktop action.");
  const { conversationId } = z.object({ conversationId: z.string() }).parse(thread);
  await submitConversationTurn(conversationId, request);
  const deadline = Date.now() + 260_000;
  while (Date.now() < deadline) {
    const snapshot = await window.vidyasarthiDesktop.snapshot(conversationId);
    if (!snapshot.ok) throw new Error(snapshot.error);
    if (snapshot.value?.phase === "pending_sync" || snapshot.value?.phase === "interrupted") throw new Error(snapshot.value.error ?? "Action interrupted. Open AI Connections to recover saved state or retry explicitly.");
    const result = await fetch(`/api/desktop/workspace-turns?${new URLSearchParams({ conversationId, turnId: request.turnId })}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
    const data = await result.json();
    if (!result.ok) throw new Error(data.error?.message ?? "Could not read the desktop result.");
    if (data.status === "completed") return Response.json(data.result);
    if (data.status === "desktop_interrupted") throw new Error("The desktop lease expired. Open AI Connections to recover a saved result or retry explicitly.");
    await new Promise(resolve => setTimeout(resolve, 700));
  }
  throw new Error("The action has not finished. Open AI Connections to cancel or recover it before retrying.");
}
