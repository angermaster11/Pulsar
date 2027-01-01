import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { audioType, documentType, documentLink, fileUrl } from "../files";
import { registerFile } from "../register-file";
import { append, readNote, readTypedNote } from "./note-store";
import { ADD, id, must, READ, text, type Owner } from "./shared";

/** PDF, PowerPoint and sound files. The bytes go straight to storage, not through MCP. */
export function addFileTools(server: McpServer, { supabase, userId }: Owner) {
  const bucket = supabase.storage.from("files");

  const typeOf = (name: string) => documentType(name) ?? audioType(name);
  const documentName = z
    .string().trim().min(1).max(300)
    .refine((name) => typeOf(name) !== null, "The name must end in .pdf, .pptx, .ppt, .mp3, .m4a, .wav, .ogg, .opus, .webm, .aac or .flac")
    .describe("File name to show, such as Optics.pdf, Waves.pptx or Summary of waves.mp3");

  server.registerTool(
    "create_file_upload",
    {
      description:
        "Step 1 of adding a PDF, a PowerPoint file or a voice note (a sound file): get an address to upload it to. Send the raw bytes " +
        "there with an HTTP PUT, up to 50 MB, then call finish_file_upload. Needs a way to send HTTP requests.",
      inputSchema: { name: documentName },
      annotations: ADD,
    },
    async ({ name }) => {
      const fileId = crypto.randomUUID();
      const type = typeOf(name);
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
        "Give folder_id or note_id, not both. With neither it goes to the top level. " +
        "A voice note needs note_id: it shows there as a player.",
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
      if (audioType(name) && !note_id) throw new Error("A voice note goes into a note. Give note_id");
      if (note_id) await readTypedNote(supabase, note_id);
      const { file, problem, error } = await registerFile(supabase, userId, {
        id: file_id,
        name,
        place: note_id ? { note_id } : { folder_id: folder_id ?? null },
        documentOnly: true,
      });
      if (problem === "missing") {
        throw new Error(
          "Nothing was uploaded for this file_id yet. Send the PUT request first." +
            (audioType(name) ? " If storage refuses its type, the user must run supabase/migrations/0012_voice_notes.sql in Supabase" : ""),
        );
      }
      if (problem === "not-document") {
        throw new Error("The upload is not a PDF, PowerPoint or sound file. Start again with create_file_upload and send its Content-Type");
      }
      if (error) must({ data: null, error });
      // A repeated call only finishes what the first one missed.
      if (note_id && !JSON.stringify((await readNote(supabase, note_id)).content).includes(fileUrl(file_id))) {
        await append(supabase, note_id, { type: "doc", content: [documentLink(file_id, name)] });
      }
      return text({ ...file, note_id: note_id ?? null });
    },
  );

  server.registerTool(
    "read_file_link",
    {
      description:
        "Get a link that downloads a PDF, PowerPoint file or voice note, valid for 10 minutes. In a note, such a file is a link to /api/files/<file_id>.",
      inputSchema: { file_id: id },
      annotations: READ,
    },
    async ({ file_id }) => {
      const { data, error } = await bucket.createSignedUrl(`${userId}/${file_id}`, 600);
      if (error) throw new Error("No file has that id. Use list_files or read_note");
      return text(data.signedUrl);
    },
  );
}
