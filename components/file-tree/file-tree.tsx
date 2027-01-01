"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import type { NoteMeta } from "@/lib/types";
import { PDF_ACCEPT, PDF_TYPE, PPT_ACCEPT, viewerPath } from "@/lib/files";
import {
  ChevronIcon, FolderIcon, MoreIcon, NewFolderIcon, NewNoteIcon, NewWritingIcon, NoteIcon, PdfIcon, PenIcon, PptIcon,
  UploadIcon,
} from "../icons";
import { folderWithDescendants, useWorkspace } from "../workspace";
import { DeleteDialog, MoveDialog } from "./dialogs";
import { ItemMenu, type Menu } from "./item-menu";
import { groupBy, itemId, itemName, type Item, type Movable } from "./items";
import { RenameInput } from "./rename-input";

const OPEN_FOLDERS_KEY = "pulsar.open-folders";

/** Where a dragged note or file would land. "root" is the top level. */
type DropTarget = string | "root" | null;

export function FileTree() {
  const workspace = useWorkspace();
  const { folders, notes, files, report } = workspace;
  const router = useRouter();
  const currentId = useParams<{ id?: string }>().id;

  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [moving, setMoving] = useState<Movable | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget>(null);

  const foldersIn = useMemo(
    () =>
      groupBy(
        folders.toSorted((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
        (folder) => folder.parent_id,
      ),
    [folders],
  );
  const notesIn = useMemo(
    () =>
      groupBy(
        notes.toSorted((a, b) => a.created_at.localeCompare(b.created_at)),
        (note) => note.folder_id,
      ),
    [notes],
  );

  const filesIn = useMemo(
    () =>
      groupBy(
        files.toSorted((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
        (file) => file.folder_id,
      ),
    [files],
  );

  const uploadInput = useRef<HTMLInputElement>(null);
  /** The folder that the chosen files go to. */
  const uploadTo = useRef<string | null>(null);

  const saveOpen = (ids: Set<string>) => {
    setOpenIds(ids);
    localStorage.setItem(OPEN_FOLDERS_KEY, JSON.stringify([...ids]));
  };
  const openFolder = (id: string | null) => {
    if (id) saveOpen(new Set(openIds).add(id));
  };
  const toggleFolder = (id: string) => {
    const next = new Set(openIds);
    if (!next.delete(id)) next.add(id);
    saveOpen(next);
  };

  useEffect(() => {
    try {
      setOpenIds(new Set(JSON.parse(localStorage.getItem(OPEN_FOLDERS_KEY) ?? "[]")));
    } catch {
      // Unreadable saved state: start with every folder closed.
    }
  }, []);

  async function addNote(folderId: string | null, kind?: NoteMeta["kind"]) {
    try {
      const note = await workspace.createNote(folderId, kind);
      openFolder(folderId);
      router.push(`/app/notes/${note.id}`);
    } catch (error) {
      report(error);
    }
  }

  async function addFolder(parentId: string | null) {
    try {
      const folder = await workspace.createFolder(parentId);
      openFolder(parentId);
      setRenaming(folder.id);
    } catch (error) {
      report(error);
    }
  }

  function pickDocuments(folderId: string | null) {
    uploadTo.current = folderId;
    uploadInput.current?.click();
  }

  async function addDocuments(chosen: File[]) {
    const folderId = uploadTo.current;
    openFolder(folderId);
    for (const file of chosen) {
      try {
        await workspace.addDocument(file, { folder_id: folderId });
      } catch (error) {
        report(error);
      }
    }
  }

  function rename(item: Item, value: string) {
    setRenaming(null);
    const name = value.trim();
    if (!name || name === itemName(item)) return;
    if (item.type === "note") workspace.editNote(item.note.id, { title: name });
    else if (item.type === "file") workspace.editFile(item.file.id, { name }).catch(report);
    else workspace.renameFolder(item.folder.id, name).catch(report);
  }

  async function move(id: string, folderId: string | null) {
    setMoving(null);
    openFolder(folderId);
    try {
      if (!files.some((file) => file.id === id)) await workspace.moveNote(id, folderId);
      else await workspace.editFile(id, { folder_id: folderId });
    } catch (error) {
      report(error);
    }
  }

  /** Makes an element accept a dragged note or file. The innermost one wins. */
  const dropZone = (folderId: string | null) => ({
    onDragOver(event: DragEvent) {
      if (!draggedId) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      setDropTarget(folderId ?? "root");
    },
    onDrop(event: DragEvent) {
      if (!draggedId) return;
      event.preventDefault();
      event.stopPropagation();
      setDraggedId(null);
      setDropTarget(null);
      void move(draggedId, folderId);
    },
  });

  async function remove(item: Item) {
    setDeleting(null);
    try {
      let currentIsGone = itemId(item) === currentId;
      if (item.type === "note") {
        await workspace.deleteNote(item.note.id);
      } else if (item.type === "file") {
        await workspace.deleteFile(item.file.id);
      } else {
        const gone = folderWithDescendants(folders, item.folder.id);
        const parent = [...notes, ...files].find(({ id }) => id === currentId)?.folder_id;
        currentIsGone = Boolean(parent && gone.has(parent));
        await workspace.deleteFolder(item.folder.id);
      }
      if (currentIsGone) router.push("/app/notes");
    } catch (error) {
      report(error);
    }
  }

  function row(item: Item, depth: number) {
    const id = itemId(item);
    const name = itemName(item);
    const isOpen = openIds.has(id);
    const content =
      item.type === "folder" ? (
        <>
          <span className="tree-chevron" data-open={isOpen}><ChevronIcon size={14} /></span>
          <span className="item-icon"><FolderIcon /></span>
        </>
      ) : (
        <>
          <span className="tree-chevron" />
          <span className="item-icon">
            {item.type === "note" ? item.note.icon ?? (item.note.kind === "ink" ? <PenIcon /> : <NoteIcon />) : item.file.mime === PDF_TYPE ? <PdfIcon /> : <PptIcon />}
          </span>
        </>
      );

    return (
      <div
        className="tree-row"
        style={{ paddingLeft: 6 + depth * 16 }}
        data-current={id === currentId}
        data-dragged={id === draggedId}
        draggable={item.type !== "folder" && renaming !== id}
        onDragStart={(event) => {
          if (item.type === "folder") return event.preventDefault();
          event.dataTransfer.clearData();
          event.dataTransfer.setData("text/plain", name);
          event.dataTransfer.effectAllowed = "move";
          setDraggedId(id);
        }}
        onDragEnd={() => {
          setDraggedId(null);
          setDropTarget(null);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenu({ item, left: event.clientX, top: event.clientY });
        }}
      >
        {renaming === id ? (
          <div className="tree-main">
            {content}
            <RenameInput name={name} onDone={(value) => rename(item, value)} />
          </div>
        ) : item.type === "folder" ? (
          <button className="tree-main" aria-expanded={isOpen} onClick={() => toggleFolder(id)}>
            {content}
            <span className="item-label">{name}</span>
          </button>
        ) : (
          <Link
            className="tree-main"
            href={item.type === "file" ? viewerPath(id) : `/app/notes/${id}`}
            aria-current={id === currentId ? "page" : undefined}
          >
            {content}
            <span className="item-label">{name}</span>
          </Link>
        )}
        <button
          className="icon-button tree-more"
          aria-label={`Actions for ${name}`}
          aria-haspopup="menu"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            setMenu({ item, left: box.left, top: box.bottom + 4 });
          }}
        >
          <MoreIcon />
        </button>
      </div>
    );
  }

  function level(parentId: string | null, depth: number) {
    const childFolders = foldersIn.get(parentId) ?? [];
    const childNotes = notesIn.get(parentId) ?? [];
    const childFiles = filesIn.get(parentId) ?? [];
    if (childFolders.length + childNotes.length + childFiles.length === 0) {
      return (
        <p className="tree-empty" style={{ paddingLeft: 28 + depth * 16 }}>
          {parentId ? "Empty folder" : "No notes yet"}
        </p>
      );
    }
    return (
      <ul>
        {childFolders.map((folder) => (
          <li key={folder.id} data-drop={dropTarget === folder.id} {...dropZone(folder.id)}>
            {row({ type: "folder", folder }, depth)}
            {openIds.has(folder.id) && level(folder.id, depth + 1)}
          </li>
        ))}
        {childNotes.map((note) => <li key={note.id}>{row({ type: "note", note }, depth)}</li>)}
        {childFiles.map((file) => <li key={file.id}>{row({ type: "file", file }, depth)}</li>)}
      </ul>
    );
  }

  return (
    <aside className="sidebar glass">
      <div className="sidebar-head">
        <h2>Folders</h2>
        <button className="icon-button" onClick={() => addNote(null)} aria-label="New note" title="New note">
          <NewNoteIcon size={18} />
        </button>
        <button className="icon-button" onClick={() => addNote(null, "ink")} aria-label="New writing space" title="New writing space">
          <NewWritingIcon size={18} />
        </button>
        <button className="icon-button" onClick={() => addFolder(null)} aria-label="New folder" title="New folder">
          <NewFolderIcon size={18} />
        </button>
        <button className="icon-button" onClick={() => pickDocuments(null)} aria-label="Upload PDF or PPT" title="Upload PDF or PPT">
          <UploadIcon size={18} />
        </button>
        <input
          ref={uploadInput}
          type="file"
          accept={`${PDF_ACCEPT},${PPT_ACCEPT}`}
          multiple
          hidden
          onChange={(event) => {
            const chosen = [...(event.target.files ?? [])];
            event.target.value = "";
            void addDocuments(chosen);
          }}
        />
      </div>
      <nav
        className="tree"
        aria-label="Folders, notes and files"
        data-drop={dropTarget === "root"}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null);
        }}
        {...dropZone(null)}
      >
        {level(null, 0)}
      </nav>

      {menu && (
        <ItemMenu
          menu={menu}
          onClose={() => setMenu(null)}
          actions={[
            ...(menu.item.type === "folder"
              ? [
                  { label: "New note", run: () => addNote(itemId(menu.item)) },
                  { label: "New writing space", run: () => addNote(itemId(menu.item), "ink") },
                  { label: "New folder", run: () => addFolder(itemId(menu.item)) },
                  { label: "Upload PDF or PPT", run: () => pickDocuments(itemId(menu.item)) },
                ]
              : [{ label: "Move to", run: () => menu.item.type !== "folder" && setMoving(menu.item) }]),
            { label: "Rename", run: () => setRenaming(itemId(menu.item)) },
            { label: "Delete", danger: true, run: () => setDeleting(menu.item) },
          ]}
        />
      )}
      {moving && (
        <MoveDialog
          item={moving}
          foldersIn={foldersIn}
          onCancel={() => setMoving(null)}
          onMove={(folderId) => move(itemId(moving), folderId)}
        />
      )}
      {deleting && (
        <DeleteDialog
          item={deleting}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove(deleting)}
        />
      )}
    </aside>
  );
}
