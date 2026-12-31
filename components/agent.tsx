"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/client";
import { toHinglish } from "@/lib/hinglish";
import { phone } from "@/lib/phone";
import { Recording, Speaker, takeSentences, transcribe } from "@/lib/voice";
import { Companion, type Activity } from "./companion";
import { MicIcon, MutedIcon, NewChatIcon, NoteIcon, SendIcon, SoundIcon, StopIcon } from "./icons";
import { MuseTasks } from "./muse-tasks";
import "./agent.css";

type Source = { title: string; href: string };
type Exchange = { said: string; answer: string; sources: Source[]; fresh: boolean };
type News = { text: string; sources: Source[] };
type Event =
  | { type: "step"; label: string }
  | ({ type: "source" } & Source)
  | { type: "text"; text: string }
  | { type: "done" }
  | { type: "error"; error: string };

const IDEAS = [
  "Aaj maine kya kya padha?",
  "Mere notes se ek topic revise karao",
  "Kal humne kya baat ki thi?",
];
const SOUND_KEY = "pulsar-voice";
/** How often to look for an answer from Muse, while one is awaited and otherwise. */
const LOOK_SOON = 8000;
const LOOK_LATER = 45_000;
const silent = () => 0;
/** Moves the mouth when the answer is only written. */
const mouthing = () => 0.22 + 0.2 * Math.sin(performance.now() / 85);

