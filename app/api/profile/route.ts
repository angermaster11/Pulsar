import { dbFail, fail, PROFILE_COLUMNS, readBody, readProfile, userId } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";
import type { PostgrestError } from "@supabase/supabase-js";

const DAY_MS = 24 * 60 * 60 * 1000;

function isBirthDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  // Dates such as 30 February parse, but come back as another day.
  return (
    !Number.isNaN(time) &&
    new Date(time).toISOString().startsWith(value) &&
    value >= "1900-01-01" &&
    time < Date.now() + DAY_MS
  );
}

/** Trimmed text, or null when it is not text or is too long. */
const cleanText = (value: unknown, max: number) =>
  typeof value === "string" && value.trim().length <= max ? value.trim() : null;

export async function GET() {
  try {
    const profile = await readProfile(await supabaseServer());
    return profile ? Response.json(profile) : fail(404, "No profile yet");
  } catch (error) {
    return dbFail(error as PostgrestError);
  }
}

export async function PUT(request: Request) {
  const body = await readBody(request);
  const name = cleanText(body?.name, 100);
  const studying = cleanText(body?.studying ?? "", 200);
  const goal = cleanText(body?.goal ?? "", 500);
  if (!name) return fail(400, "Enter your name, up to 100 characters");
  if (!isBirthDate(body?.birth_date)) return fail(400, "Enter your real date of birth");
  if (studying === null || goal === null) return fail(400, "That text is too long");

  const supabase = await supabaseServer();
  const user = await userId(supabase);
  if (!user) return fail(401, "Not signed in");
  const { data, error } = await supabase
    .from("profiles")
    .upsert({ user_id: user, name, birth_date: body.birth_date, studying, goal })
    .select(PROFILE_COLUMNS)
    .single();
  return error ? dbFail(error) : Response.json(data);
}
