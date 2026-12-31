"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { askTeacher } from "@/lib/ask-teacher";
import { boardAt } from "@/lib/board-layout";
import { api } from "@/lib/client";
import { toHinglish } from "@/lib/hinglish";
import { readingTime, sentencesOf, teachRequest, wantsToStop, yesOrNo, type Lesson, type PastLesson, type Verdict } from "@/lib/lesson";
import type { NoteMeta } from "@/lib/types";
import { Recording, Speaker, transcribe } from "@/lib/voice";
import { Board } from "./board";
import {
  MicIcon, MutedIcon, NextIcon, NoteIcon, PauseIcon, PlayIcon, ReplayIcon, SendIcon, SoundIcon, StopIcon,
} from "./icons";
import { LessonHistory } from "./lesson-history";
import { useWorkspace } from "./workspace";
import "./agent.css";
import "./teach.css";

/**
 * ready: a lesson from the history is open
 *
 * idle -> planning -> telling <-> asking -> checking
 *            (waiting: the next scene is not planned yet)
 *                        |
 *                        +-> offer -> saving -> done
 */
type Phase = "idle" | "ready" | "planning" | "waiting" | "telling" | "asking" | "checking" | "offer" | "saving" | "done";

const IDEAS = [
  "EM wave ki wavelength samjhao: visible light wall cross kyun nahi karti, radio wave kyun kar jaati hai?",
  "Gradient descent kaise kaam karta hai?",
  "Aasmaan neela kyun dikhta hai?",
];
/** The same choice as on Home. */
const SOUND_KEY = "pulsar-voice";
const WHAT = "बताइए, आज क्या समझना है?";
const OFFER = "बस, इतना ही था। क्या मैं इसे notes में save कर दूँ?";
const SAVED = "ठीक है, notes में save कर दिया। आज की memory में भी लिख दिया है।";
const ALL = Infinity;

