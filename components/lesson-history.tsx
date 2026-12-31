"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { PastLesson } from "@/lib/lesson";

/** The lessons you had before. Opening one plays it again as it was. */
export function LessonHistory({ onOpen }: { onOpen: (id: string) => void }) {
  const [lessons, setLessons] = useState<PastLesson[] | null>(null);
  const [problem, setProblem] = useState("");
  /** The one to be deleted, until you press again. */
  const [asking, setAsking] = useState("");

  useEffect(() => {
    let left = false;
    api<{ lessons: PastLesson[] }>("GET", "/api/teach/lessons").then(
      ({ lessons }) => !left && setLessons(lessons),
      (error: Error) => !left && setProblem(error.message),
    );
    return () => {
      left = true;
    };
  }, []);

  const remove = async (id: string) => {
    if (asking !== id) return setAsking(id);
    try {
      await api("DELETE", `/api/teach/lessons/${id}`);
      setLessons((all) => all && all.filter((lesson) => lesson.id !== id));
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  if (problem) return <p className="lesson-problem" role="alert">{problem}</p>;
  if (!lessons?.length) return null;
  return (
    <section className="lessons" aria-label="Your lessons">
      <h3>Your lessons</h3>
      <ul>
        {lessons.map(({ id, topic, total, position, seen_at }) => (
          <li key={id}>
            <button className="lesson-open" onClick={() => onOpen(id)}>
              <strong>{topic}</strong>
              <span>
                {position >= total ? "Finished" : `Scene ${position + 1} of ${total}`}
                {" · "}
                {new Date(seen_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
              </span>
            </button>
            <button className="lesson-delete" onClick={() => void remove(id)} onBlur={() => setAsking("")} aria-label={`Delete ${topic}`}>
              {asking === id ? "Delete?" : "×"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
