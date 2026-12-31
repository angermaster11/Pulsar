"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Task, TaskReport } from "@/lib/assistant";
import { api } from "@/lib/client";
import { toHinglish } from "@/lib/hinglish";
import { useCloseOutside } from "./use-close-outside";

const REFRESH = 5000;
/** After this Muse is offered the task again. See 0008_assistant_tasks.sql. */
const STUCK = 20 * 60_000;

function ago(time: number) {
  const minutes = Math.floor((Date.now() - time) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}

/** The label that says how many answers are awaited, and behind it where each task is. */
export function MuseTasks({ waiting, onChange }: { waiting: number; onChange: (waiting: number) => void }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (!waiting && !open) return null;
  return (
    <div className="muse">
      <button className="muse-label" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        {waiting ? `Waiting for Muse${waiting > 1 ? ` (${waiting} tasks)` : ""}` : "Muse tasks"}
      </button>
      {open && <Panel onClose={close} onChange={onChange} />}
    </div>
  );
}

function Panel({ onClose, onChange }: { onClose: () => void; onChange: (waiting: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [report, setReport] = useState<TaskReport | null>(null);
  const [error, setError] = useState("");
  useCloseOutside(ref, onClose);

  const load = useCallback(async () => {
    try {
      setReport(await api<TaskReport>("GET", "/api/agent/tasks"));
      setError("");
    } catch (problem) {
      setError((problem as Error).message);
    }
  }, []);
  useEffect(() => {
    ref.current?.focus();
    void load();
    const timer = setInterval(load, REFRESH);
    return () => clearInterval(timer);
  }, [load]);

  const cancel = async (id: string) => {
    try {
      await api("DELETE", `/api/agent/tasks/${id}`);
      const tasks = report!.tasks.filter((task) => task.id !== id);
      setReport({ ...report!, tasks });
      onChange(tasks.filter(({ status }) => status === "waiting" || status === "taken").length);
    } catch (problem) {
      setError((problem as Error).message);
    }
  };

  return (
    <div
      ref={ref} className="popup muse-panel" role="dialog" aria-label="Muse tasks" tabIndex={-1}
      onKeyDown={(event) => {
        // Not also the Escape and Space of the page.
        event.stopPropagation();
        if (event.key === "Escape") onClose();
      }}
    >
      <header>
        <h2>Muse tasks</h2>
        {report && <MuseState {...report.muse} />}
      </header>
      {report?.muse.away && (
        <Link className="muse-fix" href="/app/settings#muse">
          <span>{report.muse.connected ? "Muse is not checking for tasks, so they wait here." : "Connect Muse, so that it can do these."}</span>
          <strong>Set up</strong>
        </Link>
      )}
      {error && <p className="muse-error" role="alert">{error}</p>}
      {!report && !error && <p className="popup-empty">Loading…</p>}
      {report?.tasks.length === 0 && <p className="popup-empty">Nothing was given to Muse yet.</p>}
      <ul>
        {report?.tasks.map((task) => (
          <li key={task.id}>
            <p className="muse-request">{toHinglish(task.request)}</p>
            <Progress task={task} away={report.muse.away} />
            {task.answer && <p className="muse-answer">{toHinglish(task.answer)}</p>}
            {(task.status === "waiting" || task.status === "taken") && (
              <button className="muse-cancel" onClick={() => cancel(task.id)}>Cancel</button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Whether Muse is looking for tasks right now. */
export function MuseState({ connected, seen, away }: TaskReport["muse"]) {
  return (
    <span className="muse-state" data-away={away} title={seen ? `Last looked ${ago(seen)}` : undefined}>
      {!away ? "Connected" : !connected ? "Not connected" : seen ? `Last seen ${ago(seen)}` : "Never seen"}
    </span>
  );
}

/** Three bars: sent, picked up, answered. The one it hangs on is marked. */
function Progress({ task, away }: { task: Task; away: boolean }) {
  const { status, created_at, taken_at, finished_at } = task;
  const slow = status === "taken" && Date.now() - Date.parse(taken_at!) > STUCK;
  const [bars, label, time] = ({
    waiting: [["done", away ? "stuck" : "now", ""], away ? "Sent, waiting for Muse to pick it up" : "Sent, Muse picks it up soon", created_at],
    taken: [["done", "done", slow ? "stuck" : "now"], slow ? "No answer yet, Muse will be asked again" : "Muse is working on it", taken_at],
    done: [["done", "done", "done"], "Done", finished_at],
    question: [["done", "done", "done"], "Muse asks you something", finished_at],
    failed: [["done", "done", "stuck"], "Muse could not do it", finished_at],
  } satisfies Record<Task["status"], [string[], string, string | null]>)[status];
  return (
    <div className="muse-progress">
      <div aria-hidden="true">{bars.map((bar, i) => <i key={i} data-state={bar} />)}</div>
      <p data-stuck={bars.includes("stuck")}><span>{label}</span><time>{time && ago(Date.parse(time))}</time></p>
    </div>
  );
}
