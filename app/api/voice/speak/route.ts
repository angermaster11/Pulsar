import { fail, readBody, userId } from "@/lib/api";
import { speak } from "@/lib/deepgram";
import { supabaseServer } from "@/lib/supabase-server";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!(await userId(await supabaseServer()))) return fail(401, "Log in again");
  const body = await readBody(request);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > 1500) return fail(400, "text must be 1 to 1,500 characters");

  const { response, failed } = await speak(text, request.signal);
  if (failed) return failed;
  // Passed on while it arrives, so that the voice starts early.
  return new Response(response.body, {
    headers: { "Content-Type": "audio/l16;rate=24000;channels=1", "Cache-Control": "no-store, no-transform" },
  });
}
