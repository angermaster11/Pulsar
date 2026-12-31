"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { FileTree } from "@/components/file-tree/file-tree";
import { SidebarIcon } from "@/components/icons";

export default function NotesLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Only matters on small screens, where the folder tree slides over the note.
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="notes" data-sidebar={open ? "open" : "closed"}>
      <button className="sidebar-toggle" onClick={() => setOpen(true)} aria-expanded={open}>
        <SidebarIcon /> Folders
      </button>
      <div className="sidebar-scrim" onClick={() => setOpen(false)} />
      <FileTree />
      <main className="note-area">{children}</main>
    </div>
  );
}
