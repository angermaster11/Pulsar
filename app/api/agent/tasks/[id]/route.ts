import { dbFail, fail, isUuid, noContent } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

/** Takes a task back. If Muse is already on it, its answer is no longer accepted. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("assistant_tasks").delete().eq("id", id).select("id");
  if (error) return dbFail(error);
  return data.length ? noContent() : fail(404, "Not found");
}
