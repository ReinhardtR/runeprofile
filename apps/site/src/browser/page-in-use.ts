import { Effect, Stream } from "effect";

const isInUse = () =>
  navigator.onLine && document.visibilityState === "visible";

/** Waits while the page is offline or in a hidden tab. */
export const pageInUse = Effect.suspend(() =>
  Stream.fromEventListener(window, "online").pipe(
    Stream.merge(Stream.fromEventListener(document, "visibilitychange")),
    Stream.map(isInUse),
    Stream.prepend([isInUse()]),
    Stream.filter((inUse) => inUse),
    Stream.take(1),
    Stream.runDrain,
  ),
);
