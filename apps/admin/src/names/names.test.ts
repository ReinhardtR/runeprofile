import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";

import { accountIdOf, insertAccount } from "../testing/rows.ts";
import { withWorker } from "../testing/worker.ts";

const LONG_AGO = "2020-01-01 00:00:00";

describe("the wanted names", () => {
  it.live("are listed with free ones first, then by who is gone longest", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertAccount("Here");
        yield* insertAccount("Gone", { updatedAt: "2021-01-01 00:00:00" });
        yield* insertAccount("Longer", { updatedAt: LONG_AGO });
        yield* insertAccount("Wants 1", { pendingUsername: "here" });
        yield* insertAccount("Wants 2", { pendingUsername: "Gone" });
        yield* insertAccount("Wants 3", { pendingUsername: "Longer" });
        yield* insertAccount("Wants 4", {
          pendingUsername: "Free",
          updatedAt: "2026-01-02 03:04:05",
        });
        const claims = yield* client.names.list();
        assert.deepStrictEqual(
          claims.map(({ username, wantedName: { holder, name } }) => [
            username,
            name,
            holder?.username,
            holder?.isStale,
          ]),
          [
            ["Wants 4", "Free", undefined, undefined],
            ["Wants 3", "Longer", "Longer", true],
            ["Wants 2", "Gone", "Gone", true],
            ["Wants 1", "here", "Here", false],
          ],
        );
        assert.strictEqual(claims[0]?.updatedAt, "2026-01-02 03:04:05");
      }),
    ),
  );

  it.live("are checked by the API, for who still waits", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertAccount("Wants", { pendingUsername: "Here" });
        yield* insertAccount("Here");
        const check = (username: string) =>
          client.names.check({ payload: { accountId: accountIdOf(username) } });
        assert.deepStrictEqual(yield* check("Wants"), {
          hiscores: "unavailable",
          claimant: { totalLevel: 0, fit: null },
          holder: { totalLevel: 0, fit: null },
        });
        assert.strictEqual(
          (yield* Effect.flip(check("Here"))).message,
          "This player doesn't wait for a name anymore.",
        );
      }),
    ),
  );
});
