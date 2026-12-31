import { dbFail, fail } from "@/lib/api";
import { isNotSetUp, readTasks, TASKS_NOT_SET_UP } from "@/lib/assistant";
import { supabaseServer } from "@/lib/supabase-server";
import type { PostgrestError } from "@supabase/supabase-js";

/** How far Muse is with the work it was given. */
export async function GET() {
  try {
    return Response.json(await readTasks(await supabaseServer()));
  } catch (error) {
    const problem = error as PostgrestError;
    if (isNotSetUp(problem)) return fail(503, TASKS_NOT_SET_UP);
    if (problem.code) return dbFail(problem);
    throw error;
  }
}
