import type { Metadata } from "next";
import "./globals.css";
import { ScrollRestoration } from "@/components/ScrollRestoration";

function resolveMetadataBase(): URL {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.NEXTAUTH_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined) ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined) ??
    "https://vidyasaarthin.vercel.app";

  try {
    return new URL(raw);
  } catch {
    return new URL("https://vidyasaarthin.vercel.app");
  }
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: "VidyaSarthi — Your personal AI team for college",
  description:
    "VidyaSarthi gives every student a personal team of AI agents — Study Coach, Project Guide, Career Scout and more — sharing your notes, projects and deadlines. You approve before anything is sent.",
  keywords: ["AI study planner", "student AI agents", "project guide", "career scout", "interview prep", "VidyaSarthi"],
  openGraph: {
    title: "VidyaSarthi — Your goals in. Momentum out.",
    description:
      "Six specialized student agents sharing one workspace. Study plans, project milestones, resume drafts — with human approval built in.",
    type: "website",
    url: "/",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "VidyaSarthi — Your personal AI team for college",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "VidyaSarthi — Meet the team behind your next big win",
    description: "Study Coach, Project Guide, Career Scout + 3 more. Free Starter plan.",
    images: [
      {
        url: "/twitter-image",
        alt: "VidyaSarthi — Your personal AI team for college",
      },
    ],
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <ScrollRestoration />
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
