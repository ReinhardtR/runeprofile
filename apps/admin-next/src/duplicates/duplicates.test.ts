import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { AccountId, accountTypeOf } from "@runeprofile/domain/account";

import { accountIdOf, insertAccount, uuid } from "../testing/rows.ts";
import { withWorker } from "../testing/worker.ts";
import { markDuplicates, repeatedIn } from "./mark-duplicates.ts";

const add = (n: number, username: string, type: string, data: object) =>
  insert("activities", {
    id: uuid(n),
    accountId: accountIdOf(username),
    type,
    data,
    createdAt: `2026-01-0${n} 00:00:00`,
  });

it.live("finds who did the same more than once lately, a few at a time", () =>
  withWorker(({ client }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* insertAccount("Alice");
      yield* insertAccount("Bob", { updatedAt: "2026-01-01 00:00:00" });
      yield* insertAccount("Example", { username: "~hidden" });
      yield* insert("bans", {
        accountId: accountIdOf("Example"),
        username: "Example",
        reason: "abuse",
      });
      const addAgo = (n: number, username: string, ago: string, type: string) =>
        sql`
          insert into activities (id, account_id, type, data, created_at)
          values (
            ${uuid(n)}, ${accountIdOf(username)}, ${type},
            ${n % 2 === 0 ? '{"a":1,"b":2}' : '{"b":2,"a":1}'},
            date_trunc('day', now()) - ${ago}::interval
          )
        `;
      yield* addAgo(1, "Example", "40 days", "quest_completed");
      yield* addAgo(3, "Example", "20 days", "quest_completed");
      // Saved twice in one sync, so at the same moment.
      yield* addAgo(2, "Example", "20 days", "quest_completed");
      yield* addAgo(4, "Example", "1 day", "quest_completed");
      yield* addAgo(5, "Alice", "1 day", "quest_completed");
      yield* addAgo(6, "Alice", "1 day", "valuable_drop");
      yield* addAgo(7, "Alice", "1 day", "valuable_drop");
      // Bob didn't sync lately.
      yield* addAgo(8, "Bob", "1 day", "quest_completed");
      yield* addAgo(9, "Bob", "1 day", "quest_completed");
      yield* sql`
        insert into accounts (id, username, account_type)
        select 'zz' || lpad(n::text, 26, '0'), 'Player ' || n, 0
        from generate_series(1, 498) as n
      `;
      yield* sql`analyze accounts`;

      const search = (after: AccountId | null) =>
        client.duplicates.search({ payload: { after } });
      const first = yield* search(null);
      assert.deepStrictEqual(
        first.found.map(({ latestAt: _, ...one }) => one),
        [
          {
            accountId: accountIdOf("Example"),
            username: "~hidden",
            bannedName: "Example",
            accountType: accountTypeOf(0),
            extra: [
              { id: uuid(3), type: "quest_completed", data: { a: 1, b: 2 } },
              { id: uuid(4), type: "quest_completed", data: { a: 1, b: 2 } },
            ],
          },
        ],
      );
      assert.deepStrictEqual(
        { ...first, found: [] },
        {
          found: [],
          looked: 500,
          total: 501,
          next: AccountId.make(`zz${"497".padStart(26, "0")}`),
        },
      );
      assert.deepStrictEqual(yield* search(first.next), {
        found: [],
        looked: 1,
        total: null,
        next: null,
      });

      const all = yield* client.duplicates.list({
        payload: { accountId: accountIdOf("Example") },
      });
      assert.sameMembers([...repeatedIn(all)], [uuid(2), uuid(3), uuid(4)]);
      const lately = all.filter(({ id }) => id !== uuid(1));
      assert.sameMembers(
        [...repeatedIn(lately)],
        (first.found[0]?.extra ?? []).map(({ id }) => id),
      );
    }),
  ),
);

it.live("lists what someone ever did more than once", () =>
  withWorker(({ client }) =>
    Effect.gen(function* () {
      yield* insertAccount("Alice");
      yield* insertAccount("Bob");
      yield* add(1, "Alice", "level_up", { name: "Attack", level: 50 });
      yield* add(2, "Alice", "level_up", { level: 50, name: "Attack" });
      yield* add(3, "Alice", "maxed", {});
      yield* add(4, "Alice", "xp_milestone", { name: "Attack", xp: 50e6 });
      yield* add(5, "Alice", "level_up", { name: "Attack", level: 99 });
      yield* add(6, "Bob", "level_up", { name: "Attack", level: 50 });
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
