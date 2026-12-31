import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase-server";

// Where the link in the confirmation email ends up.
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("code");
  if (!code) redirect("/login?notice=link-failed");
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  // Fails when the link is opened in another browser. The email is confirmed
  // either way, so logging in works.
  redirect(error ? "/login?notice=confirmed" : "/app/notes");
}
