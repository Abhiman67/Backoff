const MUTATION_EVENT = "workspace-data-changed";
export const DESKTOP_SESSION_EXPIRED_EVENT = "desktop-session-expired";

export function onWorkspaceChange(listener: () => void) {
  window.addEventListener(MUTATION_EVENT, listener);
  return () => window.removeEventListener(MUTATION_EVENT, listener);
}

function changed() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(MUTATION_EVENT));
}

/** Network requests remain explicit; successful or uncertain writes expire workspace reads. */
export async function workspaceFetch(input: RequestInfo | URL, init?: RequestInit) {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const writing = !["GET", "HEAD", "OPTIONS"].includes(method);
  if (writing) changed();
  try {
    const response = await fetch(input, init);
    if (response.status === 401 || response.status === 403) changed();
    if (response.status === 401 && typeof window !== "undefined" && window.vidyasarthiDesktop) {
      window.dispatchEvent(new Event(DESKTOP_SESSION_EXPIRED_EVENT));
    }
    return response;
  } finally {
    if (writing) changed();
  }
}

const READS = new Set([
  "/api/tasks", "/api/projects", "/api/subjects", "/api/files",
  "/api/agents", "/api/notes", "/api/applications", "/api/career/goals", "/api/responsibilities",
]);

function cacheable(input: RequestInfo | URL, init?: RequestInit): input is string {
  if (typeof input !== "string" || !input.startsWith("/api/") || input.startsWith("//")) return false;
  if ((init?.method ?? "GET").toUpperCase() !== "GET" || init?.headers || init?.credentials) return false;
  const url = new URL(input, "https://workspace.invalid");
  if (!READS.has(url.pathname)) return false;
  // File content and live conversations/runs must always come from the service.
  if (["/api/files", "/api/agents"].includes(url.pathname)) return url.searchParams.get("view") === (url.pathname === "/api/files" ? "options" : "roster");
  return true;
}

function forCaller(response: Promise<Response>, signal?: AbortSignal | null) {
  if (!signal) return response.then((value) => value.clone());
  return new Promise<Response>((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const aborted = () => reject(signal.reason);
    signal.addEventListener("abort", aborted, { once: true });
    response.then((value) => {
      if (!signal.aborted) resolve(value.clone());
    }, reject).finally(() => signal.removeEventListener("abort", aborted));
  });
}

/** One instance per signed-in layout, never persisted or shared with another account. */
export class WorkspaceReads {
  private generation = 0;
  private entries = new Map<string, { expires: number; response: Promise<Response> }>();

  constructor(private readonly network: typeof workspaceFetch = workspaceFetch, private readonly now = Date.now) {}

  clear = () => { this.generation++; this.entries.clear(); };

  fetch: typeof workspaceFetch = (input, init) => {
    if (!cacheable(input, init)) return this.network(input, init);
    const existing = this.entries.get(input);
    if (existing && existing.expires > this.now()) return forCaller(existing.response, init?.signal);
    const generation = this.generation;
    const response = this.network(input, { ...init, signal: undefined, cache: "no-store" });
    const entry = { expires: this.now() + 30_000, response };
    if (this.entries.size >= 64) this.entries.delete(this.entries.keys().next().value ?? "");
    this.entries.set(input, entry);
    void response.then((value) => {
      if (value.status === 401 || value.status === 403) this.clear();
      if (!value.ok && this.entries.get(input) === entry) this.entries.delete(input);
      if (generation !== this.generation && this.entries.get(input) === entry) this.entries.delete(input);
    }, () => { if (this.entries.get(input) === entry) this.entries.delete(input); });
    return forCaller(response, init?.signal);
  };
}
