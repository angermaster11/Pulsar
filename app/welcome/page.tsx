import { redirect } from "next/navigation";
import { PulsarStar } from "@/components/pulsar-star";
import { readProfile, userId } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase-server";
import { WelcomeForm } from "./welcome-form";

// Shown once, after sign-up. The app sends you here until a profile exists.
export default async function WelcomePage() {
  const supabase = await supabaseServer();
  if (!(await userId(supabase))) redirect("/login");
  if (await readProfile(supabase)) redirect("/app/notes");

  return (
    <main className="center-page">
      <PulsarStar className="login-star" centered />
      <div className="glass login-card">
        <h1>About you</h1>
        <WelcomeForm />
      </div>
    </main>
  );
}
