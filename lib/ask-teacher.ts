import { ApiError } from "./client";
import type { LessonEvent } from "./lesson";

/** The lesson, scene by scene while it is being planned. */
export async function* askTeacher(ask: string, signal: AbortSignal): AsyncGenerator<LessonEvent> {
  let response: Response;
  try {
    response = await fetch("/api/teach", {
      method: "POST", body: JSON.stringify({ ask }), headers: { "Content-Type": "application/json" }, signal,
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
    for (const line of lines) yield JSON.parse(line) as LessonEvent;
  }
}
