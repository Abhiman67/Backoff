import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { createRun, executeRun, resumeRun } from "@/lib/agents/orchestrator";
import { prepareWorkspaceTurn, updateWorkspaceTurn, workspaceFeatureResult } from "./workspace-turns";
import { todaySummary } from "@/lib/today";
import "@/lib/tools/internal";

let userId: string, otherId: string, agentId: string, fileId: string, taskId: string;
beforeAll(async () => {
  userId = (await db.user.create({ data: { name: "Features", email: `${randomUUID()}@feature.test`, passwordHash: "test", profile: { create: { timeZone: "Asia/Kolkata" } } } })).id;
  otherId = (await db.user.create({ data: { name: "Other", email: `${randomUUID()}@feature.test`, passwordHash: "test" } })).id;
  agentId = (await db.agent.create({ data: { ownerId: userId, template: "study-coach", name: "Study Coach", role: "Study", description: "Study", category: "Academic", systemPrompt: "Help." } })).id;
  fileId = (await db.file.create({ data: { ownerId: userId, name: "Recursion", mimeType: "text/plain", size: 500, status: "ready", textContent: "Recursion needs a base case. A recursive call reduces the problem and eventually reaches the base case. Each call returns its result to the previous caller. ".repeat(3) } })).id;
  const subject = await db.subject.create({ data: { ownerId: userId, name: "Algorithms" } });
  taskId = (await db.task.create({ data: { ownerId: userId, title: "Practice", subjectId: subject.id, assignmentSourceIds: [fileId] } })).id;
});
afterAll(async () => { vi.unstubAllGlobals(); await db.jobRecord.deleteMany({ where: { userId: { in: [userId, otherId] } } }); await db.user.deleteMany({ where: { id: { in: [userId, otherId] } } }); });
async function claim(request: Record<string, unknown>, agent = agentId) {
  const conversation = await db.conversation.create({ data: { userId, agentId: agent } });
  const turnId = randomUUID();
  const value = { action: "prepare" as const, conversationId: conversation.id, turnId, token: randomBytes(32).toString("hex"), provider: "gemini" as const, request: { ...request, turnId } };
  // Exercise the wire schema, not a cast to an internal request.
  const { workspaceTurnAction } = await import("./workspace-turns");
  const parsed = workspaceTurnAction.parse(value);
  if (parsed.action !== "prepare") throw new Error("Not prepare");
  return parsed;
}
const ref = (v: { conversationId: string; turnId: string; token: string }) => ({ conversationId: v.conversationId, turnId: v.turnId, token: v.token });
describe("desktop feature authority and persistence", () => {
  it("validates file study, rejects cross-account access, and recovers exactly once without hosted calls", async () => {
    const fetch = vi.fn(() => { throw new Error("Hosted inference forbidden"); }); vi.stubGlobal("fetch", fetch);
    const value = await claim({ kind: "file_study", fileId, action: "summarize" });
    await expect(prepareWorkspaceTurn(otherId, value)).rejects.toMatchObject({ status: 404 });
    const prepared = await prepareWorkspaceTurn(userId, value); expect(prepared.input?.message).toContain("Recursion needs a base case");
    await expect(updateWorkspaceTurn(userId, { ...ref(value), action: "finalize", reply: '{"summary":5}' })).rejects.toMatchObject({ status: 422 });
    await updateWorkspaceTurn(userId, { ...ref(value), action: "cancel" });
    const finish = { ...ref(value), action: "finalize" as const, reply: '{"summary":"Uses a base case.","points":["Reduces the problem"]}' };
    await updateWorkspaceTurn(userId, finish); await updateWorkspaceTurn(userId, finish);
    expect((await workspaceFeatureResult(userId, value.conversationId, value.turnId)).result).toMatchObject({ mode: "desktop-ai" });
    await expect(workspaceFeatureResult(otherId, value.conversationId, value.turnId)).rejects.toMatchObject({ status: 404 });
    await expect(updateWorkspaceTurn(userId, { ...finish, reply: '{}' })).rejects.toMatchObject({ status: 409 });
    expect(fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals();
  });
  it("exposes an expired feature lease and still accepts its saved recovery result", async () => {
    const value = await claim({ kind: "file_study", fileId, action: "summarize" });
    await prepareWorkspaceTurn(userId, value);
    await db.jobRecord.updateMany({ where: { userId, idempotencyKey: `chat:${value.conversationId}:${value.turnId}` }, data: { nextAttemptAt: new Date(1) } });
    expect((await workspaceFeatureResult(userId, value.conversationId, value.turnId)).status).toBe("desktop_interrupted");
    await updateWorkspaceTurn(userId, { ...ref(value), action: "finalize", reply: '{"summary":"Recovered","points":["Base case"]}' });
    expect((await workspaceFeatureResult(userId, value.conversationId, value.turnId)).status).toBe("completed");
  });
  it("rejects a saved output after its source changes", async () => {
    const value = await claim({ kind: "file_study", fileId, action: "summarize" });
    await prepareWorkspaceTurn(userId, value);
    const original = await db.file.findUniqueOrThrow({ where: { id: fileId } });
    await db.file.update({ where: { id: fileId }, data: { textContent: original.textContent + " Changed." } });
    await expect(updateWorkspaceTurn(userId, { ...ref(value), action: "finalize", reply: '{"summary":"Old text","points":["Old"]}' })).rejects.toMatchObject({ status: 409 });
    await db.file.update({ where: { id: fileId }, data: { textContent: original.textContent } });
  });
  it("binds practice to authorized excerpts and persists validated questions", async () => {
    const value = await claim({ kind: "practice", assignmentId: taskId }); await prepareWorkspaceTurn(userId, value);
    await expect(updateWorkspaceTurn(userId, { ...ref(value), action: "finalize", reply: '{"questions":[{"sourceIndex":99}]}' })).rejects.toMatchObject({ status: 422 });
    await updateWorkspaceTurn(userId, { ...ref(value), action: "finalize", reply: JSON.stringify({ questions: [{ sourceIndex: 0, q: "Why a base case?", hint: "Termination", answer: "To stop recursion", concept: "Base case" }] }) });
    expect((await db.task.findUniqueOrThrow({ where: { id: taskId } })).practiceQuestions).toMatchObject([{ fileId, concept: "Base case" }]);
  });
  it("grounds Career drafts in the owner's application and optional resume, then rejects stale sources", async () => {
    const application = await db.application.create({ data: { ownerId: userId, company: "Example Labs", role: "Frontend Engineer", url: "https://example.test/jobs/1" } });
    const value = await claim({ kind: "career_letter", applicationId: application.id, resumeFileId: fileId });
    const prepared = await prepareWorkspaceTurn(userId, value);
    expect(prepared.input?.message).toContain("Example Labs");
    expect(prepared.input?.message).toContain("Recursion needs a base case");
    const reply = JSON.stringify({ draft: `Dear Example Labs team, I am applying for the Frontend Engineer role. My resume describes recursion and a base case. ${"I would welcome a conversation about the role. ".repeat(2)}` });
    await updateWorkspaceTurn(userId, { ...ref(value), action: "finalize", reply });
    expect((await workspaceFeatureResult(userId, value.conversationId, value.turnId)).result).toMatchObject({ applicationId: application.id, mode: "desktop-ai" });

    const stale = await claim({ kind: "career_letter", applicationId: application.id, resumeFileId: fileId });
    await prepareWorkspaceTurn(userId, stale);
    await db.application.update({ where: { id: application.id }, data: { company: "Changed Labs" } });
    await expect(updateWorkspaceTurn(userId, { ...ref(stale), action: "finalize", reply })).rejects.toMatchObject({ status: 409 });
    await db.application.delete({ where: { id: application.id } });
  });
  it("creates server-owned workspace steps with approvals and forbids hosted replanning", async () => {
    const run = await createRun(userId, { agentId, goal: "Review recursion", executor: "desktop" });
    const value = await claim({ kind: "workspace_plan", runId: run.id }); await prepareWorkspaceTurn(userId, value);
    await expect(updateWorkspaceTurn(userId, { ...ref(value), action: "finalize", reply: '{"finding":5}' })).rejects.toMatchObject({ status: 422 });
    await updateWorkspaceTurn(userId, { ...ref(value), action: "finalize", reply: JSON.stringify({ finding: "Review the base case", task: { title: "Trace a recursive call", priority: "medium" }, draft: null }) });
    const finished = await resumeRun(run.id, userId); expect(finished.status).toBe("awaiting_approval");
    expect(await db.approval.count({ where: { runId: run.id, ownerId: userId, status: "pending" } })).toBe(1);
    const blocked = await createRun(userId, { agentId, goal: "Cannot run on service", executor: "desktop" });
    expect((await executeRun(blocked.id, userId)).status).toBe("failed");
  });
  it("counts all due-today non-cancelled tasks beyond bounded lists and separates overdue", async () => {
    await db.task.createMany({ data: Array.from({ length: 35 }, (_, i) => ({ ownerId: userId, title: `Today ${i}`, dueDate: new Date("2026-11-27T19:00:00Z"), status: i < 5 ? "completed" : i === 5 ? "cancelled" : "todo" })) });
    await db.task.create({ data: { ownerId: userId, title: "Overdue", dueDate: new Date("2026-11-27T18:29:59Z") } });
    const summary = await todaySummary(userId, 2, new Date("2026-11-27T20:00:00Z"));
    expect(summary.date).toBe("2026-11-28"); expect(summary.progress).toEqual({ completed: 5, total: 34 });
    expect(summary.dueToday).toHaveLength(2); expect(summary.counts.dueToday).toBe(29); expect(summary.overdue).toHaveLength(1);
    expect((await todaySummary(otherId, 2, new Date("2026-11-27T20:00:00Z"))).progress.total).toBe(0);
  });
});
