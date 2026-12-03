import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApi, notFound } from "@/lib/api";
import { enqueue } from "@/lib/jobs/queue";
import "@/lib/jobs/processors";

export const GET = handleApi<{ id: string }>(async (request, { userId: ownerId }, params) => {
  const { id } = params;
  const file = await db.file.findFirst({ where: { id, ownerId, status: { not: "deleted" } } });
  if (!file) throw notFound("File");
  if (new URL(request.url).searchParams.get("download") === "1") {
    if (!file.storageKey) return NextResponse.json({ error: "This file no longer has downloadable content." }, { status: 409 });
    const { objectStorage } = await import("@/lib/storage");
    const bytes = await objectStorage.get(file.storageKey);
    if (!bytes) throw notFound("File content");
    const safeFilename = file.name.replace(/[\r\n"\\/]/g, "_");
    const encodedFilename = encodeURIComponent(file.name).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
    return new NextResponse(bytes as BodyInit, { headers: {
      "Content-Type": file.mimeType || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodedFilename}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  }
  return NextResponse.json({ file });
});

export const DELETE = handleApi<{ id: string }>(async (_req, { userId: ownerId }, params) => {
  const { id } = params;
  const file = await db.file.findFirst({ where: { id, ownerId, status: { not: "deleted" } } });
  if (!file) throw notFound("File");
  // Soft delete: keep the row for audit, drop bytes + chunks.
  if (file.storageKey) {
    const { objectStorage } = await import("@/lib/storage");
    await objectStorage.del(file.storageKey);
  }
  await db.fileChunk.deleteMany({ where: { fileId: id } });
  await db.file.update({ where: { id }, data: { status: "deleted", textContent: "", storageKey: null } });
  return NextResponse.json({ ok: true });
});

export const POST = handleApi<{ id: string }>(async (_req, { userId: ownerId }, params) => {
  const { id } = params;
  const file = await db.file.findFirst({ where: { id, ownerId, status: { not: "deleted" } } });
  if (!file) throw notFound("File");
  if (!file.storageKey) return NextResponse.json({ error: "This file no longer has downloadable content." }, { status: 409 });

  await db.$transaction([
    db.file.update({ where: { id }, data: { status: "processing", textContent: "", failureReason: null } }),
    db.fileChunk.deleteMany({ where: { fileId: id } }),
  ]);
  await enqueue("file.extract", { fileId: id, ownerId }, { idempotencyKey: `file.extract:${id}:reprocess:${Date.now()}` });
  const refreshed = await db.file.findUnique({ where: { id } });
  return NextResponse.json({ file: refreshed });
}, { rateLimit: { keyPrefix: "file-reprocess", limit: 10 } });
