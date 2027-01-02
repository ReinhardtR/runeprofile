import { Effect } from "effect";
import { Component, Mount } from "effect/ui";

/** Of the list, the one that is open. */
export const OPEN_ROW = "[data-row] [aria-current=true]";

/**
 * Who decides what is open loses the button they pressed. They go on in the
 * list, at what took its place: there, a key that is held decides nothing.
 */
export const GoOnInList = Mount.make("GoOnInList", {}, (open: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      let wasInside = false;
      const onFocus = ({ target }: FocusEvent) => {
        wasInside = target instanceof Node && open.contains(target);
      };
      const changes = new MutationObserver(() => {
        if (!wasInside || document.activeElement !== document.body) return;
        document
          .querySelector<HTMLElement>(OPEN_ROW)
          ?.focus({ preventScroll: true });
      });
      changes.observe(open, { childList: true });
      document.addEventListener("focusin", onFocus);
      return () => {
        changes.disconnect();
        document.removeEventListener("focusin", onFocus);
      };
    }),
    (stop) => Effect.sync(stop),
  ).pipe(Effect.as(Component.noop)),
);
