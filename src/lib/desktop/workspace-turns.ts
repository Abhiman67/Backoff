import { featureContext, prepareFeature, finalizeFeature } from "./features";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http-error";
import { buildChatInput, findChatAssignment, saveStudyPlan } from "@/lib/agents/chat-context";
import { chatTurnFilter, chatTurnSnapshot, conversationTurnKey, desktopChatType, expireDesktopTurns, nextTurnCreatedAt } from "@/lib/agents/turn-records";
import { DEFAULT_CONVERSATION_TITLE, titleFromFirstMessage } from "@/lib/conversation-title";
import { assignmentQuestionPrefix } from "@/lib/study-coach-thread";
import { REPLY_SOURCES_ROLE, replySourceRecordId } from "@/lib/reply-sources";
import { desktopChatRequest } from "./chat-contract";
import { digest } from "./pairing";

const reference = { conversationId: z.string().min(1).max(200), turnId: z.uuid(), token: z.string().regex(/^[a-f0-9]{64}$/) };
const prepare = z.object({ action: z.literal("prepare"), ...reference, provider: z.enum(["gemini", "codex"]), request: desktopChatRequest }).strict();
const finish = z.object({ action: z.literal("finalize"), ...reference, reply: z.string().trim().min(1).max(24000) }).strict();
const control = z.object({ action: z.enum(["heartbeat", "cancel", "status"]), ...reference }).strict();
export const workspaceTurnAction = z.union([prepare, finish, control]);
const originalRequest = z.union([desktopChatRequest.options[0], desktopChatRequest.options[1], desktopChatRequest.options[2], desktopChatRequest.options[3], desktopChatRequest.options[4], desktopChatRequest.options[5]]);
const inputSchema = z.object({
  system: z.string(), message: z.string(), context: z.string().optional(),
  history: z.array(z.object({ role: z.string(), content: z.string() })),
  contextFiles: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
  output: z.object({ kind: z.enum(["study_plan", "file_study", "practice", "workspace_plan", "career_letter"]), assignmentTitle: z.string().optional() }).optional(),
});
const payloadSchema = z.object({
  tokenHash: z.string(), provider: z.enum(["gemini", "codex"]), request: originalRequest,
  feature: featureContext.optional(), result: z.json().optional(), messageId: z.string().optional(), input: inputSchema.optional(), replyHash: z.string().optional(),
});
const lease = () => new Date(Date.now() + 90_000);
const activeStatuses = ["queued", "running", "retrying", "desktop_preparing", "desktop_running"];

async function findRecord(tx: Prisma.TransactionClient, userId: string, value: z.infer<typeof control> | z.infer<typeof finish>) {
  const record = await tx.jobRecord.findUnique({ where: { idempotencyKey: conversationTurnKey(value.conversationId, value.turnId) } });
  if (!record || record.type !== desktopChatType || record.userId !== userId) throw new HttpError("NOT_FOUND", 404, "Desktop turn not found.");
  const data = payloadSchema.parse(JSON.parse(record.payload));
  if (data.tokenHash !== digest(value.token)) throw new HttpError("FORBIDDEN", 403, "Invalid desktop turn proof.");
  return { record, data };
}

