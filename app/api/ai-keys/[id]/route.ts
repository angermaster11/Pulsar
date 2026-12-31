import { dbFail, fail, isUuid, noContent } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("ai_keys").delete().eq("id", id).select("id");
  if (error) return dbFail(error);
  return data.length ? noContent() : fail(404, "Not found");
}
