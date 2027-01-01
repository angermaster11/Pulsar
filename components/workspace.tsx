"use client";

import {
  createContext, startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import { api, uploadDocument } from "@/lib/client";
import type { FilePlace } from "@/lib/files";
import { inkSaverFor } from "@/lib/ink/ink-saver";
import { saverFor, startSaving, unsavedEdits } from "@/lib/note-saver";
import type { Folder, Note, NoteMeta, NotePatch, StoredFile, Tree } from "@/lib/types";

type Workspace = {
  /** Your name, from your profile. */
  name: string;
  folders: Folder[];
  notes: NoteMeta[];
  /** PDFs and presentations in folders. The ones inside a note are only links in its text. */
  files: StoredFile[];
  createFolder: (parentId: string | null) => Promise<Folder>;
  renameFolder: (id: string, name: string) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  createNote: (folderId: string | null, kind?: NoteMeta["kind"]) => Promise<NoteMeta>;
  /** Shows a note that the server made. */
  addNote: (note: NoteMeta) => void;
  editNote: (id: string, patch: NotePatch) => void;
  /** Moves a note into a folder, or to the top level when folderId is null. */
  moveNote: (id: string, folderId: string | null) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  addDocument: (file: File, place: FilePlace) => Promise<StoredFile>;
  /** Renames a document or moves it to another folder. */
  editFile: (id: string, patch: { name?: string; folder_id?: string | null }) => Promise<void>;
  deleteFile: (id: string) => Promise<void>;
  /** Shows a short error message at the bottom of the screen. */
  report: (error: unknown) => void;
};

const Context = createContext<Workspace | null>(null);

export function useWorkspace() {
  const workspace = useContext(Context);
  if (!workspace) throw new Error("useWorkspace needs a WorkspaceProvider");
  return workspace;
}

/** Ids of a folder and every folder inside it. */
export function folderWithDescendants(folders: Folder[], id: string) {
  const ids = new Set([id]);
  for (let size = 0; size !== ids.size; ) {
    size = ids.size;
    for (const f of folders) if (f.parent_id && ids.has(f.parent_id)) ids.add(f.id);
  }
  return ids;
}

function discardEdits(noteId: string) {
  saverFor(noteId).discard();
  inkSaverFor(noteId).discard();
}

export function WorkspaceProvider({
  initial, name, children,
}: {
  initial: Tree;
  name: string;
  children: ReactNode;
}) {
  const [folders, setFolders] = useState(initial.folders);
  const [notes, setNotes] = useState(initial.notes);
  const [files, setFiles] = useState(initial.files);
  const [uploading, setUploading] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  /** Goes up on every local change, so that a refresh that overlaps one is dropped. */
  const changes = useRef(0);
  const messageTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const mergeNote = useCallback((id: string, patch: Partial<NoteMeta>) => {
    setNotes((all) => all.map((note) => (note.id === id ? { ...note, ...patch } : note)));
  }, []);

  // Only the timestamp comes from the server: title and icon may already have
  // newer edits here than the save that just finished.
  useEffect(
    () => startSaving((meta) => {
        changes.current++;
        // Can wait for the pen: this happens every second while you write.
        startTransition(() => mergeNote(meta.id, { updated_at: meta.updated_at }));
      }),
    [mergeNote],
  );

  // Picks up what an AI assistant or another device did while you were away.
  useEffect(() => {
    let running = false;
    const refresh = async () => {
      if (running || document.visibilityState !== "visible") return;
      running = true;
      const before = changes.current;
      try {
        const tree = await api<Tree>("GET", "/api/tree");
        if (changes.current !== before) return;
        setFolders(tree.folders);
        setFiles(tree.files);
        setNotes(
          tree.notes.map((note) => {
            const { content: _content, ...unsaved } = unsavedEdits(note.id);
            return { ...note, ...unsaved };
          }),
        );
      } catch {
        // Nothing is lost: the list stays as it was until the next refresh.
      } finally {
        running = false;
      }
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const report = useCallback((error: unknown) => {
    setMessage(error instanceof Error ? error.message : "Something went wrong");
    clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage(""), 6000);
  }, []);

  const workspace = useMemo<Workspace>(
    () => ({
      name,
      folders,
      notes,
      files,
      report,
      async createFolder(parentId) {
        changes.current++;
        const folder = await api<Folder>("POST", "/api/folders", {
          name: "New folder",
          parent_id: parentId,
        });
        setFolders((all) => [...all, folder]);
        return folder;
      },
      async renameFolder(id, name) {
        changes.current++;
        const folder = await api<Folder>("PATCH", `/api/folders/${id}`, { name });
        setFolders((all) => all.map((f) => (f.id === id ? folder : f)));
      },
      async deleteFolder(id) {
        changes.current++;
        await api("DELETE", `/api/folders/${id}`);
        const gone = folderWithDescendants(folders, id);
        const inside = (item: NoteMeta | StoredFile) =>
          item.folder_id !== null && gone.has(item.folder_id);
        notes.filter(inside).forEach((note) => discardEdits(note.id));
        setFolders((all) => all.filter((f) => !gone.has(f.id)));
        setNotes((all) => all.filter((note) => !inside(note)));
        setFiles((all) => all.filter((file) => !inside(file)));
      },
      async createNote(folderId, kind = "text") {
        changes.current++;
        const { content: _content, ...meta } = await api<Note>("POST", "/api/notes", {
          folder_id: folderId,
          kind,
        });
        setNotes((all) => [...all, meta]);
        return meta;
      },
      addNote(note) {
        changes.current++;
        setNotes((all) => [...all.filter(({ id }) => id !== note.id), note]);
      },
      editNote(id, patch) {
        changes.current++;
        const { content: _content, ...meta } = patch;
        if (Object.keys(meta).length > 0) mergeNote(id, meta);
        saverFor(id).push(patch);
      },
      async moveNote(id, folderId) {
        const from = notes.find((note) => note.id === id)?.folder_id ?? null;
        if (from === folderId) return;
        changes.current++;
        mergeNote(id, { folder_id: folderId });
        try {
          await api("PATCH", `/api/notes/${id}`, { folder_id: folderId });
        } catch (error) {
          mergeNote(id, { folder_id: from });
          throw error;
        }
      },
      async deleteNote(id) {
        changes.current++;
        await api("DELETE", `/api/notes/${id}`);
        discardEdits(id);
        setNotes((all) => all.filter((note) => note.id !== id));
      },
      async addDocument(file, place) {
        setUploading((names) => [...names, file.name]);
        try {
          const added = await uploadDocument(file, place);
          changes.current++;
          if ("folder_id" in place) {
            setFiles((all) => [...all.filter((file) => file.id !== added.id), added]);
          }
          return added;
        } finally {
          setUploading((names) => names.toSpliced(names.indexOf(file.name), 1));
        }
      },
      async editFile(id, patch) {
        const before = files.find((file) => file.id === id);
        if (!before) return;
        const show = (shown: StoredFile) =>
          setFiles((all) => all.map((file) => (file.id === id ? shown : file)));
        changes.current++;
        show({ ...before, ...patch });
        try {
          await api("PATCH", `/api/files/${id}`, patch);
        } catch (error) {
          show(before);
          throw error;
        }
      },
      async deleteFile(id) {
        changes.current++;
        await api("DELETE", `/api/files/${id}`);
        setFiles((all) => all.filter((file) => file.id !== id));
      },
    }),
    [name, folders, notes, files, report, mergeNote],
  );

  return (
    <Context value={workspace}>
      {children}
      <div className="toast toast-quiet" role="status" data-open={uploading.length > 0 && message === ""}>
        {uploading.length > 0 && `Uploading and compressing ${uploading.join(", ")}…`}
      </div>
      <div className="toast" role="alert" data-open={message !== ""}>{message}</div>
    </Context>
  );
}
