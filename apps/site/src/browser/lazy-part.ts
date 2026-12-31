import { Effect } from "effect";
import { Component } from "effect/ui";

const parts: Array<{ readonly preload: () => Promise<void> }> = [];

/** A component whose code the browser loads once it's needed. */
export const lazyPart: typeof Component.lazy = (name, load) => {
  const part = Component.lazy(name, load);
  if (import.meta.env.SSR) parts.push(part);
  return part;
};

/**
 * For the start of the server. On Cloudflare a request can't wait for what
 * another one is loading: it fails, or gets a page without that part.
 */
export const loadEveryPart = Effect.gen(function* () {
  // Their code adds the parts in it to the end.
  for (const part of parts) yield* Effect.promise(part.preload);
});
