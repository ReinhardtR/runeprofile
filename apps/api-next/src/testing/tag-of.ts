import { Effect } from "effect";

/** What kind of failure it ends with. */
export const tagOf = <A, E extends { readonly _tag: string }, R>(
  effect: Effect.Effect<A, E, R>,
) => Effect.map(Effect.flip(effect), ({ _tag }) => _tag);
