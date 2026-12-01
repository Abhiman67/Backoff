"use client";

import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import PublicChrome from "@/components/PublicChrome";

const healthSchema = z.object({
  ok: z.boolean(),
  status: z.enum(["healthy", "unhealthy"]),
  database: z.object({ status: z.enum(["connected", "unavailable"]), latencyMs: z.number().optional() }),
  redis: z.object({ status: z.enum(["connected", "unavailable", "not_configured"]), latencyMs: z.number().optional() }),
  timestamp: z.string().datetime(),
});
type Health = z.infer<typeof healthSchema>;

type Result = { kind: "loading" } | { kind: "error" } | { kind: "ready"; health: Health };

export default function StatusPanel() {
  const [result, setResult] = useState<Result>({ kind: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch("/api/health", { cache: "no-store" });
      const health = healthSchema.parse(await response.json());
      if (!response.ok && health.status === "healthy") throw new Error("Health check failed");
      setResult({ kind: "ready", health });
    } catch {
      setResult({ kind: "error" });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const initialCheck = window.setTimeout(() => void refresh(), 0);
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => {
      window.clearTimeout(initialCheck);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const status = result.kind === "ready" ? result.health.status : result.kind;
  const label = status === "healthy" ? "Operational" : status === "unhealthy" ? "Service issue" : status === "error" ? "Unable to check" : "Checking status…";
  const checkedAt = result.kind === "ready" ? new Date(result.health.timestamp).toLocaleString() : null;

  return (
    <PublicChrome>
      <section className="wrap ref-section reveal" style={{ maxWidth: 860 }}>
        <div className="kicker">Trust</div>
        <h1 data-split style={{ fontSize: "clamp(36px,5vw,58px)", letterSpacing: "-0.065em", margin: "0 0 12px" }}>Service status</h1>
        <p className="lead">Current availability for VidyaSarthi’s application database and configured job queue.</p>

        <div className="card" style={{ marginTop: 28, padding: 24 }} aria-live="polite">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            <div>
              <div className="kicker">Current status</div>
              <h2 style={{ margin: "8px 0 0", fontSize: 24 }}>{label}</h2>
            </div>
            <button className="btn" onClick={() => void refresh()} disabled={refreshing}>
              {refreshing ? "Checking…" : "Refresh"}
            </button>
          </div>

          {result.kind === "ready" ? (
            <div style={{ display: "grid", gap: 12, marginTop: 24 }}>
              <HealthRow label="Application database" status={result.health.database.status} latency={result.health.database.latencyMs} />
              <HealthRow
                label="Job queue"
                status={result.health.redis.status === "not_configured" ? "Not configured" : result.health.redis.status}
                latency={result.health.redis.latencyMs}
              />
            </div>
          ) : result.kind === "error" ? (
            <p style={{ margin: "20px 0 0", color: "var(--color-muted)" }}>The status check could not reach the health endpoint. Try refreshing in a moment.</p>
          ) : (
            <p style={{ margin: "20px 0 0", color: "var(--color-muted)" }}>Checking the application health endpoint…</p>
          )}

          <p style={{ margin: "20px 0 0", color: "var(--color-muted)", fontSize: 13 }}>
            {checkedAt ? `Last checked ${checkedAt}. Updates automatically every minute.` : "This page checks the service when opened and refreshes automatically every minute."}
          </p>
        </div>
        <p style={{ marginTop: 16, color: "var(--color-muted)", fontSize: 13 }}>
          This check reports database and job queue connectivity. It does not provide historical uptime or incident reporting.
        </p>
      </section>
    </PublicChrome>
  );
}

function HealthRow({ label, status, latency }: { label: string; status: string; latency?: number }) {
  const normalized = status.toLowerCase();
  const color = normalized === "connected" ? "var(--color-success, #18804a)" : normalized === "unavailable" ? "var(--color-danger, #b42318)" : "var(--color-muted)";
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, borderTop: "1px solid var(--color-border)", paddingTop: 12 }}>
      <span>{label}</span>
      <span style={{ color, fontWeight: 600 }}>{status}{latency === undefined ? "" : ` · ${latency} ms`}</span>
    </div>
  );
}
