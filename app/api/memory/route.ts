import { dbFail, fail } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

const PAGE = 30;

export async function GET(request: Request) {
  const before = new URL(request.url).searchParams.get("before");
  if (before !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(before) || Number.isNaN(Date.parse(before)))) {
    return fail(400, "before must be a date like 2027-01-31");
  }

  const supabase = await supabaseServer();
  let query = supabase
    .from("daily_memory")
    // Not days on which you only talked to the agent.
    .select("day, activity:daily_activity!inner(id, kind, note_id, file_id, title, last_at)")
    .order("day", { ascending: false })
    .order("last_at", { referencedTable: "daily_activity", ascending: false })
    .limit(PAGE + 1);
  if (before) query = query.lt("day", before);
  const { data, error } = await query;
  if (error) return dbFail(error);
  return Response.json({ days: data.slice(0, PAGE), has_more: data.length > PAGE });
}
