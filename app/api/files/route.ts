import { dbFail, fail, fileName, isUuid, readBody, userId } from "@/lib/api";
import type { FilePlace } from "@/lib/files";
import { registerFile } from "@/lib/register-file";
import { supabaseServer } from "@/lib/supabase-server";

// Making a big file smaller takes a while.
export const maxDuration = 60;

function readPlace(body: Record<string, unknown> | null): FilePlace | null {
  const { note_id, folder_id } = body ?? {};
  if (isUuid(note_id) && folder_id === undefined) return { note_id };
  if (note_id === undefined && (folder_id === null || isUuid(folder_id))) return { folder_id };
  return null;
}

export async function POST(request: Request) {
  const body = await readBody(request);
  const id = body?.id;
  const name = fileName(body?.name);
  const place = readPlace(body);
  if (!isUuid(id)) return fail(400, "id must be a UUID");
  if (!place) return fail(400, "Send either note_id or folder_id");
  if (!name) return fail(400, "name must be 1 to 300 characters");

  const supabase = await supabaseServer();
  const user = await userId(supabase);
  if (!user) return fail(401, "Not signed in");
  const { file, problem, error } = await registerFile(supabase, user, { id, name, place });
  if (problem === "missing") return fail(404, "Upload the file to storage first");
  if (problem === "not-document") return fail(400, "Only PDF and PowerPoint files can go in a folder");
  return error ? dbFail(error) : Response.json(file, { status: 201 });
}
