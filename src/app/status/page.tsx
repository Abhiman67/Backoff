import type { Metadata } from "next";
import StatusPanel from "./StatusPanel";

export const metadata: Metadata = {
  title: "Status — VidyaSarthi",
  description: "Live application database and job queue status for VidyaSarthi.",
};

export default function StatusPage() {
  return <StatusPanel />;
}
