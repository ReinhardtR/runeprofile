import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";

import { insertAccount } from "../testing/rows.ts";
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
});