export async function prepareWorkspaceTurn(userId: string, value: z.infer<typeof prepare>) {
  if (value.request.turnId !== value.turnId) throw new HttpError("INVALID_INPUT", 400, "Turn identifiers do not match.");
  await expireDesktopTurns(userId, value.conversationId);
  const conversation = await db.conversation.findFirst({ where: { id: value.conversationId, userId }, include: { agent: true } });
  if (!conversation) throw new HttpError("NOT_FOUND", 404, "Conversation not found.");
  const claimed = await db.$transaction(async tx => {
    await tx.conversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } });
    const prior = await tx.jobRecord.findUnique({ where: { idempotencyKey: conversationTurnKey(conversation.id, value.turnId) } });
    if (prior && prior.type !== desktopChatType) throw new HttpError("EXECUTOR_CONFLICT", 409, "This turn belongs to the hosted provider. Start a new request after it finishes.");
    const data = prior ? payloadSchema.parse(JSON.parse(prior.payload)) : null;
    if (prior?.status === "completed" && data && value.request.kind !== "retry") {
      if (data.provider !== value.provider || JSON.stringify(data.request) !== JSON.stringify(originalRequest.parse(value.request))) throw new HttpError("TURN_CONFLICT", 409, "This turn already belongs to a different request.");
      return { record: prior, data };
    }
    if (prior && data && data.tokenHash === digest(value.token)) {
      if (data.provider !== value.provider || (value.request.kind !== "retry" && JSON.stringify(data.request) !== JSON.stringify(originalRequest.parse(value.request)))) throw new HttpError("TURN_CONFLICT", 409, "This turn already belongs to a different request.");
      if (prior.status === "completed") return { record: prior, data };
      if (prior.status === "desktop_running" && data.input) return { record: prior, data };
      throw new HttpError("TURN_INTERRUPTED", 409, "Recover the interrupted turn before retrying.");
    }
    if (prior && (value.request.kind !== "retry" || !["desktop_interrupted", "cancelled"].includes(prior.status))) throw new HttpError("TURN_CONFLICT", 409, "Recover this turn or explicitly retry it from the Mac app.");
    if (!prior && value.request.kind === "retry") throw new HttpError("NOT_FOUND", 404, "Turn not found.");
    const active = await tx.jobRecord.findFirst({ where: { ...chatTurnFilter(userId, conversation.id), status: { in: activeStatuses } } });
    if (active) throw new HttpError("CHAT_BUSY", 409, "This conversation already has a reply in progress.");
    if (prior && await tx.jobRecord.findFirst({ where: { ...chatTurnFilter(userId, conversation.id), createdAt: { gt: prior.createdAt } } })) throw new HttpError("TURN_SUPERSEDED", 409, "A newer request exists. Start a new question instead.");
    const request = value.request.kind === "retry" ? data?.request : value.request;
    if (!request) throw new HttpError("NOT_FOUND", 404, "Original request not found.");
    const messageId = request.kind === "chat" ? data?.messageId ?? `${request.assignmentId ? assignmentQuestionPrefix(request.assignmentId) : "chat-user-"}${value.turnId}-${conversation.id}` : undefined;
    const next: z.infer<typeof payloadSchema> = { tokenHash: digest(value.token), provider: value.provider, request, messageId };
    if (!prior && request.kind === "chat" && messageId) {
      await tx.message.create({ data: { id: messageId, conversationId: conversation.id, role: "user", content: request.message } });
      await tx.conversation.updateMany({ where: { id: conversation.id, title: DEFAULT_CONVERSATION_TITLE }, data: { title: titleFromFirstMessage(request.message) } });
    }
    const record = prior
      ? await tx.jobRecord.update({ where: { id: prior.id }, data: { payload: JSON.stringify(next), status: "desktop_preparing", nextAttemptAt: lease(), lastError: null } })
      : await tx.jobRecord.create({ data: { userId, type: desktopChatType, createdAt: await nextTurnCreatedAt(tx, userId, conversation.id), idempotencyKey: conversationTurnKey(conversation.id, value.turnId), status: "desktop_preparing", payload: JSON.stringify(next), nextAttemptAt: lease(), maxRetries: 0 } });
    return { record, data: next };
  });
  if (claimed.record.status === "completed") return { turn: chatTurnSnapshot(claimed.record), completed: true };
  if (claimed.data.input) return { turn: chatTurnSnapshot(claimed.record), input: claimed.data.input };
  try {
    const request = claimed.data.request;
    if (request.kind === "file_study" || request.kind === "practice" || request.kind === "workspace_plan" || request.kind === "career_letter") {
      const prepared = await prepareFeature(userId, request);
      if (request.kind === "workspace_plan" && prepared.feature.run?.agentId !== conversation.agentId) throw new HttpError("FORBIDDEN", 403, "Run agent does not match the conversation.");
      const input = inputSchema.parse(prepared.input);
      const update = await db.jobRecord.updateMany({ where: { id: claimed.record.id, status: "desktop_preparing", payload: claimed.record.payload }, data: { payload: JSON.stringify({ ...claimed.data, input, feature: prepared.feature }), status: "desktop_running", nextAttemptAt: lease() } });
      if (!update.count) throw new HttpError("TURN_CONFLICT", 409, "The turn was cancelled or replaced.");
      return { turn: { id: value.turnId, status: "running", executor: "desktop" }, input };
    }
    const assignment = await findChatAssignment(userId, request.assignmentId);
    if (request.assignmentId && (!assignment || conversation.agent.template !== "study-coach")) throw new HttpError("NOT_FOUND", 404, "Classroom assignment unavailable.");
    if (request.kind === "study_plan" && (!assignment || ["completed", "cancelled"].includes(assignment.status))) throw new HttpError("INVALID_INPUT", 400, "This assignment is closed.");
    const before = claimed.data.messageId ? await db.message.findFirstOrThrow({ where: { id: claimed.data.messageId, conversationId: conversation.id } }) : undefined;
    const input = await buildChatInput({
      conv: conversation, assignment, before,
      message: request.kind === "chat" ? request.message : 'Return JSON with one "sessions" array of exactly three study task titles, each under 200 characters with a time estimate. Use the real assignment deadline. Omit prose and the response footer.',
      attachmentIds: request.kind === "chat" ? request.attachmentIds : undefined,
      retrievalMode: "lexical",
    });
    const prepared = inputSchema.parse({ ...input, ...(request.kind === "study_plan" && assignment && { output: { kind: "study_plan", assignmentTitle: assignment.title }, system: input.system + "\nReturn only the requested JSON; omit the response footer." }) });
    const update = await db.jobRecord.updateMany({ where: { id: claimed.record.id, status: "desktop_preparing", payload: claimed.record.payload }, data: { payload: JSON.stringify({ ...claimed.data, input: prepared }), status: "desktop_running", nextAttemptAt: lease() } });
    if (!update.count) throw new HttpError("TURN_CONFLICT", 409, "The turn was cancelled or replaced.");
    return { turn: { id: value.turnId, status: "running", executor: "desktop" }, input: prepared };
  } catch (error) {
    await db.jobRecord.updateMany({ where: { id: claimed.record.id, status: "desktop_preparing", payload: claimed.record.payload }, data: { status: "desktop_interrupted", lastError: "Could not prepare authorized desktop context." } });
    throw error;
  }
}

