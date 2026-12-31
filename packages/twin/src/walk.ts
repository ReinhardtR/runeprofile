import { Effect, Predicate, Schema } from "effect";

import type { Answer } from "./side.ts";
import { Twin } from "./twin.ts";

const Cursor = Schema.NullOr(Schema.String);

/** Not every feed goes back. */
const cursorOf = ({ body }: Answer, direction: "next" | "prev") => {
  const name = `${direction}Cursor`;
  return Predicate.isReadonlyObject(body) && name in body
    ? Schema.decodeUnknownSync(Cursor)(body[name])
    : null;
};

/** Some pages forwards, and then back to the first. */
export const walk = Effect.fnUntraced(function* (
  kind: string,
  path: string,
  pages: number,
) {
  const twin = yield* Twin;
  /** Each side follows its own links: they are written differently. */
  const turn = (direction: "next" | "prev") =>
    twin.get(kind, (previous) => {
      const cursor = encodeURIComponent(cursorOf(previous, direction) ?? "");
      return `${path}&direction=${direction}&cursor=${cursor}`;
    });

  let page = yield* twin.get(kind, path);
  for (let i = 1; i < pages && cursorOf(page, "next") !== null; i++) {
    page = yield* turn("next");
  }
  while (cursorOf(page, "prev") !== null) page = yield* turn("prev");
});
