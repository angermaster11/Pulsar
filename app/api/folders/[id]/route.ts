import {
  dbFail, fail, FOLDER_COLUMNS, folderName, isUuid, noContent, readBody, removeUnusedFiles, userId,
} from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");
  const name = folderName((await readBody(request))?.name);
  if (!name) return fail(400, "name must be 1 to 200 characters");

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("folders")
    .update({ name })
    .eq("id", id)
    .select(FOLDER_COLUMNS)
    .maybeSingle();
  if (error) return dbFail(error);
  return data ? Response.json(data) : fail(404, "Not found");
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");

  const supabase = await supabaseServer();
  const user = await userId(supabase);
  if (!user) return fail(401, "Not signed in");
  const { data, error } = await supabase.from("folders").delete().eq("id", id).select("id");
  if (error) return dbFail(error);
  if (data.length === 0) return fail(404, "Not found");
  await removeUnusedFiles(supabase, user);
  return noContent();
}
