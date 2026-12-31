import type { MouseEvent, PointerEvent } from "react";

// Dismiss a modal <dialog> only when the press both started and ended on its backdrop,
// so a text selection or drag that ends outside the panel never closes it.
const pressed = new WeakSet<EventTarget>();
export const backdropDismiss = (dismiss: (event: MouseEvent) => void) => ({
  onPointerDown: (event: PointerEvent) => {
    if (event.target === event.currentTarget) pressed.add(event.currentTarget);
    else pressed.delete(event.currentTarget);
  },
  onClick: (event: MouseEvent) => {
    if (pressed.delete(event.currentTarget) && event.target === event.currentTarget) dismiss(event);
  },
});
