import { ApiError } from "./client";

export type Source = { title: string; href: string };
/** What the agent sends while it works. */
export type Event =
  | { type: "step"; label: string }
  | ({ type: "source" } & Source)
  | { type: "text"; text: string }
  | { type: "done" }
  | { type: "error"; error: string };

/** Events from the agent, one JSON object per line. */
export async function* ask(text: string, signal: AbortSignal): AsyncGenerator<Event> {
  let response: Response;
  try {
    response = await fetch("/api/agent", {
      method: "POST",
      body: JSON.stringify({ text }),
      headers: {
        "Content-Type": "application/json",
        "X-Timezone": Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ApiError(0, "No connection");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.error ?? "Something went wrong");
  }
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + value).split("\n");
    rest = lines.pop()!;
    for (const line of lines) yield JSON.parse(line) as Event;
  }
}
