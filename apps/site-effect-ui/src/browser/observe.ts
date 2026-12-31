import { Effect } from "effect";

/**
 * Runs right away and whenever the element's size changes, before the browser
 * paints. `HtmlMount.size` reports it a moment later.
 */
export const observeSize = (node: Element, onResize: () => void) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const observer = new ResizeObserver(onResize);
      observer.observe(node);
      return observer;
    }),
    (observer) => Effect.sync(() => observer.disconnect()),
  );
