import { assert, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { SqlClient } from "effect/sql";

import { Sessions } from "../sessions/sessions.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import { TestLayer, makeSlow } from "../testing/world.ts";

it.effect("gives one session when a link is used twice at once", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const sessions = yield* Sessions;
    yield* insertMember("Example");
    const link = yield* sessions.createLink(accountIdOf("Example"));
    yield* makeSlow("profile_tokens");

    const exits = yield* Effect.all(
      Array.from({ length: 5 }, () => Effect.exit(sessions.start(link))),
      { concurrency: "unbounded" },
    );
    assert.lengthOf(exits.filter(Exit.isSuccess), 1);
    assert.deepStrictEqual(yield* sql`select kind from profile_tokens`, [
      { kind: "session" },
    ]);
  }).pipe(Effect.provide(TestLayer)),
);
