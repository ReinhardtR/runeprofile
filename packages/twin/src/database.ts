import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Config, Effect, FileSystem, Path, Redacted } from "effect";
import { Command, Flag } from "effect/cli";
import { SqlClient } from "effect/sql";
import EmbeddedPostgres from "embedded-postgres";
import { fileURLToPath } from "node:url";

import { Database, Migrations } from "@runeprofile/database";

/**
 * One Postgres with two copies of the same players: `old` has the tables of the
 * old code, `new` those of the new code. Runs until it is stopped.
 */

const PORT = 55418;
const urlOf = (database: string) =>
  `postgresql://postgres:postgres@127.0.0.1:${PORT}/${database}`;

/** Parents first, because of the foreign keys. */
const TABLES = [
  "accounts",
  "activities",
  "clan_activities",
  "player_diaries",
  "combat_achievement_tiers",
  "combat_achievement_varps",
  "boss_records",
  "player_items",
  "player_quests",
  "player_skills",
  "clan_pages",
  "player_history",
  "hiscore_checks",
  "name_changes",
  "clan_reports",
  "discord_users",
  "discord_watches",
  "discord_channel_settings",
  "supporters",
  "bans",
  "refused_profiles",
];

const inDatabase = <A, E, R>(
  database: string,
  effect: Effect.Effect<A, E, R>,
) =>
  effect.pipe(Effect.provide(Database.layer(Redacted.make(urlOf(database)))));

const runStatement = (statement: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql.unsafe(statement).unprepared;
  });

const loadTables = Effect.fn("load")(function* (
  directory: string,
  tables: ReadonlyArray<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const sql = yield* SqlClient.SqlClient;
  for (const table of tables) {
    const file = path.join(directory, `${table}.csv`);
    const [header = ""] = (yield* fs.readFileString(file)).split("\n", 1);
    const known = yield* sql`
      select column_name from information_schema.columns
      where table_name = ${table}
    `.values;
    const names = new Set(known.flat());
    const columns = header.split(",");
    const all = columns.map((column) => `${column} text`).join(", ");
    const kept = columns.filter((column) => names.has(column));
    if (kept.length === columns.length) {
      yield* runStatement(
        `copy ${table} (${header}) from '${file}' with (format csv, header)`,
      );
      continue;
    }
    // The new tables miss a column that nobody uses.
    yield* sql.withTransaction(
      Effect.gen(function* () {
        yield* runStatement(`create temp table loaded (${all}) on commit drop`);
        yield* runStatement(
          `copy loaded from '${file}' with (format csv, header)`,
        );
        const types = yield* sql`
          select column_name, udt_name from information_schema.columns
          where table_name = ${table}
        `.values;
        const typeOf = new Map(
          types.map(([name, type]) => [String(name), String(type)]),
        );
        const values = kept.map((column) => `${column}::${typeOf.get(column)}`);
        yield* runStatement(
          `insert into ${table} (${kept.join(", ")}) select ${values.join(", ")} from loaded`,
        );
      }),
    );
  }
  // Players kept playing during the export, so some rows miss their parent.
  yield* sql`
    delete from clan_activities c
    where not exists (select 1 from activities a where a.id = c.activity_id)
  `;
  yield* runStatement("vacuum analyze");
});

const runOldMigrations = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const sql = yield* SqlClient.SqlClient;
  const directory = fileURLToPath(new URL("../../db/drizzle", import.meta.url));
  const files = yield* fs.readDirectory(directory);
  for (const file of files.filter((name) => name.endsWith(".sql")).sort()) {
    const text = yield* fs.readFileString(path.join(directory, file));
    const run = Effect.forEach(
      text.split("--> statement-breakpoint"),
      runStatement,
      { discard: true },
    );
    // An index can't be made concurrently in a transaction, a lock needs one.
    yield* /concurrently/i.test(text) ? run : sql.withTransaction(run);
  }
});

const command = Command.make(
  "database",
  { fresh: Flag.Boolean("fresh").pipe(Flag.withDefault(false)) },
  ({ fresh }) =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = yield* Config.String("TWIN_DATA");
        const databaseDir = path.join(home, "postgres");
        if (fresh)
          yield* fs.remove(databaseDir, { recursive: true, force: true });
        const isNew = !(yield* fs.exists(databaseDir));

        const server = new EmbeddedPostgres({
          databaseDir,
          port: PORT,
          user: "postgres",
          password: "postgres",
          persistent: true,
          initdbFlags: [
            "--encoding=UTF8",
            "--locale=C",
            "--locale-provider=icu",
            "--icu-locale=en-US",
          ],
          postgresFlags: [
            "timezone=UTC",
            "max_connections=200",
            "wal_level=minimal",
            "max_wal_senders=0",
            "max_wal_size=256MB",
            // Copies of a database take no space until they change.
            ...(process.platform === "darwin"
              ? ["file_copy_method=clone"]
              : []),
          ].flatMap((setting) => ["-c", setting]),
          onLog: () => {},
        });
        yield* Effect.acquireRelease(
          Effect.promise(() =>
            isNew
              ? server.initialise().then(() => server.start())
              : server.start(),
          ),
          () => Effect.promise(() => server.stop()),
        );

        if (isNew) {
          const tables = path.join(home, "tables");
          for (const name of ["old_clean", "new_clean"]) {
            yield* inDatabase(
              "postgres",
              Effect.andThen(
                runStatement(`create database ${name}`),
                runStatement(
                  `alter database ${name} set session_replication_role = replica`,
                ),
              ),
            );
          }
          yield* inDatabase(
            "old_clean",
            Effect.andThen(runOldMigrations, loadTables(tables, TABLES)),
          );
          yield* inDatabase(
            "new_clean",
            Effect.andThen(Migrations.run, loadTables(tables, TABLES)),
          );
          for (const name of ["old_clean", "new_clean"]) {
            yield* inDatabase(
              "postgres",
              runStatement(
                `alter database ${name} reset session_replication_role`,
              ),
            );
          }
        }
        // Tests change data, so they get copies and the clean ones stay clean.
        for (const name of ["old", "new"]) {
          yield* inDatabase(
            "postgres",
            Effect.andThen(
              runStatement(`drop database if exists ${name} with (force)`),
              runStatement(
                `create database ${name} template ${name}_clean strategy file_copy`,
              ),
            ),
          );
        }
        yield* Effect.log(`Ready: ${urlOf("old")} and ${urlOf("new")}`);
        return yield* Effect.never;
      }),
    ),
);

Command.run(command, { version: "0.0.0" }).pipe(
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain,
);
