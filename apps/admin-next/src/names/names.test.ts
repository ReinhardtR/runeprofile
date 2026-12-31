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
        yield* insertAccount("Wants 4", { pendingUsername: "Free" });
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
      }),
    ),
  );

  it.live("of stale holders are given in one go, and the rest stays", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertAccount("Here");
        yield* insertAccount("Wants here", { pendingUsername: "Here" });
        yield* insertAccount("Wants free", { pendingUsername: "Free" });
        yield* insertAccount("Gone", { updatedAt: LONG_AGO });
        yield* insertAccount("First", { pendingUsername: "Gone" });
        yield* insertAccount("Second", { pendingUsername: "Gone" });
        const outcome = yield* client.names.giveStale();
        assert.deepStrictEqual(
          outcome.given.map(({ username }) => username),
          ["First"],
        );
        // Someone who plays has it since.
        assert.deepStrictEqual(
          outcome.failed.map(({ username, name }) => [username, name]),
          [["Second", "Gone"]],
        );
        const left = yield* client.names.list();
        assert.sameMembers(
          left.map(({ username }) => username),
          ["Second", "Wants here", "Wants free"],
        );
      }),
    ),
  );

  it.live("are given 25 at a time", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        for (let n = 10; n < 40; n++) {
          yield* insertAccount(`Gone ${n}`, { updatedAt: LONG_AGO });
          yield* insertAccount(`New ${n}`, { pendingUsername: `Gone ${n}` });
        }
        const { failed, given } = yield* client.names.giveStale();
        assert.strictEqual(given.length, 25);
        assert.deepStrictEqual(failed, []);
        assert.strictEqual((yield* client.names.list()).length, 5);
      }),
    ),
  );
});
