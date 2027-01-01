import { dbFail, fail, isUuid, NOTE_COLUMNS, readBody } from "@/lib/api";
import { INK_NOT_SET_UP } from "@/lib/ink/wire";
import { supabaseServer } from "@/lib/supabase-server";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail(400, "Send a JSON object");
  const { title = "", folder_id: folderId = null, kind = "text" } = body;
  if (typeof title !== "string" || title.length > 500) {
    return fail(400, "title must be at most 500 characters");
  }
  if (folderId !== null && !isUuid(folderId)) return fail(400, "folder_id must be a UUID");
  if (kind !== "text" && kind !== "ink") return fail(400, "kind must be text or ink");

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("notes")
    .insert({ title, folder_id: folderId, ...(kind === "ink" && { kind }) })
    .select(`${NOTE_COLUMNS}, content`)
    .single();
  // The database does not know this column.
  if (error?.code === "PGRST204") return fail(503, INK_NOT_SET_UP);
  return error ? dbFail(error) : Response.json({ ...data, kind }, { status: 201 });
}
