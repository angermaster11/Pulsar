import {
  dbFail, fail, isUuid, NOTE_COLUMNS, noContent, readBody, removeUnusedFiles, userId,
} from "@/lib/api";
import { COVERS } from "@/lib/covers";
import { supabaseServer } from "@/lib/supabase-server";

type Context = { params: Promise<{ id: string }> };

const isTextOrNull = (value: unknown, max: number) =>
  value === null || (typeof value === "string" && value.length <= max);

/** The first problem with a note patch, or null when it is valid. */
function patchProblem(patch: Record<string, unknown>) {
  if (Object.keys(patch).length === 0) return "Nothing to change";
  if ("title" in patch && (patch.title === null || !isTextOrNull(patch.title, 500))) {
    return "title must be at most 500 characters";
  }
  if ("icon" in patch && !isTextOrNull(patch.icon, 32)) return "icon must be an emoji or null";
  if ("cover_file_id" in patch && patch.cover_file_id !== null && !isUuid(patch.cover_file_id)) {
    return "cover_file_id must be a UUID or null";
  }
  if (
    "cover_preset" in patch && patch.cover_preset !== null &&
    !(typeof patch.cover_preset === "string" && Object.hasOwn(COVERS, patch.cover_preset))
  ) {
    return "cover_preset must be the name of a built-in cover or null";
  }
  if ("folder_id" in patch && patch.folder_id !== null && !isUuid(patch.folder_id)) {
    return "folder_id must be a UUID or null";
  }
  if ("content" in patch && (patch.content as { type?: unknown } | null)?.type !== "doc") {
    return "content must be an editor document";
  }
  return null;
}

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("notes")
    .select(`${NOTE_COLUMNS}, content`)
    .eq("id", id)
    .maybeSingle();
  if (error) return dbFail(error);
  return data ? Response.json(data) : fail(404, "Not found");
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");
  const body = await readBody(request);
  if (!body) return fail(400, "Send a JSON object");

  const patch: Record<string, unknown> = {};
  for (const key of ["title", "icon", "cover_file_id", "cover_preset", "folder_id", "content"]) {
    if (key in body) patch[key] = body[key];
  }
  const problem = patchProblem(patch);
  if (problem) return fail(400, problem);
  const version = body.content_version;
  if ("content" in patch && !Number.isInteger(version)) {
    return fail(400, "content_version is required with content");
  }

  const supabase = await supabaseServer();
  let query = supabase.from("notes").update(patch).eq("id", id);
  if ("content" in patch) query = query.eq("content_version", version as number);
  const { data, error } = await query.select(NOTE_COLUMNS).maybeSingle();
  if (error?.code === "23514") return fail(400, "A writing note has no text. Save to its ink instead");
  if (error) return dbFail(error);
  if (data) return Response.json(data);

  // No row matched: either the note is gone or its content has moved on.
  const { data: exists } = await supabase.from("notes").select("id").eq("id", id).maybeSingle();
  return exists
    ? fail(409, "This note was changed somewhere else")
    : fail(404, "Not found");
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");

  const supabase = await supabaseServer();
  const user = await userId(supabase);
  if (!user) return fail(401, "Not signed in");
  const { data, error } = await supabase.from("notes").delete().eq("id", id).select("id");
  if (error) return dbFail(error);
  if (data.length === 0) return fail(404, "Not found");
  await removeUnusedFiles(supabase, user);
  return noContent();
}
