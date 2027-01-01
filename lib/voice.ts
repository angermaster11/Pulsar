import { ApiError } from "./client";
import { fixEnglish } from "./hinglish";
import { phone } from "./phone";

// The microphone and the voice. Both report how loud they are, for the face on Home.

const SILENCE_AFTER_SPEECH = 1200;
const NOBODY_SPOKE = 8000;
const LONGEST = 60_000;
const SAMPLE_RATE = 24_000;

/** Loudness from 0 to about 1, from the samples an analyser holds. */
export function meter(analyser: AnalyserNode) {
  const samples = new Float32Array(analyser.fftSize);
  return () => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const sample of samples) sum += sample * sample;
    return Math.sqrt(sum / samples.length);
  };
}

/** Throws with what to do when there is no microphone to use. */
export async function openMicrophone(): Promise<MediaStream> {
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    throw new Error("This browser cannot record here. Open Pulsar on localhost or over https");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (error) {
    const { name } = error as DOMException;
    throw new Error(
      name === "NotAllowedError" ? (phone() ? "Allow the microphone for Pulsar in your phone's settings, then try again"
        : "Allow the microphone for this page in your browser, then try again")
        : name === "NotFoundError" ? "No microphone found"
        : "Could not open the microphone. Another app may be using it",
    );
  }
}

export class Recording {
  private stopped = false;
  private spoke = false;

  private constructor(
    private recorder: MediaRecorder,
    private context: AudioContext,
    private stream: MediaStream,
    private loudness: () => number,
    private onEnd: (audio: Blob | null) => void,
  ) {}

  /**
   * Listens until you stop talking. onEnd gets the recording, or null when
   * nobody spoke or the recording was cancelled.
   */
  static async start(onEnd: (audio: Blob | null) => void) {
    const stream = await openMicrophone();
    const context = new AudioContext();
    void context.resume();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((name) =>
      MediaRecorder.isTypeSupported(name));
    const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 48_000 });
    const recording = new Recording(recorder, context, stream, meter(analyser), onEnd);
    recording.run();
    return recording;
  }

  private run() {
    const chunks: Blob[] = [];
    this.recorder.ondataavailable = ({ data }) => chunks.push(data);
    this.recorder.onstop = () => {
      this.release();
      this.onEnd(this.spoke ? new Blob(chunks, { type: this.recorder.mimeType.split(";")[0] }) : null);
    };
    this.recorder.start();

    const started = performance.now();
    let quietest = 0.01;
    let voiced = 0;
    let lastVoice = 0;
    const timer = setInterval(() => {
      if (this.stopped) return clearInterval(timer);
      const now = performance.now();
      const loud = this.loudness();
      // Follows the noise of the room: down at once, up slowly.
      quietest = loud < quietest ? loud : quietest * 1.004 + 0.000002;
      if (loud > Math.max(0.01, Math.min(0.05, quietest * 3.5))) {
        voiced += 50;
        lastVoice = now;
        // A click or a cough is shorter than this.
        if (voiced >= 200) this.spoke = true;
      } else if (now - lastVoice > 400 && !this.spoke) {
        voiced = 0;
      }
      if (this.spoke ? now - lastVoice > SILENCE_AFTER_SPEECH : now - started > NOBODY_SPOKE) this.finish();
      else if (now - started > LONGEST) this.finish();
    }, 50);
  }

  /** 0 to 1. */
  level = () => (this.stopped ? 0 : Math.min(1, this.loudness() * 7));

  /** Done talking. */
  finish() {
    if (this.stopped) return;
    this.stopped = true;
    this.recorder.stop();
  }

  cancel() {
    if (this.stopped) return;
    this.stopped = true;
    this.recorder.onstop = null;
    this.recorder.stop();
    this.release();
  }

  private release() {
    for (const track of this.stream.getTracks()) track.stop();
    void this.context.close();
  }
}

/** What was said. Empty when it was only noise. */
export async function transcribe(audio: Blob, signal: AbortSignal): Promise<string> {
  const response = await send("/api/voice/listen", { body: audio, headers: { "Content-Type": audio.type }, signal });
  return ((await response.json()) as { text: string }).text.trim();
}

async function send(path: string, init: RequestInit) {
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", ...init });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(0, "No connection");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.error ?? "Something went wrong");
  }
  return response;
}

