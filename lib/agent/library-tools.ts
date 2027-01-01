import type { SupabaseClient } from "@supabase/supabase-js";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { viewerPath } from "../files";
import { embedQuery } from "./embed";
import { readLibrary } from "./library";
import { recall } from "./memory";
import { localDay, memoryLine } from "./prompt";
import { RESULT, within, type Emit } from "./shared";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Doc = { note_id: string | null; file_id: string | null; title: string };
type Found = Doc & { place: string; part: number; content: string; similarity: number; has_words: boolean };

/** Tools to look things up, for one message. They share the short names given to documents: D1, D2, … */
export function libraryTools(p: { supabase: SupabaseClient; userId: string; timezone: string; emit: Emit }) {
  const { supabase, emit } = p;
  const docs: Doc[] = [];

  const nameOf = (doc: Doc) => {
    const id = doc.note_id ?? doc.file_id;
    let index = docs.findIndex((other) => (other.note_id ?? other.file_id) === id);
    if (index < 0) index = docs.push(doc) - 1;
    return `D${index + 1}`;
  };
  /** Links to the documents that the answer names. */
  const showSources = (answer: string) => {
    const plain = (text: string) => text.toLowerCase().replace(/\.(pdf|pptx?)\b/g, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
    const said = ` ${plain(answer)} `;
    for (const { note_id, file_id, title } of docs) {
      if (!plain(title) || !said.includes(` ${plain(title)} `)) continue;
      emit({ type: "source", title, href: note_id ? `/app/notes/${note_id}` : viewerPath(file_id!) });
    }
  };

  const searchLibrary = tool(
    async ({ query }) => {
      emit({ type: "step", label: "Looking through your notes" });
      const [embedding] = await Promise.all([
        within(embedQuery(query), 8000, null),
        // Includes what was written a moment ago. A long file goes on in the background.
        within(readLibrary(supabase, p.userId, 3000), 5000, null),
      ]);
      const { data, error } = await supabase.rpc("search_library", {
        p_embedding: embedding, p_query: query, p_limit: 6,
      });
      if (error) throw error;
      const found = data as Found[];
      const best = Math.max(...found.map((part) => part.similarity));
      const good = found.filter((part) => part.has_words || part.similarity > Math.max(0.8, best - 0.04)).slice(0, 5);
      if (!good.length) return "Nothing in the notes or files fits this.";
      return good
        .map((part) => `[${nameOf(part)}] "${part.title}"${part.place ? `, ${part.place}` : ""}, part ${part.part}\n${part.content}`)
        .join("\n\n").slice(0, RESULT);
    },
    {
      name: "search_library",
      description: "Search the user's notes, PDFs and presentations by meaning and words. Returns the best passages.",
      schema: z.object({ query: z.string().describe("The topic in a few words, usually English") }),
    },
  );

  const readDocument = tool(
    async ({ document, from_part }) => {
      emit({ type: "step", label: "Reading more of it" });
      let doc = docs[Number(/^D(\d+)$/i.exec(document.trim())?.[1]) - 1];
      if (!doc) {
        const like = `%${document.trim().replace(/[\\%_]/g, "\\$&")}%`;
        const [notes, files] = await Promise.all([
          supabase.from("notes").select("id, title").ilike("title", like).limit(1),
          supabase.from("files").select("id, name").ilike("name", like).not("mime", "like", "image/%").not("mime", "like", "audio/%").limit(1),
        ]);
        if (notes.data?.[0]) doc = { note_id: notes.data[0].id, file_id: null, title: notes.data[0].title };
        else if (files.data?.[0]) doc = { note_id: null, file_id: files.data[0].id, title: files.data[0].name };
        else return "There is no document with this name.";
        await within(readLibrary(supabase, p.userId, 3000), 5000, null);
      }
      const { data: source, error } = await supabase
        .from("library_sources").select("id, problem")
        .eq(doc.note_id ? "note_id" : "file_id", (doc.note_id ?? doc.file_id)!).maybeSingle();
      if (error) throw error;
      if (!source) return "It is still being prepared for reading. Try again in a minute.";
      if (source.problem) return `Its text cannot be read (${source.problem}).`;
      const parts = await supabase
        .from("library_parts").select("position, place, content").eq("source_id", source.id)
        .gte("position", Math.max(1, from_part)).order("position").limit(6);
      if (parts.error) throw parts.error;
      if (!parts.data.length) return "There is no more text.";
      let text = `[${nameOf(doc)}] "${doc.title}"`;
      let next = 0;
      for (const { position, place, content } of parts.data) {
        const piece = `\n\n${place ? `${place}, ` : ""}part ${position}\n${content}`;
        if (text.length + piece.length > RESULT) {
          next = position;
          break;
        }
        text += piece;
        if (position === parts.data.at(-1)!.position && parts.data.length === 6) next = position + 1;
      }
      return next ? `${text}\n\n(There may be more from part ${next}.)` : `${text}\n\n(End of the document.)`;
    },
    {
      name: "read_document",
      description: "Read one note, PDF or presentation in order, a few parts at a time.",
      schema: z.object({
        document: z.string().describe("A name like D1 from a search, or the title"),
        from_part: z.number().int().describe("Part to start from. The first is 1"),
      }),
    },
  );

  const studyDays = tool(
    async ({ from, to }) => {
      if (![from, to].every((day) => DAY.test(day) && !Number.isNaN(Date.parse(day)))) {
        return "Dates must look like 2027-01-31.";
      }
      emit({ type: "step", label: from === to && from === localDay(p.timezone) ? "Checking your day" : "Checking those days" });
      await within(readLibrary(supabase, p.userId, 3000), 5000, null);
      const [first, last] = from <= to ? [from, to] : [to, from];
      const { data, error } = await supabase.rpc("study_days", { p_from: first, p_to: last });
      if (error) throw error;
      type Row = Doc & { day: string; kind: string; opening: string | null };
      const rows = data as Row[];
      if (!rows.length) return "Nothing is recorded for these days.";
      const words: Record<string, string> = {
        note_created: "Made the note", note_edited: "Worked on the note", file_added: "Added the file", talked_about: "Talked with you about",
      };
      // With many entries, each gets less room.
      const room = Math.max(90, Math.min(420, Math.floor(4200 / rows.length) - 60));
      let day = "";
      let text = "";
      for (const row of rows.toSorted((a, b) => b.day.localeCompare(a.day))) {
        if (row.day !== day) text += `\n${(day = row.day)}\n`;
        const title = row.kind === "talked_about" ? "" : ` "${row.title || "Untitled"}" [${nameOf(row)}]`;
        const opening = row.opening?.replace(/\s+/g, " ").slice(0, room);
        text += `- ${words[row.kind]}${title}${opening ? `: ${opening}` : ""}\n`;
      }
      return text.trim().slice(0, RESULT);
    },
    {
      name: "study_days",
      description: "What the user made, worked on, added and talked about on one or more days, with the beginning of each note and file.",
      schema: z.object({
        from: z.string().describe("First day, YYYY-MM-DD"),
        to: z.string().describe("Last day, YYYY-MM-DD. The same as from for one day"),
      }),
    },
  );

  const recallMemory = tool(
    async ({ query }) => {
      emit({ type: "step", label: "Remembering" });
      const memories = await recall(supabase, await within(embedQuery(query), 8000, null), 12);
      return memories.length ? memories.map(memoryLine).join("\n").slice(0, RESULT) : "Nothing is remembered yet.";
    },
    {
      name: "recall_memory",
      description: "Look deeper in long-term memory: facts about the user and summaries of earlier talks.",
      schema: z.object({ query: z.string() }),
    },
  );

  const listLibrary = tool(
    async () => {
      emit({ type: "step", label: "Going through your library" });
      const [folders, notes, files] = await Promise.all([
        supabase.from("folders").select("id, name"),
        supabase.from("notes").select("title, folder_id", { count: "exact" }).order("updated_at", { ascending: false }).limit(70),
        supabase.from("files").select("name, folder_id", { count: "exact" }).not("mime", "like", "image/%").not("mime", "like", "audio/%")
          .order("created_at", { ascending: false }).limit(40),
      ]);
      const failed = folders.error ?? notes.error ?? files.error;
      if (failed) throw failed;
      const folder = new Map(folders.data!.map(({ id, name }) => [id, name]));
      const line = (title: string, id: string | null) => `- ${title || "Untitled"}${id ? ` (in ${folder.get(id)})` : ""}`;
      return [
        `${notes.count} notes, newest first:`, ...notes.data!.map((note) => line(note.title, note.folder_id)),
        `${files.count} files, newest first:`, ...files.data!.map((file) => line(file.name, file.folder_id)),
      ].join("\n").slice(0, RESULT);
    },
    {
      name: "list_library",
      description: "The titles of the user's notes and files, with their folders.",
      schema: z.object({}),
    },
  );

  return { tools: [searchLibrary, readDocument, studyDays, recallMemory, listLibrary], showSources };
}
