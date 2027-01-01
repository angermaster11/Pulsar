import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { TopBar } from "@/components/top-bar";
import { VoiceBar } from "@/components/voice-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { readProfile, readTree, userId } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";

// What Supabase answers when a table or a column does not exist.
const NOT_MIGRATED = ["PGRST205", "42703"];

function DatabaseNotReady() {
  return (
    <main className="center-page">
      <div className="glass message-card">
        <h1>One setup step is left</h1>
        <p>
          Your database is missing a table or a column. In the Supabase SQL Editor, run the files in
          supabase/migrations that you have not run yet, then reload this page.
        </p>
      </div>
    </main>
  );
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const supabase = await supabaseServer();
  if (!(await userId(supabase))) redirect("/login");

  let data;
  try {
    data = await Promise.all([readProfile(supabase), readTree(supabase)]);
  } catch (error) {
    if (NOT_MIGRATED.includes((error as { code?: string }).code ?? "")) return <DatabaseNotReady />;
    throw error;
  }
  const [profile, tree] = data;
  if (!profile) redirect("/welcome");

  return (
    <WorkspaceProvider initial={tree} name={profile.name}>
      <div className="shell">
        <TopBar />
        {children}
      </div>
      <VoiceBar />
    </WorkspaceProvider>
  );
}
