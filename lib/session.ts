import { isAuthRetryableFetchError, type SupabaseClient } from "@supabase/supabase-js";

export const UNREACHABLE = "unreachable";
const TIMEOUT_MS = 6000;

/**
 * Who is signed in: a user id, null when signed out, or "unreachable" when
 * Supabase did not answer. An outage must never look like being signed out.
 * The time limit is here because Supabase retries for 30 seconds by itself.
 */
export async function readSession(supabase: SupabaseClient): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof UNREACHABLE>((resolve) => {
    timer = setTimeout(() => resolve(UNREACHABLE), TIMEOUT_MS);
  });
  const claims = supabase.auth.getClaims().then(({ data, error }) =>
    isAuthRetryableFetchError(error) ? UNREACHABLE : (data?.claims.sub ?? null),
  );
  try {
    return await Promise.race([claims, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
