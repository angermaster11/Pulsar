import { useEffect, type RefObject } from "react";

/**
 * Calls onClose on a press outside the popup's parent element. The parent also
 * holds the button that opens the popup, so that button can still toggle it.
 */
export function useCloseOutside(popup: RefObject<HTMLElement | null>, onClose: () => void) {
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!popup.current?.parentElement?.contains(event.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [popup, onClose]);
}
