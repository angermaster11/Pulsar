import Link from "next/link";
import { useEffect, useRef } from "react";
import type { Source } from "@/lib/ask-agent";
import { toHinglish } from "@/lib/hinglish";
import { NoteIcon } from "./icons";

/** What you said and what came back. "fresh" is what happened since the page was opened. */
export type Exchange = { said: string; answer: string; sources: Source[]; fresh: boolean };

/** The conversation on Home. */
export function AgentTalk({ talk }: { talk: Exchange[] }) {
  const list = useRef<HTMLOListElement>(null);

  // The newest words stay in view.
  useEffect(() => {
    const behavior = talk.at(-1)?.fresh ? "smooth" : "instant";
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior });
  }, [talk]);

  return (
    <ol className="agent-talk" ref={list} tabIndex={0} aria-label="Conversation">
      {talk.map((item, i) => (
        <li key={i} data-old={i < talk.length - 1}>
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
  );
}

/** Each new word fades in. */
function Words({ text, animate }: { text: string; animate: boolean }) {
  const shown = toHinglish(text);
  if (!animate) return shown;
  return shown.split(/(?<=\s)/).map((word, i) => <span key={i}>{word}</span>);
}
