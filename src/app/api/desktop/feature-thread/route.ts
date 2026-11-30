import { z } from "zod";
import { db } from "@/lib/db";
import { handleApi, notFound, invalid } from "@/lib/api";
import { requireDesktopEnabled, requireSameOrigin } from "@/lib/desktop/pairing";

export const POST = handleApi(async (req, { userId }) => {
  requireDesktopEnabled(); requireSameOrigin(req);
  const parsed = z.object({ agentId: z.string().min(1).max(128).optional() }).strict().safeParse(await req.json());
  if (!parsed.success) throw invalid("Invalid action agent.");
  const agent = await db.agent.findFirst({ where: { ownerId: userId, ...(parsed.data.agentId ? { id: parsed.data.agentId } : { template: "study-coach" }) }, select: { id: true } });
  if (!agent) throw notFound("Agent — add Study Coach to your team first");
  const conversation = await db.conversation.upsert({ where: { id: `desktop-actions-${agent.id}` }, update: {}, create: { id: `desktop-actions-${agent.id}`, userId, agentId: agent.id, title: "Desktop study actions" } });
  return Response.json({ conversationId: conversation.id }, { headers: { "Cache-Control": "no-store" } });
}, { rateLimit: { keyPrefix: "desktop-actions", limit: 30 } });
