import { NodeRuntime, NodeServices } from "@effect/platform-node";
import {
  Cause,
  Console,
  Effect,
  Exit,
  Layer,
  Option,
  Redacted,
  Schema,
  Struct,
} from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { FetchHttpClient } from "effect/http";

import { Database } from "@runeprofile/database";

import { AREAS } from "./areas/index.ts";
import * as Bundle from "./bundle.ts";
import { Copies, type Tables } from "./copies.ts";
import { makeHideNames } from "./hide-names.ts";
import { report } from "./report.ts";
import * as RunningTwin from "./running-twin.ts";
import * as TwinLayer from "./twin.ts";
import { Twin } from "./twin.ts";

class Different extends Schema.TaggedError<Different>()("Different", {}) {}

const APPS: { readonly [side: string]: { app: string; tables: Tables } } = {
  old: { app: "api", tables: "old" },
  new: { app: "api-next", tables: "new" },
};

const isUrl = (side: string) => side.startsWith("http");

/** Something that gives every scenario its own pair of sides. */
const makePairs = Effect.fnUntraced(function* (
  before: string,
  after: string,
  server: string,
) {
  if (isUrl(before) && isUrl(after)) {
    return Layer.mergeAll(
      RunningTwin.layer({ before, after }).pipe(
        Layer.provide(FetchHttpClient.layer),
      ),
      Database.layer(Redacted.make(new URL("/new", server).href)),
    );
  }
  const [one, other] = [APPS[before], APPS[after]];
  if (one === undefined || other === undefined) {
    return yield* Effect.die("A side is `old`, `new`, or both are a URL");
  }
  const bundle = (side: string, { app }: { readonly app: string }) =>
    Bundle.make(Bundle.directoryOf(app), Bundle.startOf(side));
  const bundles = yield* Effect.all(
    {
      before: bundle(before, one),
      after: one === other ? Effect.succeed(null) : bundle(after, other),
    },
    { concurrency: 2 },
  );
  return TwinLayer.layer({
    before: bundles.before,
    after: bundles.after ?? bundles.before,
    beforeTables: one.tables,
    afterTables: other.tables,
  });
});

const side = (name: string, fallback: string) =>
  Flag.String(name).pipe(
    Flag.withDescription(
      "`old` or `new` to start it here, or the URL of one that runs",
    ),
    Flag.withDefault(fallback),
  );

const compare = Command.make(
  "compare",
  {
    area: Argument.Literals("area", Struct.keys(AREAS)),
    before: side("before", "old"),
    after: side("after", "new"),
    only: Flag.String("only").pipe(
      Flag.withDescription("Only scenarios with this in their name"),
      Flag.optional,
    ),
    names: Flag.Boolean("names").pipe(
      Flag.withDescription("Show the real names of players and clans"),
      Flag.withDefault(false),
    ),
    steps: Flag.Boolean("steps").pipe(
      Flag.withDescription("Show what the first side did in each step"),
      Flag.withDefault(false),
    ),
    database: Flag.String("database").pipe(
      Flag.withDescription("The server that `pnpm database` runs"),
      Flag.withDefault("postgresql://postgres:postgres@127.0.0.1:55418"),
    ),
  },
  Effect.fnUntraced(function* ({
    area,
    before,
    after,
    only,
    names,
    steps,
    database,
  }) {
    const scenarios = Object.entries(AREAS[area]).filter(([name]) =>
      Option.match(only, {
        onNone: () => true,
        onSome: (part) => name.includes(part),
      }),
    );
    const isSame = yield* Effect.gen(function* () {
      const pair = yield* makePairs(before, after, database);
      const played = yield* Effect.forEach(
        scenarios,
        ([scenario, play]) =>
          Effect.gen(function* () {
            const twin = yield* Twin;
            const exit = yield* Effect.exit(play);
            return {
              scenario,
              visits: twin.visits,
              failure: Exit.isFailure(exit) ? Cause.pretty(exit.cause) : null,
            };
          }).pipe(Effect.provide(pair)),
        { concurrency: 3 },
      );
      const hide = names
        ? (text: string) => text
        : yield* makeHideNames.pipe(
            Effect.provide(
              Database.layer(Redacted.make(new URL("/new", database).href)),
            ),
          );
      yield* Console.log(`${area}, ${before} -> ${after}\n`);
      return yield* report(played, { hide, showsSteps: steps });
    }).pipe(Effect.provide(Copies.layer(database)), Effect.scoped);
    if (!isSame) return yield* new Different();
  }),
).pipe(
  Command.withDescription("Let both sides do the same, and show what differs"),
);

Command.make("twin").pipe(
  Command.withDescription("Compares the API of today with the new one"),
  Command.withSubcommands([compare]),
  Command.run({ version: "0.0.0" }),
  Effect.catchTag("Different", () =>
    Effect.sync(() => {
      process.exitCode = 1;
    }),
  ),
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain,
);
