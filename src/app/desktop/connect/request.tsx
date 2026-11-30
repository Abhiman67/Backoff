"use client";
import { useState } from "react";

export function DesktopConnect({ id, email }: { id: string; email: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  async function connect() {
    setState("busy");
    try {
      const response = await fetch("/api/desktop/pairings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      setState(response.ok ? "done" : "failed");
    } catch { setState("failed"); }
  }
  return <main className="wrap" style={{ maxWidth: 560, padding: "80px 24px" }}>
    <h1>Connect VidyaSarthi for Mac</h1>
    <p>Connect the Mac app to <strong>{email}</strong>. The app will have access to this account’s workspace and saved conversations.</p>
    <p>Only continue if you just requested this connection in the Mac app.</p>
    {state === "done" ? <p role="status">Connected. Return to the Mac app.</p> : <button className="button primary" onClick={connect} disabled={state === "busy"}>{state === "busy" ? "Connecting…" : "Connect this Mac app"}</button>}
    {state === "failed" && <p role="alert">Could not connect. Start again from the Mac app.</p>}
  </main>;
}
