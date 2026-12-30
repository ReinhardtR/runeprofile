import { Array, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import type { Area } from "../Area.ts";
import { Twin } from "../Twin.ts";
import { walk } from "../walk.ts";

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

const PARTS = 6;

/** Visits everything there is about every clan of one part. */
const visitPart = Effect.fnUntraced(function* (part: number) {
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
  yield* Effect.forEach(
    names.filter((_, i) => i % PARTS === part),
    ({ name }) => visitClan(name),
    { discard: true },
  );
});

export const clans: Area = Object.fromEntries(
  Array.makeBy(PARTS, (part) => [
    `every clan, part ${part + 1} of ${PARTS}`,
    visitPart(part),
  ]),
);
