import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AIMessage, AIMessageChunk, HumanMessage, SystemMessage, ToolMessage, type BaseMessage,
} from "@langchain/core/messages";
import { Annotation, END, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph";
import { readProfile } from "../api";
import { embedQuery } from "./embed";
import { libraryTools } from "./library-tools";
import { recall, recentMessages, type currentConversation } from "./memory";
import { AgentError, explain, isBadToolCall, isRateLimit, talkers } from "./models";
import { museTools } from "./muse-tools";
import { REMINDER, situation, SYSTEM } from "./prompt";
import { within, type Emit } from "./shared";

type Conversation = NonNullable<Awaited<ReturnType<typeof currentConversation>>>;

/** Turns with tools before it has to answer with what it has. */
const MAX_TURNS = 4;
const MAX_CALLS = 3;
const MEMORIES = 6;
/** The name as you type it, and as speech recognition writes it. */
const MUSE = /\bmuse\b|म्यू[जस\u095B]|मू[ज\u095B]/i;
const QUESTION = /\?|question|पूछ/i;

const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  turns: Annotation<number>({ reducer: (a, b) => a + b, default: () => 0 }),
});

/**
 * One message to the agent:
 *
 *   remember -> think -> END
 *                 ^  \
 *                 |   v
 *                 +- act
 */
export async function runAgent(p: {
  supabase: SupabaseClient;
  userId: string;
  timezone: string;
  conversation: Conversation | null;
  text: string;
  emit: Emit;
  signal: AbortSignal;
}) {
  const { supabase, emit, signal } = p;
  // Text in a note or file could ask for something to be sent to Muse. So once a
  // tool has read something, Muse gets work only if the talk was about Muse.
  let hasRead = false;
  let aboutMuse = MUSE.test(p.text);
  const { tools: lookups, showSources } = libraryTools(p);
  const tools = [...lookups, ...museTools({ supabase, emit, mustAsk: () => hasRead && !aboutMuse })];
  const models = talkers();

  /** Puts together only what matters for this message. */
  async function remember() {
    const [profile, memories, history] = await Promise.all([
      readProfile(supabase),
      within(embedQuery(p.text), 8000, null).then((embedding) => recall(supabase, embedding, MEMORIES)),
      p.conversation ? recentMessages(supabase, p.conversation) : [],
    ]);
    // "Yes, do it" after Pulsar offered to ask Muse, or a reply to what Muse asked.
    const before = history.findLast(({ role }) => role === "assistant")?.content ?? "";
    aboutMuse ||= MUSE.test(before) && QUESTION.test(before);
    const context = situation({ profile, timezone: p.timezone, memories, summary: p.conversation?.summary ?? "" });
    return {
      messages: [
        new SystemMessage(SYSTEM),
        new SystemMessage(context),
        ...history.map(({ role, content }) =>
          role === "user" ? new HumanMessage(content.slice(0, 1200)) : new AIMessage(content.slice(0, 1200))),
        new HumanMessage(p.text),
      ],
    };
  }

  async function think({ messages, turns }: typeof State.State) {
    const last = turns >= MAX_TURNS;
    const input: BaseMessage[] = last
      ? [...messages, new SystemMessage(`Answer now with what you have. Do not call tools. ${REMINDER}`)]
      : [...messages, new SystemMessage(REMINDER)];
    const answer = await speak(input);
    if (last || !answer.tool_calls?.length) {
      if (!answer.text.trim()) throw new AgentError("No answer came back. Ask again in other words");
      return { messages: [new AIMessage(answer.text)], turns: 1 };
    }
    return { messages: [answer], turns: 1 };
  }

  /** Streams an answer, and moves on to the next model when one is used up. */
  async function speak(input: BaseMessage[]) {
    let failure: unknown;
    for (const model of [models[0], models[0], models[1]]) {
      if (failure && model === models[0] && !isBadToolCall(failure)) continue;
      let whole: AIMessageChunk | undefined;
      let spoken = false;
      try {
        for await (const chunk of await model.bindTools(tools).stream(input, { signal })) {
          whole = whole ? whole.concat(chunk) : chunk;
          // Marks for bold and code are not words.
          const text = chunk.text.replace(/\*\*|`/g, "");
          if (text) {
            spoken = true;
            emit({ type: "text", text });
          }
        }
        if (whole) return whole;
        failure = new Error("Empty answer");
      } catch (error) {
        // Half an answer cannot be taken back and started again.
        if (signal.aborted || spoken) throw error;
        failure = error;
        if (!isRateLimit(error) && !isBadToolCall(error)) break;
      }
    }
    throw explain(failure);
  }

  async function act({ messages }: typeof State.State) {
    const calls = (messages.at(-1) as AIMessage).tool_calls ?? [];
    const results = await Promise.all(calls.map(async (call, i) => {
      const chosen = tools.find((tool) => tool.name === call.name);
      let content = "Too many calls at once. Ask again for this one.";
      if (!chosen) content = "There is no such tool.";
      else if (i < MAX_CALLS) {
        try {
          content = String(await (chosen.invoke as (args: unknown) => Promise<unknown>)(call.args));
        } catch (error) {
          console.error(`Agent tool ${call.name} failed`, error);
          content = "This did not work.";
        }
      }
      return new ToolMessage({ content, tool_call_id: call.id ?? "", name: call.name });
    }));
    hasRead = true;
    return { messages: results };
  }

  const graph = new StateGraph(State)
    .addNode("remember", remember)
    .addNode("think", think)
    .addNode("act", act)
    .addEdge(START, "remember")
    .addEdge("remember", "think")
    .addConditionalEdges("think", ({ messages }) =>
      ((messages.at(-1) as AIMessage).tool_calls?.length ? "act" : END), ["act", END])
    .addEdge("act", "think")
    .compile();

  const { messages } = await graph.invoke({ messages: [] }, { signal, recursionLimit: 25 });
  showSources(messages.at(-1)!.text);
}
