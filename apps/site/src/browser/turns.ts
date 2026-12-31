import { Effect } from "effect";

/**
 * One line for the whole page, so it can't be anywhere else. The server draws
 * without it.
 */
let turn = Promise.resolve();

/** Ends in a task of its own, after everyone who asked before. */
export const nextTurn = () =>
  (turn = turn.then(() => Effect.runPromise(Effect.yieldNow)));
