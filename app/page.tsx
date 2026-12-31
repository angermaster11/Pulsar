import Link from "next/link";
import { PulseIcon } from "@/components/icons";
import { PulsarStar } from "@/components/pulsar-star";

const COMMANDS = [
  ["Heading 1", "/h1"], ["Code block", "/code"], ["Image", "/image"], ["Bullet list", "/bullet"], ["Quote", "/quote"],
];

const DAYS = [
  { date: "14 March", weekday: "Sunday", created: ["Shortest paths"], edited: ["Graphs, from the start"] },
  { date: "21 February", weekday: "Sunday", created: ["Graphs, from the start", "Queues"], edited: ["Big O"] },
];

export default function Landing() {
  return (
    <main>
      <section className="landing">
        <PulsarStar className="landing-star" />
        <p className="wordmark"><PulseIcon size={20} /> Pulsar</p>
        <div className="landing-copy">
          <h1>Pick up where you left off.</h1>
          <p>
            Your notes in one place, and a record of every day you studied. After a
            break, you can see exactly where to start again.
          </p>
          <Link href="/login" className="button button-primary button-large">Get started</Link>
        </div>
      </section>

      <section className="statement reveal">
        <h2>A two-week break should not cost you two months.</h2>
        <p>
          You stop, and the thread is gone: which note, which topic, what came
          next. Pulsar holds on to it until you are back.
        </p>
      </section>

      <section className="feature">
        <div className="feature-copy reveal">
          <h2>Type a slash. Keep thinking.</h2>
          <p>
            Headings, code with highlighting, images, lists and quotes are one
            keystroke away. Put notes in folders, and folders in folders.
            Everything saves as you type.
          </p>
        </div>
        <div className="glass demo demo-note reveal" aria-hidden="true">
          <p className="demo-title">Shortest paths</p>
          <p>Always settle the closest node next, then relax its edges.</p>
          <pre>
            <i className="hljs-keyword">while</i> queue:{"\n"}
            {"    "}dist, node = heappop(queue){"\n"}
            {"    "}<i className="hljs-keyword">if</i> node <i className="hljs-keyword">in</i> done: <i className="hljs-keyword">continue</i>{"\n"}
            {"    "}done.add(node)  <i className="hljs-comment"># settled for good</i>
          </pre>
          <p>/<span className="demo-caret" /></p>
          <div className="popup demo-menu">
            {COMMANDS.map(([label, hint], index) => (
              <div key={hint} className="popup-item" aria-selected={index === 0}>
                <span className="item-label">{label}</span>
                <span className="item-hint">{hint}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="feature feature-flipped">
        <div className="feature-copy reveal">
          <h2>Every day keeps its own record.</h2>
          <p>
            Pulsar lists what you wrote, changed and added each day, without
            you doing anything. Open the last one and carry on from there.
          </p>
        </div>
        <div className="demo-days reveal" aria-hidden="true">
          {DAYS.map((day) => (
            <div key={day.date} className="glass demo">
              <p className="demo-date">{day.date} <span>{day.weekday}</span></p>
              <p className="demo-label">Notes created</p>
              {day.created.map((title) => <p key={title}>{title}</p>)}
              <p className="demo-label">Notes edited</p>
              {day.edited.map((title) => <p key={title}>{title}</p>)}
            </div>
          ))}
        </div>
      </section>

      <section className="closing">
        <PulsarStar className="landing-star" centered />
        <div className="closing-copy reveal">
          <h2>Start with one note.</h2>
          <Link href="/login" className="button button-primary button-large">Get started</Link>
        </div>
      </section>
    </main>
  );
}
