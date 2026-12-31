import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { COLORS, MOTIONS, SHAPES, type Scene } from "./lesson";

// Lessons that were given, in the table of 0010_lessons.sql.

export const LESSONS_NOT_SET_UP = "Run supabase/migrations/0010_lessons.sql in the Supabase SQL Editor to keep your lessons";
/** Everything about a lesson except its scenes. */
export const LESSON_COLUMNS = "id, topic, total, position, note_id, seen_at";

const Shape = z.object({
  type: z.enum(SHAPES), x: z.number(), y: z.number(), x2: z.number(), y2: z.number(), size: z.number(), waves: z.number(),
  color: z.enum(COLORS), text: z.string().max(100), animate: z.enum(MOTIONS), line: z.number().int(),
});
export const Scenes = z.array(z.object({
  point: z.string().max(1000), narration: z.string().min(1).max(2000), board: z.enum(["clear", "keep"]),
  draw: z.array(Shape).max(30), question: z.string().max(600), answer: z.string().max(600),
})).min(1).max(60);

/** Returns the id. */
export async function saveLesson(supabase: SupabaseClient, lesson: { topic: string; ask: string; scenes: Scene[] }) {
  const { data, error } = await supabase.from("lessons").insert(lesson).select("id").single();
  if (error) throw error;
  return data.id as string;
}

const RECENT = 12;
/** Of these the teacher gets what was taught, of the others only the topic. */
const IN_DETAIL = 4;

/** What was taught before, so that the teacher does not start from the beginning again. */
export async function taughtBefore(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("lessons").select("topic, position, scenes").order("seen_at", { ascending: false }).limit(RECENT);
  if (error) throw error;
  return (data as { topic: string; position: number; scenes: Scene[] }[]).filter(({ position }) => position > 0)
    .map(({ topic, position, scenes }, i) => {
      if (i >= IN_DETAIL) return `- ${topic}`;
      const seen = scenes.slice(0, position);
      // A question comes back in the next scene when the answer was wrong.
      const hard = seen.filter(({ question }, nr) => question && scenes[nr + 1]?.question === question).map(({ question }) => question);
      return `- ${topic}. Taught: ${[...new Set(seen.map(({ point }) => point))].join(" ").slice(0, 900)}`
        + (hard.length ? ` Answered wrongly at first: ${[...new Set(hard)].join(" ").slice(0, 300)}` : "");
    }).join("\n");
}
