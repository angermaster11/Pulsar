import type { AuthError, PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { readSession, UNREACHABLE } from "./session";
import { FILE_COLUMNS } from "./files";
import type { Folder, NoteMeta, Profile, StoredFile, Tree } from "./types";

export const FOLDER_COLUMNS = "id, parent_id, name";
export const PROFILE_COLUMNS = "name, birth_date, studying, goal";
export const NOTE_COLUMNS =
  "id, folder_id, title, icon, cover_file_id, cover_preset, content_version, created_at, updated_at";

/** What the database answers when it does not know a column yet. */
const NO_COLUMN = "42703";

type Supabase = SupabaseClient;

export const fail = (status: number, error: string) =>
  Response.json({ error }, { status });

export const noContent = () => new Response(null, { status: 204 });

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

/** The request body as an object, or null when it is not a JSON object. */
export async function readBody(
  request: Request,
): Promise<Record<string, unknown> | null> {
  const body = await request.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? body : null;
}

export function dbFail(error: PostgrestError) {
  // A foreign key that points nowhere: the folder or note is gone.
  if (error.code === "23503") return fail(404, "Not found");
  console.error("Database error", error);
  return fail(500, "The database could not complete the request");
}

const trimmed = (value: unknown, max: number) => {
  const name = typeof value === "string" ? value.trim() : "";
  return name.length >= 1 && name.length <= max ? name : null;
};

/** A folder name with outer spaces removed, or null when it is not valid. */
export const folderName = (value: unknown) => trimmed(value, 200);
/** The same for a file name. */
export const fileName = (value: unknown) => trimmed(value, 300);

/** Reads past the row limit Supabase puts on a single request. */
async function readAll<T>(supabase: Supabase, table: string, columns: string, only = {}) {
  const PAGE = 1000;
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .match(only)
      .order("id")
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...(data as T[]));
    if (data.length < PAGE) return rows;
  }
}

export async function readTree(supabase: Supabase): Promise<Tree> {
  const [folders, notes, files] = await Promise.all([
    readAll<Folder>(supabase, "folders", FOLDER_COLUMNS),
    readAll<NoteMeta>(supabase, "notes", `${NOTE_COLUMNS}, kind`).catch((error: PostgrestError) => {
      // Before 0011_writing.sql, all notes are typed and everything else still works.
      if (error.code !== NO_COLUMN) throw error;
      return readAll<NoteMeta>(supabase, "notes", NOTE_COLUMNS);
    }),
    readAll<StoredFile>(supabase, "files", FILE_COLUMNS, { listed: true }),
  ]);
  return { folders, notes, files };
}

/** Your profile, or null before you have filled it in. */
export async function readProfile(supabase: Supabase) {
  const { data, error } = await supabase.from("profiles").select(PROFILE_COLUMNS).maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

/**
 * Deletes images and documents that nothing shows any more. Runs after a delete that already
 * succeeded, so a failure is logged; the next delete picks the files up again.
 */
export async function removeUnusedFiles(supabase: Supabase, userId: string) {
  const { data, error } = await supabase.rpc("unused_files");
  if (error) return console.error("Could not list unused files", error);
  const ids = (data as { id: string }[]).map((file) => file.id);
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const removed = await supabase.storage
      .from("files")
      .remove(batch.map((id) => `${userId}/${id}`));
    if (removed.error) {
      return console.error("Could not remove files", removed.error);
    }
    await supabase.from("files").delete().in("id", batch);
  }
}

/**
 * The signed-in user's id, or null when signed out. Throws when Supabase cannot
 * be reached, so that an outage is never mistaken for being signed out.
 */
export async function userId(supabase: Supabase) {
  const session = await readSession(supabase);
  if (session === UNREACHABLE) throw new Error("Could not reach Supabase");
  return session;
}

/** Checks a sign-in or sign-up form. Returns the problem as text when invalid. */
export function readCredentials(body: Record<string, unknown> | null) {
  const { email, password } = body ?? {};
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return "Enter your email and password";
  }
  return { email: email.trim(), password };
}

/** The response for Supabase auth errors that login and sign-up share. */
export function authFail(error: AuthError) {
  if (error.status === 429) return fail(429, "Too many attempts. Wait a minute and try again");
  console.error("Supabase auth error", error);
  return fail(502, "Could not reach Supabase. If the project is paused, resume it in the dashboard");
}
