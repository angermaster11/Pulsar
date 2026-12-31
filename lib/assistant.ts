import type { SupabaseClient } from "@supabase/supabase-js";
import { viewerPath } from "./files";
import { toHinglish } from "./hinglish";

// Work for an assistant such as Muse. See 0008_assistant_tasks.sql.

export const TASKS_NOT_SET_UP = "Run supabase/migrations/0008_assistant_tasks.sql in the Supabase SQL Editor first";
/** The table or function does not exist. */
export const isNotSetUp = (error: { code?: string }) => ["PGRST205", "PGRST202", "42P01"].includes(error.code ?? "");

/** An assistant that looks every minute was here more recently than this. */
const AWAY_AFTER = 10 * 60_000;

/** When an assistant with a key last asked for something, and whether it is still around. */
export async function assistantSeen(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("ai_keys").select("last_used_at").order("last_used_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  if (error) throw error;
  const seen = data?.last_used_at ? Date.parse(data.last_used_at) : null;
  return { connected: data !== null, seen, away: seen === null || Date.now() - seen > AWAY_AFTER };
}

type Told = {
  id: string; request: string; language: string; status: string; answer: string;
  file: { id: string; name: string } | null;
  note: { id: string; title: string } | null;
};
export type News = { text: string; sources: { title: string; href: string }[] };

const OPENING: Record<string, [hindi: string, english: string]> = {
  done: ["Muse का जवाब आ गया है।", "Muse has replied."],
  failed: ["Muse यह काम नहीं कर पाया।", "Muse could not do this."],
  question: ["Muse आपसे कुछ पूछ रहा है।", "Muse has a question for you."],
  message: ["Muse ने आपके लिए message भेजा है।", "Muse sent you a message."],
};

const COLUMNS = "id, request, language, status, answer, finished_at, file:files(id, name), note:notes(id, title)";
const FINISHED = ["done", "failed", "question"];

function announce({ request, language, status, answer }: Told) {
  const hindi = request ? language === "hindi" : /[\u0900-\u097F]/.test(answer);
  return `${OPENING[request ? status : "message"][hindi ? 0 : 1]} ${answer}`.trim();
}

/** The same answers as takeNews, which stay new. For notifications on the phone. */
export async function peekNews(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("assistant_tasks").select(COLUMNS)
    .is("told_at", null).in("status", FINISHED).order("finished_at").limit(20);
  if (error) throw error;
  return (data as unknown as Told[]).map((task) => ({ id: task.id, text: toHinglish(announce(task)) }));
}

/** Answers you have not been told yet. Each is handed out once, even with two tabs open. */
export async function takeNews(supabase: SupabaseClient): Promise<News[]> {
  const { data, error } = await supabase
    .from("assistant_tasks").update({ told_at: new Date().toISOString() })
    .is("told_at", null).in("status", FINISHED)
    .select(COLUMNS)
    .order("finished_at");
  if (error) throw error;
  return (data as unknown as Told[]).map((task) => {
    const { file, note } = task;
    const sources = [];
    if (file) sources.push({ title: file.name, href: viewerPath(file.id) });
    if (note) sources.push({ title: note.title || "Untitled", href: `/app/notes/${note.id}` });
    return { text: announce(task), sources };
  });
}

/** Tasks that have no answer yet. */
export async function countWaiting(supabase: SupabaseClient) {
  const { count, error } = await supabase
    .from("assistant_tasks").select("id", { count: "exact", head: true })
    .in("status", ["waiting", "taken"]).gt("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString());
  if (error) throw error;
  return count ?? 0;
}

export type Task = {
  id: string; request: string; status: "waiting" | "taken" | "done" | "failed" | "question"; answer: string;
  created_at: string; taken_at: string | null; finished_at: string | null;
};
export type TaskReport = { tasks: Task[]; muse: { connected: boolean; seen: number | null; away: boolean } };

/** The latest tasks, newest first, and whether Muse is looking for them. */
export async function readTasks(supabase: SupabaseClient): Promise<TaskReport> {
  const [{ data, error }, muse] = await Promise.all([
    supabase
      .from("assistant_tasks").select("id, request, status, answer, created_at, taken_at, finished_at")
      .neq("request", "").order("created_at", { ascending: false }).limit(10),
    assistantSeen(supabase),
  ]);
  if (error) throw error;
  return { tasks: data as Task[], muse };
}
