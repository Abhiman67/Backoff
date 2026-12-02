"use client";
import Link from "next/link";
import { WorkspaceDataProvider } from "./WorkspaceData";
import { LogoMark } from "@/components/Logo";
import { signOut } from "@/lib/desktop/sign-out";
import Topbar from "./Topbar";
import { SideNav, MobileNav } from "./SideNav";
import SidebarUpgrade from "./SidebarUpgrade";

export default function AppShell({ children, account, initialDismissed = false, desktop = false }: {
  children: React.ReactNode;
  account: { id: string; name: string; email: string };
  initialDismissed?: boolean;
  desktop?: boolean;
}) {
  const { email } = account;
  const name = account.name.trim() || email;
  const tag = account.name.trim()
    ? name.split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join("").toUpperCase()
    : email.slice(0, 2).toUpperCase();

  return (
    <WorkspaceDataProvider key={account.id}>
    <div className={desktop ? "dash-layout desktop-dash-layout" : "dash-layout"}>
      <aside className="sidebar">
        <div className="sidebar-main">
          <Link href="/app" className="brand">
            <LogoMark /> VidyaSarthi
          </Link>
          <SideNav />
        </div>

        <div className="sidebar-footer">
          <SidebarUpgrade initialDismissed={initialDismissed} />
          <div className="dash-profile-row">
            <Link
              href="/app/settings/profile"
              className="dash-profile-info"
              title="Profile & settings"
            >
              <div className="avatar">{tag}</div>
              <div className="dash-profile-text">
                <b>{name}</b>
                <small title={email}>{email}</small>
              </div>
            </Link>
            <form
              onSubmit={event => { event.preventDefault(); void signOut(); }}
            >
              <button
                type="submit"
                aria-label="Sign out"
                className="dash-signout-btn"
                title="Sign out"
              >
                ⎋
              </button>
            </form>
          </div>
        </div>
      </aside>
      <div className="main">
        <Topbar account={{ name, email, tag }} />
        {children}
      </div>
      <MobileNav />
    </div>
    </WorkspaceDataProvider>
  );
}
