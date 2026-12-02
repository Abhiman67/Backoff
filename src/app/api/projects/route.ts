import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projectSchema } from "@/lib/validations";
import { handleApi, invalid } from "@/lib/api";

export const GET = handleApi(async (req, { userId: id }) => {
  const url = new URL(req.url);
  const take = Math.min(Math.max(Number(url.searchParams.get("take") || 50), 1), 100);
  const cursor = url.searchParams.get("cursor");
  if (url.searchParams.get("view") === "options") {
    const options = await db.project.findMany({
      where: { ownerId: id }, select: { id: true, name: true },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take,
    });
    return NextResponse.json({ projects: options }, { headers: { "Cache-Control": "private, max-age=15", Vary: "Cookie" } });
  }
  if (url.searchParams.get("view") === "overview") {
    const projects = await db.project.findMany({
      where: { ownerId: id },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: Math.min(take, 3),
      select: { id: true, name: true, type: true, tasks: { select: { status: true } } },
    });
    return NextResponse.json({ projects });
  }
  const projects = await db.project.findMany({ where: { ownerId: id }, include: { tasks: { take: 100 } }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: take + 1, ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}) });
  const hasMore = projects.length > take;
  if (hasMore) projects.pop();
  return NextResponse.json({ projects, nextCursor: hasMore ? projects.at(-1)?.id ?? null : null });
});

export const POST = handleApi(async (req, { userId: id }) => {
  const body = await req.json();
  const parsed = projectSchema.safeParse(body);
  if (!parsed.success) throw invalid("Name required");
  const { name, description, type, targetDate } = parsed.data;
  const p = await db.project.create({
    data: { ownerId: id, name, description: description ?? "", type: type ?? "major", targetDate: targetDate ? new Date(targetDate) : undefined },
  });
  return NextResponse.json({ project: p }, { status: 201 });
});
