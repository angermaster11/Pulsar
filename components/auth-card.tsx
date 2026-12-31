"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/client";
import { PulseIcon } from "./icons";
import { PulsarStar } from "./pulsar-star";

const TEXT = {
  login: {
    title: "Log in", busy: "Logging in…",
    question: "First time here?", other: "Create your account", otherHref: "/signup",
  },
  signup: {
    title: "Create account", busy: "Creating account…",
    question: "Already have an account?", other: "Log in", otherHref: "/login",
  },
};

export function AuthCard({ mode, notice }: { mode: "login" | "signup"; notice?: string }) {
  const text = TEXT[mode];
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    setBusy(true);
    setError("");
    try {
      const result = await api<{ confirm_email: boolean } | undefined>(
        "POST", `/api/auth/${mode}`, { email, password: form.get("password") },
      );
      if (result?.confirm_email) setSentTo(email);
      else window.location.assign("/app/notes");
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="center-page">
      <PulsarStar className="login-star" centered />
      <div className="glass login-card">
        <Link href="/" className="wordmark"><PulseIcon size={20} /> Pulsar</Link>
        {sentTo ? (
          <>
            <h1>Check your email</h1>
            <p role="status">Open the link we sent to {sentTo} to finish creating your account.</p>
          </>
        ) : (
          <>
            <h1>{text.title}</h1>
            {notice && <p className="auth-notice" role="status">{notice}</p>}
            {/* method="post" keeps the password out of the URL if JavaScript is not ready. */}
            <form method="post" onSubmit={submit} className="login-form">
              <label>
                Email
                <input name="email" type="email" autoComplete="username" required autoFocus />
              </label>
              <label>
                {mode === "signup" ? "Password (at least 8 characters)" : "Password"}
                <input
                  name="password"
                  type="password"
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  minLength={mode === "signup" ? 8 : undefined}
                  required
                />
              </label>
              <p role="alert" className="form-error">{error}</p>
              <button className="button button-primary" disabled={busy}>
                {busy ? text.busy : text.title}
              </button>
            </form>
            <p className="auth-switch">
              {text.question} <Link href={text.otherHref}>{text.other}</Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
