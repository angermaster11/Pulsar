import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { FOLDER_COLUMNS, NOTE_COLUMNS, readTree } from "./api";
import { documentLink, documentType, fileUrl } from "./files";
import { docToMarkdown, joinDocs, markdownToDoc } from "./markdown";
import { registerFile } from "./register-file";
import type { Day, Note, NoteMeta, Tree } from "./types";

const id = z.uuid();
const MAX_MARKDOWN = 1_000_000;
const markdown = z.string().max(MAX_MARKDOWN).describe("Text in Markdown");
const READ = { readOnlyHint: true, openWorldHint: false };
const ADD = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

const text = (value: unknown) => ({
  content: [
    { type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) },
  ],
});

/** Turns a failed query into words the assistant can act on. */
function must<T>({ data, error }: { data: T; error: { code: string; message: string } | null }) {
  if (error?.code === "23503") throw new Error("No folder has that id. Use list_files");
  if (error) throw new Error(`The database refused this: ${error.message}`);
  return data;
}

/** The folder tree as indented text, with the id of everything in it. */
function outline({ folders, notes, files }: Tree) {
  const lines: string[] = [];
  const level = (parent: string | null, depth: number) => {
    const indent = "  ".repeat(depth);
    for (const folder of folders.filter((f) => f.parent_id === parent)) {
      lines.push(`${indent}[folder] ${folder.name} (id: ${folder.id})`);
      level(folder.id, depth + 1);
    }
    for (const note of notes.filter((n) => n.folder_id === parent)) {
      lines.push(
        `${indent}[note] ${note.title || "Untitled"} (id: ${note.id}, last edited: ${note.updated_at})`,
      );
    }
    for (const file of files.filter((f) => f.folder_id === parent)) {
      lines.push(`${indent}[file] ${file.name} (id: ${file.id})`);
    }
  };
  level(null, 0);
  return lines.join("\n") || "There are no folders, notes or files yet.";
}

const summary = (note: NoteMeta) => ({
  id: note.id,
  title: note.title,
  folder_id: note.folder_id,
  version: note.content_version,
  created_at: note.created_at,
  updated_at: note.updated_at,
});

