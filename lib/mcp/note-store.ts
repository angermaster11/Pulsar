import type { SupabaseClient } from "@supabase/supabase-js";
import { NOTE_COLUMNS } from "../api";
import { joinDocs } from "../markdown";
import type { Note, NoteMeta } from "../types";
import { must } from "./shared";

// Reading and saving notes for AI assistants.

/** What an assistant needs to know about a note, without its text. */
export const summary = (note: NoteMeta) => ({
  id: note.id,
  title: note.title,
  folder_id: note.folder_id,
  version: note.content_version,
  created_at: note.created_at,
  updated_at: note.updated_at,
});

/** One note with its text. Throws when there is none. */
export async function readNote(supabase: SupabaseClient, noteId: string) {
  const note = must(
    // Not by name, so that this also works before 0011_writing.sql added the kind.
    await supabase.from("notes").select("*").eq("id", noteId).maybeSingle(),
  ) as Note | null;
  if (!note) throw new Error("No note has that id. Use list_files or search_notes");
  return note;
}

/** The same, for a note that will be changed. */
export async function readTypedNote(supabase: SupabaseClient, noteId: string) {
  const note = await readNote(supabase, noteId);
  if (note.kind === "ink") throw new Error("This note is written by hand, so text cannot be put in it. Create another note");
  return note;
}

/** Saves only if the note is still at the given version. Null when it is not. */
export const saveContent = async (supabase: SupabaseClient, noteId: string, content: Note["content"], version: number) =>
  must(
    await supabase
      .from("notes")
      .update({ content })
      .eq("id", noteId)
      .eq("content_version", version)
      .select(NOTE_COLUMNS)
      .maybeSingle(),
  ) as NoteMeta | null;

/** Adds to the end of a note. */
export async function append(supabase: SupabaseClient, noteId: string, added: Note["content"]) {
  // Someone may be typing in the note at the same moment.
  for (let attempt = 0; attempt < 4; attempt++) {
    const note = await readTypedNote(supabase, noteId);
    const saved = await saveContent(supabase, noteId, joinDocs(note.content, added), note.content_version);
    if (saved) return saved;
  }
  throw new Error("The note is being edited right now. Try again in a moment");
}