export async function updateWorkspaceTurn(userId: string, value: z.infer<typeof control> | z.infer<typeof finish>) {
  return db.$transaction(async tx => {
    const { record, data } = await findRecord(tx, userId, value);
    const conversation = await tx.conversation.findFirst({ where: { id: value.conversationId, userId }, include: { agent: true } });
    if (!conversation) throw new HttpError("NOT_FOUND", 404, "Conversation was removed.");
    if (value.action === "status") return { turn: chatTurnSnapshot(record) };
    if (record.status === "completed") {
      if (value.action === "finalize" && data.replyHash !== digest(value.reply)) throw new HttpError("TURN_CONFLICT", 409, "This turn already has a different response.");
      return { turn: chatTurnSnapshot(record) };
    }
    if (value.action === "cancel") {
      await tx.jobRecord.updateMany({ where: { id: record.id, status: { in: ["desktop_preparing", "desktop_running", "desktop_interrupted"] } }, data: { status: "desktop_interrupted", nextAttemptAt: null, lastError: "Desktop generation interrupted. Retry explicitly." } });
      return { turn: { id: value.turnId, status: "dead_letter", executor: "desktop" } };
    }
    if (value.action === "heartbeat") {
      const renewed = await tx.jobRecord.updateMany({ where: { id: record.id, status: "desktop_running", payload: record.payload }, data: { nextAttemptAt: lease() } });
      if (!renewed.count) throw new HttpError("TURN_INTERRUPTED", 409, "The desktop lease is no longer active.");
      return { renewed: true };
    }
    if (value.action !== "finalize") throw new HttpError("INVALID_INPUT", 400, "Unknown turn operation.");
    if (!["desktop_running", "desktop_interrupted"].includes(record.status) || !data.input) throw new HttpError("TURN_CLOSED", 409, "This turn cannot accept a result.");
    if (Date.now() - record.createdAt.getTime() > 24 * 60 * 60_000) throw new HttpError("TURN_EXPIRED", 410, "This result expired. Discard it and start a new turn.");
    const newer = await tx.jobRecord.findFirst({ where: { ...chatTurnFilter(userId, conversation.id), createdAt: { gt: record.createdAt } } });
    if (newer) throw new HttpError("TURN_SUPERSEDED", 409, "A newer request exists. This response cannot be appended.");
    const claimed = await tx.jobRecord.updateMany({ where: { id: record.id, status: record.status, payload: record.payload }, data: { status: "completed", nextAttemptAt: null, payload: JSON.stringify({ ...data, replyHash: digest(value.reply) }) } });
    if (!claimed.count) throw new HttpError("TURN_CONFLICT", 409, "This turn changed. Check its status before retrying.");
    if (data.request.kind === "file_study" || data.request.kind === "practice" || data.request.kind === "workspace_plan" || data.request.kind === "career_letter") {
      if (!data.feature) throw new HttpError("INVALID_INPUT", 409, "Missing authorized action context.");
      const result = await finalizeFeature(tx, userId, data.request, data.feature, value.reply);
      await tx.jobRecord.update({ where: { id: record.id }, data: { payload: JSON.stringify({ ...data, replyHash: digest(value.reply), result }) } });
    } else if (data.request.kind === "study_plan") {
      const assignment = await tx.task.findFirst({ where: { id: data.request.assignmentId, ownerId: userId, externalProvider: "classroom" }, select: { id: true, title: true, dueDate: true, subjectId: true, assignmentSourceIds: true, status: true } });
      if (!assignment || ["completed", "cancelled"].includes(assignment.status)) throw new HttpError("INVALID_INPUT", 400, "This assignment is closed.");
      let output: unknown;
      try { output = JSON.parse(value.reply.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { throw new HttpError("INVALID_OUTPUT", 422, "The provider returned invalid JSON."); }
      const parsed = z.object({ sessions: z.array(z.string().trim().min(1).max(200)).length(3) }).safeParse(output);
      if (!parsed.success) throw new HttpError("INVALID_OUTPUT", 422, "The provider returned an invalid study plan.");
      await saveStudyPlan(tx, { id: conversation.id, userId, agentId: conversation.agentId, assignment, sessions: parsed.data.sessions });
    } else {
      const id = `chat-assistant-${record.id}`;
      await tx.message.create({ data: { id, conversationId: conversation.id, role: "assistant", content: value.reply } });
      if (data.input.contextFiles?.length) await tx.message.create({ data: { id: replySourceRecordId(id), conversationId: conversation.id, role: REPLY_SOURCES_ROLE, content: JSON.stringify(data.input.contextFiles.map(file => ({ id: file.id, label: file.name }))) } });
    }
    await tx.conversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } });
    await tx.usageEvent.create({ data: { ownerId: userId, type: "message" } });
    return { turn: { id: value.turnId, status: "completed", executor: "desktop" } };
  }, { timeout: 20_000 });
}

export async function workspaceFeatureResult(userId: string, conversationId: string, turnId: string) {
  await expireDesktopTurns(userId, conversationId);
  const record = await db.jobRecord.findUnique({ where: { idempotencyKey: conversationTurnKey(conversationId, turnId) } });
  if (!record || record.userId !== userId || record.type !== desktopChatType) throw new HttpError("NOT_FOUND", 404, "Action not found.");
  const data = payloadSchema.parse(JSON.parse(record.payload));
  return { status: record.status, result: data.result ?? null };
}
