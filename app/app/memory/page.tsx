"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useWorkspace } from "@/components/workspace";
import { api } from "@/lib/client";
import { viewerPath } from "@/lib/files";
import type { Activity, Day } from "@/lib/types";

const GROUPS: { kind: Activity["kind"]; label: string }[] = [
  { kind: "topic_studied", label: "Topics studied" },
  { kind: "note_created", label: "Notes created" },
  { kind: "note_edited", label: "Notes edited" },
  { kind: "file_added", label: "Files added" },
];

export default function MemoryTab() {
  const [days, setDays] = useState<Day[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (before?: string) => {
    setError("");
    try {
      const page = await api<{ days: Day[]; has_more: boolean }>(
        "GET",
        `/api/memory${before ? `?before=${before}` : ""}`,
      );
      setDays((shown) => (before ? [...(shown ?? []), ...page.days] : page.days));
      setHasMore(page.has_more);
    } catch (problem) {
      setError((problem as Error).message);
    }
  }, []);

  useEffect(() => void load(), [load]);

  if (days?.length === 0) {
    return (
      <main className="empty-state">
        <h1>No days recorded yet</h1>
        <p>Write a note and today will show up here.</p>
      </main>
    );
  }
  return (
    <main className="memory">
      <h1>Memory</h1>
      {days ? (
        <ol className="days">{days.map((day) => <DayEntry key={day.day} day={day} />)}</ol>
      ) : (
        !error && <div className="note-loading" role="status" aria-label="Loading memory" />
      )}
      {error && (
        <p role="alert">
          {error}. <button className="link-button" onClick={() => load(days?.at(-1)?.day)}>Try again</button>
        </p>
      )}
      {hasMore && !error && (
        <button className="button" onClick={() => load(days?.at(-1)?.day)}>Show older days</button>
      )}
    </main>
  );
}

function DayEntry({ day }: { day: Day }) {
  const { notes, files } = useWorkspace();
  const linkTo = (item: Activity) => {
    if (files.some((file) => file.id === item.file_id)) return viewerPath(item.file_id!);
    return notes.some((note) => note.id === item.note_id) ? `/app/notes/${item.note_id}` : null;
  };
  const [year, month, date] = day.day.split("-").map(Number);
  const local = new Date(year, month - 1, date);

  return (
    <li className="day">
      <h2>
        <time dateTime={day.day}>
          {local.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
          <span>{local.toLocaleDateString(undefined, { weekday: "long" })}</span>
        </time>
      </h2>
      <div className="glass day-card">
        {GROUPS.map(({ kind, label }) => {
          const items = day.activity.filter((activity) => activity.kind === kind);
          if (items.length === 0) return null;
          return (
            <section key={kind}>
              <h3>{label}</h3>
              <ul>
                {items.map((item) => {
                  const href = linkTo(item);
                  const title = item.title || "Untitled";
                  return (
                    <li key={item.id}>
                      {href ? <Link href={href}>{title}</Link> : <span className="gone">{title} (deleted)</span>}
                      <time dateTime={item.last_at}>
                        {new Date(item.last_at).toLocaleTimeString(undefined, { timeStyle: "short" })}
                      </time>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </li>
  );
}
