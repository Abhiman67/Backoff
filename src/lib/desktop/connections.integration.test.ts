import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { approvePairing, consumePairing, createPairing, digest, requireSameOrigin, verifyPairing } from "./pairing";
import { finishDesktopTurn, prepareDesktopTurn } from "./turns";

let owner: string, other: string;
beforeAll(async () => {
  vi.stubEnv("DESKTOP_APP_ENABLED", "true");
  const users = await Promise.all(["Owner", "Other"].map(name => db.user.create({ data: { name, email: `${randomUUID()}@desktop.test`, passwordHash: "test" } })));
  [owner, other] = users.map(user => user.id);
  await db.agent.create({ data: { ownerId: owner, template: "study-coach", name: "Study Coach", role: "Study", description: "Study", category: "Academic", systemPrompt: "Teach through hints" } });
  await db.task.create({ data: { ownerId: owner, title: "Authorized coursework" } });
  await db.task.create({ data: { ownerId: other, title: "Private other coursework" } });
});
afterAll(async () => {
  await db.jobRecord.deleteMany({ where: { OR: [{ userId: { in: [owner, other] } }, { type: "desktop.pairing", userId: null }] } });
  await db.user.deleteMany({ where: { id: { in: [owner, other] } } });
  vi.unstubAllEnvs();
});

describe("desktop browser account handoff", () => {
  it("checks the configured public origin even when Next uses an internal request hostname", () => {
    vi.stubEnv("AUTH_URL", "https://workspace.test");
    expect(() => requireSameOrigin(new Request("http://localhost/api/desktop/pairings", { headers: { origin: "https://workspace.test" } }))).not.toThrow();
    expect(() => requireSameOrigin(new Request("http://localhost/api/desktop/pairings", { headers: { origin: "https://attacker.test", "x-forwarded-host": "attacker.test" } }))).toThrow();
    vi.stubEnv("AUTH_URL", "");
    vi.unstubAllEnvs();
    vi.stubEnv("DESKTOP_APP_ENABLED", "true");
  });
  it("requires the app verifier, binds approval to the browser user, and consumes once", async () => {
    const proof = { id: randomUUID(), verifier: randomBytes(32).toString("hex") };
    await createPairing({ id: proof.id, challenge: digest(proof.verifier) });
    expect(await consumePairing(proof)).toBeNull();
    await approvePairing(proof.id, owner);
    await expect(verifyPairing({ ...proof, verifier: "a".repeat(64) })).rejects.toMatchObject({ status: 403 });
    await expect(approvePairing(proof.id, other)).rejects.toMatchObject({ status: 409 });
    expect(await consumePairing(proof)).toMatchObject({ id: owner });
    expect(await consumePairing(proof)).toBeNull();
  });
  it("rejects expired and disabled handoffs", async () => {
    const proof = { id: randomUUID(), verifier: randomBytes(32).toString("hex") };
    await createPairing({ id: proof.id, challenge: digest(proof.verifier) });
    await db.jobRecord.update({ where: { idempotencyKey: `desktop-pairing:${proof.id}` }, data: { payload: JSON.stringify({ challenge: digest(proof.verifier), expiresAt: 1 }) } });
    await expect(approvePairing(proof.id, owner)).rejects.toMatchObject({ status: 410 });
    vi.stubEnv("DESKTOP_APP_ENABLED", "false");
    await expect(createPairing({ id: randomUUID(), challenge: digest(proof.verifier) })).rejects.toMatchObject({ status: 404 });
    vi.stubEnv("DESKTOP_APP_ENABLED", "true");
  });
});

describe("desktop-owned AI turns", () => {
  it("prepares only authorized context and saves an assistant reply once without executing a hosted provider", async () => {
    const input = { action: "prepare", turnId: randomUUID(), token: randomBytes(32).toString("hex"), message: "Help me study", provider: "gemini" } as const;
    const prepared = await prepareDesktopTurn(owner, input);
    expect(prepared.context).toContain("Authorized coursework");
    expect(prepared.context).not.toContain("Private other coursework");
    expect(await prepareDesktopTurn(owner, input)).toMatchObject({ conversationId: prepared.conversationId });
    await expect(prepareDesktopTurn(owner, { ...input, message: "Replace" })).rejects.toMatchObject({ status: 409 });
    const finish = { action: "finalize", turnId: input.turnId, token: input.token, reply: "Review one concept" } as const;
    await expect(finishDesktopTurn(other, finish)).rejects.toMatchObject({ status: 404 });
    await expect(finishDesktopTurn(owner, { ...finish, token: "b".repeat(64) })).rejects.toMatchObject({ status: 403 });
    await finishDesktopTurn(owner, finish);
    await finishDesktopTurn(owner, finish);
    expect(await db.message.count({ where: { conversationId: prepared.conversationId, role: "assistant" } })).toBe(1);
    expect(await db.jobRecord.findUnique({ where: { idempotencyKey: `desktop-chat:${owner}:${input.turnId}` } })).toMatchObject({ type: "desktop.chat", status: "completed" });
  });
  it("closes cancelled turns without saving a reply", async () => {
    const input = { action: "prepare", turnId: randomUUID(), token: randomBytes(32).toString("hex"), message: "Explain recursion", provider: "codex" } as const;
    const prepared = await prepareDesktopTurn(owner, input);
    await finishDesktopTurn(owner, { action: "cancel", turnId: input.turnId, token: input.token });
    await expect(finishDesktopTurn(owner, { action: "finalize", turnId: input.turnId, token: input.token, reply: "Late reply" })).rejects.toMatchObject({ status: 409 });
    expect(await db.message.count({ where: { conversationId: prepared.conversationId, role: "assistant" } })).toBe(0);
  });
});
