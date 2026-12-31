import { authFail, noContent } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

export async function POST() {
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  return error ? authFail(error) : noContent();
}
