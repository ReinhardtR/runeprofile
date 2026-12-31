import { Effect, Function, Stream } from "effect";
import { HtmlMount } from "effect/ui/html";

import { rememberPresses } from "./early-press.ts";

/**
 * Ends once someone scrolls close to an element of the page the server sent.
 * Right away when it isn't there, so on the server too.
 */
export const whenNear = (id: string, margin: string) => {
  const element = globalThis.document?.getElementById(id);
  if (!element) return Promise.resolve();
  rememberPresses(element);
  return HtmlMount.onScreen(element, { rootMargin: margin }).pipe(
    Stream.filter(Function.identity),
    Stream.take(1),
    Stream.runDrain,
    Effect.runPromise,
  );
};
