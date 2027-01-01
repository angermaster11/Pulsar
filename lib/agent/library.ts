import type { SupabaseClient } from "@supabase/supabase-js";
import { PDF_TYPE, PPTX_TYPE } from "../files";
import { embedTexts } from "./embed";
import { readNote, readPdf, readPptx, type Part } from "./extract";

type Todo = {
  note_id: string | null;
  file_id: string | null;
  title: string;
  mime: string | null;
  version: string;
};

// One reader per user at a time, so that nothing is read twice at once.
const running = new Map<string, Promise<number>>();

/**
 * Reads new and changed notes and files so that they can be searched, for at
 * most about the given time. Returns how many are left.
 */
export function readLibrary(supabase: SupabaseClient, userId: string, milliseconds: number) {
  let work = running.get(userId);
  if (!work) {
    work = readAll(supabase, userId, milliseconds).finally(() => running.delete(userId));
    running.set(userId, work);
  }
  return work;
}

async function readAll(supabase: SupabaseClient, userId: string, milliseconds: number) {
  const until = Date.now() + milliseconds;
  const { data, error } = await supabase.rpc("library_todo");
  if (error) throw error;
  const todo = data as Todo[];
  // Notes are quick, so they come first.
  todo.sort((a, b) => Number(a.note_id === null) - Number(b.note_id === null));
  let done = 0;
  for (const item of todo) {
    if (done && Date.now() > until) break;
    await readOne(supabase, userId, item);
    done++;
  }
  return todo.length - done;
}

async function readOne(supabase: SupabaseClient, userId: string, item: Todo) {
  let parts: Part[] = [];
  let problem: string | null = null;
  if (item.note_id) {
    const { data, error } = await supabase.from("notes").select("*").eq("id", item.note_id).maybeSingle();
    if (error) throw error;
    if (!data) return;
    if (data.kind === "ink") problem = "written by hand";
    else parts = readNote(data.content);
  } else {
    const { data, error } = await supabase.storage.from("files").download(`${userId}/${item.file_id}`);
    // Not marked as read, so the next call tries again.
    if (error) return console.warn("Could not download a file to read it", error);
    const bytes = new Uint8Array(await data.arrayBuffer());
    try {
      if (item.mime === PDF_TYPE) parts = await readPdf(bytes);
      else if (item.mime === PPTX_TYPE) parts = readPptx(bytes);
      if (!parts.length) problem = item.mime === PDF_TYPE || item.mime === PPTX_TYPE ? "no text" : "old format";
    } catch (error) {
      console.warn("Could not read a file:", (error as Error).message);
      problem = "damaged or locked";
    }
  }

  const vectors = await embedTexts(parts.map(({ place, content }) => `${item.title}\n${place}\n${content}`));
  const { error } = await supabase.rpc("save_library_source", {
    p_note: item.note_id,
    p_file: item.file_id,
    p_version: item.version,
    p_problem: problem,
    p_parts: parts.map((part, i) => ({
      // The database cannot store this character, and some PDFs have it.
      place: part.place.replaceAll("\0", ""),
      content: part.content.replaceAll("\0", ""),
      embedding: vectors[i],
    })),
  });
  // 23503: deleted while it was being read.
  if (error && error.code !== "23503") throw error;
}
