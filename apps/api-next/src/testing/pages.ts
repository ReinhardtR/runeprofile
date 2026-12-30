import { Effect } from "effect";

import type { Page } from "../paging/Page.ts";

/** Reads page after page in both directions, two at a time. */
export const readBothWays = Effect.fnUntraced(function* <A, E, R>(
  read: (query: {
    readonly cursor?: string;
    readonly direction: "next" | "prev";
    readonly limit: number;
  }) => Effect.Effect<Page<A>, E, R>,
  nameOf: (row: A) => string,
) {
  const there: Array<ReadonlyArray<string>> = [];
  let page = yield* read({ direction: "next", limit: 2 });
  there.push(page.rows.map(nameOf));
  while (page.nextCursor !== null) {
    page = yield* read({
      cursor: page.nextCursor,
      direction: "next",
      limit: 2,
    });
    there.push(page.rows.map(nameOf));
  }
  const back = [page.rows.map(nameOf)];
  while (page.prevCursor !== null) {
    page = yield* read({
      cursor: page.prevCursor,
      direction: "prev",
      limit: 2,
    });
    back.unshift(page.rows.map(nameOf));
  }
  return { there, back };
});
