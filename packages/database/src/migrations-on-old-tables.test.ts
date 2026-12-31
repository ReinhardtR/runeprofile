import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import * as Migrations from "./migrations.ts";
import * as Postgres from "./testing/postgres.ts";

it.effect("runs on the tables of the old code, that production has", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`drop table ${sql(Migrations.TABLE)}`;
    yield* sql`
      alter table hiscore_checks
      drop column kill_reports, drop column xp_known_at
    `;
    const done = yield* Migrations.run;
    assert.deepStrictEqual(
      done.map(([id]) => id),
      [2],
    );
  }).pipe(Effect.provide(Postgres.layer)),
);
