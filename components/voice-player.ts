import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { fileUrl, voiceLink } from "@/lib/files";

// In a note, a voice note is a link, so it survives Markdown and every AI assistant can
// place one. The editor shows a player behind each such link.

/** 83 is 1:23. */
export const clock = (seconds: number) => {
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60];
  const rest = String(Math.floor(seconds) % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
};

type Spot = { href: string; from: number; to: number };

function findVoiceLinks(doc: Node) {
  const spots: Spot[] = [];
  doc.descendants((node, pos) => {
    const href = node.marks.find((mark) => mark.type.name === "link")?.attrs.href as string | undefined;
    if (!node.isText || !href || !voiceLink(href)) return;
    const last = spots.at(-1);
    // One link, partly bold, is several pieces of text.
    if (last?.href === href && last.to === pos) last.to += node.nodeSize;
    else spots.push({ href, from: pos, to: pos + node.nodeSize });
  });
  return spots;
}

function players(doc: Node) {
  const seen = new Map<string, number>();
  return DecorationSet.create(doc, findVoiceLinks(doc).map(({ href, to }) => {
    const count = (seen.get(href) ?? 0) + 1;
    seen.set(href, count);
    return Decoration.widget(to, (view, getPos) => makePlayer(href, view, getPos), {
      // The same key keeps the player, and what it plays, while you type around it.
      key: `${href} ${count}`, side: 1, marks: [], ignoreSelection: true, stopEvent: () => true,
      destroy: (element) => element.dispatchEvent(new Event("gone")),
    });
  }));
}

export const VoicePlayers = Extension.create({
  name: "voicePlayers",
  addProseMirrorPlugins: () => [
    new Plugin<DecorationSet>({
      state: {
        init: (_, { doc }) => players(doc),
        apply: (change, now) => (change.docChanged ? players(change.doc) : now),
      },
      props: {
        decorations(state) {
          return this.getState(state);
        },
      },
    }),
  ],
});

const ICONS = { play: "M8 5.5v13l10.5-6.5z", pause: "M8 5.5h2.6v13H8zM13.4 5.5H16v13h-2.6z", remove: "M7 7l10 10M17 7 7 17" };
const icon = (name: keyof typeof ICONS) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

/** The one that plays now. Starting another stops it. */
let playing: HTMLAudioElement | null = null;

function makePlayer(href: string, view: EditorView, getPos: () => number | undefined) {
  const { id, seconds } = voiceLink(href)!;
  const box = document.createElement("span");
  box.className = "voice-player";
  box.contentEditable = "false";

  const button = (label: string, name: keyof typeof ICONS) => {
    const made = document.createElement("button");
    made.type = "button";
    made.innerHTML = icon(name);
    made.ariaLabel = made.title = label;
    return made;
  };
  const play = button("Play", "play");
  const bar = document.createElement("input");
  Object.assign(bar, { type: "range", min: "0", max: "1000", value: "0", ariaLabel: "Position" });
  const time = document.createElement("span");
  time.className = "voice-time";
  const remove = button("Remove voice note", "remove");
  remove.className = "voice-remove";
  box.append(play, bar, time, remove);

  const audio = new Audio();
  let length = seconds;
  let loading: Promise<void> | null = null;
  let url = "";
  const show = () => {
    bar.value = String(length ? (audio.currentTime / length) * 1000 : 0);
    bar.style.setProperty("--done", `${Number(bar.value) / 10}%`);
    time.textContent = length === null ? "" : audio.currentTime ? `${clock(audio.currentTime)} / ${clock(length)}` : clock(length);
    play.innerHTML = icon(audio.paused ? "play" : "pause");
    play.ariaLabel = play.title = audio.paused ? "Play" : "Pause";
  };

  /** Loads all of it. Browsers record without an index, and can only jump in a file they have. */
  async function load() {
    const response = await fetch(fileUrl(id));
    if (!response.ok) throw new Error("Could not load it");
    url = URL.createObjectURL(await response.blob());
    const event = (name: string) =>
      new Promise<void>((resolve, reject) => {
        audio.addEventListener(name, () => resolve(), { once: true });
        audio.addEventListener("error", () => reject(new Error("This browser cannot play it")), { once: true });
      });
    const ready = event("loadedmetadata");
    audio.src = url;
    await ready;
    if (!Number.isFinite(audio.duration)) {
      // Jumping past the end makes the browser find out how long it is.
      const back = event("seeked");
      audio.currentTime = 1e7;
      await back;
      audio.currentTime = 0;
    }
    if (Number.isFinite(audio.duration)) length = audio.duration;
  }
  const loaded = () => (loading ??= load().catch((error) => {
    loading = null;
    time.textContent = (error as Error).message;
    throw error;
  }));

  const toggle = async () => {
    if (!audio.paused) return audio.pause();
    play.disabled = true;
    try {
      await loaded();
      if (playing !== audio) playing?.pause();
      playing = audio;
      await audio.play();
    } catch {
      // The player says what is wrong.
    } finally {
      play.disabled = false;
    }
  };
  play.onclick = toggle;
  box.addEventListener("toggle-voice", toggle);
  bar.oninput = async () => {
    const wanted = Number(bar.value) / 1000;
    bar.style.setProperty("--done", `${wanted * 100}%`);
    await loaded().catch(() => {});
    if (length) audio.currentTime = wanted * length;
  };
  remove.onclick = () => {
    const at = getPos();
    const spot = findVoiceLinks(view.state.doc).find(({ to }) => to === at);
    if (spot) view.dispatch(view.state.tr.delete(spot.from, spot.to));
    view.focus();
  };
  for (const name of ["play", "pause", "timeupdate", "seeked"]) {
    audio.addEventListener(name, () => audio.currentTime <= (length ?? Infinity) + 1 && show());
  }
  audio.addEventListener("ended", () => {
    audio.currentTime = 0;
    show();
  });
  box.addEventListener("gone", () => {
    audio.pause();
    if (playing === audio) playing = null;
    if (url) URL.revokeObjectURL(url);
  });
  show();
  return box;
}
