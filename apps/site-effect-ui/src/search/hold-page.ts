import { Effect } from "effect";
import { Mount } from "effect/ui";

/** Keeps the page behind a dialog where it is, and as wide as it was. */
export const HoldPage = Mount.make("HoldPage", {}, () =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const { style, clientWidth } = document.documentElement;
      const { overflow, scrollbarGutter } = style;
      const hasScrollbar = window.innerWidth > clientWidth;
      style.overflow = "hidden";
      if (hasScrollbar) style.scrollbarGutter = "stable";
      return { overflow, scrollbarGutter };
    }),
    (before) =>
      Effect.sync(() => {
        Object.assign(document.documentElement.style, before);
      }),
  ).pipe(Effect.andThen(Effect.never)),
);
