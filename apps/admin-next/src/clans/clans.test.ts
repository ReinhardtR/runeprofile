import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { insert } from "@runeprofile/database/testing";

import { accountIdOf, insertAccount } from "../testing/rows.ts";
import { withWorker } from "../testing/worker.ts";

it.live("finds clans by a part of their name", () =>
  withWorker(({ client }) =>
    Effect.gen(function* () {
      yield* insertAccount("Alice", { clanName: "Pax" });
      for (const [i, clanName] of [
        "The Pax",
        "the pax",
        "Pax_100%",
        "Example Clan",
        null,
      ].entries()) {
        yield* insertAccount(`Example ${i}`, { clanName });
      }
      const search = (term: string, limit = 9) =>
        client.clans.search({ payload: { term, limit } });
      assert.deepStrictEqual(
        (yield* search(" pax ")).map(({ name, memberCount }) => [
          name.toLowerCase(),
          memberCount,
        ]),
        [
          ["pax", 1],
          ["the pax", 2],
          ["pax_100%", 1],
        ],
      );
      assert.strictEqual((yield* search("pax", 2)).length, 2);
      assert.strictEqual((yield* search("x_1")).length, 1);
      assert.deepStrictEqual(yield* search("p%x"), []);
      assert.deepStrictEqual(yield* search(" "), []);
    }),
  ),
);

it.live("lists the members, highest rank first", () =>
  withWorker(({ client }) =>
    Effect.gen(function* () {
      yield* insertAccount("Bob", { clanRank: 126 });
      yield* insertAccount("New", { clanRank: null });
      yield* insertAccount("Alice", { clanRank: 126 });
      yield* insertAccount("Other", { clanName: "The Pax 2" });
      yield* insert("supporters", {
        accountId: accountIdOf("Bob"),
        patreonTier: "supporter",
      });
      const members = yield* client.clans.listMembers({
        payload: { name: "THE PAX" },
      });
      assert.deepStrictEqual(
        members.map(({ perks, username }) => [username, perks?.badge]),
        [
          ["Alice", undefined],
          ["Bob", "supporter"],
          ["New", undefined],
        ],
      );
    }),
  ),
);
