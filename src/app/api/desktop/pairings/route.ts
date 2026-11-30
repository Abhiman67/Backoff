import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApi, invalid } from "@/lib/api";
import { apiError } from "@/lib/api-errors";
import { HttpError } from "@/lib/http-error";
import { rateLimitDistributed } from "@/lib/rate-limit";
import { approvePairing, createPairing, pairingProof, pairingRequest, requireSameOrigin, verifyPairing } from "@/lib/desktop/pairing";

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
    if (!(await rateLimitDistributed(`desktop-pair:${ip}`, 60))) return apiError("RATE_LIMITED", "Try again later.", 429);
    const body: unknown = await req.json();
    const request = z.discriminatedUnion("action", [
      pairingRequest.extend({ action: z.literal("create") }),
      pairingProof.extend({ action: z.literal("poll") }),
    ]).parse(body);
    if (request.action === "create") {
      await createPairing(request);
      return NextResponse.json({ created: true }, { status: 201 });
    }
    const record = await verifyPairing(request);
    return NextResponse.json({ ready: record.status === "desktop_approved" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof HttpError) return apiError(error.code, error.message, error.status);
    return apiError("INVALID_PAIRING", "Could not create or check this desktop connection.", 400);
  }
}

export const PATCH = handleApi(async (req, { userId }) => {
  requireSameOrigin(req);
  const parsed = z.object({ id: z.uuid() }).strict().safeParse(await req.json());
  if (!parsed.success) throw invalid("Invalid desktop connection.");
  await approvePairing(parsed.data.id, userId);
  return NextResponse.json({ approved: true });
});
