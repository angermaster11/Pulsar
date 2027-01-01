"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, IMAGE_TYPES, uploadImage } from "@/lib/client";
import { COVERS } from "@/lib/covers";
import { fileUrl } from "@/lib/files";
import { openNote, saverFor, type SaveStatus } from "@/lib/note-saver";
import type { Note } from "@/lib/types";
import { CoverPicker } from "./cover-picker";
import { EmojiPicker } from "./emoji-picker";
import { ImageIcon, MicIcon, SmileIcon } from "./icons";
import { useWorkspace } from "./workspace";
import type { EditorHandle } from "./editor";

const Editor = dynamic(() => import("./editor"), {
  ssr: false,
  loading: () => <div className="note-loading" />,
});

const InkPage = dynamic(() => import("./ink-page"), {
  ssr: false,
  loading: () => <div className="note-loading" />,
});

export const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: "Saved",
  saving: "Saving…",
  offline: "Not saved. Retrying",
  "signed-out": "Not saved. Log in again in another tab and it will save",
  conflict: "Not saved",
  failed: "Not saved. The server refused this change",
};

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** A typed note, or a page to write on. */
export function NotePage({ id }: { id: string }) {
  const note = useWorkspace().notes.find((item) => item.id === id);
  return note?.kind === "ink" ? <InkPage note={note} /> : <TypedNotePage id={id} />;
}

function TypedNotePage({ id }: { id: string }) {
  const [loaded, setLoaded] = useState<{ note: Note; load: number } | null>(null);
  const [problem, setProblem] = useState("");
  const [load, setLoad] = useState(0);

  useEffect(() => {
    let current = true;
    setProblem("");
    openNote(id).then(
      (note) => current && setLoaded({ note, load }),
      (error) =>
        current &&
        setProblem(
          error instanceof ApiError && error.status === 404
            ? "This note does not exist any more"
            : (error as Error).message,
        ),
    );
    return () => {
      current = false;
    };
  }, [id, load]);

  // Reloads when a refresh shows newer text, unless you have unsaved text here.
  const { notes } = useWorkspace();
  const latest = notes.find((note) => note.id === id)?.content_version ?? 0;
  useEffect(() => {
    const saver = saverFor(id);
    if (saver.version !== null && latest > saver.version && !saver.unsaved.content) {
      setLoad((count) => count + 1);
    }
  }, [id, latest]);

  if (problem) {
    return (
      <div className="empty-state">
        <h1>{problem}</h1>
        <div className="dialog-actions">
          <button className="button" onClick={() => setLoad(load + 1)}>Try again</button>
          <Link className="button" href="/app/notes">Back to notes</Link>
        </div>
      </div>
    );
  }
  if (!loaded) return <div className="note-loading" role="status" aria-label="Loading note" />;
  return (
    <NoteView
      key={loaded.load}
      note={loaded.note}
      onReload={() => {
        saverFor(id).discard();
        setLoad(load + 1);
      }}
    />
  );
}

