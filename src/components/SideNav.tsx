"use client";
import { useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useWorkspaceFetch } from "./WorkspaceData";

type NavLink = { label: string; href: string; icon: string };

const workspace: NavLink[] = [
  { label: "Overview", href: "/app", icon: "⌂" },
  { label: "Today", href: "/app/today", icon: "◷" },
  { label: "My agents", href: "/app/agents", icon: "✦" },
  { label: "Tasks", href: "/app/tasks", icon: "✓" },
  { label: "Projects", href: "/app/projects", icon: "▣" },
];

const sections = [
  { title: "Workspace", links: workspace },
  { title: "Study", links: [
    { label: "Learning", href: "/app/learning", icon: "◒" },
    { label: "Knowledge", href: "/app/knowledge", icon: "↥" },
    { label: "Career", href: "/app/career", icon: "↗" },
  ] },
  { title: "Manage", links: [
    { label: "Routines", href: "/app/responsibilities", icon: "◔" },
    { label: "Settings", href: "/app/settings", icon: "◈" },
    { label: "Usage & plan", href: "/app/usage", icon: "◧" },
  ] },
];

const mobileLinks = workspace.slice(0, 4);
const mobileSections = [
  { title: "Workspace", links: workspace.slice(mobileLinks.length) },
  ...sections.slice(1),
];

function navState(path: string, href: string) {
  const page = path === href;
  const active = page || (href !== "/app" && path.startsWith(href + "/"))
    || (href === "/app/learning" && path === "/app/progress");
  return {
    className: active ? "active" : undefined,
    "aria-current": page ? "page" : active ? "location" : undefined,
  } satisfies React.AriaAttributes & { className?: string };
}

const tabReads: Record<string, string[]> = {
  "/app/tasks": ["/api/tasks", "/api/projects?view=options", "/api/subjects?view=options"],
  "/app/projects": ["/api/projects", "/api/agents?view=roster", "/api/files?view=options&take=2"],
  "/app/learning": ["/api/subjects"],
  "/app/knowledge": ["/api/notes?take=100&q=", "/api/files?view=options&take=6", "/api/subjects?view=options", "/api/projects?view=options", "/api/career/goals"],
  "/app/career": ["/api/applications", "/api/files?view=options", "/api/career/goals"],
  "/app/responsibilities": ["/api/responsibilities", "/api/agents?view=roster"],
};

function WorkspaceLink({ href, children, ...props }: React.ComponentProps<typeof Link>) {
  const router = useRouter();
  const request = useWorkspaceFetch();
  function warm() {
    if (typeof href !== "string" || !tabReads[href]) return;
    // These pages are client-rendered. Do not retain server-rendered task snapshots.
    router.prefetch(href);
    for (const url of tabReads[href]) void request(url).catch(() => undefined);
  }
  return <Link {...props} href={href} onMouseEnter={warm} onFocus={warm}>{children}</Link>;
}

function NavSections({ groups, path, onNavigate }: {
  groups: typeof sections;
  path: string;
  onNavigate?: () => void;
}) {
  return groups.map(({ title, links }) => (
    <div key={title} className="dash-nav-group" role="group" aria-label={title}>
      <div className="label" aria-hidden="true">{title}</div>
      {links.map(({ label, href, icon }) => (
        <WorkspaceLink key={href} href={href} {...navState(path, href)} onClick={onNavigate}>
          <span className="ic" aria-hidden="true">{icon}</span>{label}
        </WorkspaceLink>
      ))}
    </div>
  ));
}

export function SideNav() {
  const path = usePathname();
  return (
    <nav className="dash-nav" aria-label="Workspace">
      <NavSections groups={sections} path={path} />
    </nav>
  );
}

export function MobileNav() {
  const path = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  function closeMore() {
    if (menu.current) menu.current.open = false;
  }
  const moreActive = mobileSections.some(({ links }) => links.some(({ href }) => navState(path, href).className));

  return (
    <nav className="mobile-nav" aria-label="Mobile workspace">
      {mobileLinks.map(({ label, href, icon }) => (
        <WorkspaceLink key={href} href={href} {...navState(path, href)} onClick={closeMore}>
          <span aria-hidden="true">{icon}</span>{label}
        </WorkspaceLink>
      ))}
      <details ref={menu} className="mobile-nav-more" onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}>
        <summary className={moreActive ? "active" : undefined}><span aria-hidden="true">⋯</span>More</summary>
        <div className="dash-nav mobile-nav-panel">
          <NavSections groups={mobileSections} path={path} onNavigate={closeMore} />
        </div>
      </details>
    </nav>
  );
}
