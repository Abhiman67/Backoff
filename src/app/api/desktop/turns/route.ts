import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApi, HttpError, invalid } from "@/lib/api";
import { requireDesktopEnabled, requireSameOrigin } from "@/lib/desktop/pairing";
import { finishDesktopTurn, finishTurn, prepareDesktopTurn, prepareTurn } from "@/lib/desktop/turns";
import { getQuota } from "@/lib/quotas";

export const POST = handleApi(async (req, { userId }) => {
  requireDesktopEnabled();
  requireSameOrigin(req);
  const parsed = z.union([prepareTurn, finishTurn]).safeParse(await req.json());
  if (!parsed.success) throw invalid("Invalid desktop turn request.");
  if (parsed.data.action === "prepare") {
    if (!(await getQuota(userId, "messages")).allowed) throw new HttpError("QUOTA_EXCEEDED", 402, "Message quota exceeded.");
    return NextResponse.json(await prepareDesktopTurn(userId, parsed.data), { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(await finishDesktopTurn(userId, parsed.data), { headers: { "Cache-Control": "no-store" } });
}, { rateLimit: { keyPrefix: "desktop-turn", limit: 30 } });
