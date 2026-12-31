import { AiKeys } from "@/components/ai-keys";
import { LogOutButton } from "@/components/log-out-button";
import { OutfitPicker } from "@/components/outfit-picker";
import { ProfileCard } from "@/components/profile-card";
import { readProfile } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";
import { redirect } from "next/navigation";

export default async function SettingsPage() {
  const supabase = await supabaseServer();
  const [profile, { data }] = await Promise.all([
    readProfile(supabase),
    supabase.auth.getClaims(),
  ]);
  if (!profile) redirect("/welcome");

  return (
    <main className="settings">
      <h1>Settings</h1>
      <h2>Profile</h2>
      <ProfileCard initial={profile} email={data?.claims.email ?? ""} />
      <h2>Robot outfit</h2>
      <OutfitPicker />
      <h2 id="muse">Muse and AI assistants</h2>
      <AiKeys />
      <LogOutButton />
    </main>
  );
}
