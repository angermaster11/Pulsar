import { dbFail, fail, userId } from "@/lib/api";
import { readLibrary } from "@/lib/agent/library";
import { supabaseServer } from "@/lib/supabase-server";
import type { PostgrestError } from "@supabase/supabase-js";

export const maxDuration = 60;

export async function POST() {
  const supabase = await supabaseServer();
  const user = await userId(supabase);
  if (!user) return fail(401, "Log in again");
  try {
    return Response.json({ remaining: await readLibrary(supabase, user, 15_000) });
  } catch (error) {
    if ((error as PostgrestError).code) return dbFail(error as PostgrestError);
    console.error("Could not read the library", error);
    return fail(502, "Could not prepare your notes for search");
  }
}
