import { assert, it } from "@effect/vitest";
import { Deferred, Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { Bans } from "../bans/bans.ts";
import { RaceLayer, sleep, syncOf } from "../testing/races.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf } from "../testing/rows.ts";

// `for no key update` doesn't wait for a row that points at the account. The
// old code locks with `for update`, which does, and then deletes the session.
it.effect("ends a session that is saved during the ban", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const bans = yield* Bans;
    const accountId = accountIdOf("example");
    yield* syncOf({ id: accountId, username: "Example" });

    const isSaved = yield* Deferred.make<void>();
    const signIn = yield* insert("profile_tokens", {
      tokenHash: "hash",
      kind: "session",
      accountId,
      expiresAt: "2100-01-01",
    }).pipe(
      Effect.andThen(Deferred.succeed(isSaved, undefined)),
      Effect.andThen(sleep(400)),
      sql.withTransaction,
      Effect.forkChild,
    );
    yield* Deferred.await(isSaved);
    yield* asRequest(
      bans.ban({ accountId, reason: "private_server", removesProfile: false }),
    );
    yield* Fiber.join(signIn);

    assert.deepStrictEqual(yield* sql`select kind from profile_tokens`, []);
  }).pipe(Effect.provide(RaceLayer)),
);
