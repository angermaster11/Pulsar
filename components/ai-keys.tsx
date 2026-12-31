"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { TaskReport } from "@/lib/assistant";
import { api } from "@/lib/client";
import type { AiKey } from "@/lib/types";
import { MuseState } from "./muse-tasks";
import { useWorkspace } from "./workspace";

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

const messageForMuse = (origin: string) => `Connect to my study app Pulsar and take the tasks I give you through it.

1. If you already have a connector to Pulsar, use it and go to step 2. Otherwise make a custom connector to the MCP server ${origin}/api/mcp (streamable HTTP). It needs the header "Authorization: Bearer <my Pulsar key>". Ask me for the key and store it as a secret.
2. Make a hook: a small script without AI that sends GET ${origin}/api/mcp/tasks with the same header every 60 seconds. It answers {"waiting": <number>}. When the number is 0 or the request fails, stop there and do not wake yourself. When it is above 0, wake yourself.
3. When you wake: call get_tasks, do each task, and call finish_task for each with a short answer that can be read aloud. For a PDF: make it, call create_file_upload, upload it, call finish_file_upload, and give its file_id to finish_task.
4. If you cannot do a task, call finish_task with the outcome failed and say why. If something is unclear, use the outcome question.
5. When I ask through Pulsar for a reminder, set it with your own reminders, and call send_message when it is due.
If you cannot make a hook, use a recurring task at the shortest interval you allow, and tell me the interval. Then test it once and tell me whether it works.`;

