import { ChatGroq } from "@langchain/groq";

// Each model has its own free allowance: 10 requests a minute and 100 a day.
const MAIN = "openai/gpt-oss-120b";
const SMALL = "openai/gpt-oss-20b";

/** Shown to the user as it is. */
export class AgentError extends Error {}

export const NO_GROQ_KEY = "Add GROQ_API_KEY to .env and restart Pulsar. The key is free at console.groq.com";

const groq = (model: string, maxTokens: number, temperature: number) =>
  new ChatGroq({
    model,
    maxTokens,
    temperature,
    reasoningEffort: "low",
    // Its thoughts are not sent along with the answer.
    reasoningFormat: "hidden",
    apiKey: process.env.GROQ_API_KEY,
    maxRetries: 0,
  });

/** In the order to try them. The small one takes over when the main one is used up. */
export const talkers = () => [groq(MAIN, 1400, 0.3), groq(SMALL, 1400, 0.3)];
/** Plans lessons and checks answers. Groq counts maxTokens and the question against 8,000 a minute. */
export const teacher = (maxTokens: number) => groq(MAIN, maxTokens, 0.4);
/** Reads conversations for things to remember. Leaves the main model's allowance alone. */
export const learner = () => groq(SMALL, 1800, 0);

type GroqError = { status?: number; headers?: Headers };

export const isRateLimit = (error: unknown) => [413, 429].includes((error as GroqError).status ?? 0);
/** Groq refuses a tool call that is written wrongly. The next try is usually right. */
export const isBadToolCall = (error: unknown) => (error as GroqError).status === 400;

export function explain(error: unknown) {
  if (error instanceof AgentError) return error;
  const { status, headers } = error as GroqError;
  if (status === 401) return new AgentError("Groq did not accept GROQ_API_KEY. Check it in .env");
  if (isRateLimit(error)) {
    const seconds = Number(headers?.get?.("retry-after"));
    const wait = !seconds ? "Try again in a minute"
      : seconds < 90 ? `Try again in ${Math.ceil(seconds)} seconds`
      : `Try again in ${Math.ceil(seconds / 60)} minutes`;
    return new AgentError(`Groq's free limit is used up for now. ${wait}`);
  }
  console.error("Agent error", error);
  return new AgentError("Could not get an answer. Try again");
}
