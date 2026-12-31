import { dbFail, fail, isUuid, NOTE_COLUMNS, readBody } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return fail(400, "Send a JSON object");
  const { title = "", folder_id: folderId = null } = body;
  if (typeof title !== "string" || title.length > 500) {
    return fail(400, "title must be at most 500 characters");
  }
  if (folderId !== null && !isUuid(folderId)) return fail(400, "folder_id must be a UUID");

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("notes")
    .insert({ title, folder_id: folderId })
    .select(`${NOTE_COLUMNS}, content`)
    .single();
  return error ? dbFail(error) : Response.json(data, { status: 201 });
}
