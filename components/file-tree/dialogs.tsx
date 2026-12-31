import { useEffect, useRef, type ReactNode } from "react";
import type { Folder } from "@/lib/types";
import { FolderIcon } from "../icons";
import { itemName, type Item, type Movable } from "./items";

export function MoveDialog({
  item, foldersIn, onCancel, onMove,
}: {
  item: Movable;
  foldersIn: Map<string | null, Folder[]>;
  onCancel: () => void;
  onMove: (folderId: string | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);

  const current = item.type === "note" ? item.note.folder_id : item.file.folder_id;
  const choice = (id: string | null, name: string, depth: number) => (
    <button
      key={id ?? "root"}
      className="popup-item"
      style={{ paddingLeft: 10 + depth * 18 }}
      disabled={id === current}
      onClick={() => onMove(id)}
    >
      <span className="item-icon"><FolderIcon /></span>
      <span className="item-label">{name}</span>
      {id === current && <span className="item-hint">Here now</span>}
    </button>
  );
  const choices = (parentId: string | null, depth: number): ReactNode[] =>
    (foldersIn.get(parentId) ?? []).flatMap((folder) => [
      choice(folder.id, folder.name, depth),
      ...choices(folder.id, depth + 1),
    ]);

  return (
    <dialog ref={ref} className="popup dialog" onClose={onCancel} aria-labelledby="move-title">
      <h2 id="move-title">Move “{itemName(item)}” to</h2>
      <div className="move-list">
        {choice(null, "No folder", 0)}
        {choices(null, 0)}
      </div>
      <div className="dialog-actions">
        <button className="button" onClick={onCancel}>Cancel</button>
      </div>
    </dialog>
  );
}

export function DeleteDialog({
  item, onCancel, onConfirm,
}: {
  item: Item;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="popup dialog" onClose={onCancel} aria-labelledby="delete-title">
      <h2 id="delete-title">Delete “{itemName(item)}”?</h2>
      <p>
        {item.type === "folder"
          ? "Every folder, note and file inside it is deleted too. This cannot be undone."
          : "This cannot be undone."}
      </p>
      <div className="dialog-actions">
        <button className="button" onClick={onCancel}>Cancel</button>
        <button className="button button-danger" onClick={onConfirm}>Delete</button>
      </div>
    </dialog>
  );
}
