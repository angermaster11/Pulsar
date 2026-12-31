import type { Folder, NoteMeta, StoredFile } from "@/lib/types";

// What the file tree shows: folders, notes and files.

export type Movable = { type: "note"; note: NoteMeta } | { type: "file"; file: StoredFile };
export type Item = { type: "folder"; folder: Folder } | Movable;

export function itemId(item: Item) {
  if (item.type === "folder") return item.folder.id;
  return item.type === "note" ? item.note.id : item.file.id;
}
export function itemName(item: Item) {
  if (item.type === "folder") return item.folder.name;
  return item.type === "note" ? item.note.title || "Untitled" : item.file.name;
}

/** The rows of each folder. The key null is the top level. */
export function groupBy<T>(rows: T[], key: (row: T) => string | null) {
  const groups = new Map<string | null, T[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
}