export function Teach({ ask, past, spoken, font }: { ask: string; past: string; spoken: boolean; font: string }) {
  const router = useRouter();
  const { addNote } = useWorkspace();
  const [phase, setPhase] = useState<Phase>("idle");
  /** Grows while the lesson is being planned, and by a scene for every wrong answer. */
  const [lesson, setLesson] = useState<Lesson | null>(null);
  /** How many scenes are still to come. */
  const [coming, setComing] = useState(0);
  const [index, setIndex] = useState(0);
  /** The sentence being spoken, from 0. */
  const [sentence, setSentence] = useState(-1);
  /** Goes up whenever a scene is drawn from the start. */
  const [take, setTake] = useState(0);
  const [paused, setPaused] = useState(false);
  const [listening, setListening] = useState(false);
  const [sound, setSound] = useState(true);
  const [typed, setTyped] = useState("");
  /** What the teacher says between scenes, such as about your answer. */
  const [reply, setReply] = useState("");
  const [problem, setProblem] = useState("");
  /** The note this lesson was saved in. */
  const [note, setNote] = useState("");
  /** Where to go on in a lesson from the history. */
  const [resume, setResume] = useState(0);

  const latest = useRef<Lesson | null>(null);
  /** The planning goes on while you jump between scenes. */
  const plan = useRef({ stop: new AbortController(), running: false, error: "" });
  /** The id of the lesson in the history, how far you are, and the note, which is saved only once. */
  const kept = useRef({ id: "", position: 0, note: "" });
  /** Aborted when you jump to another scene, ask something new or leave. */
  const current = useRef(new AbortController());
  const speaker = useRef<Speaker | null>(null);
  const recording = useRef<Recording | null>(null);
  const waiting = useRef<((answer: string) => void) | null>(null);
  const held = useRef(false);
  const soundOn = useRef(true);
  /** You talk instead of typing, so the microphone opens after a question. */
  const byVoice = useRef(spoken);

  /** Ends whatever is going on. */
  const begin = useCallback(() => {
    current.current.abort();
    current.current = new AbortController();
    speaker.current?.stop();
    recording.current?.cancel();
    recording.current = null;
    waiting.current = null;
    held.current = false;
    setPaused(false);
    setListening(false);
    setProblem("");
    return current.current.signal;
  }, []);

  /** Waits, not counting pauses. */
  const rest = useCallback(async (milliseconds: number, signal: AbortSignal) => {
    for (let left = milliseconds; left > 0; ) {
      const before = performance.now();
      await new Promise((resolve) => setTimeout(resolve, Math.min(60, left)));
      signal.throwIfAborted();
      if (!held.current) left -= performance.now() - before;
    }
  }, []);

  /** Speaks the sentences, or gives you the time to read them when there is no voice. */
  const tell = useCallback(async (sentences: string[], signal: AbortSignal, onSentence?: (nr: number) => void) => {
    let heard = -1;
    if (soundOn.current) {
      let failed = "";
      const voice = speaker.current = new Speaker((message) => (failed = message), () => {});
      sentences.forEach((text, nr) => voice.say(text, () => {
        heard = nr;
        onSentence?.(nr);
      }));
      await voice.finished();
      signal.throwIfAborted();
      // Without the voice the lesson still goes on in writing.
      if (failed) {
        setProblem(`${failed}. Going on without the voice`);
        soundOn.current = false;
        setSound(false);
      }
      if (soundOn.current) return;
    }
    for (let nr = heard + 1; nr < sentences.length; nr++) {
      onSentence?.(nr);
      await rest(readingTime(sentences[nr]), signal);
    }
  }, [rest]);

  const startRef = useRef<(topic: string) => void>(() => {});
  /** Opens the microphone. What you say is the answer, or the topic when no lesson is on. */
  const hear = useCallback(async () => {
    const { signal } = current.current;
    speaker.current?.stop();
    setProblem("");
    setListening(true);
    byVoice.current = true;
    const failed = (error: unknown) => {
      if (signal.aborted) return;
      setListening(false);
      setProblem((error as Error).message);
    };
    try {
      const started = await Recording.start(async (audio) => {
        if (signal.aborted) return;
        recording.current = null;
        try {
          const said = audio && (await transcribe(audio, signal));
          if (signal.aborted) return;
          setListening(false);
          if (!said) return setProblem("I could not hear any words. Try again");
          if (waiting.current) waiting.current(said);
          else startRef.current(said);
        } catch (error) {
          failed(error);
        }
      });
      if (signal.aborted) started.cancel();
      else recording.current = started;
    } catch (error) {
      failed(error);
    }
  }, []);

  /** Asks something aloud and waits for what you say, type or press. */
  const question = useCallback(async (text: string, signal: AbortSignal) => {
    let answered = false;
    const answer = new Promise<string>((resolve, reject) => {
      waiting.current = (said) => {
        answered = true;
        waiting.current = null;
        resolve(said);
      };
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
    // It is awaited below, but may be given up before that.
    answer.catch(() => {});
    if (text) await Promise.race([tell([text], signal), answer]);
    signal.throwIfAborted();
    if (byVoice.current && !answered && !recording.current) void hear();
    const said = await answer;
    speaker.current?.stop();
    recording.current?.cancel();
    recording.current = null;
    setListening(false);
    setProblem("");
    if (wantsToStop(said)) {
      router.push("/app/home");
      signal.throwIfAborted();
    }
    return said;
  }, [hear, router, tell]);

  const save = useCallback(async (done: Lesson, signal: AbortSignal) => {
    const { topic, scenes } = done;
    const asked = scenes.filter((scene, i) =>
      scene.question && scenes.findIndex((other) => other.question === scene.question) === i);
    const saved = await api<NoteMeta>("POST", "/api/teach/note", {
      topic,
      points: [...new Set(scenes.map(({ point }) => point))].slice(0, 30),
      ...(kept.current.id && { lesson_id: kept.current.id }),
      questions: asked.slice(0, 30).map(({ question, answer }) => ({ question, answer })),
    });
    addNote(saved);
    kept.current.note = saved.id;
    signal.throwIfAborted();
    setNote(saved.id);
  }, [addNote]);

  const change = useCallback((next: Lesson | null) => {
    latest.current = next;
    setLesson(next);
  }, []);

  /** Writes down how far you are, for the next time. */
  const keep = useCallback((position: number, withScenes = false) => {
    // Looking at an early scene again does not undo what you have seen.
    kept.current.position = Math.max(kept.current.position, position);
    const { id } = kept.current;
    if (!id) return;
    void api("PATCH", `/api/teach/lessons/${id}`, { position: kept.current.position, ...(withScenes && { scenes: latest.current?.scenes }) })
      .catch((error: Error) => console.warn("Could not keep the place in the lesson:", error.message));
  }, []);

  /** Plans a lesson in the background. */
  const prepare = useCallback(async (topic: string) => {
    plan.current.stop.abort();
    const mine: typeof plan.current = { stop: new AbortController(), running: true, error: "" };
    plan.current = mine;
    const { signal } = mine.stop;
    change(null);
    setComing(0);
    try {
      for await (const event of askTeacher(topic, signal)) {
        if (signal.aborted) return;
        if (event.type === "topic") {
          change({ topic: event.topic, scenes: [] });
          setComing(event.scenes);
        } else if (event.type === "scene" && latest.current) {
          change({ ...latest.current, scenes: [...latest.current.scenes, event.scene] });
          setComing((left) => Math.max(0, left - 1));
        } else if (event.type === "done") {
          if (event.id) {
            kept.current.id = event.id;
            // A reload opens the lesson again and does not plan it anew.
            window.history.replaceState(null, "", `/app/teach?lesson=${event.id}`);
            // An answer may have added a scene while the rest was planned.
            keep(kept.current.position, true);
          } else if (event.problem) setProblem(event.problem);
        } else if (event.type === "error") mine.error = event.error;
      }
      if (!latest.current?.scenes.length) mine.error ||= "No lesson came back. Ask again in other words";
    } catch (error) {
      mine.error = (error as Error).message;
    } finally {
      mine.running = false;
      if (!signal.aborted) setComing(0);
    }
  }, [change, keep]);

  /** The lesson from a scene on, up to the question whether to save it. */
  const run = useCallback(async (from: number, signal: AbortSignal) => {
    try {
      for (let i = from; ; i++) {
        while (!latest.current?.scenes[i] && plan.current.running) {
          setPhase(i ? "waiting" : "planning");
          await rest(60, signal);
        }
        const scene = latest.current?.scenes[i];
        if (!scene) break;
        setIndex(i);
        keep(i);
        setSentence(-1);
        setTake((nr) => nr + 1);
        setReply("");
        setPhase("telling");
        await tell(sentencesOf(scene.narration), signal, setSentence);
        setSentence(ALL);
        await rest(900, signal);

        let ask = scene.question;
        while (scene.question) {
          setPhase("asking");
          const answer = await question(ask, signal);
          setPhase("checking");
          let verdict: Verdict;
          try {
            verdict = await api<Verdict>("POST", "/api/teach/answer", {
              topic: latest.current!.topic, narration: scene.narration, question: scene.question, expected: scene.answer,
              answer: answer.slice(0, 1000),
            });
          } catch (error) {
            signal.throwIfAborted();
            // The answer goes back to the text field for another try.
            setTyped(toHinglish(answer));
            setProblem((error as Error).message);
            byVoice.current = false;
            ask = "";
            continue;
          }
          signal.throwIfAborted();
          setReply(verdict.reply);
          // Explained in another way, and asked again.
          if (verdict.scene) {
            const now = latest.current!;
            change({ ...now, scenes: now.scenes.toSpliced(i + 1, 0, verdict.scene) });
            keep(i + 1, true);
          }
          await tell(sentencesOf(verdict.reply), signal);
          await rest(400, signal);
          break;
        }
      }

      if (!latest.current?.scenes.length) {
        setPhase("idle");
        setProblem(plan.current.error);
        return;
      }
      if (plan.current.error) setProblem(plan.current.error);
      keep(latest.current.scenes.length);
      if (kept.current.note) {
        setReply("");
        setPhase("done");
        return;
      }
      setReply(OFFER);
      for (let ask = OFFER; ; ask = "") {
        setPhase("offer");
        const yes = yesOrNo(await question(ask, signal));
        if (yes === null) {
          setProblem("Say yes or no");
          byVoice.current = false;
          continue;
        }
        if (yes) {
          setPhase("saving");
          try {
            await save(latest.current, signal);
          } catch (error) {
            signal.throwIfAborted();
            setProblem((error as Error).message);
            byVoice.current = false;
            continue;
          }
        }
        setReply(yes ? SAVED : "");
        setPhase("done");
        if (yes) await tell(sentencesOf(SAVED), signal);
        return;
      }
    } catch (error) {
      if (signal.aborted) return;
      setProblem((error as Error).message);
    }
  }, [change, keep, question, rest, save, tell]);

  const start = useCallback(async (words: string) => {
    const topic = teachRequest(words) ?? words.trim();
    if (!topic) return setProblem("Name a topic, for example how a rainbow is made");
    const signal = begin();
    kept.current = { id: "", position: 0, note: "" };
    setNote("");
    setReply("");
    setTyped("");
    setIndex(0);
    setSentence(-1);
    setPhase("planning");
    void prepare(topic.slice(0, 1000));
    await run(0, signal);
    // Nothing came, so the words go back to the text field for another try.
    if (!signal.aborted && !latest.current?.scenes.length) setTyped(topic);
  }, [begin, prepare, run]);
  startRef.current = start;

  /** Opens a lesson from the history as it was. */
  const openPast = useCallback(async (id: string) => {
    const signal = begin();
    setReply("");
    setIndex(0);
    setSentence(-1);
    setPhase("planning");
    try {
      const found = await api<PastLesson & Lesson>("GET", `/api/teach/lessons/${id}`);
      if (signal.aborted) return;
      kept.current = { id, position: found.position, note: found.note_id ?? "" };
      change({ topic: found.topic, scenes: found.scenes });
      setNote(found.note_id ?? "");
      setResume(found.position < found.total ? found.position : 0);
      setPhase("ready");
      window.history.replaceState(null, "", `/app/teach?lesson=${id}`);
    } catch (error) {
      if (signal.aborted) return;
      setPhase("idle");
      setProblem((error as Error).message === "Not found" ? "This lesson is no longer there" : (error as Error).message);
    }
  }, [begin, change]);

  useEffect(() => {
    const on = localStorage.getItem(SOUND_KEY) !== "off";
    soundOn.current = on;
    setSound(on);
    // Browsers allow sound only after you have pressed something. After a reload
    // the topic waits in the text field instead.
    if (past) {
      void openPast(past);
      return () => {
        begin();
        plan.current.stop.abort();
      };
    }
    const timer = setTimeout(() => {
      if (!navigator.userActivation?.hasBeenActive) return setTyped(ask);
      if (ask) return startRef.current(ask);
      if (!spoken) return;
      const { signal } = current.current;
      void tell([WHAT], signal).then(() => hear(), () => {});
    });
    return () => {
      clearTimeout(timer);
      begin();
      plan.current.stop.abort();
    };
  }, [ask, past, spoken, begin, hear, openPast, tell]);

  const jump = useCallback((to: number) => {
    if (!lesson) return;
    // Past the last scene there is only the question whether to save.
    void run(to, begin());
  }, [begin, lesson, run]);

  const pause = useCallback(() => {
    held.current = !held.current;
    setPaused(held.current);
    if (held.current) speaker.current?.pause();
    else speaker.current?.resume();
  }, []);

  const inLesson = phase === "waiting" || phase === "telling" || phase === "asking" || phase === "checking";

  // Space pauses, the right arrow goes on.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (target.closest("input, textarea, select, button, a, [contenteditable], dialog")) return;
      if (event.code === "Space" && phase === "telling") {
        event.preventDefault();
        pause();
      } else if (event.key === "ArrowRight" && inLesson) jump(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, inLesson, index, jump, pause]);

  /** Back to the empty board with the history. */
  const showAll = () => {
    begin();
    plan.current.stop.abort();
    change(null);
    setComing(0);
    setReply("");
    setTyped("");
    setPhase("idle");
    window.history.replaceState(null, "", "/app/teach");
  };

  const toggleSound = () => {
    const on = !sound;
    soundOn.current = on;
    setSound(on);
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
    if (!on) speaker.current?.stop();
  };

  const send = (text: string) => {
    if (!text.trim()) return;
    setTyped("");
    if (waiting.current) {
      byVoice.current = false;
      waiting.current(text.trim());
    } else void start(text);
  };

  const scene = phase === "ready" ? undefined : lesson?.scenes[index];
  // A new lesson has no scenes at first, and an opened one may be shorter than the last.
  const shown = useMemo(() => (lesson && scene ? boardAt(lesson.scenes, index) : null), [lesson, scene, index]);
  const sentences = useMemo(() => sentencesOf(scene?.narration ?? ""), [scene]);
  const open = phase === "idle" || phase === "ready" || phase === "asking" || phase === "offer" || phase === "done";
  const sending = typed.trim() !== "";

  return (
    <main className={`teach ${font}`}>
      <header className="teach-head">
        <h1>{lesson?.topic ?? "Teach mode"}</h1>
        {lesson && scene && (
          <ol className="teach-steps" aria-label={`Scene ${index + 1} of ${lesson.scenes.length + coming}`}>
            {Array.from({ length: lesson.scenes.length + coming }, (_, i) => (
              <li key={i} data-state={!inLesson || i < index ? "done" : i === index ? "now" : "later"} />
            ))}
          </ol>
        )}
        {phase !== "idle" && (
          <nav className="teach-leave" aria-label="Leave the lesson">
            <button className="button button-small" onClick={showAll}>All lessons</button>
            <Link className="button button-small" href="/app/home">End</Link>
          </nav>
        )}
      </header>

      <div className="teach-stage">
        <div className="teach-frame" data-list={phase === "idle" || phase === "ready"}>
          {shown && scene && (
            <Board {...shown} sentence={sentence} take={take} paused={paused} label={`Drawing: ${toHinglish(scene.point)}`} />
          )}
          {phase === "idle" && (
            <div className="teach-over">
              <h2>What should I draw for you?</h2>
              <p>Name a topic. Pulsar explains it on this board, scene by scene, and asks you small questions on the way.</p>
              <LessonHistory onOpen={(id) => void openPast(id)} />
            </div>
          )}
          {phase === "ready" && lesson && (
            <div className="teach-over">
              <ol className="recap" aria-label="What this lesson taught">
                {lesson.scenes.map(({ point }, i) => (
                  <li key={i}><button onClick={() => jump(i)}><b>{i + 1}</b>{toHinglish(point)}</button></li>
                ))}
              </ol>
            </div>
          )}
          {phase === "planning" && (
            <div className="teach-over" role="status">
              <div className="teach-busy">
                <svg viewBox="0 0 100 16" fill="none" strokeWidth="1" strokeLinecap="round" aria-hidden="true">
                  <path pathLength={1} d="M2 8q6-12 12 0t12 0 12 0 12 0 12 0 12 0 12 0 12 0" />
                </svg>
                Planning the lesson
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="teach-dock">
        {(inLesson || reply) && (
          <p className="teach-says" aria-live="polite">
            {reply ? toHinglish(reply)
              : phase === "asking" || phase === "checking" ? <strong>{toHinglish(scene?.question ?? "")}</strong>
              : sentences.map((text, i) => <span key={i} data-now={i === sentence}>{toHinglish(text)} </span>)}
          </p>
        )}
        <p className="agent-problem" role="alert">{problem}</p>

        {phase === "idle" && !typed && (
          <div className="agent-ideas" style={{ marginTop: 0 }}>
            {IDEAS.map((idea) => <button key={idea} onClick={() => send(idea)}>{idea}</button>)}
          </div>
        )}
        {phase === "ready" && (
          <div className="teach-choices">
            <button className="button button-primary" onClick={() => jump(resume)}>
              <PlayIcon /> {resume ? `Go on from scene ${resume + 1}` : "Play again"}
            </button>
            {resume > 0 && <button className="button" onClick={() => jump(0)}>From the start</button>}
            {note && <Link className="button" href={`/app/notes/${note}`}><NoteIcon /> Open the note</Link>}
          </div>
        )}
        {phase === "offer" && (
          <div className="teach-choices">
            <button className="button button-primary" onClick={() => send("yes")}>Save to notes</button>
            <button className="button" onClick={() => send("no")}>No, thanks</button>
          </div>
        )}
        {phase === "waiting" && <p role="status">The next scene is coming</p>}
        {phase === "saving" && <p role="status">Saving</p>}
        {phase === "checking" && !reply && <p role="status">Checking your answer</p>}
        {phase === "done" && note && (
          <div className="teach-choices">
            <Link className="button" href={`/app/notes/${note}`}><NoteIcon /> Open the note</Link>
          </div>
        )}

        {open && (
          <form
            className="glass agent-bar"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              send(typed);
            }}
          >
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              maxLength={1000}
              aria-label={phase === "asking" ? "Your answer" : phase === "offer" ? "Yes or no" : "Topic"}
              placeholder={listening ? "Go on, I am listening"
                : phase === "asking" ? "Your answer" : phase === "offer" ? "Yes or no"
                : phase === "idle" ? "What do you want to understand?" : "Ask more about it, or name a new topic"}
              autoComplete="off"
              style={{ paddingLeft: 16 }}
            />
            <button
              type={sending ? "submit" : "button"} className="agent-main" data-on={listening}
              onClick={sending ? undefined : () => (listening ? recording.current?.finish() : void hear())}
              aria-label={sending ? "Send" : listening ? "Done talking" : "Talk"}
            >
              {sending ? <SendIcon size={21} /> : listening ? <StopIcon size={23} /> : <MicIcon size={21} />}
            </button>
          </form>
        )}

        {(inLesson || phase === "offer") && (
          <div className="teach-controls">
            <button
              className="icon-button" onClick={toggleSound} aria-pressed={sound} aria-label="Voice"
              title={sound ? "Turn the voice off" : "Turn the voice on"}
            >
              {sound ? <SoundIcon size={20} /> : <MutedIcon size={20} />}
            </button>
            <button className="button" onClick={() => jump(index)}><ReplayIcon /> Replay scene</button>
            {phase === "telling" && (
              <button className="button button-primary" onClick={pause} title="Space">
                {paused ? <><PlayIcon /> Resume</> : <><PauseIcon /> Pause</>}
              </button>
            )}
            {inLesson && <button className="button" onClick={() => jump(index + 1)}><NextIcon /> Next scene</button>}
          </div>
        )}
      </div>
    </main>
  );
}
