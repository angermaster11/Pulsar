import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

// Used by all tools for AI assistants.

/** What the tools work with: the database with the rights of the key, and whose it is. */
export type Owner = { supabase: SupabaseClient; userId: string; timezone: string };

export const id = z.uuid();
const MAX_MARKDOWN = 1_000_000;
export const markdown = z.string().max(MAX_MARKDOWN).describe("Text in Markdown");
export const READ = { readOnlyHint: true, openWorldHint: false };
export const ADD = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export const text = (value: unknown) => ({
  content: [
    { type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) },
  ],
});

/** Turns a failed query into words the assistant can act on. */
export function must<T>({ data, error }: { data: T; error: { code: string; message: string } | null }) {
  if (error?.code === "23503") throw new Error("No folder has that id. Use list_files");
  if (error) throw new Error(`The database refused this: ${error.message}`);
  return data;
}
