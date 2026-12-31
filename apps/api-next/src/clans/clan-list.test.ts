import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";

import { Postgres, insert } from "@runeprofile/database/testing";

import { Kv } from "../platform/kv.ts";
import { asRequest, memoryKv } from "../testing/request.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import { ClanList } from "./clan-list.ts";

const onOwnDatabase = Effect.provide(
  ClanList.layer.pipe(
    Layer.provideMerge(Layer.suspend(() => Kv.layer(memoryKv().namespace))),
    Layer.provideMerge(Postgres.layer),
  ),
);

const LONG_AGO = "2026-01-01 00:00:00";

const insertClan = (name: string, active: number, away = 0) =>
  Effect.forEach(Array.range(1, active + away), (n) =>
    insertMember(`${name}${n}`, {
      clanName: name,
      ...(n > active && { updatedAt: LONG_AGO }),
    }),
  );

const readPage = (number: number) =>
  ClanList.use((clanList) => asRequest(clanList.page(number))).pipe(
    Effect.map(({ answer }) => answer),
  );

describe("the list of clans", () => {
  it.effect("starts with the most active one", () =>
    Effect.gen(function* () {
      yield* insertClan("Busy", 6);
      yield* insertClan("Large", 5, 3);
      yield* insertClan("Asleep", 1, 8);
      yield* insertClan("Small", 4);
      yield* ClanList.use((clanList) => clanList.recount);

      assert.deepStrictEqual(yield* readPage(1), {
        clans: [
          { name: "Busy", members: 6, active: 6 },
          { name: "Large", members: 8, active: 5 },
          { name: "Asleep", members: 9, active: 1 },
        ],
        total: 3,
        nextPage: null,
      });
    }).pipe(onOwnDatabase),
  );

  it.effect("is read once an hour, and before that by who asks first", () =>
    Effect.gen(function* () {
      yield* insertClan("Busy", 6);
      assert.strictEqual((yield* readPage(1)).total, 1);
      yield* insertClan("Later", 6);
      assert.strictEqual((yield* readPage(1)).total, 1);
      yield* ClanList.use((clanList) => clanList.recount);
      assert.strictEqual((yield* readPage(1)).total, 2);
    }).pipe(onOwnDatabase),
  );

  it.effect("leaves out the ones that support us, for as long as they do", () =>
    Effect.gen(function* () {
      yield* insertClan("Busy", 6);
      yield* insertClan("The Pax", 7);
      yield* insertMember("Owner", { clanRank: 126 });
      yield* insert("supporters", {
        accountId: accountIdOf("Owner"),
        hasFreeClanPerks: true,
      });
      yield* insert("clan_pages", {
        accountId: accountIdOf("Owner"),
        clanName: "the pax",
        status: "approved",
      });
      yield* ClanList.use((clanList) => clanList.recount);

      const names = Effect.map(readPage(1), ({ clans }) =>
        clans.map(({ name }) => name),
      );
      assert.deepStrictEqual(yield* names, ["Busy"]);
      const sql = yield* SqlClient.SqlClient;
      yield* sql`update supporters set has_free_clan_perks = false`;
      assert.deepStrictEqual(yield* names, ["The Pax", "Busy"]);
    }).pipe(onOwnDatabase),
  );

  it.effect("comes in pages", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(Array.range(100, 150), (n) =>
        insertClan(`Clan ${n}`, 5),
      );
      const first = yield* readPage(1);
      const second = yield* readPage(2);
      assert.strictEqual(first.clans.length, 50);
      assert.strictEqual(first.nextPage, 2);
      assert.deepStrictEqual(second, {
        clans: [{ name: "Clan 150", members: 5, active: 5 }],
        total: 51,
        nextPage: null,
      });
      assert.deepStrictEqual((yield* readPage(3)).clans, []);
    }).pipe(onOwnDatabase),
  );
});
