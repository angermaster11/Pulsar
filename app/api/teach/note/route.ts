import { after } from "next/server";
import type { JSONContent } from "@tiptap/core";
import { dbFail, fail, isUuid, NOTE_COLUMNS, readBody } from "@/lib/api";
import { rememberLesson } from "@/lib/agent/memory";
import { toHinglish } from "@/lib/hinglish";
import { supabaseServer } from "@/lib/supabase-server";
import type { NoteMeta } from "@/lib/types";

export const maxDuration = 60;

const MOST = 30;
const LONGEST = 600;

const isText = (value: unknown, longest = LONGEST): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= longest;

const paragraph = (text: string, bold = false): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text: toHinglish(text.trim()), ...(bold && { marks: [{ type: "bold" }] }) }],
});
const heading = (text: string): JSONContent => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });

/** Saves what a lesson taught as a note. The database puts the note into daily memory. */
export async function POST(request: Request) {
  const body = await readBody(request);
  const { topic, points, questions } = body ?? {};
  if (!isText(topic, 200)) return fail(400, "topic must be 1 to 200 characters");
  if (!Array.isArray(points) || !points.length || points.length > MOST || !points.every((point) => isText(point))) {
    return fail(400, "points must be 1 to 30 texts of up to 600 characters");
  }
  if (!Array.isArray(questions) || questions.length > MOST
    || !questions.every((item) => isText(item?.question) && isText(item?.answer))) {
    return fail(400, "questions must be up to 30 pairs of question and answer");
  }

  const lesson = body?.lesson_id ?? null;
  if (lesson !== null && !isUuid(lesson)) return fail(400, "lesson_id must be a UUID");

  const content: JSONContent = {
    type: "doc",
    content: [
      heading("Key points"),
      { type: "bulletList", content: points.map((point) => ({ type: "listItem", content: [paragraph(point)] })) },
      ...(questions.length ? [heading("Check yourself")] : []),
      ...questions.flatMap(({ question, answer }) => [paragraph(question, true), paragraph(answer)]),
    ],
  };
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("notes").insert({ title: topic.trim(), content }).select(NOTE_COLUMNS).single();
  if (error) return dbFail(error);
  const note = data as NoteMeta;

  if (lesson) {
    const kept = await supabase.from("lessons").update({ note_id: note.id }).eq("id", lesson);
    if (kept.error) console.warn("Could not link the note to its lesson:", kept.error.message);
  }
  // For "what did I study today?" on Home, and for the Memory page.
  after(() => rememberLesson(supabase, note.id, note.title, points as string[]).catch((problem) =>
    console.warn("Could not remember the lesson:", (problem as Error).message ?? problem)));
  return Response.json(note, { status: 201 });
}
