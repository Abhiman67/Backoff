import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApi, invalid, HttpError } from "@/lib/api";
import { analyzeCareerResume, CAREER_ROLES } from "@/lib/career-analysis";
import { z } from "zod";

export const POST = handleApi(async (req, { userId }) => {
  const parsed = z.object({ fileId: z.string().min(1).max(128), targetRole: z.enum(CAREER_ROLES) }).strict().safeParse(await req.json());
  if (!parsed.success) throw invalid("Choose an uploaded resume and a supported target role.");
  const { fileId, targetRole } = parsed.data;
  const file = await db.file.findFirst({ where: { id: fileId, ownerId: userId, status: "ready" } });
  if (!file) throw new HttpError("FILE_NOT_FOUND", 404, "Choose a ready resume you own.");
  const text = file.textContent ?? "";
  if (text.trim().length < 20) throw new HttpError("RESUME_TEXT_REQUIRED", 422, "This file does not contain enough extracted resume text.");

  const analysis = analyzeCareerResume(text, targetRole);

  return NextResponse.json({
    ...analysis,
    note: file
      ? `Extracted and parsed from ${file.name}. Review and align with target job requirements.`
      : `Keyword comparison based on this role's requirements. This is not an ATS score.`,
  });
});
