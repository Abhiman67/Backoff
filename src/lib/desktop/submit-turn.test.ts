import { afterEach, expect, it, vi } from "vitest";
import { submitConversationTurn } from "./submit-turn";
const request = { kind: "chat", turnId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", message: "Explain recursion" } as const;
afterEach(() => vi.unstubAllGlobals());
it("uses the desktop bridge and never falls back to a hosted provider after a desktop failure", async () => {
  const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
  const submit = vi.fn(async () => ({ ok: true, value: { turn: { id: request.turnId, status: "running", executor: "desktop" } } }));
  vi.stubGlobal("window", { vidyasarthiDesktop: { submit } });
  expect((await submitConversationTurn("conversation", request)).status).toBe(202);
  expect(submit).toHaveBeenCalledWith({ conversationId: "conversation", request });
  vi.stubGlobal("window", { vidyasarthiDesktop: { submit: async () => ({ ok: false, error: "Mac disconnected" }) } });
  await expect(submitConversationTurn("conversation", request)).rejects.toThrow("Mac disconnected");
  expect(fetch).not.toHaveBeenCalled();
});
it("retains the hosted submission path in a browser", async () => {
  vi.stubGlobal("window", {});
  const fetch = vi.fn(async (_url: string, _request?: RequestInit) => Response.json({ turn: { id: request.turnId, status: "queued" } }, { status: 202 })); vi.stubGlobal("fetch", fetch);
  await submitConversationTurn("conversation", request);
  expect(fetch.mock.calls[0]?.[0]).toBe("/api/conversations/conversation");
});

it("fails closed when the Mac workspace loses its bridge", async () => {
  vi.stubGlobal("window", { navigator: { userAgent: "Electron VidyaSarthiDesktop/0.1" } });
  const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
  await expect(submitConversationTurn("conversation", request)).rejects.toThrow("desktop chat connection is unavailable");
  expect(fetch).not.toHaveBeenCalled();
});
