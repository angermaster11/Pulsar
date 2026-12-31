"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Profile } from "@/lib/types";
import { ProfileForm } from "./profile-form";

function ageOn(today: Date, birthDate: string) {
  const [year, month, day] = birthDate.split("-").map(Number);
  const hadBirthday =
    today.getMonth() + 1 > month || (today.getMonth() + 1 === month && today.getDate() >= day);
  return today.getFullYear() - year - (hadBirthday ? 0 : 1);
}

export function ProfileCard({ initial, email }: { initial: Profile; email: string }) {
  const router = useRouter();
  const [profile, setProfile] = useState(initial);
  const [editing, setEditing] = useState(false);
  // Worked out in the browser, whose date can differ from the server's.
  const [age, setAge] = useState("");
  useEffect(() => setAge(String(ageOn(new Date(), profile.birth_date))), [profile.birth_date]);

  if (editing) {
    return (
      <div className="glass profile">
        <ProfileForm
          profile={profile}
          submitLabel="Save"
          onSaved={(saved) => {
            setProfile(saved);
            setEditing(false);
            router.refresh();
          }}
        >
          <button type="button" className="button" onClick={() => setEditing(false)}>Cancel</button>
        </ProfileForm>
      </div>
    );
  }

  const rows = [
    ["Name", profile.name],
    ["Age", age],
    ["Email", email],
    ["Studying", profile.studying || "Not added"],
    ["Goal", profile.goal || "Not added"],
  ];
  return (
    <div className="glass profile">
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <button className="button" onClick={() => setEditing(true)}>Edit profile</button>
    </div>
  );
}
