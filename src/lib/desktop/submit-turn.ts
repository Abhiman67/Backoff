"use client";
import { desktopChatRequest, type ConversationTurnRequest } from "./chat-contract";

export function isDesktopWorkspace() {
  return Boolean(window.vidyasarthiDesktop || window.navigator?.userAgent.includes("VidyaSarthiDesktop/"));
}

export async function submitConversationTurn(conversationId: string, request: ConversationTurnRequest): Promise<Response> {
  const parsed = desktopChatRequest.parse(request);
  if (window.vidyasarthiDesktop) {
    const result = await window.vidyasarthiDesktop.submit({ conversationId, request: parsed });
    if (!result.ok) throw new Error(result.error);
    return Response.json(result.value, { status: 202 });
  }
  if (isDesktopWorkspace()) throw new Error("The desktop chat connection is unavailable. Reopen the workspace from the Mac app.");
  return fetch(`/api/conversations/${conversationId}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed), signal: AbortSignal.timeout(15000),
  });
}
