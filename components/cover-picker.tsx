"use client";

import { useRef } from "react";
import { COVERS } from "@/lib/covers";
import { useCloseOutside } from "./use-close-outside";

export function CoverPicker({
  current, uploading, onPick, onUpload, onClose,
}: {
  current: string | null;
  uploading: boolean;
  onPick: (preset: string) => void;
  onUpload: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useCloseOutside(ref, onClose);

  return (
    <div
      ref={ref}
      className="popup cover-picker"
      role="dialog"
      aria-label="Choose a cover"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
    >
      <div className="cover-grid">
        {Object.entries(COVERS).map(([name, { label, background }], index) => (
          <button
            key={name}
            autoFocus={index === 0}
            aria-pressed={name === current}
            onClick={() => onPick(name)}
          >
            <span style={{ background }} />
            {label}
          </button>
        ))}
      </div>
      <button className="button" onClick={onUpload} disabled={uploading}>
        {uploading ? "Uploading…" : "Upload your own image"}
      </button>
    </div>
  );
}
