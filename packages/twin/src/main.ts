import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Array, Console, Effect, Layer, Order, Redacted } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { FetchHttpClient } from "effect/http";

import { Database } from "@runeprofile/database";

import { Twin, type Visit } from "./Twin.ts";
import { clans } from "./clans.ts";

const AREAS = { clans };

const percentile = (times: ReadonlyArray<number>, part: number) =>
  Array.sort(times, Order.Number)[Math.floor(times.length * part)] ?? 0;

const report = Effect.fnUntraced(function* (visits: ReadonlyArray<Visit>) {
  const different = visits.filter((visit) => visit.different.length > 0);
  yield* Console.log(
    `${visits.length} requests, ${different.length} answered differently`,
  );

  const kinds = Array.groupBy(
    different.flatMap(({ kind, path, different }) =>
      different.map((what) => ({
        path,
        what,
        where: `${kind} ${what.split(":")[0]}`,
      })),
    ),
    ({ where }) => where,
  );
  for (const [where, all] of Object.entries(kinds)) {
    yield* Console.log(`\n${where} (${all.length} times)`);
    for (const { path, what } of all.slice(0, 3)) {
      yield* Console.log(`  ${path}\n    ${what}`);
    }
  }

  yield* Console.log("\nMilliseconds, before -> after");
  const byKind = Array.groupBy(visits, ({ kind }) => kind);
  for (const [kind, all] of Object.entries(byKind)) {
    const times = [0.5, 0.95].map((part) => {
      const before = percentile(
        all.map(({ before }) => before),
        part,
      );
      const after = percentile(
        all.map(({ after }) => after),
        part,
      );
      return `p${part * 100} ${before} -> ${after}`;
    });
    yield* Console.log(`  ${kind}: ${times.join(", ")}`);
  }
  return different.length === 0;
});

const compare = Command.make(
  "compare",
  {
    area: Argument.Literals("area", ["clans"]),
    before: Flag.String("before").pipe(
      Flag.withDefault("http://localhost:8800"),
    ),
    after: Flag.String("after").pipe(Flag.withDefault("http://localhost:8801")),
    database: Flag.String("database").pipe(
      Flag.withDescription("Where the names to ask for come from"),
      Flag.withDefault("postgresql://postgres:postgres@127.0.0.1:55418/new"),
    ),
  },
  Effect.fnUntraced(function* ({ area, before, after, database }) {
    yield* Effect.gen(function* () {
      const twin = yield* Twin;
      yield* AREAS[area];
      yield* report(twin.visits);
    }).pipe(
      Effect.provide([
        Twin.layer({ before, after }).pipe(
          Layer.provide(FetchHttpClient.layer),
        ),
        Database.layer(Redacted.make(database)),
      ]),
    );
  }),
).pipe(
  Command.withDescription("Ask both sides the same, and show what differs"),
);

Command.make("twin").pipe(
  Command.withDescription("Compares the API of today with the new one"),
  Command.withSubcommands([compare]),
  Command.run({ version: "0.0.0" }),
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain,
);
