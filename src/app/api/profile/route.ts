import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { profileSchema } from "@/lib/validations";
import { handleApi, invalid } from "@/lib/api";
import { objectStorage } from "@/lib/storage";
import { googleSignInEnabled } from "@/lib/auth-options";

export const GET = handleApi(async (_req, { userId }) => {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      googleSubject: true,
      createdAt: true,
      updatedAt: true,
      profile: true,
    },
  });
  if (!user) return NextResponse.json({ user: null });
  const { googleSubject, ...profile } = user;
  return NextResponse.json({ user: { ...profile, googleLinked: Boolean(googleSubject), googleAvailable: googleSignInEnabled() } });
});

export const PATCH = handleApi(async (req, { userId }) => {
  const body = await req.json();
  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) throw invalid("Invalid input");
  const { timeZone, name, institution, degree, semester, goals, subjects, skills, interests, studyHours, careerTarget, onboardingDone } = parsed.data;
  if (name) await db.user.update({ where: { id: userId }, data: { name } });
  await db.profile.upsert({
    where: { userId },
    create: {
      userId, timeZone, institution, degree, semester,
      goals: goals ?? [], subjects: subjects ?? [],
      skills: skills ?? [], interests: interests ?? [],
      studyHours, careerTarget, onboardingDone: !!onboardingDone,
    },
    update: {
      timeZone, institution, degree, semester,
      ...(goals !== undefined ? { goals } : {}),
      ...(subjects !== undefined ? { subjects } : {}),
      ...(skills !== undefined ? { skills } : {}),
      ...(interests !== undefined ? { interests } : {}),
      studyHours, careerTarget,
      ...(onboardingDone !== undefined ? { onboardingDone } : {}),
    },
  });
  return NextResponse.json({ ok: true });
});

export const DELETE = handleApi(async (_req, { userId }) => {
  const files = await db.file.findMany({ where: { ownerId: userId }, select: { storageKey: true } });
  await Promise.all(files.flatMap((file) => file.storageKey ? [objectStorage.del(file.storageKey)] : []));
  await db.user.delete({ where: { id: userId } });
  return NextResponse.json({ ok: true });
});
