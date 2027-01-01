import { Effect } from "effect";
import { Component, Mount } from "effect/ui";

/**
 * Puts the cursor behind what a field starts with. Not where a finger does the
 * work: there it brings up the keyboard, over what was found.
 */
export const TakeCursor = Mount.make(
  "TakeCursor",
  {},
  (field: HTMLInputElement) =>
    Effect.sync(() => {
      const end = field.value.length;
      if (end > 0 && window.matchMedia("(pointer: fine)").matches) {
        field.focus({ preventScroll: true });
        field.setSelectionRange(end, end);
      }
      return Component.noop;
    }),
);