/** The tools an AI assistant gets. None of them can delete. */
export function createMcpServer(supabase: SupabaseClient, userId: string, timezone = "UTC") {
  const server = new McpServer(
    { name: "pulsar", version: "0.1.0" },
    {
      instructions:
        "Pulsar holds one person's study notes, PDFs and PowerPoint files in folders, and a record of what they worked on each day. " +
        "Look with list_files or search_notes before creating, so that you do not make duplicates. " +
        "To add to a note use append_to_note. Use replace_note only when asked to rewrite. Nothing can be deleted. " +
        "To add a PDF or PowerPoint file call create_file_upload, send the file to the address it gives you, then call finish_file_upload. Pulsar compresses it. " +
        "The person can also give you work by talking to Pulsar: get_tasks hands it to you, and finish_task sends your answer back, which Pulsar reads aloud. " +
        "When they ask you to tell Pulsar something, or a reminder they asked for through Pulsar is due, use send_message.",
    },
  );

  const readNote = async (noteId: string) => {
    const note = must(
      await supabase.from("notes").select(`${NOTE_COLUMNS}, content`).eq("id", noteId).maybeSingle(),
    ) as Note | null;
    if (!note) throw new Error("No note has that id. Use list_files or search_notes");
    return note;
  };
  /** Saves only if the note is still at the given version. Null when it is not. */
  const saveContent = async (noteId: string, content: Note["content"], version: number) =>
    must(
      await supabase
        .from("notes")
        .update({ content })
        .eq("id", noteId)
        .eq("content_version", version)
        .select(NOTE_COLUMNS)
        .maybeSingle(),
    ) as NoteMeta | null;
  const append = async (noteId: string, added: Note["content"]) => {
    // Someone may be typing in the note at the same moment.
    for (let attempt = 0; attempt < 4; attempt++) {
      const note = await readNote(noteId);
      const saved = await saveContent(noteId, joinDocs(note.content, added), note.content_version);
      if (saved) return saved;
    }
    throw new Error("The note is being edited right now. Try again in a moment");
  };

  server.registerTool(
    "list_files",
    { description: "List every folder, note, PDF and presentation as a tree, with ids.", annotations: READ },
    async () => {
      return text(outline(await readTree(supabase)));
    },
  );

  server.registerTool(
    "search_notes",
    {
      description: "Find notes whose title or text contains the given words, exactly as written.",
      inputSchema: { query: z.string().trim().min(1).max(200) },
      annotations: READ,
    },
    async ({ query }) => text(must(await supabase.rpc("search_notes", { p_query: query }))),
  );

  server.registerTool(
    "read_note",
    {
      description: "Read one note as Markdown. Also gives the version that replace_note needs.",
      inputSchema: { note_id: id },
      annotations: READ,
    },
    async ({ note_id }) => {
      const note = await readNote(note_id);
      return text({ ...summary(note), markdown: docToMarkdown(note.content) });
    },
  );

  server.registerTool(
    "read_daily_memory",
    {
      description: "See which notes were created or edited and which files were added on each recent day.",
      inputSchema: { days: z.number().int().min(1).max(60).default(7) },
      annotations: READ,
    },
    async ({ days }) => {
      const rows = must(
        await supabase
          .from("daily_memory")
          .select("day, activity:daily_activity!inner(id, kind, note_id, file_id, title, last_at)")
          .order("day", { ascending: false })
          .limit(days),
      ) as Day[];
      return text(rows);
    },
  );

  server.registerTool(
    "create_folder",
    {
      description: "Create a folder, at the top level or inside another folder.",
      inputSchema: {
        name: z.string().trim().min(1).max(200),
        parent_id: id.nullish().describe("Folder to create it in. Leave out for the top level"),
      },
      annotations: ADD,
    },
    async ({ name, parent_id }) =>
      text(
        must(
          await supabase
            .from("folders")
            .insert({ user_id: userId, name, parent_id: parent_id ?? null })
            .select(FOLDER_COLUMNS)
            .single(),
        ),
      ),
  );

  server.registerTool(
    "create_note",
    {
      description: "Create a note with a title and Markdown text.",
      inputSchema: {
        title: z.string().trim().min(1).max(500),
        markdown,
        folder_id: id.nullish().describe("Folder to put it in. Leave out for the top level"),
      },
      annotations: ADD,
    },
    async ({ title, markdown, folder_id }) => {
      const note = must(
        await supabase
          .from("notes")
          .insert({ user_id: userId, title, folder_id: folder_id ?? null, content: markdownToDoc(markdown) })
          .select(NOTE_COLUMNS)
          .single(),
      );
      return text(summary(note as unknown as NoteMeta));
    },
  );

  server.registerTool(
    "append_to_note",
    {
      description: "Add Markdown to the end of a note. What is already there stays.",
      inputSchema: { note_id: id, markdown },
      annotations: ADD,
    },
    async ({ note_id, markdown }) => {
      return text(summary(await append(note_id, markdownToDoc(markdown))));
    },
  );

  server.registerTool(
    "replace_note",
    {
      description:
        "Replace the whole text of a note. The old text is lost, so read the note first and keep what should stay.",
      inputSchema: {
        note_id: id,
        markdown,
        version: z.number().int().min(1).describe("The version read_note gave you"),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async ({ note_id, markdown, version }) => {
      await readNote(note_id);
      const saved = await saveContent(note_id, markdownToDoc(markdown), version);
      if (!saved) throw new Error("The note has changed since you read it. Read it again first");
      return text(summary(saved));
    },
  );

  const bucket = supabase.storage.from("files");

  const documentName = z
    .string().trim().min(1).max(300)
    .refine((name) => documentType(name) !== null, "The name must end in .pdf, .pptx or .ppt")
    .describe("File name to show, such as Optics.pdf or Waves.pptx");

  server.registerTool(
    "create_file_upload",
    {
      description:
        "Step 1 of adding a PDF or PowerPoint file: get an address to upload it to. Send the raw bytes " +
        "there with an HTTP PUT, up to 50 MB, then call finish_file_upload. Needs a way to send HTTP requests.",
      inputSchema: { name: documentName },
      annotations: ADD,
    },
    async ({ name }) => {
      const fileId = crypto.randomUUID();
      const type = documentType(name);
      const { data, error } = await bucket.createSignedUploadUrl(`${userId}/${fileId}`);
      if (error) throw new Error(`Storage refused this: ${error.message}`);
      return text({
        file_id: fileId,
        method: "PUT",
        upload_url: data.signedUrl,
        headers: { "Content-Type": type },
        example: `curl -X PUT -H "Content-Type: ${type}" --data-binary @FILE "${data.signedUrl}"`,
        valid_for: "2 hours",
      });
    },
  );

  server.registerTool(
    "finish_file_upload",
    {
      description:
        "Step 2 of adding a file, after the upload: compress it and put it in a folder, or at the end of a note. " +
        "Give folder_id or note_id, not both. With neither it goes to the top level.",
      inputSchema: {
        file_id: id.describe("From create_file_upload"),
        name: documentName,
        folder_id: id.nullish(),
        note_id: id.nullish(),
      },
      annotations: ADD,
    },
    async ({ file_id, name, folder_id, note_id }) => {
      if (folder_id && note_id) throw new Error("Give folder_id or note_id, not both");
      if (note_id) await readNote(note_id);
      const { file, problem, error } = await registerFile(supabase, userId, {
        id: file_id,
        name,
        place: note_id ? { note_id } : { folder_id: folder_id ?? null },
        documentOnly: true,
      });
      if (problem === "missing") throw new Error("Nothing was uploaded for this file_id yet. Send the PUT request first");
      if (problem === "not-document") {
        throw new Error("The upload is not a PDF or PowerPoint file. Start again with create_file_upload and send its Content-Type");
      }
      if (error) must({ data: null, error });
      // A repeated call only finishes what the first one missed.
      if (note_id && !JSON.stringify((await readNote(note_id)).content).includes(fileUrl(file_id))) {
        await append(note_id, { type: "doc", content: [documentLink(file_id, name)] });
      }
      return text({ ...file, note_id: note_id ?? null });
    },
  );

  server.registerTool(
    "read_file_link",
    {
      description:
        "Get a link that downloads a PDF or PowerPoint file, valid for 10 minutes. In a note, such a file is a link to /api/files/<file_id>.",
      inputSchema: { file_id: id },
      annotations: READ,
    },
    async ({ file_id }) => {
      const { data, error } = await bucket.createSignedUrl(`${userId}/${file_id}`, 600);
      if (error) throw new Error("No file has that id. Use list_files or read_note");
      return text(data.signedUrl);
    },
  );

  // ---------------------------------------------- work given through Pulsar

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
    if (note_id) await readNote(note_id);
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

  return server;
}
