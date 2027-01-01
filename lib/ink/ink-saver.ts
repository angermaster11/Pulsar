import { api, ApiError } from "../client";
import { noteSaved, saveAlso, type SaveStatus } from "../note-saver";
import type { NoteMeta } from "../types";
import { MAX_BATCH, type InkItem, type InkPage } from "./wire";

const SAVE_EVERY_MS = 800;
const MAX_RETRY_MS = 30_000;
/** Characters in one request. Vercel takes up to 4.5 MB. */
const MAX_REQUEST = 1_000_000;

/** The newest state of each changed item. Null when it was removed. */
type Changes = Map<string, InkItem | null>;

/**
 * Saves one page of handwriting in the background. Each stroke is a row of its own, so a
 * save sends only what changed, and two devices can write on the same page.
 */
class InkSaver {
  status: SaveStatus = "saved";
  version: number | null = null;
  /** Another device saved something that this page does not show yet. */
  behind = false;
  /** Counts finished saves. */
  saves = 0;
  /** True while the pen is down. Saving then waits for it to lift, so that it cannot slow it. */
  writing = false;

  private waiting: Changes = new Map();
  private sending: Changes = new Map();
  private request: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retries = 0;
  private listeners = new Set<() => void>();

  constructor(private readonly id: string) {}

  /** What the server has not confirmed yet. */
  get unsaved(): Changes {
    return new Map([...this.sending, ...this.waiting]);
  }

  get hasUnsaved() {
    return this.sending.size + this.waiting.size > 0;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  push(changes: Iterable<[string, InkItem | null]>) {
    for (const [id, item] of changes) this.waiting.set(id, item);
    if (this.status === "saved" || this.status === "failed") this.setStatus("saving");
    this.schedule(SAVE_EVERY_MS);
  }

  /** Sends what is waiting now. Resolves when done, even if saving failed. */
  async flush(): Promise<void> {
    if (this.request) return this.request;
    this.clearTimer();
    if (!this.waiting.size) return;
    this.request = this.sendAll().finally(() => (this.request = null));
    return this.request;
  }

  /** Drops what is not saved, because the note was deleted. */
  discard() {
    this.clearTimer();
    this.waiting.clear();
    this.setStatus("saved");
  }

  private schedule(delay: number) {
    this.timer ??= setTimeout(() => {
      this.timer = null;
      if (this.writing) this.schedule(250);
      else void this.flush();
    }, delay);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async sendAll() {
    while (this.waiting.size) {
      const put: InkItem[] = [];
      const remove: string[] = [];
      let length = 0;
      this.sending = new Map();
      for (const [id, item] of this.waiting) {
        length += 250 + (item?.points?.length ?? 0);
        if (this.sending.size && (length > MAX_REQUEST || this.sending.size === MAX_BATCH)) break;
        this.sending.set(id, item);
        if (item) put.push(item);
        else remove.push(id);
      }
      for (const id of this.sending.keys()) this.waiting.delete(id);
      try {
        const saved = await api<Pick<NoteMeta, "id" | "content_version" | "updated_at">>(
          "PATCH", `/api/notes/${this.id}/ink`, { put, remove },
        );
        if (this.version !== null && saved.content_version > this.version + 1) this.behind = true;
        this.version = saved.content_version;
        this.saves++;
        this.sending = new Map();
        this.retries = 0;
        noteSaved(saved);
      } catch (error) {
        this.waiting = this.unsaved;
        this.sending = new Map();
        return this.handle(error instanceof ApiError ? error.status : 0);
      }
    }
    this.setStatus("saved");
  }

  private handle(status: number) {
    if (status === 404) return this.discard();
    if (status >= 400 && status < 500 && status !== 401 && status !== 429) return this.setStatus("failed");
    this.setStatus(status === 401 ? "signed-out" : "offline");
    this.schedule(Math.min(MAX_RETRY_MS, 2000 * 2 ** this.retries++));
  }

  private setStatus(status: SaveStatus) {
    this.status = status;
    for (const listener of this.listeners) listener();
  }
}

const savers = new Map<string, InkSaver>();

export function inkSaverFor(id: string) {
  let saver = savers.get(id);
  if (!saver) {
    savers.set(id, (saver = new InkSaver(id)));
    saveAlso(saver);
  }
  return saver;
}

/** Loads a page, with what has not reached the server yet on top. */
export async function openInk(id: string): Promise<InkItem[]> {
  const saver = inkSaverFor(id);
  for (;;) {
    await saver.flush();
    const { saves } = saver;
    const items = new Map<string, InkItem>();
    let version = 0;
    for (let more = true, last: InkItem | undefined; more; ) {
      const page = await api<InkPage>(
        "GET", `/api/notes/${id}/ink${last ? `?after_position=${last.position}&after_id=${last.id}` : ""}`,
      );
      version ||= page.content_version;
      for (const item of page.items) items.set(item.id, item);
      last = page.items.at(-1);
      more = page.more && last !== undefined;
    }
    // Something was saved while this was loading, and may be missing from it.
    if (saver.saves !== saves) continue;
    saver.version = version;
    saver.behind = false;
    for (const [itemId, item] of saver.unsaved) {
      if (item) items.set(itemId, item);
      else items.delete(itemId);
    }
    return [...items.values()];
  }
}
