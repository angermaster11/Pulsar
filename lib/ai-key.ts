import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";
import { currentName } from "./timezone";

/** The AI key an assistant sent, or undefined. */
export const readAiKey = (request: Request) =>
  /^Bearer\s+(pulsar_[\w-]{20,100})$/i.exec(request.headers.get("authorization") ?? "")?.[1];

/** Works with the rights of the AI key only. See 0004_ai_keys.sql. */
export const clientForKey = (key: string, timezone?: string) =>
  createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { "x-pulsar-key": key, ...(timezone && { "x-timezone": currentName(timezone) }) } },
  });

export const badAiKey = () =>
  Response.json(
    { error: "Send a valid Pulsar key: Authorization: Bearer pulsar_..." },
    { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
  );
