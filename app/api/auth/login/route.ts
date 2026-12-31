import { authFail, fail, noContent, readBody, readCredentials } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

export async function POST(request: Request) {
  const credentials = readCredentials(await readBody(request));
  if (typeof credentials === "string") return fail(400, credentials);

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword(credentials);
  if (!error) return noContent();
  if (error.code === "invalid_credentials") {
    return fail(401, "That email and password do not match");
  }
  if (error.code === "email_not_confirmed") {
    return fail(401, "Open the confirmation link in your email first");
  }
  return authFail(error);
}
