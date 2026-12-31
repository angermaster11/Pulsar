"use client";

import { ProfileForm } from "@/components/profile-form";

export function WelcomeForm() {
  return (
    <ProfileForm submitLabel="Continue" onSaved={() => window.location.assign("/app/notes")} />
  );
}
