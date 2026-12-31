import { Effect } from "effect";
import { Component } from "effect/ui";

let turn = Promise.resolve();

/** Ends in a task of its own, after everyone who asked before. */
export const nextTurn = () =>
  (turn = turn.then(() => Effect.runPromise(Effect.yieldNow)));

/**
 * Takes over its part of what the server sent in a task of its own. The page
 * can answer a tap between two of them, which matters on a slow phone. `id` is
 * of an element around it: without it the browser draws everything at once.
 */
export const inTurn = <const C extends Component.Mountable.Any>(
  id: string,
  component: C,
) =>
  Component.lazy(component.definition.name, () =>
    (globalThis.document?.getElementById(id)
      ? nextTurn()
      : Promise.resolve()
    ).then(() => component),
  );
