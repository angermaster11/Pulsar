import { fail } from "@/lib/api";
import { badAiKey, clientForKey, readAiKey } from "@/lib/ai-key";
import { isNotSetUp, TASKS_NOT_SET_UP } from "@/lib/assistant";

/**
 * Whether there is work for the assistant. A small script on its side asks this
 * every minute, and wakes the assistant only when the number is above 0.
 */
export async function GET(request: Request) {
  const key = readAiKey(request);
  if (!key) return badAiKey();
  const { data, error } = await clientForKey(key).rpc("count_open_tasks");
  if (error) {
    if (isNotSetUp(error)) return fail(503, TASKS_NOT_SET_UP);
    console.error("Could not count tasks", error);
    return fail(503, "Pulsar's database is not available");
  }
  const row = (data as { waiting: number }[])[0];
  return row ? Response.json({ waiting: row.waiting }, { headers: { "Cache-Control": "no-store" } }) : badAiKey();
}