/** The parts of a text that can be spoken by now, and the rest that is still coming. */
export function takeSentences(text: string, atEnd: boolean): [string[], string] {
  const sentences: string[] = [];
  let rest = text;
  for (;;) {
    // The first one may be short, so that the voice starts early.
    const end = [...rest.matchAll(/[।.!?…]+["')\]]*\s+|\n+/g)].find((match) => match.index + match[0].length >= 12);
    if (!end) break;
    sentences.push(rest.slice(0, end.index + end[0].length));
    rest = rest.slice(end.index + end[0].length);
  }
  if (atEnd && rest.trim()) {
    sentences.push(rest);
    rest = "";
  }
  return [sentences, rest];
}

/** Without signs that a voice would stumble over: "dy/dx" is "dy by dx". */
export const speakable = (text: string) =>
  fixEnglish(text).replace(/https?:\/\/\S+/g, "").replace(/\b(d\w{1,3})\/(d\w{1,3})\b/g, "$1 by $2")
    .replace(/²/g, " squared").replace(/³/g, " cubed").replace(/\s*=\s*/g, " equals ").replace(/\s*×\s*/g, " into ").replace(/\(\)/g, "").replace(/([a-z])\.(?=[a-z_]{2})/gi, "$1 dot ").replace(/[*#`_|<>~]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500);

/** Speaks sentences one after another, each as soon as it starts to arrive. */
export class Speaker {
  private context = new AudioContext({ sampleRate: SAMPLE_RATE });
  private analyser = this.context.createAnalyser();
  private measure = meter(this.analyser);
  private stopping = new AbortController();
  private queue: Promise<void> = Promise.resolve();
  private previous: Promise<unknown> = Promise.resolve();
  private endsAt = 0;

  /** onStart is called when the first sound is heard. */
  constructor(private onError: (message: string) => void, private onStart: () => void) {
    this.analyser.fftSize = 1024;
    this.analyser.connect(this.context.destination);
    void this.context.resume();
  }

  level = () => (this.stopping.signal.aborted ? 0 : Math.min(1, this.measure() * 5));

  /** onHeard is called when this text begins to sound. */
  say(text: string, onHeard?: () => void) {
    const words = speakable(text);
    if (!/[\p{L}\p{N}]/u.test(words)) return;
    const { signal } = this.stopping;
    // Asked for while the one before is still playing, so that there is no gap,
    // but not all at once: Deepgram allows only a few at a time.
    const audio = this.previous.then(() =>
      send("/api/voice/speak", {
        body: JSON.stringify({ text: words }), headers: { "Content-Type": "application/json" }, signal,
      }));
    this.previous = audio.catch(() => {});
    this.queue = this.queue.then(async () => {
      try {
        await this.play(await audio, onHeard);
      } catch (error) {
        if (signal.aborted) return;
        this.stop();
        this.onError((error as Error).message);
      }
    });
  }

  /** Calls back when the sound has come this far. Waits along while it is paused. */
  private async whenAt(time: number, then: () => void) {
    while (!this.stopping.signal.aborted && this.context.currentTime < time) {
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    if (!this.stopping.signal.aborted) then();
  }

  pause() {
    if (!this.stopping.signal.aborted) void this.context.suspend();
  }

  resume() {
    if (!this.stopping.signal.aborted) void this.context.resume();
  }

  private async play(response: Response, onHeard?: () => void) {
    const reader = response.body!.getReader();
    let first = true;
    let left = new Uint8Array(0);
    for (;;) {
      const { done, value } = await reader.read();
      if (this.stopping.signal.aborted) return;
      if (value) {
        const joined = new Uint8Array(left.length + value.length);
        joined.set(left);
        joined.set(value, left.length);
        left = joined;
      }
      // Pieces of a tenth of a second or more. A sample is two bytes.
      if (left.length >= SAMPLE_RATE / 5 || (done && left.length > 1)) {
        const count = left.length >> 1;
        const view = new DataView(left.buffer, 0, count * 2);
        const buffer = this.context.createBuffer(1, count, SAMPLE_RATE);
        const samples = buffer.getChannelData(0);
        for (let i = 0; i < count; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
        left = left.slice(count * 2);
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.connect(this.analyser);
        // After what is already lined up. The first piece waits a little, in
        // case the next ones are slow.
        const at = Math.max(this.endsAt, this.context.currentTime + 0.15);
        source.start(at);
        if (first && onHeard) void this.whenAt(at, onHeard);
        first = false;
        if (!this.endsAt) setTimeout(this.onStart, (at - this.context.currentTime) * 1000);
        this.endsAt = at + buffer.duration;
      }
      if (done) return;
    }
  }

  /** Resolves when everything has been spoken, or at once after stop. */
  async finished() {
    await this.queue;
    while (!this.stopping.signal.aborted && this.context.currentTime < this.endsAt) {
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    this.stop();
  }

  stop() {
    if (this.stopping.signal.aborted) return;
    this.stopping.abort();
    void this.context.close();
  }
}
