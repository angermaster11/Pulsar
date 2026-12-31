"use client";

import { api } from "@/lib/client";
import { saveEverything } from "@/lib/note-saver";
import { LogoutIcon } from "./icons";
import { useWorkspace } from "./workspace";

export function LogOutButton() {
  const { report } = useWorkspace();

  async function logOut() {
    if (!(await saveEverything())) {
      return report(new Error("Some changes are not saved yet, so you are still logged in"));
    }
    try {
      await api("POST", "/api/auth/logout");
      window.location.assign("/");
    } catch (error) {
      report(error);
    }
  }

  return (
    <button className="button log-out" onClick={logOut}><LogoutIcon /> Log out</button>
  );
}
