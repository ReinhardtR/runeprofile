import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { RaceLayer, syncOf } from "../testing/races.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";

// The old code too. Whoever is gone gets a new `updated_at` as well, so for
// the next weeks they look like someone who still plays under that name.
it.effect("gives a freed name to who still plays", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* insertMember("Gone", { pendingUsername: "Wanted" });
    yield* insertMember("Plays", { pendingUsername: "Wanted" });
    yield* insertMember("Wanted");
    yield* sql`
      update accounts set updated_at = now() - interval '100 days'
      where username = 'Gone'
    `;

    yield* syncOf({ id: accountIdOf("Wanted"), username: "Other" });

    assert.deepStrictEqual(
      yield* sql`select id from accounts where username = 'Wanted'`,
      [{ id: accountIdOf("Plays") }],
    );
  }).pipe(Effect.provide(RaceLayer)),
);
