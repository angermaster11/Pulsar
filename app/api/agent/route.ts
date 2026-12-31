import { after } from "next/server";
import { dbFail, fail, noContent, readBody, userId } from "@/lib/api";
import { runAgent } from "@/lib/agent/graph";
import {
  closeConversations, currentConversation, learnFrom, learnSometimes, readMessages, saveMessage, startConversation,
} from "@/lib/agent/memory";
import { explain, NO_GROQ_KEY } from "@/lib/agent/models";
import { supabaseServer } from "@/lib/supabase-server";
import type { PostgrestError } from "@supabase/supabase-js";

export const maxDuration = 60;

// The table or function does not exist.
const NOT_MIGRATED = ["PGRST205", "PGRST202", "42P01"];

function setUpFail(error: unknown) {
  const problem = error as PostgrestError;
  if (NOT_MIGRATED.includes(problem.code)) {
    return fail(503, "Run supabase/migrations/0007_agent.sql in the Supabase SQL Editor, then reload this page");
  }
  if (problem.code) return dbFail(problem);
  throw error;
}

function readTimezone(request: Request) {
  const timezone = request.headers.get("x-timezone") ?? "UTC";
  try {
    new Date().toLocaleDateString("en", { timeZone: timezone });
    return timezone;
  } catch {
    return "UTC";
  }
}

const quietly = (work: () => Promise<unknown>) => async () => {
  await work().catch((error) => console.warn("Could not update the agent's memory:", (error as Error).message ?? error));
};

export async function GET() {
  const supabase = await supabaseServer();
  try {
    const conversation = await currentConversation(supabase);
    const messages = conversation ? await readMessages(supabase, conversation.id, 40) : [];
    return Response.json({ messages: messages.map(({ role, content }) => ({ role, content })) });
  } catch (error) {
    return setUpFail(error);
  }
}

export async function POST(request: Request) {
  const body = await readBody(request);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > 4000) return fail(400, "Say something of up to 4,000 characters");
  if (!process.env.GROQ_API_KEY) return fail(503, NO_GROQ_KEY);

  const supabase = await supabaseServer();
  const user = await userId(supabase);
  if (!user) return fail(401, "Log in again");
  const timezone = readTimezone(request);
  let conversation: Awaited<ReturnType<typeof currentConversation>>;
  try {
    conversation = await currentConversation(supabase);
  } catch (error) {
    return setUpFail(error);
  }

  // Stops the agent when you interrupt it.
  const stop = new AbortController();
  request.signal.addEventListener("abort", () => stop.abort());
  let finished: () => void;
  const answered = new Promise<void>((resolve) => (finished = resolve));
  let answeredIn = "";

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => {
        if (!stop.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      let answer = "";
      let failure: unknown;
      try {
        await runAgent({
          supabase, userId: user, timezone, conversation, text, signal: stop.signal,
          emit(event) {
            if (event.type === "text") answer += event.text;
            send(event);
          },
        });
      } catch (error) {
        failure = error;
      }
      try {
        // An answer you cut short is remembered as far as it came.
        if (answer.trim() && (!failure || stop.signal.aborted)) {
          const id = (conversation ?? (await startConversation(supabase))).id;
          await saveMessage(supabase, id, "user", text);
          await saveMessage(supabase, id, "assistant", answer.trim());
          answeredIn = id;
        }
      } catch (error) {
        console.error("Could not save the conversation", error);
      }
      if (!stop.signal.aborted) {
        send(failure ? { type: "error", error: explain(failure).message } : { type: "done" });
        controller.close();
      }
      finished();
    },
    cancel: () => stop.abort(),
  });

  after(quietly(async () => {
    await answered;
    if (answeredIn) await learnSometimes(supabase, answeredIn, text, timezone);
    await learnFrom(supabase, await closeConversations(supabase), timezone);
  }));
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform" },
  });
}

export async function DELETE(request: Request) {
  const supabase = await supabaseServer();
  const timezone = readTimezone(request);
  try {
    const ids = await closeConversations(supabase, true);
    after(quietly(() => learnFrom(supabase, ids, timezone)));
    return noContent();
  } catch (error) {
    return setUpFail(error);
  }
}
