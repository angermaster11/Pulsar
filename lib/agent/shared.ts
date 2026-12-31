// Used by the agent and its tools.

export type AgentEvent =
  | { type: "step"; label: string }
  | { type: "source"; title: string; href: string }
  | { type: "text"; text: string };
export type Emit = (event: AgentEvent) => void;

// Groq's free tier takes 8,000 tokens a minute, so every result is kept short.
export const RESULT = 5200;

/** The result, or the fallback when it takes too long or fails. */
export function within<T, F>(work: Promise<T>, milliseconds: number, fallback: F): Promise<T | F> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<F>((resolve) => (timer = setTimeout(() => resolve(fallback), milliseconds)));
  const result = work.catch((error) => {
    console.warn("Agent:", (error as Error).message);
    return fallback;
  });
  return Promise.race([result, late]).finally(() => clearTimeout(timer));
}
