"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { InkBoard, type InkState, type InkTool } from "@/lib/ink/ink-board";
import { inkSaverFor, openInk } from "@/lib/ink/ink-saver";
import type { NoteMeta } from "@/lib/types";
import {
  ArrowIcon, CircleIcon, CopyIcon, EraserIcon, FingerIcon, FullScreenIcon, LassoIcon, LineIcon, MinusIcon, NewNoteIcon, PasteIcon, PenIcon,
  PlusIcon, RectIcon, RedoIcon, SmallScreenIcon, TrashIcon, UndoIcon,
} from "./icons";
import { EmojiPicker } from "./emoji-picker";
import { formatDate, STATUS_TEXT, useSaveStatus } from "./note-page";
import { useWorkspace } from "./workspace";
import "./ink.css";

const TOOLS: { tool: InkTool; label: string; key?: string; Icon: typeof PenIcon }[] = [
  { tool: "pen", label: "Pen", key: "p", Icon: PenIcon },
  { tool: "eraser", label: "Eraser", key: "e", Icon: EraserIcon },
  { tool: "select", label: "Select: circle something, or tap it", key: "s", Icon: LassoIcon },
  { tool: "rect", label: "Rectangle", Icon: RectIcon },
  { tool: "ellipse", label: "Circle", Icon: CircleIcon },
  { tool: "line", label: "Line", Icon: LineIcon },
  { tool: "arrow", label: "Arrow", Icon: ArrowIcon },
];
const COLORS = [
  ["White", "#eef1f6"], ["Blue", "#7cc0ff"], ["Green", "#86e3a8"], ["Yellow", "#ffe07a"],
  ["Orange", "#ffb067"], ["Red", "#ff7b76"], ["Purple", "#c9a8ff"],
];
const SIZES = [["Fine", 2], ["Thin", 4], ["Medium", 7], ["Thick", 12], ["Very thick", 22]] as const;

const SELECTION: { label: string; run: (board: InkBoard) => void; Icon: typeof PenIcon }[] = [
  { label: "Copy", run: (board) => board.copy(), Icon: CopyIcon },
  { label: "Duplicate", run: (board) => board.duplicate(), Icon: NewNoteIcon },
  { label: "Delete", run: (board) => board.remove(), Icon: TrashIcon },
];

