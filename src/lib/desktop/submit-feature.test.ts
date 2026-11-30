import { afterEach, expect, it, vi } from "vitest";
import { submitDesktopFeature } from "./submit-feature";
const request = { kind: "file_study", turnId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", fileId: "file", action: "summarize" } as const;
afterEach(() => vi.unstubAllGlobals());
it("fails before network access when a desktop action loses its bridge", async () => {
  const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("window", { navigator: { userAgent: "VidyaSarthiDesktop/1.0" } });
  await expect(submitDesktopFeature(request)).rejects.toThrow("desktop AI connection is unavailable");
  expect(fetch).not.toHaveBeenCalled();
});
it("a provider failure cannot invoke a hosted study endpoint", async () => {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ conversationId: "actions" })); vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("window", { vidyasarthiDesktop: { submit: async () => ({ ok: false, error: "Gemini key missing" }) } });
  await expect(submitDesktopFeature(request)).rejects.toThrow("Gemini key missing");
  expect(fetch).toHaveBeenCalledTimes(1); expect(fetch.mock.calls[0]?.[0]).toBe("/api/desktop/feature-thread");
});
