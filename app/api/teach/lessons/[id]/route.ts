import { dbFail, fail, isUuid, noContent, readBody } from "@/lib/api";
import { LESSON_COLUMNS, Scenes } from "@/lib/lesson-store";
import { supabaseServer } from "@/lib/supabase-server";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("lessons").select(`${LESSON_COLUMNS}, scenes`).eq("id", id).maybeSingle();
  if (error) return dbFail(error);
  return data ? Response.json(data) : fail(404, "Not found");
}

/** Notes down how far you came, and the scenes when one was added after a wrong answer. */
export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");
  const body = await readBody(request);
  const position = body?.position;
  if (!Number.isInteger(position) || (position as number) < 0 || (position as number) > 1000) {
    return fail(400, "position must be a scene number from 0");
  }
  const scenes = body?.scenes === undefined ? undefined : Scenes.safeParse(body.scenes);
  if (scenes && !scenes.success) return fail(400, "scenes must be 1 to 60 scenes");

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("lessons").update({ position, seen_at: new Date().toISOString(), ...(scenes && { scenes: scenes.data }) })
    .eq("id", id).select("id");
  if (error) return dbFail(error);
  return data.length ? noContent() : fail(404, "Not found");
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("lessons").delete().eq("id", id).select("id");
  if (error) return dbFail(error);
  return data.length ? noContent() : fail(404, "Not found");
}
