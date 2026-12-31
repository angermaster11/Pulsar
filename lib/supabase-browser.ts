import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";

// Only used to upload images straight to storage. createBrowserClient returns
// the same instance on every call.
export const supabaseBrowser = () =>
  createBrowserClient(SUPABASE_URL, SUPABASE_KEY);
