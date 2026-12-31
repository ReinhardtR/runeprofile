import { assert, describe, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { Bans } from "../bans/bans.ts";
import { Sessions } from "../sessions/sessions.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import { TestLayer, makeSlow, sleep } from "../testing/world.ts";

const EXAMPLE = accountIdOf("Example");

const ban = Effect.flatMap(Bans, (bans) =>
  asRequest(
    bans.ban({ accountId: EXAMPLE, reason: "abuse", removesProfile: false }),
  ),
);

const tokens = Effect.flatMap(
  SqlClient.SqlClient,
  (sql) => sql`select kind from profile_tokens`,
);

// Nobody who is banned can still get in with a link from a moment before.
describe("a ban ends", () => {
  it.effect("a link that is made during it", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions;
      yield* insertMember("Example");
      yield* makeSlow("profile_tokens");
      const link = yield* Effect.forkChild(sessions.createLink(EXAMPLE));
      yield* sleep(200);
      yield* ban;
      yield* Fiber.join(link);
      assert.deepStrictEqual(yield* tokens, []);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("a session that starts during it", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions;
      yield* insertMember("Example");
      const link = yield* sessions.createLink(EXAMPLE);
      yield* makeSlow("profile_tokens");
      const start = yield* Effect.forkChild(Effect.exit(sessions.start(link)));
      yield* sleep(200);
      yield* ban;
      yield* Fiber.join(start);
      assert.deepStrictEqual(yield* tokens, []);
    }).pipe(Effect.provide(TestLayer)),
  );
});
