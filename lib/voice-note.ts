import type { JSONContent } from "@tiptap/core";
import { uploadAudio } from "./client";
import { audioEnding, documentLink } from "./files";
import { openNote, saveAlso, saverFor } from "./note-saver";
import { meter, openMicrophone } from "./voice";

// Recording a voice note. It lives outside React and outside the note, so that a long
// recording goes on when you look something up in another note.

/** About 30 MB. Storage takes 50. */
const LONGEST_SECONDS = 2 * 3600;
const BITS_PER_SECOND = 32_000;
/** AAC plays on every device. Where the browser cannot record it, Opus. */
const TYPES = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];

export type VoiceState = {
  /** failed: it is recorded but not uploaded, and can be tried again. */
  step: "idle" | "starting" | "recording" | "paused" | "saving" | "failed";
  noteId: string | null;
  problem: string;
};

const IDLE: VoiceState = { step: "idle", noteId: null, problem: "" };

/** Open notes, and how to put something into them. */
const openEditors = new Map<string, (content: JSONContent[]) => void>();

class VoiceNote {
  state = IDLE;
  private listeners = new Set<() => void>();
  private recorder: MediaRecorder | null = null;
  private context: AudioContext | null = null;
  private loudness = () => 0;
  private recorded: { file: File; label: string; seconds: number } | null = null;
  /** Milliseconds before the last pause, and since when it runs again. */
  private before = 0;
  private since = 0;
  private timer: ReturnType<typeof setInterval> | undefined;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** How long it is, without the pauses. */
  seconds = () => (this.before + (this.state.step === "recording" ? performance.now() - this.since : 0)) / 1000;
  /** 0 to 1. */
  level = () => (this.state.step === "recording" ? Math.min(1, this.loudness() * 7) : 0);

  /** Throws when there is no microphone, or one recording is not done yet. */
  async start(noteId: string) {
    if (this.state.step !== "idle") throw new Error("Save or delete the voice note you are recording first");
    this.set({ step: "starting", noteId, problem: "" });
    try {
      const stream = await openMicrophone();
      this.context = new AudioContext();
      void this.context.resume();
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 1024;
      this.context.createMediaStreamSource(stream).connect(analyser);
      this.loudness = meter(analyser);

      const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: BITS_PER_SECOND });
      const chunks: Blob[] = [];
      const begun = new Date();
      recorder.ondataavailable = ({ data }) => data.size && chunks.push(data);
      // Also when the microphone is unplugged: what was said until then is kept.
      recorder.onstop = () => {
        const seconds = Math.max(1, Math.round(this.seconds()));
        this.release();
        const type = recorder.mimeType.split(";")[0];
        const label = `Voice note ${begun.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`;
        this.recorded = { file: new File(chunks, `${label}.${audioEnding(type)}`, { type }), label, seconds };
        void this.save();
      };
      this.recorder = recorder;
      recorder.start(1000);
    } catch (error) {
      this.release();
      this.set(IDLE);
      throw error;
    }
    this.before = 0;
    this.since = performance.now();
    this.timer = setInterval(() => this.seconds() >= LONGEST_SECONDS && this.finish(), 1000);
    this.set({ ...this.state, step: "recording" });
  }

  pause() {
    if (this.state.step !== "recording") return;
    this.before = this.seconds() * 1000;
    this.recorder?.pause();
    this.set({ ...this.state, step: "paused" });
  }

  resume() {
    if (this.state.step !== "paused") return;
    this.recorder?.resume();
    this.since = performance.now();
    this.set({ ...this.state, step: "recording" });
  }

  /** Done. Uploads it and puts it into the note. */
  finish() {
    if (this.state.step === "recording" || this.state.step === "paused") this.recorder?.stop();
  }

  discard() {
    if (this.recorder) this.recorder.onstop = null;
    if (this.recorder?.state !== "inactive") this.recorder?.stop();
    this.release();
    this.reset();
  }

  async save() {
    const { recorded } = this;
    const { noteId } = this.state;
    if (!recorded || !noteId) return;
    this.before = recorded.seconds * 1000;
    this.set({ step: "saving", noteId, problem: "" });
    try {
      const { id } = await uploadAudio(recorded.file, noteId);
      await putIntoNote(noteId, [documentLink(id, recorded.file.name, recorded), { type: "paragraph" }]);
      this.reset();
    } catch (error) {
      this.set({ step: "failed", noteId, problem: (error as Error).message });
    }
  }

  private reset() {
    this.recorded = null;
    this.before = 0;
    this.set(IDLE);
  }

  private release() {
    clearInterval(this.timer);
    for (const track of this.recorder?.stream.getTracks() ?? []) track.stop();
    void this.context?.close();
    this.recorder = this.context = null;
  }

  private set(state: VoiceState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

export const voiceNote = new VoiceNote();

// So that closing the page warns you, and logging out waits until it is saved.
saveAlso({
  flush: async () => {},
  get hasUnsaved() {
    return voiceNote.state.step !== "idle";
  },
});

/** Lets voice notes be put into an open note. Returns a function that ends it. */
export function takesVoiceNotes(noteId: string, insert: (content: JSONContent[]) => void) {
  openEditors.set(noteId, insert);
  return () => {
    if (openEditors.get(noteId) === insert) openEditors.delete(noteId);
  };
}

async function putIntoNote(noteId: string, content: JSONContent[]) {
  if (!openEditors.has(noteId)) {
    // You went on to something else, so it goes to the end of the saved note.
    const note = await openNote(noteId);
    if (!openEditors.has(noteId)) {
      saverFor(noteId).push({ content: { type: "doc", content: [...(note.content.content ?? []), ...content] } });
      return;
    }
  }
  openEditors.get(noteId)!(content);
}
