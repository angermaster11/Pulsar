import {
  dbFail, fail, fileName, isUuid, noContent, readBody, removeUnusedFiles, userId,
} from "@/lib/api";
import { FILE_COLUMNS } from "@/lib/files";
import { supabaseServer } from "@/lib/supabase-server";

type Context = { params: Promise<{ id: string }> };

const SIGNED_FOR_SECONDS = 3600;

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");

  const supabase = await supabaseServer();
  const user = await userId(supabase);
  if (!user) return fail(401, "Not signed in");
  const { data, error } = await supabase.storage
    .from("files")
    .createSignedUrl(`${user}/${id}`, SIGNED_FOR_SECONDS);
  if (error) return fail(404, "Not found");
  return new Response(null, {
    status: 302,
    headers: {
      Location: data.signedUrl,
      // Expires well before the signed URL does.
      "Cache-Control": `private, max-age=${SIGNED_FOR_SECONDS / 2}`,
    },
  });
}

// PATCH and DELETE are for documents in the file tree. A file inside a note belongs
// to that note.

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "Not found");
  const body = (await readBody(request)) ?? {};
  const patch: { name?: string; folder_id?: string | null } = {};
  if (body.name !== undefined) {
    const name = fileName(body.name);
    if (!name) return fail(400, "name must be 1 to 300 characters");
    patch.name = name;
  }
  if (body.folder_id !== undefined) {
    if (body.folder_id !== null && !isUuid(body.folder_id)) {
      return fail(400, "folder_id must be a UUID or null");
    }
    patch.folder_id = body.folder_id;
  }
  if (Object.keys(patch).length === 0) return fail(400, "Nothing to change");

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("files")
    .update(patch)
    .eq("id", id)
    .eq("listed", true)
    .select(FILE_COLUMNS)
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
  // Off the tree first. The clean-up then deletes it, unless a note links to it.
  const { data, error } = await supabase
    .from("files")
    .update({ listed: false, folder_id: null })
    .eq("id", id)
    .eq("listed", true)
    .select("id");
  if (error) return dbFail(error);
  if (data.length === 0) return fail(404, "Not found");
  await removeUnusedFiles(supabase, user);
  return noContent();
}
