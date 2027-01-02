import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import { Effect, Redacted } from "effect";
import { SqlClient } from "effect/sql";
import * as Migrator from "effect/sql/Migrator";

import * as Database from "./database.ts";
import * as Migrations from "./migrations.ts";
import baseline from "./migrations/0001_baseline.ts";
import hiscoreChecks from "./migrations/0002_hiscore_checks.ts";
import groupSearch from "./migrations/0003_group_search.ts";
import { insert } from "./testing/insert.ts";
import * as Postgres from "./testing/postgres.ts";

interface Supporter {
  readonly id: string;
  /** Of who made it, as it is now. */
  readonly clan?: string;
  readonly rank?: number;
  readonly page?: object;
  readonly support?: object;
}

/** What production had before there were tables for clans. */
const runBeforeClans = Migrator.make({})({
  table: Migrations.TABLE,
  loader: Migrator.fromRecord({
    "0001_baseline": baseline,
    "0002_hiscore_checks": hiscoreChecks,
    "0003_group_search": groupSearch,
  }),
});

const FREE = { hasFreeClanPerks: true };
const at = (day: number) => `2026-12-0${day} 12:00:00`;

/** What the tables for clans make of what was there before them. */
const migrated = (supporters: ReadonlyArray<Supporter>) =>
  Effect.gen(function* () {
    const url = yield* Postgres.emptyUrl;
    return yield* Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runBeforeClans;
      for (const supporter of supporters) {
        const { id, clan = "The Pax", rank = 1, page, support } = supporter;
        yield* insert("accounts", {
          id,
          username: id,
          accountType: 0,
          clanName: clan,
          clanRank: rank,
        });
        if (support) {
          yield* insert("supporters", { accountId: id, ...support });
        }
        if (page) {
          yield* insert("clan_pages", {
            accountId: id,
            clanName: "The Pax",
            updatedAt: at(1),
            ...page,
          });
        }
      }
      yield* Migrations.run;
      return {
        clans: yield* sql`
          select lower(name) as name, owner_id from clans order by 1
        `,
        staff: yield* sql`
          select account_id, lower(name) as clan
          from clan_staff join clans on id = clan_id order by account_id
        `,
        looks: yield* sql`
          select lower(name) as clan, sponsor_id, status, patreon_user_id,
            approved_at is not null as is_approved
          from clan_looks
          join clans on clans.id = clan_id
          join clan_sponsors using (clan_id)
          order by 1
        `,
      };
    }).pipe(Effect.provide(Database.layer(Redacted.make(url))));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

it.effect("an owner with an approved page has their clan already", () =>
  Effect.gen(function* () {
    const { clans, staff, looks } = yield* migrated([
      {
        id: "owner",
        rank: 126,
        page: { status: "approved" },
        support: {
          patreonUserId: "u1",
          patreonTier: "clan",
          hasPatreonClanPage: true,
          // They would stay staff when they hand the clan over.
          isClanEditor: true,
        },
      },
      {
        id: "waiting",
        clan: "Other",
        rank: 126,
        page: { clanName: "other", status: "pending" },
      },
      {
        id: "left",
        clan: "Other",
        rank: 126,
        page: { clanName: "Third", status: "approved" },
      },
      { id: "editor", clan: "the pax", support: { isClanEditor: true } },
      { id: "nobody", clan: "Fourth" },
    ]);
    assert.deepStrictEqual(clans, [
      { name: "other", ownerId: null },
      { name: "the pax", ownerId: "owner" },
      { name: "third", ownerId: null },
    ]);
    assert.deepStrictEqual(staff, [{ accountId: "editor", clan: "the pax" }]);
    assert.deepStrictEqual(looks, [
      {
        clan: "other",
        sponsorId: "waiting",
        status: "pending",
        patreonUserId: null,
        isApproved: false,
      },
      {
        clan: "the pax",
        sponsorId: "owner",
        status: "approved",
        patreonUserId: "u1",
        isApproved: true,
      },
      {
        clan: "third",
        sponsorId: "left",
        status: "approved",
        patreonUserId: null,
        isApproved: true,
      },
    ]);
  }),
);

