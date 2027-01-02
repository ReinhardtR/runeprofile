import { PgClient } from "@effect/sql-pg";
import {
  Array,
  Context,
  Effect,
  FileSystem,
  Hash,
  Layer,
  Option,
  Redacted,
  Ref,
  Schema,
  type Scope,
} from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { fileURLToPath } from "node:url";

import { Database, Migrations } from "@runeprofile/database";

/** The old code and the new code have other tables. */
export type Tables = "old" | "new";

const Row = Schema.NullOr(Schema.Record(Schema.String, Schema.Unknown));
const Change = Schema.Struct({
  id: Schema.Finite,
  table: Schema.String,
  key: Schema.Array(Schema.String),
  /** Null for a new row, and `after` for one that is gone. */
  before: Row,
  after: Row,
});
export type Change = typeof Change.Type;

export interface Copy {
  readonly url: string;
  readonly sql: SqlClient.SqlClient;
  /** What time the database thinks it is, with microseconds. */
  readonly setTime: (time: string) => Effect.Effect<void>;
  /** All changes since the last time this was asked. */
  readonly changes: Effect.Effect<ReadonlyArray<Change>>;
  /** Nobody else can change this player until `release` has run. */
  readonly hold: <A>(
    accountId: string,
    use: (release: Effect.Effect<void>) => Effect.Effect<A>,
  ) => Effect.Effect<A>;
  /** How many connections wait for a row that is held. */
  readonly countBlocked: Effect.Effect<number>;
}

const isRunning = (pid: number) =>
  Effect.isSuccess(Effect.try(() => process.kill(pid, 0)));

const makeCopy = Effect.fnUntraced(function* (
  url: string,
  name: string,
  admin: SqlClient.SqlClient,
) {
  const context = yield* Layer.build(
    Database.layer(Redacted.make(url), { maxConnections: 1 }),
  );
  const sql = Context.get(context, SqlClient.SqlClient);
  const seen = yield* Ref.make(0);
  const findChanges = SqlSchema.findAll({
    Request: Schema.Finite,
    Result: Change,
    execute: (id) => sql`
      select id::int as id, table_name as "table", key_columns as key,
        before, after
      from twin.changes where id > ${id} order by id
    `,
  });
  const countWaiting = SqlSchema.findOne({
    Request: Schema.Void,
    Result: Schema.Struct({ count: Schema.Finite }),
    execute: () => admin`
      select count(*)::int as count from pg_stat_activity
      where datname = ${name} and wait_event_type = 'Lock'
    `,
  });

  return {
    url,
    sql,
    setTime: (time) =>
      Effect.andThen(
        admin.unsafe(`alter database ${name} set twin.now = '${time}'`)
          .unprepared,
        // Settings of a database are for new connections, and this one stays.
        sql`select set_config('twin.now', ${time}, false)`,
      ).pipe(Effect.asVoid, Effect.orDie),
    changes: Effect.gen(function* () {
      const changes = yield* findChanges(yield* Ref.get(seen));
      yield* Ref.update(seen, (id) =>
        Array.last(changes).pipe(
          Option.match({ onNone: () => id, onSome: (change) => change.id }),
        ),
      );
      return changes;
    }).pipe(Effect.orDie),
    hold: (accountId, use) =>
      Effect.gen(function* () {
        const context = yield* Layer.build(
          PgClient.layer({ url: Redacted.make(url), maxConnections: 1 }),
        );
        const sql = Context.get(context, SqlClient.SqlClient);
        yield* sql`begin`;
        yield* sql`select id from accounts where id = ${accountId} for update`;
        return yield* use(Effect.orDie(Effect.asVoid(sql`commit`)));
      }).pipe(Effect.scoped, Effect.orDie),
    countBlocked: countWaiting(undefined).pipe(
      Effect.map(({ count }) => count),
      Effect.orDie,
    ),
  } satisfies Copy;
});

/** Fresh databases with everything that was loaded, gone after use. */
export class Copies extends Context.Service<
  Copies,
  {
    readonly make: (
      tables: Tables,
      time: string,
    ) => Effect.Effect<Copy, never, Scope.Scope>;
  }
