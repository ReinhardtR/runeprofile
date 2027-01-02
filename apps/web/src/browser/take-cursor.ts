import { Effect } from "effect";
import { Component, Mount } from "effect/ui";

/**
 * Also does what `autofocus` asks: Firefox only does that when it loads a page,
 * and not for a field that comes later.
 *
 * Puts the cursor behind what a field starts with. Not where a finger does the
 * work: there it brings up the keyboard, over what was found.
 */
export const TakeCursor = Mount.make(
  "TakeCursor",
  {},
  (field: HTMLInputElement) =>
    Effect.sync(() => {
      const end = field.value.length;
      const isMouse = window.matchMedia("(pointer: fine)").matches;
      if (field.autofocus || (end > 0 && isMouse)) {
        field.focus({ preventScroll: true });
        field.setSelectionRange(end, end);
      }
      return Component.noop;
    }),
);