function NoteView({ note, onReload }: { note: Note; onReload: () => void }) {
  const { notes, editNote, report } = useWorkspace();
  const editor = useRef<EditorHandle>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const [pickingIcon, setPickingIcon] = useState(false);
  const [pickingCover, setPickingCover] = useState(false);
  const [uploading, setUploading] = useState(false);

  // The list copy is the one that the tree, search and this page all edit.
  const meta = notes.find((item) => item.id === note.id) ?? note;
  const file = meta.cover_file_id;
  const preset = meta.cover_preset ? COVERS[meta.cover_preset] : undefined;
  const hasCover = Boolean(file || preset);

  async function uploadCover(image: File) {
    setUploading(true);
    try {
      const id = await uploadImage(image, note.id);
      editNote(note.id, { cover_file_id: id, cover_preset: null });
      setPickingCover(false);
    } catch (error) {
      report(error);
    } finally {
      setUploading(false);
    }
  }

  const coverPicker = (
    <CoverPicker
      current={meta.cover_preset}
      uploading={uploading}
      onPick={(name) => editNote(note.id, { cover_preset: name, cover_file_id: null })}
      onUpload={() => coverInput.current?.click()}
      onClose={() => setPickingCover(false)}
    />
  );

  return (
    <article className="note">
      {hasCover && (
        <div className="cover-frame">
          <div className="cover" style={{ background: preset?.background }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {file && <img src={fileUrl(file)} alt="" />}
          </div>
          <div className="cover-actions" data-open={pickingCover}>
            <button className="button button-small" onClick={() => setPickingCover(!pickingCover)}>
              Change cover
            </button>
            <button
              className="button button-small"
              onClick={() => {
                editNote(note.id, { cover_file_id: null, cover_preset: null });
                setPickingCover(false);
              }}
            >
              Remove
            </button>
          </div>
          {pickingCover && coverPicker}
        </div>
      )}
      <input
        ref={coverInput}
        type="file"
        accept={IMAGE_TYPES}
        hidden
        onChange={(event) => {
          const image = event.target.files?.[0];
          event.target.value = "";
          if (image) void uploadCover(image);
        }}
      />

      <div className="note-body" data-cover={hasCover}>
        <div className="note-tools">
          {meta.icon && (
            <button className="note-icon" onClick={() => setPickingIcon(!pickingIcon)} aria-label="Change icon">
              {meta.icon}
            </button>
          )}
          {!meta.icon && (
            <button className="note-tool" onClick={() => setPickingIcon(!pickingIcon)}>
              <SmileIcon /> Add icon
            </button>
          )}
          {!hasCover && (
            <button className="note-tool" onClick={() => setPickingCover(!pickingCover)}>
              <ImageIcon /> Add cover
            </button>
          )}
          <button className="note-tool" onClick={() => editor.current?.recordVoice()}>
            <MicIcon /> Voice note
          </button>
          {!hasCover && pickingCover && coverPicker}
          {pickingIcon && (
            <EmojiPicker
              hasIcon={meta.icon !== null}
              onPick={(icon) => {
                editNote(note.id, { icon });
                setPickingIcon(false);
              }}
              onClose={() => setPickingIcon(false)}
            />
          )}
        </div>

        <textarea
          className="note-title"
          aria-label="Title"
          placeholder="Untitled"
          rows={1}
          maxLength={500}
          value={meta.title}
          autoFocus={meta.title === ""}
          onChange={(event) =>
            editNote(note.id, { title: event.target.value.replace(/\n/g, " ") })
          }
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              editor.current?.focusStart();
            }
          }}
        />

        <p className="note-dates">
          <span>Created <time dateTime={meta.created_at}>{formatDate(meta.created_at)}</time></span>
          <span>Last edited <time dateTime={meta.updated_at}>{formatDate(meta.updated_at)}</time></span>
          <SaveState id={note.id} />
        </p>
        <ConflictNotice id={note.id} onReload={onReload} />

        <Editor
          ref={editor}
          noteId={note.id}
          content={note.content}
          onChange={(content) => editNote(note.id, { content })}
          onError={report}
        />
      </div>
    </article>
  );
}

export function useSaveStatus(id: string) {
  const saver = saverFor(id);
  return useSyncExternalStore(saver.subscribe, () => saver.status, () => "saved" as const);
}

function SaveState({ id }: { id: string }) {
  const status = useSaveStatus(id);
  return (
    <span className="save-state" data-status={status} role="status">{STATUS_TEXT[status]}</span>
  );
}

function ConflictNotice({ id, onReload }: { id: string; onReload: () => void }) {
  const { report } = useWorkspace();
  if (useSaveStatus(id) !== "conflict") return null;
  return (
    <div className="glass conflict" role="alert">
      <p>This note was changed in another tab or device. Which version do you want to keep?</p>
      <div className="dialog-actions">
        <button className="button" onClick={onReload}>Load the other version</button>
        <button className="button" onClick={() => saverFor(id).keepMine().catch(report)}>
          Keep this version
        </button>
      </div>
    </div>
  );
}
