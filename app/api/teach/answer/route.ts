import { fail, readBody, userId } from "@/lib/api";
import { hasFireworks } from "@/lib/agent/fireworks";
import { checkAnswer } from "@/lib/agent/teacher";
import { supabaseServer } from "@/lib/supabase-server";
import { teacherFail } from "../fail";

export const maxDuration = 60;

const LONGEST = { topic: 200, narration: 1500, question: 600, expected: 600, answer: 1000 };

export async function POST(request: Request) {
  const body = await readBody(request);
  const given = {} as Record<keyof typeof LONGEST, string>;
  for (const [name, longest] of Object.entries(LONGEST) as [keyof typeof LONGEST, number][]) {
    const value = body?.[name];
    const text = typeof value === "string" ? value.trim() : "";
    if (!text || text.length > longest) return fail(400, `${name} must be 1 to ${longest} characters`);
    given[name] = text;
  }
  if (!hasFireworks() && !process.env.GROQ_API_KEY) return fail(503, "Add FIREWORKS_API_KEY to .env and restart Pulsar");
  if (!(await userId(await supabaseServer()))) return fail(401, "Log in again");
  try {
    return Response.json(await checkAnswer(given, request.signal));
  } catch (error) {
    return teacherFail(error);
  }
}