/** Connects Muse in three steps, and below them the keys of all assistants. */
export function AiKeys() {
  const { report } = useWorkspace();
  const [keys, setKeys] = useState<AiKey[] | null>(null);
  const [error, setError] = useState("");
  const [newKey, setNewKey] = useState<{ key: string; muse: boolean } | null>(null);
  const [creating, setCreating] = useState(false);
  const [origin, setOrigin] = useState("");
  const [muse, setMuse] = useState<TaskReport["muse"] | null>(null);
  const [museProblem, setMuseProblem] = useState("");

  const load = useCallback(() => {
    setError("");
    api<AiKey[]>("GET", "/api/ai-keys").then(setKeys, (problem: Error) => setError(problem.message));
  }, []);
  useEffect(() => {
    setOrigin(window.location.origin);
    load();
    // Shows by itself when Muse starts to look for tasks.
    const look = () => {
      if (document.visibilityState !== "visible") return;
      api<TaskReport>("GET", "/api/agent/tasks").then(({ muse }) => { setMuse(muse); setMuseProblem(""); }, (problem: Error) => setMuseProblem(problem.message));
    };
    look();
    const timer = setInterval(look, 5000);
    return () => clearInterval(timer);
  }, [load]);

  async function create(name: string, muse = false) {
    setCreating(true);
    try {
      const { key, ...created } = await api<AiKey & { key: string }>("POST", "/api/ai-keys", { name });
      setNewKey({ key, muse });
      setKeys((all) => [...(all ?? []), created]);
    } catch (problem) {
      report(problem);
    } finally {
      setCreating(false);
    }
  }

  async function revoke(id: string) {
    try {
      await api("DELETE", `/api/ai-keys/${id}`);
      setKeys((all) => (all ?? []).filter((key) => key.id !== id));
      setNewKey(null);
    } catch (problem) {
      report(problem);
    }
  }

  const isLocal = /\/\/(localhost|127\.)/.test(origin);
  const hasKey = (keys?.length ?? 0) > 0;
  const museKey = newKey?.muse ? newKey.key : "";
  const running = muse !== null && !muse.away;

  return (
    <>
      <div className="glass profile muse-setup">
        <header>
          <div>
            <h3>Give work to Muse by voice</h3>
            <p>“Muse ko bolo iska PDF bana de.” Muse does it and Pulsar tells you.</p>
          </div>
          {muse && <MuseState {...muse} />}
        </header>
        {(error || museProblem) && (
          <p className="setup-note" role="alert">
            {error || museProblem}. {error && <button className="link-button" onClick={load}>Try again</button>}
          </p>
        )}
        <ol>
          <Step
            number={1} done={hasKey} title={hasKey ? "Key created" : "Create a key"}
            text={museKey ? "Copy it now. It is not shown again. Give it to Muse when it asks." : hasKey ? "Muse uses it to open your Pulsar. Lost it? Make a new one." : "Muse needs it to open your Pulsar."}
          >
            {museKey ? <CopyButton label="Copy key" value={museKey} primary />
              : keys && (
                <button className={hasKey ? "button" : "button button-primary"} disabled={creating} onClick={() => create("Muse", true)}>
                  {hasKey ? "New key" : "Create key"}
                </button>
              )}
            {museKey && <code className="setup-key">{museKey}</code>}
          </Step>
          <Step
            number={2} done={running} title="Send Muse the setup message"
            text="Paste it into your chat with Muse. It tells Muse how to look for your tasks every minute."
          >
            <CopyButton label="Copy message" value={messageForMuse(origin)} primary={hasKey && !running} disabled={isLocal} />
            {isLocal ? (
              <p className="setup-note">Muse cannot reach this computer. Open Pulsar at its online address first, then copy the message there.</p>
            ) : (
              <details>
                <summary>Read the message</summary>
                <pre>{messageForMuse(origin)}</pre>
              </details>
            )}
          </Step>
          <Step
            number={3} done={running} title={running ? "Muse is looking for tasks" : "Wait for Muse"}
            text={running ? "All set. Give it something to do from Home." : "This turns green by itself, about a minute after Muse has set it up."}
          />
        </ol>
      </div>

      <details className="glass profile ai-keys">
        <summary>Keys and other assistants</summary>
        <p>
          An assistant with a key can read, search, create and edit your notes and folders, and
          add and read PDF and PowerPoint files. It cannot delete anything, and it cannot see your profile.
        </p>
        <div className="copy-field">
          <span>Server address</span>
          <code>{origin}/api/mcp</code>
          <CopyButton label="Copy" value={`${origin}/api/mcp`} small />
        </div>
        {hasKey && (
          <ul>
            {keys!.map((key) => (
              <li key={key.id}>
                <div>
                  {key.name}
                  <span className="ai-hint">
                    {key.last_used_at ? `Last used ${formatDate(key.last_used_at)}` : "Not used yet"}
                  </span>
                </div>
                <button className="button button-small" aria-label={`Revoke ${key.name}`} onClick={() => revoke(key.id)}>
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="login-form ai-create"
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            void create(String(new FormData(event.currentTarget).get("name")));
          }}
        >
          <label>
            Key for another assistant
            <input name="name" placeholder="Its name" maxLength={60} required />
          </label>
          <button className="button" disabled={creating}>Create key</button>
        </form>
        {newKey && !newKey.muse && (
          <div className="copy-field" role="status">
            <span>Your new key. Copy it now, it is not shown again.</span>
            <code>{newKey.key}</code>
            <CopyButton label="Copy" value={newKey.key} small />
          </div>
        )}
      </details>
    </>
  );
}

function Step({ number, done, title, text, children }: {
  number: number; done: boolean; title: string; text: string; children?: ReactNode;
}) {
  return (
    <li data-done={done}>
      <span className="setup-number" aria-hidden="true">{done ? "✓" : number}</span>
      <div>
        <h4>{title}</h4>
        <p>{text}</p>
      </div>
      {children}
    </li>
  );
}

function CopyButton({ label, value, primary = false, small = false, disabled = false }: {
  label: string; value: string; primary?: boolean; small?: boolean; disabled?: boolean;
}) {
  const { report } = useWorkspace();
  const [copied, setCopied] = useState(false);
  return (
    <button
      className={`button${primary ? " button-primary" : ""}${small ? " button-small" : ""}`}
      disabled={disabled}
      onClick={() =>
        navigator.clipboard.writeText(value).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          },
          () => report(new Error("Could not copy. Select the text and copy it yourself")),
        )
      }
    >
      {copied ? "Copied" : label}
    </button>
  );
}
