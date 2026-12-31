import { dbFail, fail } from "@/lib/api";
import { currentConversation, saveMessage, startConversation } from "@/lib/agent/memory";
import { countWaiting, isNotSetUp, peekNews, takeNews, TASKS_NOT_SET_UP } from "@/lib/assistant";
import { supabaseServer } from "@/lib/supabase-server";
import type { PostgrestError } from "@supabase/supabase-js";

/** What is new, without taking it. The Android app asks while it is closed. */
export async function GET() {
  const supabase = await supabaseServer();
  try {
    const [news, waiting] = await Promise.all([peekNews(supabase), countWaiting(supabase)]);
    return Response.json({ news, waiting });
  } catch (error) {
    return failed(error);
  }
}

/** What an assistant such as Muse sent back since the last time. */
export async function POST() {
  const supabase = await supabaseServer();
  try {
    const news = await takeNews(supabase);
    if (news.length) {
      // Part of the talk, so that you can ask about it.
      const { id } = (await currentConversation(supabase)) ?? (await startConversation(supabase));
      for (const { text } of news) await saveMessage(supabase, id, "assistant", text);
    }
    return Response.json({ news, waiting: await countWaiting(supabase) });
  } catch (error) {
    return failed(error);
  }
}

function failed(error: unknown) {
  const problem = error as PostgrestError;
  if (isNotSetUp(problem)) return fail(503, TASKS_NOT_SET_UP);
  if (problem.code) return dbFail(problem);
  throw error;
}
