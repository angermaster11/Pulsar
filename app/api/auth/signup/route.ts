import { authFail, fail, readBody, readCredentials } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

const MIN_PASSWORD = 8;

export async function POST(request: Request) {
  const credentials = readCredentials(await readBody(request));
  if (typeof credentials === "string") return fail(400, credentials);
  if (credentials.password.length < MIN_PASSWORD) {
    return fail(400, `Use a password of at least ${MIN_PASSWORD} characters`);
  }

  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signUp({
    ...credentials,
    options: { emailRedirectTo: new URL("/auth/confirm", request.url).href },
  });
  if (!error) {
    // Without a session, Supabase is waiting for the email to be confirmed.
    return Response.json({ confirm_email: data.session === null }, { status: 201 });
  }
  if (error.code === "user_already_exists" || error.code === "signup_disabled") {
    return fail(409, "Pulsar already has an account. Log in instead");
  }
  // The one_account trigger refuses a second account. Supabase reports that only in
  // the message, with no error code.
  if (/saving new user/i.test(error.message)) {
    return fail(409, "Pulsar already has an account. Log in instead");
  }
  if (error.code === "weak_password" || error.code === "email_address_invalid" || error.code === "validation_failed") {
    return fail(400, error.message);
  }
  return authFail(error);
}
