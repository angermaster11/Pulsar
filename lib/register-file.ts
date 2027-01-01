import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { compress } from "./compress";
import { FILE_COLUMNS, isAudio, isDocument, type FilePlace } from "./files";
import type { StoredFile } from "./types";

type Result =
  | { file: StoredFile; problem?: undefined; error?: undefined }
  | { file?: undefined; problem: "missing" | "not-document"; error?: undefined }
  | { file?: undefined; problem?: undefined; error: PostgrestError };

/**
 * Records a file that is already in storage, after making it smaller there.
 * Calling it again for the same file changes nothing and returns the record.
 * "problem" is a mistake by the caller, "error" comes from the database.
 */
export async function registerFile(
  supabase: SupabaseClient,
  userId: string,
  {
    id, name, place, documentOnly = "folder_id" in place,
  }: { id: string; name: string; place: FilePlace; documentOnly?: boolean },
): Promise<Result> {
  const known = await supabase.from("files").select(FILE_COLUMNS).eq("id", id).maybeSingle();
  if (known.error) return { error: known.error };
  if (known.data) return { file: known.data as StoredFile };

  const bucket = supabase.storage.from("files");
  const path = `${userId}/${id}`;
  const info = await bucket.info(path);
  if (info.error) return { problem: "missing" };
  const mime = info.data.contentType ?? "application/octet-stream";
  // Sound belongs in a note. It has no page of its own.
  if (documentOnly && !isDocument(mime) && !("note_id" in place && isAudio(mime))) return { problem: "not-document" };

  const size = (isDocument(mime) && (await shrink(bucket, path, mime))) || (info.data.size ?? 0);
  const { data, error } = await supabase
    .from("files")
    .insert({ id, user_id: userId, name, mime, size, listed: "folder_id" in place, ...place })
    .select(FILE_COLUMNS)
    .single();
  return error ? { error } : { file: data as StoredFile };
}

/** Replaces the stored file with a compressed copy. Returns the new size, or null if it stays. */
async function shrink(bucket: ReturnType<SupabaseClient["storage"]["from"]>, path: string, mime: string) {
  const { data, error } = await bucket.download(path);
  if (error) {
    console.warn("Could not read a file to compress it", error);
    return null;
  }
  const smaller = await compress(new Uint8Array(await data.arrayBuffer()), mime);
  if (!smaller) return null;
  const saved = await bucket.upload(path, smaller, { contentType: mime, upsert: true });
  if (saved.error) {
    console.warn("Could not store the compressed file", saved.error);
    return null;
  }
  return smaller.length;
}
