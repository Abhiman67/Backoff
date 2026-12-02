import { handleApi } from "@/lib/api";
import { todaySummary } from "@/lib/today";
import { requireDesktopEnabled } from "@/lib/desktop/pairing";
export const GET = handleApi(async (req, { userId }) => {
  requireDesktopEnabled();
  const requested = Number(new URL(req.url).searchParams.get("limit"));
  const limit = Number.isSafeInteger(requested) && requested >= 50 ? Math.min(requested, 1000) : 20;
  return Response.json(await todaySummary(userId, limit), { headers: { "Cache-Control": "no-store" } });
});
