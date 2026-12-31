import { dbFail, fail } from "@/lib/api";
import { LESSON } from "@/lib/agent/memory";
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
  const days = data.slice(0, PAGE);

  // Notes that came out of a lesson are shown as topics. Without the table of the
  // agent they are ordinary notes.
  const noteIds = days.flatMap(({ activity }) => activity)
    .filter(({ kind, note_id }) => kind === "note_created" && note_id).map(({ note_id }) => LESSON + note_id);
  const lessons = new Set<string>();
  for (let i = 0; i < noteIds.length; i += 100) {
    const found = await supabase.from("agent_memories").select("key").in("key", noteIds.slice(i, i + 100));
    if (found.error) {
      console.warn("Could not look for lessons:", found.error.message);
      break;
    }
    for (const { key } of found.data) lessons.add(key);
  }
  return Response.json({
    days: days.map((day) => ({
      ...day,
      activity: day.activity.map((item) =>
        item.kind === "note_created" && lessons.has(LESSON + item.note_id) ? { ...item, kind: "topic_studied" } : item),
    })),
    has_more: data.length > PAGE,
  });
}
