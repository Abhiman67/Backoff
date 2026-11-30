import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { queueChatTurn, getLatestChatTurn, executeChatTurn } from "@/lib/agents/chat-turn";
import { dispatchChatTurn, runPersistedChatJob } from "@/lib/jobs/queue";
import { chatTurnSnapshot } from "@/lib/agents/turn-records";
import { prepareWorkspaceTurn, updateWorkspaceTurn } from "./workspace-turns";

let userId: string, otherId: string, agentId: string, fileId: string, assignmentId: string;
beforeAll(async () => {
  const user = await db.user.create({ data: { name: "Desktop student", email: `${randomUUID()}@workspace.test`, passwordHash: "test" } }); userId = user.id;
  const other = await db.user.create({ data: { name: "Other student", email: `${randomUUID()}@workspace.test`, passwordHash: "test" } }); otherId = other.id;
  const agent = await db.agent.create({ data: { ownerId: userId, template: "study-coach", name: "Study Coach", role: "Study", description: "Study", category: "Academic", systemPrompt: "Help through hints." } }); agentId = agent.id;
  const file = await db.file.create({ data: { ownerId: userId, name: "Recursion notes", mimeType: "text/plain", size: 40, status: "ready", textContent: "Recursion needs a base case to terminate." } }); fileId = file.id;
  await db.fileChunk.create({ data: { fileId, ownerId: userId, index: 0, content: file.textContent, embedding: [1, 2, 3] } });
  const assignment = await db.task.create({ data: { ownerId: userId, title: "Recursion homework", externalProvider: "classroom", externalId: randomUUID(), assignmentSourceIds: [fileId] } }); assignmentId = assignment.id;
});
afterAll(async () => {
  await db.jobRecord.deleteMany({ where: { userId: { in: [userId, otherId] } } });
  await db.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
  vi.unstubAllEnvs(); vi.unstubAllGlobals();
});
async function request() {
  const conversation = await db.conversation.create({ data: { userId, agentId } });
  const turnId = randomUUID();
  return { action: "prepare" as const, conversationId: conversation.id, turnId, token: randomBytes(32).toString("hex"), provider: "gemini" as const,
    request: { kind: "chat" as const, turnId, message: "Explain recursion", attachmentIds: [fileId] } };
}
function ref(value: Pick<Awaited<ReturnType<typeof request>>, "conversationId" | "turnId" | "token">) { return { conversationId: value.conversationId, turnId: value.turnId, token: value.token }; }
describe("workspace chat execution on the Mac", () => {
  it("uses authorized context without hosted embedding calls, persists citations and finalizes once", async () => {
    const value = await request();
    vi.stubEnv("OPENAI_API_KEY", "must-not-be-used");
    const fetch = vi.fn(() => { throw new Error("No hosted provider should be called"); }); vi.stubGlobal("fetch", fetch);
    const prepared = await prepareWorkspaceTurn(userId, value);
    expect(prepared.input?.context).toContain("Recursion needs a base case");
    expect(prepared.input?.contextFiles).toEqual([{ id: fileId, name: "Recursion notes" }]);
    expect(fetch).not.toHaveBeenCalled();
    expect((await prepareWorkspaceTurn(userId, value)).input).toEqual(prepared.input);
    const finish = { ...ref(value), action: "finalize" as const, reply: "Trace the base case first." };
    await expect(updateWorkspaceTurn(otherId, finish)).rejects.toMatchObject({ status: 404 });
    await expect(updateWorkspaceTurn(userId, { ...finish, token: "f".repeat(64) })).rejects.toMatchObject({ status: 403 });
    await updateWorkspaceTurn(userId, finish); await updateWorkspaceTurn(userId, finish);
    expect((await prepareWorkspaceTurn(userId, { ...value, token: randomBytes(32).toString("hex") })).completed).toBe(true);
    expect(await db.message.count({ where: { conversationId: value.conversationId, role: "assistant" } })).toBe(1);
    expect(await db.message.findFirst({ where: { conversationId: value.conversationId, role: "reply_sources" } })).toBeTruthy();
    await expect(updateWorkspaceTurn(userId, { ...finish, reply: "Different answer" })).rejects.toMatchObject({ status: 409 });
    vi.unstubAllEnvs(); vi.unstubAllGlobals();
  });
  it("prevents hosted workers and competing hosted submissions from executing a desktop turn", async () => {
    const value = await request(); await prepareWorkspaceTurn(userId, value);
    const record = await getLatestChatTurn(userId, value.conversationId); expect(record).toBeTruthy(); if (!record) return;
    await dispatchChatTurn(record); await runPersistedChatJob(record);
    expect(chatTurnSnapshot(await getLatestChatTurn(userId, value.conversationId))).toMatchObject({ status: "running", executor: "desktop" });
    await expect(queueChatTurn({ userId, conversationId: value.conversationId, turnId: randomUUID(), request: { kind: "chat", message: "Competing request" } })).rejects.toMatchObject({ status: 409 });
    await expect(queueChatTurn({ userId, conversationId: value.conversationId, turnId: value.turnId, request: { kind: "retry" } })).rejects.toMatchObject({ status: 409 });
  });
  it("expires a lease, recovers a saved answer, and invalidates the old token on explicit retry", async () => {
    const value = await request(); await prepareWorkspaceTurn(userId, value);
    await db.jobRecord.updateMany({ where: { userId, idempotencyKey: `chat:${value.conversationId}:${value.turnId}` }, data: { nextAttemptAt: new Date(1) } });
    expect(chatTurnSnapshot(await getLatestChatTurn(userId, value.conversationId))).toMatchObject({ status: "dead_letter" });
    await updateWorkspaceTurn(userId, { ...ref(value), action: "finalize", reply: "Recovered without inference." });
    const second = await request(); await prepareWorkspaceTurn(userId, second);
    await updateWorkspaceTurn(userId, { ...ref(second), action: "cancel" });
    const retry = { ...second, token: randomBytes(32).toString("hex"), request: { kind: "retry" as const, turnId: second.turnId } };
    await prepareWorkspaceTurn(userId, retry);
    await expect(updateWorkspaceTurn(userId, { ...ref(second), action: "finalize", reply: "Stale generation" })).rejects.toMatchObject({ status: 403 });
    await updateWorkspaceTurn(userId, { ...ref(retry), action: "finalize", reply: "New explicit attempt" });
    expect(await db.message.count({ where: { conversationId: second.conversationId, role: "user" } })).toBe(1);
  });
  it("rejects inaccessible files and validates study proposals before creating approval records", async () => {
    const value = await request();
    await expect(prepareWorkspaceTurn(otherId, value)).rejects.toMatchObject({ status: 404 });
    await expect(prepareWorkspaceTurn(userId, { ...value, request: { ...value.request, attachmentIds: ["missing-file"] } })).rejects.toThrow();
    const plan = await request();
    const prepared = await prepareWorkspaceTurn(userId, { ...plan, request: { kind: "study_plan", assignmentId, turnId: plan.turnId } });
    expect(prepared.input?.output?.kind).toBe("study_plan");
    await expect(updateWorkspaceTurn(userId, { ...ref(plan), action: "finalize", reply: "not JSON" })).rejects.toMatchObject({ status: 422 });
    expect(await db.approval.count({ where: { ownerId: userId } })).toBe(0);
    await updateWorkspaceTurn(userId, { ...ref(plan), action: "finalize", reply: JSON.stringify({ sessions: ["10 min recall", "20 min practice", "10 min review"] }) });
    expect(await db.approval.count({ where: { ownerId: userId, status: "pending" } })).toBe(1);
    expect(await db.task.count({ where: { ownerId: userId, agentId } })).toBe(0);
  });
  it("renews desktop leases and rejects an old saved response after a newer turn", async () => {
    const value = await request(); await prepareWorkspaceTurn(userId, value);
    await updateWorkspaceTurn(userId, { ...ref(value), action: "heartbeat" });
    const renewed = await getLatestChatTurn(userId, value.conversationId);
    expect(renewed?.nextAttemptAt?.getTime()).toBeGreaterThan(Date.now() + 60000);
    await updateWorkspaceTurn(userId, { ...ref(value), action: "cancel" });
    await queueChatTurn({ userId, conversationId: value.conversationId, turnId: randomUUID(), request: { kind: "chat", message: "A newer question" } });
    await expect(updateWorkspaceTurn(userId, { ...ref(value), action: "finalize", reply: "Old late answer" })).rejects.toMatchObject({ status: 409 });
  });

  it("streams hosted events before persistence while retaining the same conversation lock", async () => {
    const value = await request();
    const job = await queueChatTurn({ userId, conversationId: value.conversationId, turnId: value.turnId, request: value.request });
    await db.jobRecord.update({ where: { id: job.id }, data: { status: "running" } });
    let deltas = 0;
    await executeChatTurn(job.id, JSON.parse(job.payload), async event => {
      if (event.type === "message_delta") {
        deltas++;
        expect(await db.message.count({ where: { conversationId: value.conversationId, role: "assistant" } })).toBe(0);
      }
    });
    expect(deltas).toBeGreaterThan(1);
    expect(await db.message.count({ where: { conversationId: value.conversationId, role: "assistant" } })).toBe(1);
  });

});
