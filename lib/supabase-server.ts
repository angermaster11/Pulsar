import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";
import { currentName } from "./timezone";

export async function supabaseServer() {
  const cookieStore = await cookies();
  const timezone = (await headers()).get("x-timezone");

  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    // The database reads this header to decide which day an edit belongs to.
    global: { headers: timezone ? { "x-timezone": currentName(timezone) } : {} },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot set cookies. proxy.ts refreshes them.
        }
      },
    },
  });
}
