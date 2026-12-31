import { dbFail, fail } from "@/lib/api";
import { isNotSetUp } from "@/lib/assistant";
import { LESSON_COLUMNS, LESSONS_NOT_SET_UP } from "@/lib/lesson-store";
import { supabaseServer } from "@/lib/supabase-server";

/** The last 100 lessons, the one you saw last first. */
export async function GET() {
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("lessons").select(LESSON_COLUMNS).order("seen_at", { ascending: false }).limit(100);
  if (error) return isNotSetUp(error) ? fail(503, LESSONS_NOT_SET_UP) : dbFail(error);
  return Response.json({ lessons: data });
}
