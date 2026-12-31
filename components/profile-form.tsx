"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/lib/client";
import type { Profile } from "@/lib/types";

export function ProfileForm({
  profile, submitLabel, onSaved, children,
}: {
  profile?: Profile;
  submitLabel: string;
  onSaved: (profile: Profile) => void;
  /** Extra buttons beside the submit button. */
  children?: ReactNode;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      onSaved(await api<Profile>("PUT", "/api/profile", values));
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className="login-form">
      <label>
        Name
        <input name="name" autoComplete="name" maxLength={100} defaultValue={profile?.name} required autoFocus />
      </label>
      <label>
        Date of birth
        <input
          name="birth_date"
          type="date"
          autoComplete="bday"
          min="1900-01-01"
          defaultValue={profile?.birth_date}
          required
        />
      </label>
      <label>
        What are you studying? (optional)
        <input name="studying" maxLength={200} defaultValue={profile?.studying} />
      </label>
      <label>
        What is your goal? (optional)
        <textarea name="goal" rows={3} maxLength={500} defaultValue={profile?.goal} />
      </label>
      <p role="alert" className="form-error">{error}</p>
      <div className="form-actions">
        <button className="button button-primary" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </button>
        {children}
      </div>
    </form>
  );
}
