import { fail, readBody, userId } from "@/lib/api";
import { explain } from "@/lib/agent/models";
import { hasFireworks } from "@/lib/agent/fireworks";
import { planLesson } from "@/lib/agent/teacher";
import { isNotSetUp } from "@/lib/assistant";
import { LESSONS_NOT_SET_UP, saveLesson, taughtBefore } from "@/lib/lesson-store";
import type { LessonEvent, Scene } from "@/lib/lesson";
import { supabaseServer } from "@/lib/supabase-server";

export const maxDuration = 60;

export async function POST(request: Request) {
  const body = await readBody(request);
  const ask = typeof body?.ask === "string" ? body.ask.trim() : "";
  if (!ask || ask.length > 1000) return fail(400, "Name a topic, in up to 1,000 characters");
  if (!hasFireworks() && !process.env.GROQ_API_KEY) return fail(503, "Add FIREWORKS_API_KEY to .env and restart Pulsar");
  const supabase = await supabaseServer();
  if (!(await userId(supabase))) return fail(401, "Log in again");

  // Stops the plan when the lesson is left.
  const stop = new AbortController();
  request.signal.addEventListener("abort", () => stop.abort());
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: LessonEvent) => {
        if (!stop.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        // The lesson is given also when the history cannot be read or written.
        const before = await taughtBefore(supabase).catch((error) => {
          console.warn("Could not read earlier lessons:", error.message);
          return "";
        });
        let topic = ask;
        const scenes: Scene[] = [];
        await planLesson(ask, before, stop.signal, (event) => {
          if (event.type === "topic") topic = event.topic;
          if (event.type === "scene") scenes.push(event.scene);
          send(event);
        });
        try {
          send({ type: "done", id: await saveLesson(supabase, { topic: topic.slice(0, 200), ask, scenes }) });
        } catch (error) {
          console.error("Could not keep the lesson", error);
          send({ type: "done", problem: isNotSetUp(error as { code?: string }) ? LESSONS_NOT_SET_UP : "This lesson could not be kept" });
        }
      } catch (error) {
        if (!stop.signal.aborted) send({ type: "error", error: explain(error).message });
      }
      if (!stop.signal.aborted) controller.close();
    },
    cancel: () => stop.abort(),
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform" },
  });
}
