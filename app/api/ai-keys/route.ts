import { createHash, randomBytes } from "node:crypto";
import { dbFail, fail, readBody } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

const COLUMNS = "id, name, created_at, last_used_at";

export async function GET() {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("ai_keys").select(COLUMNS).order("created_at");
  if (error?.code === "PGRST205") return fail(503, "Run supabase/migrations/0004_ai_keys.sql in Supabase first");
  return error ? dbFail(error) : Response.json(data);
}

export async function POST(request: Request) {
  const input = (await readBody(request))?.name;
  const name = typeof input === "string" ? input.trim() : "";
  if (!name || name.length > 60) return fail(400, "name must be 1 to 60 characters");

  const key = `pulsar_${randomBytes(32).toString("base64url")}`;
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("ai_keys")
    .insert({
      name,
      key_hash: createHash("sha256").update(key).digest("hex"),
      timezone: request.headers.get("x-timezone") ?? "UTC",
    })
    .select(COLUMNS)
    .single();
  return error ? dbFail(error) : Response.json({ ...data, key }, { status: 201 });
}
