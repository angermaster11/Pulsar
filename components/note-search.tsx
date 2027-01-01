"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type KeyboardEvent } from "react";
import { NoteIcon, PenIcon, SearchIcon } from "./icons";
import { useWorkspace } from "./workspace";

const MAX_RESULTS = 12;

export function NoteSearch() {
  const { folders, notes } = useWorkspace();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const wanted = query.trim().toLowerCase();
  const results = wanted
    ? notes
        .filter((note) => (note.title || "Untitled").toLowerCase().includes(wanted))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .slice(0, MAX_RESULTS)
    : [];
  const showing = open && wanted !== "";

  function go(id: string) {
    router.push(`/app/notes/${id}`);
    setQuery("");
    setOpen(false);
    input.current?.blur();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (results.length) setActive((active + step + results.length) % results.length);
    } else if (event.key === "Enter" && results[active]) {
      go(results[active].id);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="search" onBlur={() => setOpen(false)}>
      <SearchIcon />
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label="Search notes by title"
        aria-expanded={showing}
        aria-controls="search-results"
        aria-activedescendant={showing && results[active] ? `result-${results[active].id}` : undefined}
        placeholder="Search notes"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {showing && (
        <ul id="search-results" role="listbox" aria-label="Notes" className="popup search-results">
          {results.map((note, index) => (
            <li
              key={note.id}
              id={`result-${note.id}`}
              role="option"
              aria-selected={index === active}
              className="popup-item"
              // mousedown would move focus and close the list before the click.
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setActive(index)}
              onClick={() => go(note.id)}
            >
              <span className="item-icon">{note.icon ?? (note.kind === "ink" ? <PenIcon /> : <NoteIcon />)}</span>
              <span className="item-label">{note.title || "Untitled"}</span>
              <span className="item-hint">
                {folders.find((folder) => folder.id === note.folder_id)?.name}
              </span>
            </li>
          ))}
          {results.length === 0 && <li className="popup-empty">No note has that title</li>}
        </ul>
      )}
    </div>
  );
}