function greeting(hour: number) {
  if (hour < 5) return "Up late";
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** Events from the agent, one JSON object per line. */
async function* ask(text: string, signal: AbortSignal): AsyncGenerator<Event> {
  let response: Response;
  try {
    response = await fetch("/api/agent", {
      method: "POST",
      body: JSON.stringify({ text }),
      headers: {
        "Content-Type": "application/json",
        "X-Timezone": Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ApiError(0, "No connection");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.error ?? "Something went wrong");
  }
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + value).split("\n");
    rest = lines.pop()!;
    for (const line of lines) yield JSON.parse(line) as Event;
  }
}

export function Agent({ name }: { name: string }) {
  const [state, setState] = useState<Activity>("idle");
  const [step, setStep] = useState("");
  const [talk, setTalk] = useState<Exchange[] | null>(null);
  const [problem, setProblem] = useState("");
  const [typed, setTyped] = useState("");
  const [sound, setSound] = useState(true);
  const [hello, setHello] = useState("Hello");
  /** Tasks that Muse has not answered yet. */
  const [waiting, setWaiting] = useState(0);

  const level = useRef<() => number>(silent);
  const list = useRef<HTMLOListElement>(null);
  const recording = useRef<Recording | null>(null);
  const speaker = useRef<Speaker | null>(null);
  /** Aborted when you interrupt, start something new or leave the page. */
  const current = useRef(new AbortController());
  const soundOn = useRef(true);
  /** Came in while you were talking. Told when that is over. */
  const heldNews = useRef<News[]>([]);

  const talking = (talk?.length ?? 0) > 0;
  const ready = talk !== null;

  useEffect(() => {
    level.current = state === "listening" ? () => recording.current?.level() ?? 0
      : state === "speaking" ? () => speaker.current?.level() ?? mouthing()
      : silent;
  }, [state]);

  useEffect(() => {
    setHello(greeting(new Date().getHours()));
    const on = localStorage.getItem(SOUND_KEY) !== "off";
    soundOn.current = on;
    setSound(on);

    let left = false;
    api<{ messages: { role: string; content: string }[] }>("GET", "/api/agent").then(
      ({ messages }) => {
        const before: Exchange[] = [];
        for (const { role, content } of messages) {
          if (role === "user") before.push({ said: content, answer: "", sources: [], fresh: false });
          else if (before.length && !before.at(-1)!.answer) before.at(-1)!.answer = content;
          // Pulsar spoke first, with news from Muse.
          else before.push({ said: "", answer: content, sources: [], fresh: false });
        }
        // Something may have been asked in the meantime.
        if (!left) setTalk((now) => [...before, ...(now ?? [])]);
      },
      (error: Error) => {
        if (left) return;
        setTalk((now) => now ?? []);
        setProblem(error.message);
      },
    );
    // Gets notes and files ready for search while you are here.
    void (async () => {
      try {
        while (!left && (await api<{ remaining: number }>("POST", "/api/agent/library")).remaining > 0);
      } catch (error) {
        console.warn("Could not prepare the notes for search:", (error as Error).message);
      }
    })();
    return () => {
      left = true;
    };
  }, []);

  /** Ends whatever is going on. */
  const stop = useCallback(() => {
    current.current.abort();
    current.current = new AbortController();
    recording.current?.cancel();
    recording.current = null;
    speaker.current?.stop();
    speaker.current = null;
    setStep("");
    setState("idle");
    return current.current.signal;
  }, []);
  useEffect(() => () => void stop(), [stop]);

  // The newest words stay in view.
  useEffect(() => {
    const behavior = talk?.at(-1)?.fresh ? "smooth" : "instant";
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior });
  }, [talk]);

  const answer = useCallback(async (said: string, byVoice: boolean, signal: AbortSignal) => {
    const patch = (change: (now: Exchange) => Partial<Exchange>) =>
      setTalk((now) => now && now.map((item, i) => (i === now.length - 1 ? { ...item, ...change(item) } : item)));
    setProblem("");
    setTalk((now) => [...(now ?? []), { said, answer: "", sources: [], fresh: true }]);
    setState("thinking");

    let voice: Speaker | null = null;
    if (soundOn.current) {
      voice = speaker.current = new Speaker(
        (message) => !signal.aborted && setProblem(message),
        () => !signal.aborted && setState("speaking"),
      );
    }
    let unspoken = "";
    const say = (atEnd: boolean) => {
      const [sentences, rest] = takeSentences(unspoken, atEnd);
      unspoken = rest;
      for (const sentence of sentences) voice?.say(sentence);
    };
    try {
      for await (const event of ask(said, signal)) {
        if (signal.aborted) return;
        if (event.type === "step") setStep(event.label);
        else if (event.type === "source") {
          patch(({ sources }) => ({ sources: [...sources, { title: event.title, href: event.href }] }));
        } else if (event.type === "text") {
          patch((item) => ({ answer: item.answer + event.text }));
          unspoken += event.text;
          say(false);
          if (!voice) setState("speaking");
        } else if (event.type === "error") throw new Error(event.error);
      }
      say(true);
      await voice?.finished();
    } catch (error) {
      if (signal.aborted) return;
      stop();
      // Nothing came back, so the words go to the text field for another try.
      setTalk((now) => (now?.at(-1)?.answer ? now : (now?.slice(0, -1) ?? null)));
      setTyped((now) => now || toHinglish(said));
      setProblem((error as Error).message);
      return;
    }
    if (signal.aborted) return;
    setStep("");
    setState("idle");
    // A spoken question is a conversation: listen for what comes next.
    if (byVoice && voice) void listenRef.current();
  }, [stop]);

  const listen = useCallback(async () => {
    const signal = stop();
    setProblem("");
    setState("listening");
    try {
      const started = await Recording.start(async (audio) => {
        if (signal.aborted) return;
        recording.current = null;
        if (!audio) return setState("idle");
        setState("thinking");
        try {
          const said = await transcribe(audio, signal);
          if (signal.aborted) return;
          if (said) await answer(said, true, signal);
          else {
            setState("idle");
            setProblem("I could not hear any words. Try again");
          }
        } catch (error) {
          if (signal.aborted) return;
          setState("idle");
          setProblem((error as Error).message);
        }
      });
      // Stopped while the browser was asking for the microphone.
      if (signal.aborted) started.cancel();
      else recording.current = started;
    } catch (error) {
      if (signal.aborted) return;
      setState("idle");
      setProblem((error as Error).message);
    }
  }, [answer, stop]);
  const listenRef = useRef(listen);
  listenRef.current = listen;

  /** Says what Muse sent back. */
  const tell = useCallback(async (news: News[]) => {
    const signal = stop();
    setTalk((now) => [...(now ?? []), ...news.map(({ text, sources }) => ({ said: "", answer: text, sources, fresh: true }))]);
    // Browsers allow sound only after you have pressed something on the page.
    if (!soundOn.current || !navigator.userActivation?.hasBeenActive) return;
    const voice = speaker.current = new Speaker(
      (message) => !signal.aborted && setProblem(message),
      () => !signal.aborted && setState("speaking"),
    );
    for (const { text } of news) for (const sentence of takeSentences(text, true)[0]) voice.say(sentence);
    await voice.finished();
    if (!signal.aborted) setState("idle");
  }, [stop]);

  // The answer may come when the app is closed. Then the phone tells you.
  const awaited = waiting > 0;
  useEffect(() => {
    if (awaited) void phone()?.allowNotifications().catch(() => {});
  }, [awaited]);

  // Looks for news from Muse whenever nothing else is going on.
  useEffect(() => {
    if (state !== "idle" || !ready) return;
    let left = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      let next = LOOK_LATER;
      if (document.visibilityState === "visible") {
        try {
          const { news, waiting } = await api<{ news: News[]; waiting: number }>("POST", "/api/agent/inbox");
          setWaiting(waiting);
          heldNews.current.push(...news);
          if (waiting) next = LOOK_SOON;
        } catch (error) {
          console.warn("Could not look for news from Muse:", (error as Error).message);
        }
      }
      if (left) return;
      timer = setTimeout(look, next);
      if (heldNews.current.length) void tell(heldNews.current.splice(0));
    };
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      void look();
    };
    // A moment later, so that listening again after an answer goes first.
    timer = setTimeout(look, 600);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      left = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [state, ready, tell]);

  const send = (text: string) => {
    if (!text.trim()) return;
    setTyped("");
    void answer(text.trim(), false, stop());
  };

  const press = useCallback(() => {
    if (state === "idle") void listen();
    else if (state === "listening" && recording.current) recording.current.finish();
    else stop();
  }, [state, listen, stop]);

  // Space talks and interrupts, Escape stops.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && state !== "idle") return void stop();
      const target = event.target as HTMLElement;
      if (event.code !== "Space" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (target.closest("input, textarea, select, button, a, [contenteditable], dialog")) return;
      event.preventDefault();
      press();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, state, stop]);

  const toggleSound = () => {
    const on = !sound;
    soundOn.current = on;
    setSound(on);
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
    if (!on && state === "speaking") stop();
  };

  const newChat = async () => {
    stop();
    setProblem("");
    try {
      await api("DELETE", "/api/agent");
      setTalk([]);
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  const status = state === "listening" ? "Listening"
    : state === "thinking" ? step || "Thinking"
    : state === "speaking" ? (sound ? "Speaking" : "Answering")
    : "";
  const sending = state === "idle" && typed.trim() !== "";
  const action = sending ? "Send" : state === "idle" ? "Talk" : state === "listening" ? "Done talking" : "Stop";

  return (
    <main className="agent" data-state={state}>
      <div className="agent-stage">
        <Companion activity={state} level={level} />
        {talk !== null && !talking && (
          <section className="agent-hello">
            <h1>{hello}, {name.split(" ")[0]}</h1>
            <p>Ask about your notes, PDFs and slides, or what you did on any day.</p>
            <div className="agent-ideas">
              {IDEAS.map((idea) => <button key={idea} onClick={() => send(idea)}>{idea}</button>)}
            </div>
          </section>
        )}
        {talking && (
          <ol className="agent-talk" ref={list} tabIndex={0} aria-label="Conversation">
            {talk!.map((item, i) => (
              <li key={i} data-old={i < talk!.length - 1}>
                {item.said && <p className="agent-said">{toHinglish(item.said)}</p>}
                <p className="agent-answer"><Words text={item.answer} animate={item.fresh} /></p>
                {item.sources.length > 0 && item.answer && (
                  <div className="agent-sources">
                    {item.sources.map(({ title, href }) => (
                      <Link key={href} href={href}><NoteIcon size={15} /><span>{title}</span></Link>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
        <p className="agent-status" role="status"><span key={status}>{status}</span></p>
      </div>

      <div className="agent-dock">
        <p className="agent-problem" role="alert">{problem}</p>
        {!problem && <MuseTasks waiting={waiting} onChange={setWaiting} />}
        <form
          className="glass agent-bar"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            send(typed);
          }}
        >
          <button
            type="button" className="icon-button" onClick={toggleSound} aria-pressed={sound}
            aria-label="Voice answers" title={sound ? "Turn the voice off" : "Turn the voice on"}
          >
            {sound ? <SoundIcon size={20} /> : <MutedIcon size={20} />}
          </button>
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            maxLength={4000}
            aria-label="Message to Pulsar"
            placeholder={state === "listening" ? "Go on, I am listening" : "Talk or type to Pulsar"}
            autoComplete="off"
          />
          {talking && (
            <button type="button" className="icon-button" onClick={newChat} aria-label="New chat" title="New chat">
              <NewChatIcon size={20} />
            </button>
          )}
          <button
            type={sending ? "submit" : "button"} className="agent-main" onClick={sending ? undefined : press}
            aria-label={action} title={state === "idle" && !sending ? "Talk (Space)" : action}
          >
            {sending ? <SendIcon key="send" size={21} />
              : state === "idle" ? <MicIcon key="mic" size={21} />
              : <StopIcon key="stop" size={23} />}
          </button>
        </form>
      </div>
    </main>
  );
}

/** Each new word fades in. */
function Words({ text, animate }: { text: string; animate: boolean }) {
  const shown = toHinglish(text);
  if (!animate) return shown;
  return shown.split(/(?<=\s)/).map((word, i) => <span key={i}>{word}</span>);
}
