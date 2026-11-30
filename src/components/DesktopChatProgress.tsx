"use client";
import { useEffect, useState } from "react";
import { ChatMessage } from "./ChatMessage";
import { desktopChatSnapshot, type DesktopChatSnapshot } from "@/lib/desktop/chat-contract";
import { submitConversationTurn } from "@/lib/desktop/submit-turn";

export function DesktopChatProgress({ conversationId }: { conversationId: string }) {
  const [snapshot, setSnapshot] = useState<DesktopChatSnapshot | null>(null);
  const [error, setError] = useState("");
  const [acting, setActing] = useState(false);
  useEffect(() => {
    const bridge = window.vidyasarthiDesktop;
    if (!bridge || !conversationId) return;
    let disposed = false;
    const update = (value: unknown) => {
      const parsed = desktopChatSnapshot.safeParse(value);
      if (!disposed && parsed.success && parsed.data.conversationId === conversationId) setSnapshot(parsed.data);
    };
    const refresh = async () => {
      const result = await bridge.snapshot(conversationId);
      if (result.ok && result.value) update(result.value);
    };
    const unsubscribe = bridge.onUpdate(update);
    void refresh().catch(() => {});
    const online = () => { void refresh().catch(() => {}); };
    window.addEventListener("online", online);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") online(); }, 5000);
    return () => { disposed = true; unsubscribe(); window.clearInterval(timer); window.removeEventListener("online", online); };
  }, [conversationId]);
  if (!snapshot || snapshot.conversationId !== conversationId || snapshot.phase === "completed") return null;
  const busy = ["running", "saving"].includes(snapshot.phase);
  async function act(kind: "recover" | "retry" | "cancel") {
    const bridge = window.vidyasarthiDesktop;
    if (!bridge || !snapshot || acting) return;
    setActing(true); setError("");
    try {
      if (kind === "retry") await submitConversationTurn(conversationId, { kind: "retry", turnId: snapshot.turnId });
      else {
        const result = kind === "recover" ? await bridge.recover(conversationId) : await bridge.cancel(conversationId);
        if (!result.ok) throw new Error(result.error);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update this desktop request."); }
    finally { setActing(false); }
  }
  return <section className="panel" aria-label="Desktop AI response" style={{ margin: "12px 0" }}>
    <p role="status">{busy ? snapshot.phase === "saving" ? "Saving the desktop response…" : "Your Mac is generating a response…" : snapshot.error}</p>
    {snapshot.text && <ChatMessage role="assistant" content={snapshot.text} />}
    <div className="actions">
      {busy ? <button className="button secondary" disabled={acting} onClick={() => void act("cancel")}>Stop generation</button> : <>
        <button className="button secondary" disabled={acting} onClick={() => void act("recover")}>Recover saved state</button>
        {snapshot.phase === "interrupted" && <button className="button secondary" disabled={acting} onClick={() => void act("retry")}>Retry generation</button>}
      </>}
    </div>
    {error && <p role="alert">{error}</p>}
  </section>;
}
