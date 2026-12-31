import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { insert } from "@runeprofile/database/testing";

import { accountIdOf, insertAccount, uuid } from "../testing/rows.ts";
import { withWorker } from "../testing/worker.ts";

it.live("finds who has the same activity more than once", () =>
  withWorker(({ client }) =>
    Effect.gen(function* () {
      for (const username of ["Alice", "Bob", "Example"]) {
        yield* insertAccount(username);
      }
      const add = (n: number, username: string, type: string, data: object) =>
        insert("activities", {
          id: uuid(n),
          accountId: accountIdOf(username),
          type,
          data,
          createdAt: `2026-01-0${n} 00:00:00`,
        });
      yield* add(1, "Alice", "level_up", { name: "Attack", level: 50 });
      yield* add(2, "Alice", "level_up", { level: 50, name: "Attack" });
      yield* add(3, "Alice", "maxed", {});
      yield* add(4, "Alice", "xp_milestone", { name: "Attack", xp: 50e6 });
      yield* add(5, "Bob", "level_up", { name: "Attack", level: 50 });
      yield* add(6, "Bob", "level_up", { name: "Attack", level: 51 });
      yield* add(7, "Example", "xp_milestone", { name: "Attack", xp: 50e6 });
      yield* add(8, "Example", "xp_milestone", { name: "Attack", xp: 50e6 });

      const levels = yield* client.duplicates.find({
        payload: { types: ["level_up"] },
      });
      assert.deepStrictEqual(levels, [
        { id: accountIdOf("Alice"), username: "Alice" },
      ]);
      const both = yield* client.duplicates.find({
        payload: { types: ["level_up", "xp_milestone"] },
      });
      assert.deepStrictEqual(
        both.map(({ username }) => username),
        ["Alice", "Example"],
      );
      const activities = yield* client.duplicates.list({
        payload: { accountId: accountIdOf("Alice"), types: ["level_up"] },
      });
      assert.deepStrictEqual(
        activities.map(({ id }) => id),
        [uuid(3), uuid(2), uuid(1)],
      );
    }),
  ),
);
