import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { z } from "zod";
import { DesktopConnect } from "./request";

export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  if (!z.uuid().safeParse(id).success || !id || process.env.DESKTOP_APP_ENABLED !== "true") return <main className="wrap"><h1>Desktop connection unavailable</h1><p>Start a new connection from the Mac app.</p></main>;
  const session = await auth();
  if (!session?.user) redirect(`/login?callbackUrl=${encodeURIComponent(`/desktop/connect?id=${id}`)}`);
  return <DesktopConnect id={id} email={session.user.email ?? "your account"} />;
}
