import { PulseIcon } from "@/components/icons";

/** Shown at once when you change tabs, while the page is on its way. */
export default function Loading() {
  return <main className="page-loading" role="status" aria-label="Loading"><PulseIcon size={30} /></main>;
}
