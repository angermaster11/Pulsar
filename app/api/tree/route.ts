import { dbFail, readTree } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";
import type { PostgrestError } from "@supabase/supabase-js";

export async function GET() {
  try {
    return Response.json(await readTree(await supabaseServer()));
  } catch (error) {
    return dbFail(error as PostgrestError);
  }
}
