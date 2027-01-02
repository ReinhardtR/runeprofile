import type { Component } from "effect/ui";

import { lazyPart } from "./lazy-part.ts";
import { nextTurn } from "./turns.ts";

/**
 * Takes over its part of what the server sent in a task of its own. The page
 * can answer a tap between two of them, which matters on a slow phone. `id` is
 * of an element around it: without it the browser draws everything at once.
 */
export const inTurn = <const C extends Component.Mountable.Any>(
  id: string,
  component: C,
) =>
  lazyPart(component.definition.name, () =>
    (globalThis.document?.getElementById(id)
      ? nextTurn()
      : Promise.resolve()
    ).then(() => component),
  );
