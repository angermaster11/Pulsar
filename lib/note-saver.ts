import { api, ApiError } from "./client";
import type { Note, NoteMeta, NotePatch } from "./types";

export type SaveStatus = "saved" | "saving" | "offline" | "signed-out" | "conflict" | "failed";

const SAVE_EVERY_MS = 800;
const MAX_RETRY_MS = 30_000;

const isEmpty = (patch: NotePatch) => Object.keys(patch).length === 0;

/**
 * Sends one note's edits to the server, one request at a time. It lives outside
 * React, so edits still get saved after you switch to another note.
 */
class NoteSaver {
  status: SaveStatus = "saved";
  /** The content version the text in the editor is based on. */
  version: number | null = null;

  private waiting: NotePatch = {};
  private sending: NotePatch = {};
  private request: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retries = 0;
  private listeners = new Set<() => void>();

  constructor(private readonly id: string) {}

  /** Edits the server has not confirmed yet. */
  get unsaved(): NotePatch {
    return { ...this.sending, ...this.waiting };
  }

  get hasUnsaved() {
    return !isEmpty(this.unsaved);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  push(patch: NotePatch) {
    this.waiting = { ...this.waiting, ...patch };
    if (this.status === "conflict") return;
    if (this.status === "saved" || this.status === "failed") this.setStatus("saving");
    this.schedule(SAVE_EVERY_MS);
  }

  /** Sends what is waiting now. Resolves when done, even if saving failed. */
  async flush(): Promise<void> {
    if (this.request) await this.request;
    if (this.status === "conflict" || this.request) return this.request ?? undefined;
    this.clearTimer();
    if (isEmpty(this.waiting)) return;
    this.request = this.send().finally(() => (this.request = null));
    await this.request;
  }

  /** Conflict: overwrite the newer text with what is in this editor. */
  async keepMine() {
    this.version = (await api<Note>("GET", `/api/notes/${this.id}`)).content_version;
    this.setStatus("saving");
    await this.flush();
  }

  /** Drops unsaved edits, because the note was reloaded or deleted. */
  discard() {
    this.clearTimer();
    this.waiting = {};
    this.setStatus("saved");
  }

  private schedule(delay: number) {
    this.timer ??= setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, delay);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async send() {
    this.sending = this.waiting;
    this.waiting = {};
    const sent = this.sending;
    try {
      const meta = await api<NoteMeta>("PATCH", `/api/notes/${this.id}`, {
        ...sent,
        ...(sent.content && { content_version: this.version }),
      });
      if (sent.content) this.version = meta.content_version;
      this.sending = {};
      this.retries = 0;
      onSaved(meta);
      if (isEmpty(this.waiting)) this.setStatus("saved");
      else {
        this.setStatus("saving");
        this.schedule(SAVE_EVERY_MS);
      }
    } catch (error) {
      this.waiting = this.unsaved;
      this.sending = {};
      this.handle(error instanceof ApiError ? error.status : 0);
    }
  }

  private handle(status: number) {
    if (status === 404) return this.discard();
    if (status === 409) return this.setStatus("conflict");
    if (status >= 400 && status < 500 && status !== 401 && status !== 429) {
      return this.setStatus("failed");
    }
    this.setStatus(status === 401 ? "signed-out" : "offline");
    this.schedule(Math.min(MAX_RETRY_MS, 2000 * 2 ** this.retries++));
  }

  private setStatus(status: SaveStatus) {
    this.status = status;
    for (const listener of this.listeners) listener();
  }
}

const savers = new Map<string, NoteSaver>();
type Saved = Pick<NoteMeta, "id" | "updated_at">;
let onSaved: (meta: Saved) => void = () => {};

/** Something else that saves notes in the background: handwriting. */
type OtherSaver = { flush(): Promise<void>; readonly hasUnsaved: boolean };
const others: OtherSaver[] = [];
const everySaver = (): OtherSaver[] => [...savers.values(), ...others];

/** Saves it too on tab close, on reconnect and before logging out. */
export const saveAlso = (saver: OtherSaver) => void others.push(saver);
export const noteSaved = (meta: Saved) => onSaved(meta);

export function saverFor(id: string) {
  let saver = savers.get(id);
  if (!saver) savers.set(id, (saver = new NoteSaver(id)));
  return saver;
}

/** Edits to a note that the server has not confirmed yet. */
export const unsavedEdits = (id: string): NotePatch => savers.get(id)?.unsaved ?? {};

/** Loads a note, with any edits that have not reached the server yet on top. */
export async function openNote(id: string): Promise<Note> {
  const saver = saverFor(id);
  await saver.flush();
  const note = await api<Note>("GET", `/api/notes/${id}`);
  if (!saver.unsaved.content) saver.version = note.content_version;
  return { ...note, ...saver.unsaved };
}

/** Starts saving on tab close and reconnect. Returns a function that stops it. */
export function startSaving(savedHandler: (meta: Saved) => void) {
  onSaved = savedHandler;
  const flushAll = () => everySaver().forEach((saver) => void saver.flush());
  const onVisibility = () => {
    if (document.visibilityState === "hidden") flushAll();
  };
  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (everySaver().some((saver) => saver.hasUnsaved)) {
      flushAll();
      event.preventDefault();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", flushAll);
  window.addEventListener("beforeunload", onBeforeUnload);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("online", flushAll);
    window.removeEventListener("beforeunload", onBeforeUnload);
  };
}

/** Waits for every note to be saved. False when something could not be. */
export async function saveEverything() {
  await Promise.all(everySaver().map((saver) => saver.flush()));
  return everySaver().every((saver) => !saver.hasUnsaved);
}
