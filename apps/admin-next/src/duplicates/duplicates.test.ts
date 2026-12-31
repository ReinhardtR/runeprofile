import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { accountTypeOf } from "@runeprofile/domain/account";

import { accountIdOf, insertAccount, uuid } from "../testing/rows.ts";
import { withWorker } from "../testing/worker.ts";
import { markDuplicates } from "./mark-duplicates.ts";

const add = (n: number, username: string, type: string, data: object) =>
  insert("activities", {
    id: uuid(n),
    accountId: accountIdOf(username),
    type,
    data,
    createdAt: `2026-01-0${n} 00:00:00`,
  });

it.live("finds who did the same thing more than once", () =>
  withWorker(({ client }) =>
    Effect.gen(function* () {
      for (const username of ["Alice", "Bob", "Example"]) {
        yield* insertAccount(username);
      }
      yield* add(1, "Alice", "level_up", { name: "Attack", level: 50 });
      yield* add(2, "Alice", "level_up", { level: 50, name: "Attack" });
      yield* add(3, "Alice", "maxed", {});
      yield* add(4, "Alice", "xp_milestone", { name: "Attack", xp: 50e6 });
      yield* add(5, "Alice", "level_up", { name: "Attack", level: 99 });
      yield* add(6, "Bob", "level_up", { name: "Attack", level: 50 });
      yield* add(7, "Bob", "level_up", { name: "Attack", level: 51 });
      yield* add(8, "Bob", "valuable_drop", { itemId: 995, value: 5e6 });
      yield* add(9, "Bob", "valuable_drop", { itemId: 995, value: 5e6 });

      const sql = yield* SqlClient.SqlClient;
      for (const [n, day] of [
        [11, "20 days"],
        [12, "10 days"],
        [13, "1 day"],
        [14, "31 days"],
      ] as const) {
        yield* sql`
          insert into activities (id, account_id, type, data, created_at)
          values (
            ${uuid(n)}, ${accountIdOf("Example")}, 'quest_completed',
            '{"questId":1}', now() - ${day}::interval
          )
        `;
      }

      yield* insert("bans", {
        accountId: accountIdOf("Alice"),
        username: "Ex Alice",
        reason: "abuse",
      });
      const alice = {
        accountId: accountIdOf("Alice"),
        username: "Alice",
        bannedName: "Ex Alice",
        accountType: accountTypeOf(0),
        extra: 1,
      };
      const example = {
        ...alice,
        accountId: accountIdOf("Example"),
        username: "Example",
        bannedName: null,
      };
      const find = (isRecent: boolean) =>
        client.duplicates.find({ payload: { isRecent } });
      const withoutTime = (found: Effect.Success<ReturnType<typeof find>>) =>
        found.map(({ latestAt: _, ...rest }) => rest);
      assert.deepStrictEqual(withoutTime(yield* find(true)), [
        { ...example, extra: 2 },
      ]);
      const ever = yield* find(false);
      assert.deepStrictEqual(withoutTime(ever), [
        { ...example, extra: 3 },
        alice,
      ]);
      assert.strictEqual(ever[1]?.latestAt, "2026-01-02 00:00:00");

      const activities = yield* client.duplicates.list({
        payload: { accountId: accountIdOf("Alice") },
      });
      assert.deepStrictEqual(
        activities.map(({ id }) => id),
        [uuid(5), uuid(3), uuid(2), uuid(1)],
      );
      assert.deepStrictEqual(markDuplicates(activities), [uuid(2)]);
    }),
  ),
);

const SKILLS = [
  "Attack",
  "Construction",
  "Defence",
  "Hitpoints",
  "Magic",
  "Prayer",
  "Ranged",
  "Smithing",
  "Strength",
];

it("marks nine skills at 99 on one day, and not eight", () => {
  const levels = SKILLS.map((name, i) => ({
    id: uuid(i),
    type: "level_up",
    data: { name, level: 99 },
    createdAt: `2026-01-01 1${i}:00:00`,
  })) as unknown as Parameters<typeof markDuplicates>[0];
  assert.strictEqual(markDuplicates(levels).length, 9);
  assert.deepStrictEqual(markDuplicates(levels.slice(1)), []);
});
