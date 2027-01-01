import { z } from "zod";
import { dbFail, fail, isUuid, readBody } from "@/lib/api";
import { isNotSetUp } from "@/lib/assistant";
import { INK_KINDS, INK_NOT_SET_UP, MAX_BATCH } from "@/lib/ink/wire";
import { supabaseServer } from "@/lib/supabase-server";
import type { PostgrestError } from "@supabase/supabase-js";

type Context = { params: Promise<{ id: string }> };

const Place = z.number().min(-1e6).max(1e7);
const Item = z
  .object({
    id: z.uuid(), position: z.number().int().min(0), kind: z.enum(INK_KINDS),
    color: z.string().regex(/^#[0-9a-f]{6}$/), size: z.number().positive().max(200),
    x: Place, y: Place, w: Place, h: Place,
    points: z.string().regex(/^[A-Za-z0-9+/]+=*$/).max(400_000).nullable(),
  })
  .refine((item) => (item.kind === "stroke") === (item.points !== null));
const Changes = z
  .object({ put: z.array(Item).max(MAX_BATCH).default([]), remove: z.array(z.uuid()).max(MAX_BATCH).default([]) })
  .refine(({ put, remove }) => put.length + remove.length > 0);

const inkFail = (error: PostgrestError) => (isNotSetUp(error) ? fail(503, INK_NOT_SET_UP) : dbFail(error));

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");
  const query = new URL(request.url).searchParams;
  const position = query.get("after_position");
  const after = query.get("after_id");
  if (position !== null && (!/^\d{1,16}$/.test(position) || !isUuid(after))) {
    return fail(400, "after_position and after_id must be those of an item");
  }

  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("read_ink", {
    p_note: id, p_after_position: position && Number(position), p_after_id: position && after,
  });
  if (error) return inkFail(error);
  return data ? Response.json(data) : fail(404, "Not found");
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");
  const changes = Changes.safeParse(await readBody(request));
  if (!changes.success) return fail(400, `Send put or remove, each with at most ${MAX_BATCH} valid items`);

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .rpc("save_ink", { p_note: id, p_put: changes.data.put, p_remove: changes.data.remove })
    .maybeSingle();
  if (error) return inkFail(error);
  return data ? Response.json(data) : fail(404, "Not found");
}
