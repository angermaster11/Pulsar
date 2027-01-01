"use client";

import { NewNoteButton } from "@/components/new-note-button";
import { useWorkspace } from "@/components/workspace";

export default function NotesTab() {
  const { notes } = useWorkspace();
  return (
    <div className="empty-state">
      <h1>{notes.length ? "Open a note" : "Write your first note"}</h1>
      <p>{notes.length ? "Pick one from the folders, or start a new one." : "Type it, or write it by hand with a pen. It saves as you go."}</p>
      <div className="dialog-actions">
        <NewNoteButton />
        <NewNoteButton kind="ink" />
      </div>
    </div>
  );
}
