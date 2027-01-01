"use client";

import { useRouter } from "next/navigation";
import type { NoteMeta } from "@/lib/types";
import { useWorkspace } from "./workspace";

/** kind is "ink" for a page to write on with a pen. */
export function NewNoteButton({ kind = "text" }: { kind?: NoteMeta["kind"] }) {
  const { createNote, report } = useWorkspace();
  const router = useRouter();
  return (
    <button
      className={kind === "ink" ? "button" : "button button-primary"}
      onClick={() =>
        createNote(null, kind).then((note) => router.push(`/app/notes/${note.id}`), report)
      }
    >
      {kind === "ink" ? "New writing space" : "New note"}
    </button>
  );
}
