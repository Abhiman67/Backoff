import { handleApi } from "@/lib/api";
import { todaySummary } from "@/lib/today";
import { requireDesktopEnabled } from "@/lib/desktop/pairing";
export const GET = handleApi(async (_req, { userId }) => {
  requireDesktopEnabled();
  return Response.json(await todaySummary(userId), { headers: { "Cache-Control": "no-store" } });
});
