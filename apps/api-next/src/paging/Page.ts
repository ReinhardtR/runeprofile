import { Array, Effect, Schema } from "effect";

import type { Direction } from "@runeprofile/contract/Paging";
import { InvalidCursor } from "@runeprofile/contract/site/Errors";

/** As it comes in. An empty cursor is none. */
export interface PageQuery {
  readonly cursor?: string;
  readonly direction: Direction;
  readonly limit: number;
}

export interface PageRequest<Cursor> {
  readonly cursor: Cursor | null;
  readonly direction: Direction;
  readonly limit: number;
}

export interface Page<A> {
  readonly rows: ReadonlyArray<A>;
  readonly nextCursor: string | null;
  readonly prevCursor: string | null;
  readonly hasMore: boolean;
  readonly hasPrev: boolean;
}

/**
 * Reads one page of a list. `query` gets a limit that is one higher, which tells
 * if there is more, and gives the rows nearest to the cursor first.
 */
export const readPage = <Cursor, A, R>(options: {
  readonly schema: Schema.Codec<Cursor, string>;
  readonly query: (
    request: PageRequest<Cursor>,
  ) => Effect.Effect<ReadonlyArray<A>, never, R>;
  readonly cursorOf: (row: A) => Cursor;
}) => {
  const decode = Schema.decodeEffect(options.schema);
  const encode = Schema.encodeEffect(options.schema);

  return Effect.fnUntraced(function* ({
    cursor: text = "",
    direction,
    limit,
  }: PageQuery) {
    const cursor =
      text === ""
        ? null
        : yield* decode(text).pipe(Effect.mapError(() => new InvalidCursor()));

    const found = yield* options.query({ cursor, direction, limit: limit + 1 });
    const nearest = Array.take(found, limit);
    const rows = direction === "next" ? nearest : Array.reverse(nearest);

    const isFull = found.length > limit;
    const hasMore = direction === "next" ? isFull : cursor !== null;
    const hasPrev = direction === "next" ? cursor !== null : isFull;

    const cursorAt = (row: A | undefined) =>
      row === undefined
        ? Effect.succeed(null)
        : encode(options.cursorOf(row)).pipe(Effect.orDie);

    return {
      rows,
      nextCursor: hasMore ? yield* cursorAt(rows.at(-1)) : null,
      prevCursor: hasPrev ? yield* cursorAt(rows[0]) : null,
      hasMore,
      hasPrev,
    } satisfies Page<A>;
  });
};
