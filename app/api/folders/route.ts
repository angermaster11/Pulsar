import { dbFail, fail, FOLDER_COLUMNS, folderName, isUuid, readBody } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

export async function POST(request: Request) {
  const body = await readBody(request);
  const name = folderName(body?.name);
  const parentId = body?.parent_id ?? null;
  if (!name) return fail(400, "name must be 1 to 200 characters");
  if (parentId !== null && !isUuid(parentId)) return fail(400, "parent_id must be a UUID");

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("folders")
    .insert({ name, parent_id: parentId })
    .select(FOLDER_COLUMNS)
    .single();
  return error ? dbFail(error) : Response.json(data, { status: 201 });
}
