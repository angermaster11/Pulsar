import { useEffect, useRef } from "react";

export function RenameInput({ name, onDone }: { name: string; onDone: (value: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);
  useEffect(() => ref.current?.select(), []);
  return (
    <input
      ref={ref}
      className="tree-rename"
      aria-label="New name"
      defaultValue={name}
      maxLength={200}
      autoFocus
      onBlur={(event) => onDone(cancelled.current ? name : event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Escape") cancelled.current = true;
        if (event.key === "Escape" || event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}
