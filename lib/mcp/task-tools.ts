import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readNote } from "./note-store";
import { ADD, id, must, text, type Owner } from "./shared";

/** Work given through Pulsar, and the answers to it. */
export function addTaskTools(server: McpServer, { supabase, userId, timezone }: Owner) {
  const answer = z.string().trim().min(1).max(4000).describe(
    "What Pulsar will read aloud, so one to four plain spoken sentences without Markdown or links. " +
      "In Hindi, write Hindi words in Devanagari and English words in Latin letters",
  );
  const made = {
    file_id: id.nullish().describe("The PDF or presentation you made, after finish_file_upload"),
    note_id: id.nullish().describe("The note you made or changed"),
  };
  /** Only things that belong to this person. */
  const check = async ({ file_id, note_id }: { file_id?: string | null; note_id?: string | null }) => {
    if (note_id) await readNote(supabase, note_id);
    if (file_id && !must(await supabase.from("files").select("id").eq("id", file_id).maybeSingle())) {
      throw new Error("No file has that id. Upload it with create_file_upload and finish_file_upload first");
    }
    return { file_id: file_id ?? null, note_id: note_id ?? null, finished_at: new Date().toISOString() };
  };

  server.registerTool(
    "get_tasks",
    {
      description:
        "Get the work this person gave you by talking to Pulsar, oldest first. It is then yours: do each task and call finish_task for it. " +
        "Ask the person first, as you always would, before you buy, delete, publish or send something to others.",
      annotations: ADD,
    },
    async () => {
      const tasks = must(await supabase.rpc("take_tasks")) as {
        id: string; request: string; language: string; created_at: string;
      }[];
      if (!tasks.length) return text("There is no work waiting.");
      // "Tomorrow" in a task counts from the day it was asked.
      const local = (date: Date) => date.toLocaleString("en-GB", { timeZone: timezone, dateStyle: "full", timeStyle: "short" });
      return text({
        time_now: local(new Date()),
        timezone,
        tasks: tasks.map(({ id, request, language, created_at }) => ({
          task_id: id, request, answer_in: language, asked_at: local(new Date(created_at)),
        })),
      });
    },
  );

  server.registerTool(
    "finish_task",
    {
      description:
        "Send the result of a task from get_tasks. Pulsar tells the person at once. Use the outcome question when you need to know something first; " +
        "their reply comes as a new task. Never say that something is done when it is not.",
      inputSchema: {
        task_id: id,
        outcome: z.enum(["done", "failed", "question"]),
        answer,
        ...made,
      },
      annotations: ADD,
    },
    async ({ task_id, outcome, answer, ...rest }) => {
      const saved = must(
        await supabase
          .from("assistant_tasks")
          .update({ status: outcome, answer, ...(await check(rest)) })
          .eq("id", task_id).in("status", ["waiting", "taken"])
          .select("id").maybeSingle(),
      );
      if (!saved) throw new Error("No open task has that id. It may be finished already");
      return text("Sent. Pulsar will tell them.");
    },
  );

  server.registerTool(
    "send_message",
    {
      description:
        "Tell this person something through Pulsar without a task, such as a reminder that is due. Use it only when they asked for it.",
      inputSchema: { answer, ...made },
      annotations: ADD,
    },
    async ({ answer, ...rest }) => {
      const { error } = await supabase
        .from("assistant_tasks").insert({ user_id: userId, status: "done", answer, ...(await check(rest)) });
      must({ data: null, error });
      return text("Sent. Pulsar will tell them.");
    },
  );
}
