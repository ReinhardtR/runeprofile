import { Effect, Predicate, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { type Sides, Twin } from "./Twin.ts";
import type { Answer } from "./differences.ts";

const Cursors = Schema.Struct({
  nextCursor: Schema.NullOr(Schema.String),
  prevCursor: Schema.NullOr(Schema.String),
});

const cursorOf = ({ body }: Answer, direction: "next" | "prev") =>
  Predicate.isReadonlyObject(body) && "nextCursor" in body
    ? Schema.decodeUnknownSync(Cursors)(body)[`${direction}Cursor`]
    : null;

/** Some pages forwards, and then back to the first. */
const walk = Effect.fnUntraced(function* (
  kind: string,
  path: string,
  pages: number,
) {
  const twin = yield* Twin;
  const turn = (from: Sides<Answer>, direction: "next" | "prev") => {
    const before = cursorOf(from.before, direction);
    const after = cursorOf(from.after, direction);
    const to = (cursor: string) =>
      `${path}&direction=${direction}&cursor=${encodeURIComponent(cursor)}`;
    return before === null || after === null
      ? Effect.succeed(null)
      : twin.get(kind, { before: to(before), after: to(after) });
  };

  let page = yield* twin.get(kind, path);
  for (let i = 1; i < pages; i++) {
    const next = yield* turn(page, "next");
    if (next === null) break;
    page = next;
  }
  for (;;) {
    const previous = yield* turn(page, "prev");
    if (previous === null) break;
    page = previous;
  }
});

const visitClan = Effect.fnUntraced(function* (clan: string) {
  const twin = yield* Twin;
  const name = encodeURIComponent(clan);
  const site = `/clans/${name}`;
  const v1 = `/v1/clans/${name}`;
  const days = "from=2026-12-01T00:00:00Z&to=2026-12-20";

  yield* walk("site clan", `${site}?limit=10`, 3);
  yield* twin.get("site members", `${site}/members`);
  yield* twin.get("site moments", `${site}/moments`);
  yield* walk("site activities", `${site}/activities?limit=10`, 4);
  yield* walk(
    "site activities of a type",
    `${site}/activities?limit=10&activityTypes=valuable_drop,pet_obtained,nope`,
    2,
  );
  yield* walk("v1 clan", `${v1}?limit=100`, 2);
  yield* twin.get("v1 highlights", `${v1}/highlights`);
  yield* walk("v1 activities", `${v1}/activities?limit=50`, 2);
  yield* twin.get("v1 activities of some days", `${v1}/activities?${days}`);
});

/** Visits everything there is about every clan. */
export const clans = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findNames = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Schema.Struct({ name: Schema.String }),
    execute: () => sql`
      select distinct lower(clan_name) as name from accounts
      where clan_name <> '' order by name
    `,
  });
  const names = yield* findNames(undefined);
  yield* Effect.forEach(names, ({ name }) => visitClan(name), {
    concurrency: 6,
    discard: true,
  });
});
