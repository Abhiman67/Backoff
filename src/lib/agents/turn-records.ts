import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export const desktopChatType = "desktop.workspace-chat";
export const conversationTurnKey = (conversationId: string, turnId: string) => `chat:${conversationId}:${turnId}`;
export function chatTurnFilter(userId: string, conversationId: string) {
  return { userId, type: { in: ["agent.chat", desktopChatType] }, idempotencyKey: { startsWith: `chat:${conversationId}:` } };
}
export async function expireDesktopTurns(userId: string, conversationId: string) {
  await db.jobRecord.updateMany({ where: {
    ...chatTurnFilter(userId, conversationId), type: desktopChatType,
    status: { in: ["desktop_preparing", "desktop_running"] }, nextAttemptAt: { lte: new Date() },
  }, data: { status: "desktop_interrupted", lastError: "The Mac disconnected. Recover its saved response or retry from the Mac app." } });
}
export function chatTurnSnapshot(record: { idempotencyKey: string; status: string; type?: string } | null) {
  if (!record) return null;
  const desktop = record.type === desktopChatType;
  return {
    id: record.idempotencyKey.slice(-36),
    status: desktop ? ["desktop_running", "desktop_preparing"].includes(record.status) ? "running" : ["desktop_interrupted", "cancelled"].includes(record.status) ? "dead_letter" : record.status : record.status,
    ...(desktop && { executor: "desktop" }),
  };
}

export async function nextTurnCreatedAt(tx: Prisma.TransactionClient, userId: string, conversationId: string) {
  const latest = await tx.jobRecord.findFirst({ where: chatTurnFilter(userId, conversationId), orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  return new Date(Math.max(Date.now(), latest ? latest.createdAt.getTime() + 1 : 0));
}
