import { useEffect, useRef } from "react";
import type { Item } from "./items";

export type Menu = { item: Item; left: number; top: number };
type Action = { label: string; danger?: boolean; run: () => void };

/** The actions for a folder, note or file, at the pointer. */
export function ItemMenu({ menu, actions, onClose }: { menu: Menu; actions: Action[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // A popover sits above everything and closes on Escape or an outside click.
    const element = ref.current!;
    element.showPopover();
    const { width, height } = element.getBoundingClientRect();
    element.style.left = `${Math.min(menu.left, window.innerWidth - width - 8)}px`;
    element.style.top = `${Math.min(menu.top, window.innerHeight - height - 8)}px`;
    element.querySelector("button")?.focus();
  }, [menu]);

  return (
    <div
      ref={ref}
      popover="auto"
      role="menu"
      className="popup item-menu"
      onToggle={(event) => {
        if (event.newState === "closed") onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const buttons = [...event.currentTarget.querySelectorAll("button")];
        const step = event.key === "ArrowDown" ? 1 : -1;
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(index + step + buttons.length) % buttons.length].focus();
      }}
    >
      {actions.map((action) => (
        <button
          key={action.label}
          role="menuitem"
          className="popup-item"
          data-danger={action.danger}
          onClick={() => {
            onClose();
            action.run();
          }}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}
