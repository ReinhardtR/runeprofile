import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import { AccountNotFound } from "@runeprofile/contract/site/errors";
import { Postgres, insert } from "@runeprofile/database/testing";

import { accountIdOf, insertMember } from "../testing/rows.ts";
import { groupLogOf } from "./group-log.ts";
import { Groups } from "./groups.ts";

const TestLayer = Layer.provideMerge(Groups.layer, Postgres.layer);
const onOwnDatabase = Effect.provide(TestLayer);

const PET_SNAKELING = 12921;
const TWISTED_BOW = 20997;

const itemsOf = (username: string, items: Record<number, number>) =>
  insert("player_items", {
    accountId: accountIdOf(username),
    ids: Object.keys(items),
    quantities: Object.values(items),
    loggedAt: Object.keys(items).map(() => "2026-12-01 00:00:00"),
  });

describe("a group", () => {
  it.effect("is everyone who syncs with its name", () =>
    Effect.gen(function* () {
      yield* insertMember("bob", { groupName: "THE DUO" });
      yield* insertMember("Alice", { groupName: "The Duo", clanName: null });
      yield* insertMember("Carol", { groupName: "Other" });
      const groups = yield* Groups;

      const members = yield* groups.members("the duo");
      assert.deepStrictEqual(
        members.map(({ username, clan }) => [username, clan?.name]),
        [
          ["Alice", undefined],
          ["bob", "The Pax"],
        ],
      );
      const error = yield* Effect.flip(groups.members("Nobody"));
      assert.instanceOf(error, AccountNotFound);
    }).pipe(onOwnDatabase),
  );

  it.effect("is found by the start of its name", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice", { groupName: "The Duo" });
      yield* insertMember("Bob", { groupName: "The Duo" });
      yield* insertMember("Cheater", { groupName: "The Duo" });
      yield* insertMember("Alone", { groupName: "The Banned" });
      yield* insertMember("Dave", { groupName: "The Duo Again" });
      for (const username of ["Cheater", "Alone"]) {
        yield* insert("bans", {
          accountId: accountIdOf(username),
          username,
          reason: "Cheating",
        });
      }
      const groups = yield* Groups;

      assert.deepStrictEqual(yield* groups.search("the DU", 20), [
        { name: "The Duo", members: 2 },
        { name: "The Duo Again", members: 1 },
      ]);
      assert.deepStrictEqual(yield* groups.search("the duo", 1), [
        { name: "The Duo", members: 2 },
      ]);
      assert.deepStrictEqual(yield* groups.search("The Banned", 20), []);
      assert.deepStrictEqual(yield* groups.search("%", 20), []);
      assert.deepStrictEqual(yield* groups.search("", 20), []);
    }).pipe(onOwnDatabase),
  );

  it.effect("has a collection log together", () =>
    Effect.gen(function* () {
      const group = { groupName: "The Duo" };
      yield* insertMember("Alice", group);
      yield* insertMember("Bob", group);
      yield* insertMember("Carol", group);
      yield* itemsOf("Alice", { [PET_SNAKELING]: 1, [TWISTED_BOW]: 2 });
      yield* itemsOf("Bob", { [PET_SNAKELING]: 0, [TWISTED_BOW]: 1 });
      const groups = yield* Groups;

      const log = groupLogOf(yield* groups.members("The Duo"));
      assert.strictEqual(log.obtained, 2);
      assert.deepStrictEqual(log.items, [
        {
          id: PET_SNAKELING,
          name: "Pet Snakeling",
          quantity: 1,
          members: [{ username: "Alice", quantity: 1 }],
        },
        {
          id: TWISTED_BOW,
          name: "Twisted bow",
          quantity: 3,
          members: [
            { username: "Alice", quantity: 2 },
            { username: "Bob", quantity: 1 },
          ],
        },
      ]);
    }).pipe(onOwnDatabase),
  );
});
