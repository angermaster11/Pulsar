import type { JSONContent } from "@tiptap/core";

/** birth_date is YYYY-MM-DD. */
export type Profile = { name: string; birth_date: string; studying: string; goal: string };

export type Folder = { id: string; parent_id: string | null; name: string };

export type NoteMeta = {
  id: string;
  folder_id: string | null;
  title: string;
  icon: string | null;
  cover_file_id: string | null;
  cover_preset: string | null;
  /** "ink" is written with a pen, and its content is in ink_items. Missing means typed. */
  kind?: "text" | "ink";
  content_version: number;
  created_at: string;
  updated_at: string;
};

export type Note = NoteMeta & { content: JSONContent };

/** A PDF or presentation in the file tree. */
export type StoredFile = {
  id: string;
  folder_id: string | null;
  name: string;
  mime: string;
  size: number;
  created_at: string;
};

export type Tree = { folders: Folder[]; notes: NoteMeta[]; files: StoredFile[] };

export type NotePatch = Partial<
  Pick<Note, "title" | "icon" | "cover_file_id" | "cover_preset" | "content">
>;

export type AiKey = { id: string; name: string; created_at: string; last_used_at: string | null };

export type Activity = {
  id: string;
  kind: "topic_studied" | "note_created" | "note_edited" | "file_added";
  note_id: string | null;
  file_id: string | null;
  title: string;
  last_at: string;
};

export type Day = { day: string; activity: Activity[] };
