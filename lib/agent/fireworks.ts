import { AgentError } from "./models";

// The teacher of teach mode. Plans a whole lesson at once, which is more than
// Groq's free tier allows in a minute.
// Kimi explained best, with right physics and every shape named. DeepSeek
// (accounts/fireworks/routers/deepseek-v4p1-flash-1214-ultrafast) is three times
// as fast and less careful. FIREWORKS_MODEL in .env chooses another one.
const URL = "https://api.fireworks.ai/inference/v1/chat/completions";
const MODEL = "accounts/fireworks/routers/kimi-k3-fast";

export const hasFireworks = () => Boolean(process.env.FIREWORKS_API_KEY);

/** An answer that fits the JSON schema. onText gets all that is written so far, whenever there is more. */
export async function askFireworks(p: {
  messages: { role: "system" | "user"; content: string }[];
  schema: object; name: string; maxTokens: number; signal: AbortSignal; onText?: (text: string) => void;
}): Promise<unknown> {
  const response = await fetch(URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.FIREWORKS_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.FIREWORKS_MODEL || MODEL,
      messages: p.messages,
      max_tokens: p.maxTokens,
      temperature: 0.5,
      stream: true,
      // The lesson has an outline of its own. More thinking only makes you wait.
      reasoning_effort: "none",
      response_format: { type: "json_schema", json_schema: { name: p.name, schema: p.schema } },
    }),
    signal: AbortSignal.any([p.signal, AbortSignal.timeout(26_000)]),
  });
  if (!response.ok) {
    const { status } = response;
    console.error("Fireworks error", status, (await response.text()).slice(0, 500));
    throw new AgentError(
      status === 401 || status === 403 ? "Fireworks did not accept FIREWORKS_API_KEY. Check it in .env"
        : status === 402 || status === 412 ? "Your Fireworks credit is used up"
        : status === 429 ? "Fireworks is busy. Try again in a moment"
        : "Fireworks could not do this. Try again",
    );
  }
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(text);
    const lines = (rest + value).split("\n");
    rest = lines.pop()!;
    const before = text.length;
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (data && data !== "[DONE]") text += JSON.parse(data).choices?.[0]?.delta?.content ?? "";
    }
    if (text.length > before) p.onText?.(text);
  }
}
