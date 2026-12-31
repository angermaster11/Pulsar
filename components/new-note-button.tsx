"use client";

import { useRouter } from "next/navigation";
import { useWorkspace } from "./workspace";

export function NewNoteButton() {
  const { createNote, report } = useWorkspace();
  const router = useRouter();
  return (
    <button
      className="button button-primary"
      onClick={() =>
        createNote(null).then((note) => router.push(`/app/notes/${note.id}`), report)
      }
    >
      New note
    </button>
  );
}
