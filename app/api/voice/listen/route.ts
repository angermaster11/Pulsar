import { fail, userId } from "@/lib/api";
import { listen } from "@/lib/deepgram";
import { supabaseServer } from "@/lib/supabase-server";

export const maxDuration = 60;

/** Vercel accepts 4.5 MB. A minute of speech is about half a megabyte. */
const MAX_SIZE = 4 * 1024 * 1024;

export async function POST(request: Request) {
  if (!(await userId(await supabaseServer()))) return fail(401, "Log in again");
  const type = request.headers.get("content-type") ?? "";
  if (!type.startsWith("audio/")) return fail(400, "Send recorded audio");
  if (Number(request.headers.get("content-length")) > MAX_SIZE) return fail(400, "The recording is too long");
  const audio = await request.arrayBuffer();
  if (!audio.byteLength || audio.byteLength > MAX_SIZE) return fail(400, "The recording is empty or too long");

  const { response, failed } = await listen(audio, type, request.signal);
  if (failed) return failed;
  const { results } = await response.json();
  return Response.json({ text: results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "" });
}
