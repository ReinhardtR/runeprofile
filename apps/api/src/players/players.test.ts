import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { Activities } from "../activities/activities.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertLook, uuid } from "../testing/rows.ts";
import { ME, TestLayer, World, sync } from "../testing/world.ts";
import { Players } from "./players.ts";

const onOwnDatabase = Effect.provide(TestLayer);
const OTHER = accountIdOf("other");

const filesOf = (name: string, logo: string) => [
  name,
  `clan-images/${logo}`,
  `player-pictures/4/face/etag of ${name}`,
  `player-pictures/4/portrait/etag of ${name}`,
];

describe("a player", () => {
  it.effect("goes away with all that we have of them", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { files, kv } = yield* World;
      const players = yield* Players;
      for (const [id, username, logo] of [
        [ME, "Me", "a.png"],
        [OTHER, "Other", "b.png"],
      ] as const) {
        const progress = {
          id,
          username,
          items: { 20997: 1 },
          combatAchievementTiers: { 1: 2 },
          combatAchievementVarps: { 3116: 1 },
        };
        yield* sync(progress);
        yield* sync({ ...progress, skills: { Attack: 13_034_431 } });
        yield* insertLook(username, { clanName: username, logo });
        yield* insert("discord_watches", {
          id: username,
          channelId: "1",
          targetType: "player",
          targetId: id,
        });
        for (const file of filesOf(username.toLowerCase(), logo)) {
          files.set(file, "file");
        }
        kv.set(`item-discrepancy:${id}`, "{}");
      }
      yield* asRequest(players.remove(ME));

      const tables = yield* sql<{ readonly name: string }>`
        select table_name::text as name from information_schema.columns
        where table_schema = 'public' and column_name = 'account_id'
      `;
      const left = yield* Effect.forEach(tables, ({ name }) =>
        Effect.map(
          sql`select from ${sql(name)} where account_id = ${ME}`,
          (rows) => (rows.length > 0 ? [name] : []),
        ),
      );
      assert.deepStrictEqual(left.flat(), []);
      assert.deepStrictEqual(yield* sql`select username from accounts`, [
        { username: "Other" },
      ]);
      // The page is of the clan, which can have someone else pay for it.
      assert.deepStrictEqual(
        [...files.keys()],
        ["clan-images/a.png", ...filesOf("other", "b.png")],
      );
      // They can come back, and are followed again then.
      assert.lengthOf(yield* sql`select from discord_watches`, 2);
      assert.deepStrictEqual([...kv.keys()].sort(), [
        `item-discrepancy:${OTHER}`,
      ]);

      const gone = yield* Effect.flip(asRequest(players.remove(ME)));
      assert.strictEqual(gone._tag, "AccountNotFound");
    }).pipe(onOwnDatabase),
  );

  it.effect("can choose which page of the log shows first", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const players = yield* Players;
      yield* sync();
      yield* players.setDefaultClogPage(ME, "Vorkath");
      const nobody = players.setDefaultClogPage(OTHER, "Zulrah");
      assert.strictEqual((yield* Effect.flip(nobody))._tag, "AccountNotFound");
      assert.deepStrictEqual(
        yield* sql`select default_clog_page from accounts`,
        [{ defaultClogPage: "Vorkath" }],
      );
    }).pipe(onOwnDatabase),
  );
});

describe("activities", () => {
  const drop = (value: number) =>
    ({ type: "valuable_drop", data: { itemId: 20997, value } }) as const;

  it.effect("of the plugin are saved in the clan and posted", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { posted } = yield* World;
      const activities = yield* Activities;
      yield* sync({ clan: { name: "The Pax", rank: 1, icon: 1, title: "" } });
      yield* asRequest(activities.report(ME, []));
      assert.deepStrictEqual(posted, []);
      yield* asRequest(activities.report(ME, [drop(1), drop(2)]));
      assert.deepStrictEqual(
        posted.map(({ clanName, activities }) => [clanName, activities]),
        [["The Pax", [drop(1), drop(2)]]],
      );
      assert.deepStrictEqual(
        yield* sql`
          select clan_name, activity_type from clan_activities
          join activities using (created_at) where id = activity_id
        `,
        [1, 2].map(() => ({
          clanName: "the pax",
          activityType: "valuable_drop",
        })),
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("can only be removed by who did them", () =>
    Effect.gen(function* () {
      const activities = yield* Activities;
      yield* sync();
      yield* insert("activities", { id: uuid(1), accountId: ME, ...drop(1) });
      const removal = (accountId: typeof ME) =>
        activities.remove({ id: uuid(1), accountId });
      const refused = yield* Effect.flip(removal(OTHER));
      assert.strictEqual(refused._tag, "ActivityNotFound");
      yield* removal(ME);
      yield* Effect.flip(removal(ME));
    }).pipe(onOwnDatabase),
  );
});
