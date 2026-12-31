import { Effect } from "effect";
import { Mount } from "effect/ui";

let pressed: HTMLButtonElement | null = null;

/** For a part that waits for its code: Effect drops the clicks on it. */
export const rememberPress = (part: HTMLElement) =>
  part.addEventListener("click", ({ target }) => {
    pressed = target instanceof Element ? target.closest("button") : null;
  });

/** Presses the last button again, if that was in this part of the page. */
export const PressAgain = Mount.make(
  "PressAgain",
  {},
  Effect.fnUntraced(function* (part: HTMLElement) {
    // What is in the part has to be there too.
    yield* Effect.yieldNow;
    if (pressed && part.contains(pressed)) pressed.click();
    return yield* Effect.never;
  }),
);
