import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Redacted } from "effect";
import { SqlClient } from "effect/sql";

import * as Database from "./database.ts";
import * as Migrations from "./migrations.ts";
import * as TakeOver from "./take-over.ts";
import * as OldTables from "./testing/old-tables.ts";
import * as Postgres from "./testing/postgres.ts";

const onEmptyDatabase = <A, E, R>(work: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const url = yield* Postgres.emptyUrl;
    return yield* work.pipe(Effect.provide(Database.layer(Redacted.make(url))));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

const expected = onEmptyDatabase(
  Effect.andThen(Migrations.runBaseline, TakeOver.tables),
);

const runMigrations = Effect.map(Migrations.run, (done) =>
  done.map(([id]) => id),
);

/** Without keys that the old migrations make, with an index made by hand. */
const likeProduction = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  for (const table of [
    "activities",
    "combat_achievement_tiers",
    "discord_users",
  ]) {
    yield* sql`
      alter table ${sql(table)}
      drop constraint ${sql(`${table}_account_id_accounts_id_fk`)}
    `;
  }
  yield* sql`
    create index player_items_event_index on player_items (account_id)
    where ids && '{34646,34717}'
  `;
});

describe("a database that the old code made", () => {
  for (const [name, change] of [
    ["with all foreign keys", Effect.void],
    ["like production", likeProduction],
  ] as const) {
    it.effect(`is taken over ${name}`, () =>
      Effect.gen(function* () {
        const parts = yield* expected;
        yield* Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          yield* OldTables.make;
          yield* change;
          yield* sql`
            insert into accounts (id, username, account_type)
            values ('1', 'Example', 0)
          `;
          yield* Effect.flip(Migrations.run);
          assert.deepStrictEqual(yield* TakeOver.recorded, []);

          assert.isTrue(yield* TakeOver.takeOver(parts));
          assert.deepStrictEqual(yield* TakeOver.recorded, [
            { migrationId: 1, name: "baseline" },
          ]);
          assert.isFalse(yield* TakeOver.takeOver(parts));
          assert.deepStrictEqual(yield* runMigrations, [2, 3, 4, 5, 6]);
          assert.deepStrictEqual(yield* runMigrations, []);
          assert.isFalse(yield* TakeOver.takeOver(parts));
          assert.deepStrictEqual(yield* sql`select id from accounts`, [
            { id: "1" },
          ]);
        }).pipe(onEmptyDatabase);
      }),
    );
  }

  it.effect("isn't taken over when its tables are different", () =>
    Effect.gen(function* () {
      const parts = yield* expected;
      yield* Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* OldTables.make;
        yield* likeProduction;
        yield* sql`alter table accounts add column mood text not null`;
        yield* sql`alter table accounts alter column username drop not null`;
        yield* sql`drop index accounts_group_name_index`;
        yield* sql`alter table supporters drop constraint supporters_account_id_accounts_id_fk`;
        yield* sql`create table notes (id text)`;
        const error = yield* Effect.flip(TakeOver.takeOver(parts));
        if (error._tag !== "OtherTables") return assert.fail(error._tag);
        assert.deepStrictEqual(error.missing, [
          "accounts: CREATE INDEX accounts_group_name_index ON public.accounts USING btree (lower(group_name))",
          "accounts: column username text not null",
          "supporters: constraint supporters_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE",
        ]);
        assert.deepStrictEqual(error.extra, [
          "accounts: column mood text not null",
          "accounts: column username text",
        ]);
        assert.deepStrictEqual(yield* TakeOver.recorded, []);
        const { exists } = yield* Effect.map(
          sql<{ exists: boolean }>`
            select to_regclass(${Migrations.TABLE}) is not null as exists
          `,
          ([row]) => row ?? { exists: true },
        );
        assert.isFalse(exists);
      }).pipe(onEmptyDatabase);
    }),
  );

  it.effect("isn't an empty one", () =>
    Effect.gen(function* () {
      const parts = yield* expected;
      const error = yield* TakeOver.takeOver(parts).pipe(
        Effect.flip,
        onEmptyDatabase,
      );
      assert.strictEqual(error._tag, "OtherTables");
    }),
  );
});

it.effect("doesn't mind other tables", () =>
  Effect.gen(function* () {
    const parts = yield* expected;
    const differences = TakeOver.differencesWith(parts, [
      ...parts,
      { table: "notes", definition: "column id text" },
    ]);
    assert.deepStrictEqual(differences, {
      missing: [],
      extra: [],
      accepted: [],
      otherTables: ["notes"],
    });
  }),
);
