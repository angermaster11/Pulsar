"use client";

import { Agent } from "@/components/agent";
import { useWorkspace } from "@/components/workspace";

// Asks the server for nothing, so that it opens at once.
export default function HomeTab() {
  return <Agent name={useWorkspace().name} />;
}
