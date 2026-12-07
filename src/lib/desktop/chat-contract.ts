import { z } from "zod";
import { chatAttachmentIds } from "@/lib/chat-attachments";

export const desktopChatRequest = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("chat"), message: z.string().trim().min(1).max(4000), assignmentId: z.string().min(1).optional(), attachmentIds: chatAttachmentIds.optional(), turnId: z.uuid() }).strict(),
  z.object({ kind: z.literal("study_plan"), assignmentId: z.string().min(1), turnId: z.uuid() }).strict(),
  z.object({ kind: z.literal("file_study"), turnId: z.uuid(), fileId: z.string().min(1).max(128), action: z.enum(["summarize", "flashcards", "quiz"]) }).strict(),
  z.object({ kind: z.literal("practice"), turnId: z.uuid(), assignmentId: z.string().min(1).max(128) }).strict(),
  z.object({ kind: z.literal("workspace_plan"), turnId: z.uuid(), runId: z.string().min(1).max(128) }).strict(),
  z.object({ kind: z.literal("career_letter"), turnId: z.uuid(), applicationId: z.string().min(1).max(128), resumeFileId: z.string().min(1).max(128).optional() }).strict(),
  z.object({ kind: z.literal("retry"), turnId: z.uuid() }).strict(),
]);
export type ConversationTurnRequest = z.infer<typeof desktopChatRequest>;
export const desktopChatSnapshot = z.object({
  conversationId: z.string(), turnId: z.uuid(),
  phase: z.enum(["running", "saving", "completed", "pending_sync", "interrupted"]),
  text: z.string().max(24000), error: z.string().optional(),
});
export type DesktopChatSnapshot = z.infer<typeof desktopChatSnapshot>;
export type DesktopResult<T> = { ok: true; value: T } | { ok: false; error: string };
export type WorkspaceDesktopBridge = {
  connect: () => Promise<DesktopResult<unknown>>;
  openGoogleLink: () => Promise<DesktopResult<boolean>>;
  openIntegrations: () => Promise<DesktopResult<boolean>>;
  submit: (value: { conversationId: string; request: ConversationTurnRequest }) => Promise<DesktopResult<{ turn: { id: string; status: string; executor: "desktop" } }>>;
  snapshot: (conversationId: string) => Promise<DesktopResult<DesktopChatSnapshot | null>>;
  recover: (conversationId: string) => Promise<DesktopResult<DesktopChatSnapshot | null>>;
  cancel: (conversationId: string) => Promise<DesktopResult<boolean>>;
  today: () => Promise<DesktopResult<unknown>>;
  disconnect: () => Promise<DesktopResult<boolean>>;
  onUpdate: (callback: (value: DesktopChatSnapshot) => void) => () => void;
};
declare global { interface Window { vidyasarthiDesktop?: WorkspaceDesktopBridge } }
