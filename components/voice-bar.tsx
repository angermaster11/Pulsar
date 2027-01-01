"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { voiceNote } from "@/lib/voice-note";
import { clock } from "./voice-player";
import { useWorkspace } from "./workspace";
import "./voice-note.css";

/** The controls of a recording. At the bottom of every page, because it goes on everywhere. */
export function VoiceBar() {
  const { step, noteId, problem } = useSyncExternalStore(voiceNote.subscribe, () => voiceNote.state, () => voiceNote.state);
  const { notes } = useWorkspace();
  const [seconds, setSeconds] = useState(0);
  const light = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    setSeconds(Math.floor(voiceNote.seconds()));
    if (step !== "recording") return;
    const timer = setInterval(() => {
      setSeconds(Math.floor(voiceNote.seconds()));
      light.current?.style.setProperty("--level", String(voiceNote.level()));
    }, 80);
    return () => clearInterval(timer);
  }, [step]);

  // Outside the app there are no controls, so the microphone must not stay on.
  useEffect(() => () => voiceNote.finish(), []);

  if (step === "idle") return null;
  const title = notes.find((note) => note.id === noteId)?.title || "Untitled";
  const words = {
    starting: "Allow the microphone…", recording: "Recording", paused: "Paused", saving: "Saving…", failed: problem,
  }[step];
  return (
    <div className="popup voice-bar" role="region" aria-label="Voice note">
      <span className="voice-light" data-step={step} ref={light} aria-hidden="true" />
      <span className="voice-time">{clock(seconds)}</span>
      <span className="voice-words" role={step === "failed" ? "alert" : "status"}>
        {words} <span className="voice-where">in {title}</span>
      </span>
      {(step === "recording" || step === "paused") && (
        <>
          <button className="button voice-button" onClick={() => voiceNote.discard()}>Delete</button>
          <button className="button voice-button" onClick={() => (step === "paused" ? voiceNote.resume() : voiceNote.pause())}>
            {step === "paused" ? "Resume" : "Pause"}
          </button>
          <button className="button button-primary voice-button" onClick={() => voiceNote.finish()}>Save</button>
        </>
      )}
      {step === "failed" && (
        <>
          <button className="button voice-button" onClick={() => voiceNote.discard()}>Delete</button>
          <button className="button button-primary voice-button" onClick={() => voiceNote.save()}>Try again</button>
        </>
      )}
    </div>
  );
}