>()("runeprofile/twin/Copies") {
  static readonly layer = (server: string) =>
    Layer.effect(
      Copies,
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const setup = yield* fs.readFileString(
          fileURLToPath(new URL("./copies.sql", import.meta.url)),
        );
        const directory = fileURLToPath(
          new URL(
            "./migrations/",
            import.meta.resolve("@runeprofile/database"),
          ),
        );
        // With what they do, as one can change until it's released.
        const migrations = yield* Effect.forEach(
          yield* fs.readDirectory(directory),
          (file) => fs.readFileString(directory + file),
        );
        const urlOf = (database: string) => {
          const url = new URL(server);
          url.pathname = database;
          return url.href;
        };
        // One connection, so a lock is held by whoever asks next too.
        const context = yield* Layer.build(
          PgClient.layer({
            url: Redacted.make(urlOf("postgres")),
            maxConnections: 1,
          }),
        );
        const admin = Context.get(context, SqlClient.SqlClient);
        const runStatement = (statement: string) =>
          admin.unsafe(statement).unprepared;
        const drop = (name: string) =>
          runStatement(`drop database if exists ${name} with (force)`);
        const databasesLike = SqlSchema.findAll({
          Request: Schema.String,
          Result: Schema.Struct({ oid: Schema.String, name: Schema.String }),
          execute: (pattern) => admin`
            select oid::text as oid, datname as name from pg_database
            where datname like ${pattern}
          `,
        });

        const makeTemplate = Effect.fnUntraced(function* (tables: Tables) {
          const source = Array.head(yield* databasesLike(`${tables}\\_clean`));
          if (Option.isNone(source)) {
            return yield* Effect.die(
              `There is no database ${tables}_clean yet: run pnpm database`,
            );
          }
          const version = setup + migrations.join() + source.value.oid;
          const hash = Hash.string(version) >>> 0;
          const name = `twin_template_${tables}_${hash.toString(16)}`;
          const known = yield* databasesLike(`twin\\_template\\_${tables}\\_%`);
          if (known.some((database) => database.name === name)) return name;
          yield* Effect.forEach(known, ({ name }) => drop(name));
          // It only gets its name when it's ready.
          const making = `${name}_making`;
          yield* drop(making);
          yield* runStatement(
            `create database ${making} template ${tables}_clean strategy file_copy`,
          );
          yield* Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            // Those that came after the data was loaded.
            if (tables === "new") yield* Migrations.run;
            yield* sql.unsafe(setup).unprepared;
          }).pipe(
            Effect.provide(
              PgClient.layer({ url: Redacted.make(urlOf(making)) }),
            ),
          );
          yield* runStatement(`alter database ${making} rename to ${name}`);
          return name;
        });

        const template = (tables: Tables) =>
          Effect.cached(
            Effect.acquireUseRelease(
              admin`select pg_advisory_lock(7245)`,
              () => makeTemplate(tables),
              () => Effect.orDie(admin`select pg_advisory_unlock(7245)`),
            ),
          );
        const templates = {
          old: yield* template("old"),
          new: yield* template("new"),
        };

        // What is left of a run that was killed.
        for (const { name } of yield* databasesLike("twin\\_run\\_%")) {
          const pid = Number(name.split("_")[2]);
          if (!(yield* isRunning(pid))) yield* drop(name);
        }

        const count = yield* Ref.make(0);
        const make = Effect.fn("Copies.make")(function* (
          tables: Tables,
          time: string,
        ) {
          const template = yield* templates[tables];
          const n = yield* Ref.updateAndGet(count, (n) => n + 1);
          const name = `twin_run_${process.pid}_${n}`;
          yield* Effect.acquireRelease(
            runStatement(
              `create database ${name} template ${template} strategy file_copy`,
            ),
            () => Effect.orDie(drop(name)),
          );
          yield* runStatement(
            `alter database ${name} set search_path = twin, pg_catalog, public`,
          );
          yield* runStatement(
            `alter database ${name} set twin.now = '${time}'`,
          );
          return yield* makeCopy(urlOf(name), name, admin);
        });
        return Copies.of({
          make: (tables, time) => Effect.orDie(make(tables, time)),
        });
      }).pipe(Effect.orDie),
    );
}
