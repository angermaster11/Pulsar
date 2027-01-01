import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { addFileTools } from "./file-tools";
import { addNoteTools } from "./note-tools";
import type { Owner } from "./shared";
import { addTaskTools } from "./task-tools";

/** The tools an AI assistant gets. None of them can delete. */
export function createMcpServer(owner: Owner) {
  const server = new McpServer(
    { name: "pulsar", version: "0.1.0" },
    {
      instructions:
        "Pulsar holds one person's study notes, PDFs and PowerPoint files in folders, and a record of what they worked on each day. " +
        "Look with list_files or search_notes before creating, so that you do not make duplicates. " +
        "To add to a note use append_to_note. Use replace_note only when asked to rewrite. Nothing can be deleted. " +
        "To add a PDF or PowerPoint file call create_file_upload, send the file to the address it gives you, then call finish_file_upload. Pulsar compresses it. " +
        "A voice note is added the same way, as a sound file with the note_id of a typed note. " +
        "The person can also give you work by talking to Pulsar: get_tasks hands it to you, and finish_task sends your answer back, which Pulsar reads aloud. " +
        "When they ask you to tell Pulsar something, or a reminder they asked for through Pulsar is due, use send_message.",
    },
  );
  addNoteTools(server, owner);
  addFileTools(server, owner);
  addTaskTools(server, owner);
  return server;
}
