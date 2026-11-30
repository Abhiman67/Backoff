import { NextResponse } from "next/server";
import { handleApi, HttpError, invalid } from "@/lib/api";
import { getQuota } from "@/lib/quotas";
import { requireDesktopEnabled, requireSameOrigin } from "@/lib/desktop/pairing";
import { prepareWorkspaceTurn, updateWorkspaceTurn, workspaceTurnAction, workspaceFeatureResult } from "@/lib/desktop/workspace-turns";

export const POST = handleApi(async (req, { userId }) => {
  requireDesktopEnabled();
  requireSameOrigin(req);
  const parsed = workspaceTurnAction.safeParse(await req.json());
  if (!parsed.success) throw invalid("Invalid workspace desktop turn.");
  if (parsed.data.action === "prepare") {
    if (!(await getQuota(userId, "messages")).allowed) throw new HttpError("QUOTA_EXCEEDED", 402, "Message quota exceeded.");
    return NextResponse.json(await prepareWorkspaceTurn(userId, parsed.data), { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(await updateWorkspaceTurn(userId, parsed.data), { headers: { "Cache-Control": "no-store" } });
}, { rateLimit: { keyPrefix: "desktop-workspace", limit: 120 } });

export const GET = handleApi(async (req, { userId }) => {
  requireDesktopEnabled();
  const url = new URL(req.url);
  const conversationId = url.searchParams.get("conversationId") ?? "";
  const turnId = url.searchParams.get("turnId") ?? "";
  if (!conversationId || conversationId.length > 200 || !/^[a-f0-9-]{36}$/i.test(turnId)) throw invalid("Invalid action reference.");
  return NextResponse.json(await workspaceFeatureResult(userId, conversationId, turnId), { headers: { "Cache-Control": "no-store" } });
});
