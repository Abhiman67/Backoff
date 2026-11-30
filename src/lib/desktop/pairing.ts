import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http-error";

export const pairingRequest = z.object({ id: z.uuid(), challenge: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
export const pairingProof = z.object({ id: z.uuid(), verifier: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
const payload = z.object({ challenge: z.string(), expiresAt: z.number() });
const key = (id: string) => `desktop-pairing:${id}`;
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export function requireDesktopEnabled() {
  if (process.env.DESKTOP_APP_ENABLED !== "true") throw new HttpError("NOT_FOUND", 404, "Desktop connections are not enabled on this service.");
}

export function requireSameOrigin(req: Request) {
  const trustedOrigin = new URL(process.env.AUTH_URL || process.env.NEXTAUTH_URL || req.url).origin;
  if (req.headers.get("origin") !== trustedOrigin) throw new HttpError("FORBIDDEN", 403, "Request origin is not allowed.");
}

export async function createPairing(value: z.infer<typeof pairingRequest>) {
  requireDesktopEnabled();
  await db.jobRecord.create({ data: {
    type: "desktop.pairing", idempotencyKey: key(value.id), status: "desktop_pending", maxRetries: 0,
    payload: JSON.stringify({ challenge: value.challenge, expiresAt: Date.now() + 5 * 60_000 }),
  } });
}

async function pairing(id: string) {
  const record = await db.jobRecord.findUnique({ where: { idempotencyKey: key(id) } });
  if (!record || record.type !== "desktop.pairing") throw new HttpError("PAIRING_EXPIRED", 410, "This desktop connection has expired. Start again in the Mac app.");
  const data = payload.parse(JSON.parse(record.payload));
  if (data.expiresAt <= Date.now()) throw new HttpError("PAIRING_EXPIRED", 410, "This desktop connection has expired. Start again in the Mac app.");
  return { record, data };
}

export async function approvePairing(id: string, userId: string) {
  requireDesktopEnabled();
  const { record } = await pairing(id);
  const approved = await db.jobRecord.updateMany({ where: { id: record.id, status: "desktop_pending", userId: null }, data: { status: "desktop_approved", userId } });
  if (!approved.count) throw new HttpError("PAIRING_USED", 409, "This connection has already been approved or used.");
}

export async function verifyPairing(value: z.infer<typeof pairingProof>) {
  requireDesktopEnabled();
  const found = await pairing(value.id);
  const supplied = Buffer.from(digest(value.verifier));
  const expected = Buffer.from(found.data.challenge);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw new HttpError("FORBIDDEN", 403, "Invalid desktop connection proof.");
  return found.record;
}

export async function consumePairing(value: unknown) {
  const parsed = pairingProof.safeParse(value);
  if (!parsed.success) return null;
  const record = await verifyPairing(parsed.data);
  if (record.status !== "desktop_approved" || !record.userId) return null;
  const user = await db.user.findUnique({ where: { id: record.userId }, select: { id: true, email: true, name: true } });
  if (!user) return null;
  const consumed = await db.jobRecord.updateMany({ where: { id: record.id, status: "desktop_approved", userId: user.id }, data: { status: "desktop_consumed" } });
  return consumed.count ? user : null;
}
