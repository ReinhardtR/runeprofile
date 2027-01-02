import { assert, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { ClanPages } from "../clans/clan-pages.ts";
import { Clans } from "../clans/clans.ts";
import { Supporters } from "../supporters/supporters.ts";
import { asRequest } from "../testing/request.ts";
import {
  accountIdOf,
  insertClan,
  insertLook,
  insertMember,
  insertStaff,
} from "../testing/rows.ts";
import { TestLayer, makeSlow, sleep } from "../testing/world.ts";

/** Each with a clan, and all of them with one Patreon. */
const withOwners = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    for (const name of ["First", "Second"]) {
      const clanName = `Clan ${name}`;
      yield* insertMember(name, { clanName, clanRank: 126 });
      yield* insert("supporters", {
        accountId: accountIdOf(name),
        patreonUserId: "u1",
        patreonTier: "clan",
      });
      yield* insertClan(name, clanName);
    }
    return yield* test;
  }).pipe(Effect.provide(TestLayer));

const save = (name: string) =>
  ClanPages.use((pages) =>
    asRequest(pages.save(accountIdOf(name), { links: {}, moves: true })),
  );
const connect = (name: string, userId = "u1") =>
  Supporters.use((supporters) =>
    asRequest(supporters.connect(accountIdOf(name), { userId, tier: "clan" })),
  );
const payers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql<{ readonly patreonUserId: string }>`
    select patreon_user_id from clan_sponsors where patreon_user_id is not null
  `;
});

it.effect("support that ends during a save ends the page too", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const supporters = yield* Supporters;
    yield* makeSlow("clan_looks");
    const saving = yield* Effect.forkChild(Effect.exit(save("First")));
    yield* sleep(200);
    yield* asRequest(
      supporters.applyEvent({
        userId: "u1",
        tier: null,
        name: null,
        isNew: false,
        memberSince: null,
      }),
    );
    yield* Fiber.join(saving);
    yield* sql`update clan_looks set status = 'approved'`;
    const clans = yield* Clans;
    assert.isNull(yield* clans.page("Clan First"));
  }).pipe(withOwners),
);

it.effect("saving and connecting at once don't wait for each other", () =>
  Effect.gen(function* () {
    yield* insertLook("First", {
      clanName: "Clan First",
      patreonUserId: "u1",
    });
    yield* makeSlow("clan_looks");
    for (const userId of ["u1", "u2", "u1"]) {
      const exits = yield* Effect.all(
        [
          Effect.exit(save("First")),
          Effect.exit(connect("First", userId)),
          Effect.exit(save("Second")),
        ],
        { concurrency: "unbounded" },
      );
      assert.lengthOf(
        exits.filter(({ _tag }) => _tag === "Success"),
        3,
      );
      const all = yield* payers;
      assert.strictEqual(
        new Set(all.map((one) => one.patreonUserId)).size,
        all.length,
      );
    }
  }).pipe(withOwners),
);

it.effect("two who pay for a page at once share it", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* insertMember("Deputy", { clanName: "Clan First" });
    yield* insertStaff("Deputy", yield* insertClan(null, "Clan First"));
    yield* insert("supporters", {
      accountId: accountIdOf("Deputy"),
      patreonUserId: "u2",
      patreonTier: "clan",
    });
    yield* makeSlow("clan_looks");
    yield* Effect.all([save("First"), save("Deputy")], {
      concurrency: "unbounded",
    });
    assert.lengthOf(yield* sql`select from clan_looks`, 1);
    assert.lengthOf(yield* payers, 1);
  }).pipe(withOwners),
);
