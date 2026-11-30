import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApi } from "@/lib/api";
import { requireDesktopEnabled } from "@/lib/desktop/pairing";

export const GET = handleApi(async (_, { userId }) => {
  requireDesktopEnabled();
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, email: true, name: true } });
  return NextResponse.json({ user }, { headers: { "Cache-Control": "no-store" } });
});
