import { cookies } from "next/headers";
import { auth, signIn } from "@/auth";
import { GOOGLE_LINK_COOKIE, googleSignInEnabled } from "@/lib/auth-options";

export async function POST(request: Request) {
  const trustedOrigin = new URL(process.env.AUTH_URL || process.env.NEXTAUTH_URL || request.url).origin;
  if (request.headers.get("origin") !== trustedOrigin) return new Response("Forbidden", { status: 403 });
  const userId = (await auth())?.user?.id;
  if (!userId) return Response.redirect(new URL("/login", request.url), 303);
  if (!googleSignInEnabled()) return Response.redirect(new URL("/app/settings/profile", request.url), 303);

  (await cookies()).set(GOOGLE_LINK_COOKIE, userId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  const url = await signIn("google", { redirect: false, redirectTo: "/app/settings/profile?google=linked" });
  if (request.headers.get("accept")?.includes("application/json")) {
    return Response.json({ authUrl: url }, { headers: { "Cache-Control": "no-store" } });
  }
  return Response.redirect(url, 303);
}
