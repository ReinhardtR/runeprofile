import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { accountIdOf } from "../testing/rows.ts";
import { ME, TestLayer, sync } from "../testing/world.ts";

const onOwnDatabase = Effect.provide(TestLayer);
const CLAN = {
  name: "The Pax",
  rank: 1,
  icon: 1,
  title: "",
  joinedOn: "2024-03-09",
  owner: "Alice",
};

const reports = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql`
    select clan_name, joined_on::text, owner_name from clan_reports
    order by clan_name, account_id
  `;
});

describe("what a game says about a clan", () => {
  it.effect("shows that it has another name now", () =>
    Effect.gen(function* () {
      yield* sync({ clan: CLAN });
      yield* sync({ clan: { ...CLAN, name: "The Pox" } });
      const [joinedOn, ownerName] = ["2024-03-09", "Alice"];
      assert.deepStrictEqual(yield* reports, [
        { clanName: "The Pax", joinedOn, ownerName },
        { clanName: "The Pox", joinedOn, ownerName },
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("is saved once a day when it's the same", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const syncAfter = Effect.fnUntraced(function* (hours: number) {
        yield* sql`
          update clan_reports set
            reported_at = now() - make_interval(hours => ${hours})
        `;
        const before = yield* sql`select reported_at from clan_reports`;
        yield* sync({ clan: CLAN });
        const after = yield* sql`select reported_at from clan_reports`;
        return (
          String(before[0]?.["reportedAt"]) !== String(after[0]?.["reportedAt"])
        );
      });
      yield* sync({ clan: CLAN });
      assert.isFalse(yield* syncAfter(1));
      assert.isTrue(yield* syncAfter(25));
    }).pipe(onOwnDatabase),
  );

  it.effect("is saved right away when it changed", () =>
    Effect.gen(function* () {
      yield* sync({ clan: CLAN });
      yield* sync({
        clan: { ...CLAN, joinedOn: "2025-01-01", owner: "Carol" },
      });
      assert.deepStrictEqual(yield* reports, [
        { clanName: "The Pax", joinedOn: "2025-01-01", ownerName: "Carol" },
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("stays when a part of it is missing", () =>
    Effect.gen(function* () {
      const { joinedOn, owner, ...clan } = CLAN;
      yield* sync({ clan });
      assert.deepStrictEqual(yield* reports, []);
      yield* sync({ clan: CLAN });
      yield* sync({ clan: { ...clan, joinedOn } });
      yield* sync({ clan: { ...clan, owner } });
      yield* sync({ clan });
      assert.deepStrictEqual(yield* reports, [
        { clanName: "The Pax", joinedOn, ownerName: owner },
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("is forgotten once they share no clan", () =>
    Effect.gen(function* () {
      const other = { id: accountIdOf("other"), username: "Other" };
      yield* sync({ clan: CLAN });
      yield* sync({ ...other, clan: { ...CLAN, owner: "Bob" } });
      yield* sync({
        id: ME,
        clan: { name: "", rank: -1, icon: -1, title: "" },
      });
      assert.deepStrictEqual(yield* reports, [
        { clanName: "The Pax", joinedOn: "2024-03-09", ownerName: "Bob" },
      ]);
    }).pipe(onOwnDatabase),
  );
});