/** A note that is written by hand. */
export default function InkPage({ note }: { note: NoteMeta }) {
  const { editNote, report } = useWorkspace();
  const { id } = note;
  const [board, setBoard] = useState<InkBoard | null>(null);
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [full, setFull] = useFullScreen();
  const [pickingIcon, setPickingIcon] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const sizer = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    let made: InkBoard | null = null;
    const saver = inkSaverFor(id);
    setProblem("");
    openInk(id).then(
      (items) => {
        if (!current) return;
        made = new InkBoard(
          {
            scroller: scroller.current!, sizer: sizer.current!, stage: stage.current!,
            base: base.current!, live: live.current!, bar: bar.current!,
          },
          items,
          (changes) => saver.push(changes.map(({ before, after }) => [(after ?? before)!.id, after])),
          (writing) => (saver.writing = writing),
        );
        setBoard(made);
      },
      (error) => current && setProblem((error as Error).message),
    );
    return () => {
      current = false;
      made?.destroy();
      setBoard(null);
    };
  }, [id, attempt]);

  // Shows what was written on another device, once everything here is saved.
  const inkStatus = useInkStatus(id);
  useEffect(() => {
    const saver = inkSaverFor(id);
    const isNewer = saver.behind || (saver.version !== null && note.content_version > saver.version);
    if (!board || !isNewer || saver.hasUnsaved) return;
    let current = true;
    openInk(id).then((items) => {
      if (!current) return;
      // In the middle of a stroke. The next save looks again.
      if (board.busy) saver.behind = true;
      else board.replace(items);
    }, () => {});
    return () => {
      current = false;
    };
  }, [id, board, note.content_version, inkStatus]);

  function onKeyDown(event: KeyboardEvent) {
    if (!board || event.target instanceof HTMLInputElement) return;
    const key = event.key.toLowerCase();
    const run = (action: () => void) => {
      event.preventDefault();
      action();
    };
    if (event.ctrlKey || event.metaKey) {
      if (key === "z") run(() => (event.shiftKey ? board.redo() : board.undo()));
      else if (key === "y") run(() => board.redo());
      else if (key === "c") run(() => board.copy());
      else if (key === "x") run(() => board.cut());
      else if (key === "v") run(() => board.paste());
      else if (key === "d") run(() => board.duplicate());
      else if (key === "a") run(() => board.selectAll());
      return;
    }
    if (event.altKey) return;
    if (key === "delete" || key === "backspace") return run(() => board.remove());
    if (key === "f") return run(() => setFull(!full));
    if (key === "escape" && full && !board.state.selected && !board.busy) return run(() => setFull(false));
    if (key === "escape") return run(() => board.setTool(board.state.tool));
    const tool = TOOLS.find((item) => item.key === key)?.tool;
    if (tool) run(() => board.setTool(tool));
  }

  return (
    <article className="ink" data-full={full} onKeyDown={onKeyDown}>
      <header className="ink-head">
        <button className="ink-icon" onClick={() => setPickingIcon(!pickingIcon)} aria-label="Change icon" title="Change icon">
          {note.icon ?? <PenIcon size={20} />}
        </button>
        {pickingIcon && (
          <EmojiPicker
            hasIcon={note.icon !== null}
            onPick={(icon) => {
              editNote(id, { icon });
              setPickingIcon(false);
            }}
            onClose={() => setPickingIcon(false)}
          />
        )}
        <input
          className="ink-title"
          aria-label="Title"
          placeholder="Untitled"
          maxLength={500}
          value={note.title}
          onChange={(event) => editNote(id, { title: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) live.current?.focus();
          }}
        />
        <p className="ink-dates">
          <span>Created <time dateTime={note.created_at}>{formatDate(note.created_at)}</time></span>
          <InkSaveState id={id} />
        </p>
      </header>

      {board ? <Toolbar board={board} full={full} onFull={setFull} /> : <div className="ink-tools" />}

      <div className="ink-page" ref={scroller}>
        <div ref={sizer}>
          <div className="ink-stage" ref={stage}>
            <canvas ref={base} />
            <canvas ref={live} tabIndex={0} role="img" aria-label="Page to write on" />
            <div className="popup ink-bar" ref={bar} role="toolbar" aria-label="Selection" hidden>
              {board && SELECTION.map(({ label, run, Icon }) => (
                <button
                  key={label}
                  className="ink-action"
                  onClick={() => {
                    run(board);
                    // The button may be gone now, and the keys should go on working.
                    live.current?.focus();
                  }}
                >
                  <Icon /> {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        {!board && (
          <div className="document-status">
            {problem ? (
              <>
                <p role="alert">{problem}</p>
                <button className="button" onClick={() => setAttempt(attempt + 1)}>Try again</button>
              </>
            ) : (
              <p role="status">Opening the page…</p>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

/**
 * Lets the page fill the window, and the window the screen. An iPhone has no full
 * screen for pages, so there it only fills the window.
 */
function useFullScreen() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    // Escape and the back gesture of a phone end it without asking the page.
    const onChange = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
  const change = (next: boolean) => {
    setFull(next);
    if (next) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  };
  return [full, change] as const;
}

function useInkStatus(id: string) {
  const saver = inkSaverFor(id);
  return useSyncExternalStore(saver.subscribe, () => saver.status);
}

/** The page and its title are saved apart. This tells about the one in trouble. */
function InkSaveState({ id }: { id: string }) {
  const ink = useInkStatus(id);
  const title = useSaveStatus(id);
  const status = ink === "saved" || (ink === "saving" && title !== "saved") ? title : ink;
  return <span className="save-state" data-status={status} role="status">{STATUS_TEXT[status]}</span>;
}

function Toolbar({ board, full, onFull }: { board: InkBoard; full: boolean; onFull: (full: boolean) => void }) {
  const state: InkState = useSyncExternalStore(board.subscribe, () => board.state);
  const { tool, color, size } = state;
  const ownColor = !COLORS.some(([, value]) => value === color);
  return (
    <div className="ink-tools" role="toolbar" aria-label="Writing tools">
      <div className="ink-group">
        {TOOLS.map(({ tool: name, label, key, Icon }) => (
          <button
            key={name}
            className="icon-button"
            aria-pressed={tool === name}
            aria-label={label}
            title={key ? `${label} (${key.toUpperCase()})` : label}
            onClick={() => board.setTool(name)}
          >
            <Icon size={19} />
          </button>
        ))}
      </div>

      <div className="ink-group" role="group" aria-label="Color">
        {COLORS.map(([name, value]) => (
          <button
            key={value}
            className="ink-color"
            style={{ color: value }}
            aria-pressed={color === value}
            aria-label={name}
            title={name}
            onClick={() => board.setPen({ color: value })}
          />
        ))}
        <label className="ink-color ink-own-color" style={{ color: ownColor ? color : undefined }} data-chosen={ownColor} title="Another color">
          <input
            type="color"
            aria-label="Another color"
            value={color}
            // Only when it is chosen, not for every color on the way there.
            ref={(input) => {
              if (!input) return;
              const choose = () => board.setPen({ color: input.value });
              input.addEventListener("change", choose);
              return () => input.removeEventListener("change", choose);
            }}
            onChange={() => {}}
          />
        </label>
      </div>

      <div className="ink-group" role="group" aria-label="Thickness">
        {SIZES.map(([name, value]) => (
          <button
            key={value}
            className="icon-button"
            aria-pressed={size === value}
            aria-label={name}
            title={name}
            onClick={() => board.setPen({ size: value })}
          >
            <span className="ink-size" style={{ width: 3 + value * 0.75, height: 3 + value * 0.75 }} />
          </button>
        ))}
      </div>

      <div className="ink-group">
        <button className="icon-button" disabled={!state.canUndo} onClick={() => board.undo()} aria-label="Undo" title="Undo (Ctrl+Z)">
          <UndoIcon size={19} />
        </button>
        <button className="icon-button" disabled={!state.canRedo} onClick={() => board.redo()} aria-label="Redo" title="Redo (Ctrl+Y)">
          <RedoIcon size={19} />
        </button>
        <button className="icon-button" disabled={!state.canPaste} onClick={() => board.paste()} aria-label="Paste" title="Paste (Ctrl+V)">
          <PasteIcon size={19} />
        </button>
        {navigator.maxTouchPoints > 0 && (
          <button
            className="icon-button"
            aria-pressed={state.finger}
            onClick={() => board.setFinger(!state.finger)}
            aria-label="Write with a finger"
            title={state.finger ? "A finger writes. Two fingers move the page" : "A finger moves the page. Only the pen writes"}
          >
            <FingerIcon size={19} />
          </button>
        )}
      </div>

      <div className="ink-group ink-zoom">
        <button className="icon-button" onClick={() => board.zoomBy(1 / 1.25)} disabled={state.zoom <= 100} aria-label="Zoom out" title="Zoom out">
          <MinusIcon size={18} />
        </button>
        <button className="document-zoom" onClick={() => board.zoomBy(0)} aria-label="Fit the page to the window" title="Fit to the window">
          {state.zoom}%
        </button>
        <button className="icon-button" onClick={() => board.zoomBy(1.25)} aria-label="Zoom in" title="Zoom in">
          <PlusIcon size={18} />
        </button>
      </div>

      <button
        className="icon-button ink-full"
        aria-pressed={full}
        onClick={() => onFull(!full)}
        aria-label="Full screen"
        title={full ? "Leave full screen (F)" : "Full screen (F)"}
      >
        {full ? <SmallScreenIcon size={19} /> : <FullScreenIcon size={19} />}
      </button>
    </div>
  );
}
