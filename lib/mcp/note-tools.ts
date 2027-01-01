import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FOLDER_COLUMNS, NOTE_COLUMNS, readTree } from "../api";
import { docToMarkdown, markdownToDoc } from "../markdown";
import type { Day, NoteMeta, Tree } from "../types";
import { append, readNote, readTypedNote, saveContent, summary } from "./note-store";
import { ADD, id, markdown, must, READ, text, type Owner } from "./shared";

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
        `${indent}[${note.kind === "ink" ? "handwritten note" : "note"}] ${note.title || "Untitled"} (id: ${note.id}, last edited: ${note.updated_at})`,
      );
    }
    for (const file of files.filter((f) => f.folder_id === parent)) {
      lines.push(`${indent}[file] ${file.name} (id: ${file.id})`);
    }
  };
  level(null, 0);
  return lines.join("\n") || "There are no folders, notes or files yet.";
}

/** Folders, notes and daily memory. */
export function addNoteTools(server: McpServer, { supabase, userId }: Owner) {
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
      const note = await readNote(supabase, note_id);
      if (note.kind === "ink") return text({ ...summary(note), markdown: "", problem: "Written by hand, so it has no text" });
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
      return text(summary(await append(supabase, note_id, markdownToDoc(markdown))));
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
      await readTypedNote(supabase, note_id);
      const saved = await saveContent(supabase, note_id, markdownToDoc(markdown), version);
      if (!saved) throw new Error("The note has changed since you read it. Read it again first");
      return text(summary(saved));
    },
  );
}
