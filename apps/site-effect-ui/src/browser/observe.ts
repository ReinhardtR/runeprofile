import { Effect, Queue, Stream } from "effect";

/** Runs right away and whenever the element's size changes. */
export const observeSize = (node: Element, onResize: () => void) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const observer = new ResizeObserver(onResize);
      observer.observe(node);
      return observer;
    }),
    (observer) => Effect.sync(() => observer.disconnect()),
  );

/** Whether the element is on screen, now and from then on. */
export const onScreen = (node: Element) =>
  Stream.callback<boolean>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const observer = new IntersectionObserver((entries) => {
          for (const { isIntersecting } of entries)
            Queue.offerUnsafe(queue, isIntersecting);
        });
        observer.observe(node);
        return observer;
      }),
      (observer) => Effect.sync(() => observer.disconnect()),
    ),
  );
