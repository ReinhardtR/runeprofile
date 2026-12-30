import { Effect } from "effect";

/**
 * For a query. When the database is down, or a row isn't what we expect, no
 * caller can do anything about it, so it isn't in their types either.
 */
export const orDie =
  <Request, A, E, R>(query: (request: Request) => Effect.Effect<A, E, R>) =>
  (request: Request): Effect.Effect<A, never, R> =>
    Effect.orDie(query(request));