const shows: Supporter = {
  id: "shows",
  rank: 126,
  page: { status: "approved" },
  support: FREE,
};

it.effect.each<readonly [string, ReadonlyArray<Supporter>]>([
  [
    "a newer one that waits",
    [
      shows,
      { id: "b", page: { status: "pending", updatedAt: at(5) }, support: FREE },
    ],
  ],
  [
    "one that was turned down",
    [shows, { id: "b", page: { status: "blocked", updatedAt: at(5) } }],
  ],
  [
    "one of someone who doesn't support us anymore",
    [
      {
        ...shows,
        support: {
          patreonTier: "clan",
          patreonUserId: "u1",
          hasPatreonClanPage: true,
        },
      },
      {
        id: "b",
        page: { status: "pending", updatedAt: at(5) },
        support: { patreonUserId: "u2", hasPatreonClanPage: true },
      },
    ],
  ],
  [
    "one that was replaced",
    [
      shows,
      {
        id: "b",
        page: { status: "replaced", updatedAt: at(5) },
        support: FREE,
      },
    ],
  ],
  [
    "one that hides as its maker isn't the owner anymore",
    [
      { ...shows, page: { status: "pending" } },
      {
        id: "b",
        page: { status: "approved", updatedAt: at(5) },
        support: FREE,
      },
    ],
  ],
  [
    "one that hides, but one of who we let change it",
    [
      {
        ...shows,
        rank: 1,
        page: { status: "pending" },
        support: { ...FREE, isClanEditor: true },
      },
      {
        id: "b",
        page: { status: "approved", updatedAt: at(5) },
        support: FREE,
      },
    ],
  ],
  [
    "one of someone who left",
    [
      {
        ...shows,
        page: { status: "pending" },
      },
      {
        id: "b",
        clan: "Other",
        page: { status: "pending", updatedAt: at(5) },
        support: FREE,
      },
    ],
  ],
])("a clan keeps the page that shows, not %s", ([, supporters]) =>
  Effect.gen(function* () {
    for (const order of [supporters, supporters.toReversed()]) {
      const { looks } = yield* migrated(order);
      assert.deepStrictEqual(
        looks.map(({ sponsorId }) => sponsorId),
        ["shows"],
      );
    }
  }),
);

it.effect("a page that was replaced doesn't come back", () =>
  Effect.gen(function* () {
    const { looks } = yield* migrated([
      { id: "a", page: { status: "replaced" }, support: FREE },
    ]);
    assert.deepStrictEqual(looks, []);
  }),
);

it.effect("a page that was turned down only counts for who can change it", () =>
  Effect.gen(function* () {
    const blocked = { status: "blocked" };
    const { looks } = yield* migrated([
      {
        id: "owner",
        clan: "A",
        rank: 126,
        page: { ...blocked, clanName: "A" },
      },
      {
        id: "editor",
        clan: "B",
        page: { ...blocked, clanName: "B" },
        support: { isClanEditor: true },
      },
      // These clans have another owner, or will.
      { id: "member", clan: "C", page: { ...blocked, clanName: "C" } },
      { id: "left", clan: "E", rank: 126, page: { ...blocked, clanName: "D" } },
    ]);
    assert.deepStrictEqual(
      looks.map(({ clan, status }) => [clan, status]),
      [
        ["a", "blocked"],
        ["b", "blocked"],
      ],
    );
  }),
);

it.effect("an editor without a clan doesn't make one without a name", () =>
  Effect.gen(function* () {
    const { clans, staff } = yield* migrated([
      { id: "editor", clan: "", support: { isClanEditor: true } },
    ]);
    assert.deepStrictEqual([clans, staff], [[], []]);
  }),
);
