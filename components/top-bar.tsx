"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ProfileIcon, PulseIcon } from "./icons";
import { NoteSearch } from "./note-search";

// Add later tabs here, each with its own folder under app/app.
const TABS = [
  { href: "/app/home", label: "Home" },
  { href: "/app/teach", label: "Teach" },
  { href: "/app/notes", label: "Notes" },
  { href: "/app/memory", label: "Memory" },
];

function Today() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <time className="today" dateTime={now?.toISOString()}>
      {now?.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
    </time>
  );
}

export function TopBar() {
  const pathname = usePathname();

  return (
    <header className="top-bar">
      <span className="top-mark" aria-hidden="true"><PulseIcon size={20} /></span>
      <nav className="tabs" aria-label="Main">
        {TABS.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className="tab"
            aria-current={pathname.startsWith(tab.href) ? "page" : undefined}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <NoteSearch />
      <Today />
      <Link
        href="/app/settings"
        className="icon-button"
        aria-label="Settings"
        title="Settings"
        aria-current={pathname === "/app/settings" ? "page" : undefined}
      >
        <ProfileIcon size={18} />
      </Link>
    </header>
  );
}
