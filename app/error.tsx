"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="center-page">
      <div className="glass message-card">
        <h1>Pulsar could not load your data</h1>
        <p>
          Check your connection. If it keeps happening, open the Supabase dashboard: free
          projects pause after a week without use and have to be resumed there.
        </p>
        <button className="button button-primary" onClick={reset}>Try again</button>
      </div>
    </main>
  );
}
