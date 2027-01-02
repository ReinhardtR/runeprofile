import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { nameKey } from "@runeprofile/domain/clan-roster";

import { listOf } from "../testing/clan-lists.ts";
import {
  MEMBERS,
  ban,
  change,
  insertKnown,
  insertPax,
  ownerOf,
  says,
} from "../testing/clans.ts";
import { asRequest } from "../testing/request.ts";
import {
  accountIdOf,
  insertClan,
  insertLook,
  insertStaff,
} from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer, World } from "../testing/world.ts";
import * as ClanClaimsSql from "./clan-claims-sql.ts";
import { ClanClaims } from "./clan-claims.ts";
import { ClanReports } from "./clan-reports.ts";
import { ClanStaff } from "./clan-staff.ts";
import { ClanSyncs } from "./clan-syncs.ts";

const onOwnDatabase = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.andThen(insertPax, test).pipe(Effect.provide(TestLayer));

const managementOf = (name: string) =>
  ClanStaff.use((staff) => staff.management(accountIdOf(name)));
const claim = (name: string) =>
  ClanClaims.use((claims) => asRequest(claims.claim(accountIdOf(name)))).pipe(
    Effect.andThen(managementOf(name)),
  );
const denyAll = SqlClient.SqlClient.use(
  (sql) => sql`update clan_claims set status = 'denied'`,
);
const saysNothing = (name: string) =>
  SqlClient.SqlClient.use(
    (sql) => sql`
      delete from clan_reports where account_id = ${accountIdOf(name)}
    `,
  );

/** Gus runs the clan too, with a game that says nothing of its owner. */
const withStaff = Effect.gen(function* () {
  yield* insertKnown("Gus");
  yield* insertStaff("Gus", yield* insertClan());
});

describe("claiming a clan", () => {
  it.effect("works right away when members agree", () =>
    Effect.gen(function* () {
      const { news } = yield* World;
      assert.deepInclude(yield* managementOf("Alice"), {
        role: null,
        canClaim: true,
        claim: null,
      });
      assert.deepInclude(yield* claim("Alice"), {
        role: "owner",
        canClaim: false,
        claim: null,
      });
      assert.deepInclude(yield* claim("Alice"), { role: "owner" });
      assert.strictEqual(yield* ownerOf(), "Alice");
      assert.isEmpty(news);
    }).pipe(onOwnDatabase),
  );

  it.effect("is only for who is the owner in the game", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* tagOf(claim("Bob")), "NotClanOwner");
      for (const columns of [
        { clanRank: 125 },
        { clanRank: null },
        { clanRank: 126, clanName: null },
        { clanRank: 126, clanName: "" },
      ]) {
        yield* change("Alice", columns);
        assert.strictEqual(yield* tagOf(claim("Alice")), "NotClanOwner");
      }
      yield* change("Alice", { clanName: "The Pax" });
      yield* ban("Alice");
      for (const name of ["Alice", "Nobody"]) {
        assert.strictEqual(yield* tagOf(claim(name)), "AccountNotFound");
      }
      assert.isUndefined(yield* ownerOf());
    }).pipe(onOwnDatabase),
  );

  it.effect.each<readonly [string, ReturnType<typeof change>]>([
    ["too few agree", saysNothing("Bob")],
    ["someone disagrees", says("Bob", "Zed")],
    [
      "someone new disagrees",
      Effect.andThen(
        insertKnown("Gus", { createdAt: "now" }),
        says("Gus", "Zed"),
      ),
    ],
    ["one who agrees is too new", change("Bob", { days: 29 })],
    ["one who agrees didn't sync lately", change("Bob", { days: 31 })],
    ["one who agrees said so long ago", says("Bob", "Alice", { daysAgo: 31 })],
    [
      "one who agrees said it about another clan",
      Effect.andThen(
        saysNothing("Bob"),
        says("Bob", "Alice", { clanName: "Other" }),
      ),
    ],
    ["one who agrees is banned", ban("Bob")],
    ["another says to be the owner", change("Bob", { clanRank: 126 })],
    ["staff who are there don't say who owns it", withStaff],
    ["the owner's profile is new", change("Alice", { days: 3 })],
    [
      "the owner just took this name",
      insert("name_changes", {
        accountId: accountIdOf("Alice"),
        oldName: "Zed",
        newName: "Alice",
      }),
    ],
  ])("waits for an admin when %s", ([, happens]) =>
    Effect.gen(function* () {
      const { news } = yield* World;
      yield* happens;
      const waits = {
        role: null,
        claim: "pending",
        canClaim: false,
        staff: [],
      } as const;
      assert.deepInclude(yield* claim("Alice"), waits);
      assert.deepInclude(yield* claim("Alice"), waits);
      assert.isNull(yield* ownerOf());
      assert.deepStrictEqual(
        news.map(({ fields }) => fields.map(({ value }) => value)),
        [["The Pax", "Alice"]],
      );
    }).pipe(onOwnDatabase),
  );

  it.effect.each<readonly [string, ReturnType<typeof change>]>([
    ["say so too", says("Gus", "Alice")],
    ["didn't sync lately", change("Gus", { days: 31 })],
    ["left", change("Gus", { clanName: "Other" })],
  ])("works right away when staff %s", ([, happens]) =>
    Effect.gen(function* () {
      yield* withStaff;
      assert.strictEqual((yield* claim("Alice"))?.claim, "pending");
      yield* happens;
      assert.strictEqual((yield* claim("Alice"))?.role, "owner");
    }).pipe(onOwnDatabase),
  );

  it.effect("doesn't look at old news", () =>
    Effect.gen(function* () {
      yield* insertKnown("Old", { clanRank: 126 });
      yield* insertKnown("Older");
      yield* change("Old", { days: 40 });
      yield* change("Older", { days: 40 });
      yield* says("Older", "Old", { daysAgo: 40 });
      yield* says("Bob", "Zed", { clanName: "the pax", daysAgo: 2 });
      yield* claim("Alice");
      assert.strictEqual(yield* ownerOf(), "Alice");
    }).pipe(onOwnDatabase),
  );

  it.effect("stays turned down for that clan", () =>
    Effect.gen(function* () {
      const { news } = yield* World;
      yield* saysNothing("Bob");
      yield* claim("Alice");
      yield* denyAll;
      assert.deepInclude(yield* claim("Alice"), {
        claim: "denied",
        canClaim: false,
      });
      // Not by claiming another one in between. Nobody hears about that, as
      // anyone can make up a clan.
      yield* change("Alice", { clanName: "Other" });
      assert.strictEqual((yield* claim("Alice"))?.claim, "pending");
      yield* change("Alice", { clanName: "The Pax" });
      // Nor once enough members say so.
      yield* says("Bob", "Alice");
      assert.strictEqual((yield* claim("Alice"))?.claim, "denied");
      assert.isNull(yield* ownerOf());
      assert.lengthOf(news, 1);
    }).pipe(onOwnDatabase),
  );

  it.effect("sees through the ways to write a space", () =>
    Effect.gen(function* () {
      yield* change("Alice", { username: "Ali_ce a" });
      for (const name of MEMBERS) yield* says(name, "ali\u00a0ce-A");
      assert.strictEqual((yield* claim("Alice"))?.role, "owner");

      const sql = yield* SqlClient.SqlClient;
      for (const name of ["_Ab-c\u00a0D ", "x y", "Zé"]) {
        const [row] = yield* sql<{ readonly key: string }>`
          select ${ClanClaimsSql.nameKey(sql, sql`${name}::text`)} as key
        `;
        assert.strictEqual(row?.key, nameKey(name));
      }
    }).pipe(onOwnDatabase),
  );

  it.effect("goes to a new owner only once the old one stopped", () =>
    Effect.gen(function* () {
      yield* claim("Alice");
      yield* insertStaff("Bob", yield* insertClan());
      yield* change("Bob", { clanRank: 126 });
      for (const name of ["Alice", "Cat", "Dan", "Eve", "Fay"]) {
        yield* says(name, "Bob");
      }
      assert.strictEqual((yield* claim("Bob"))?.claim, "pending");
      assert.strictEqual(yield* ownerOf(), "Alice");

      yield* change("Alice", { clanRank: 125 });
      assert.deepInclude(yield* claim("Bob"), { role: "owner", staff: [] });
      assert.strictEqual(yield* ownerOf(), "Bob");
      assert.isNull((yield* managementOf("Alice"))?.role);
    }).pipe(onOwnDatabase),
  );

  it.effect("gives up the clan they had before", () =>
    Effect.gen(function* () {
      yield* claim("Alice");
      for (const name of ["Alice", ...MEMBERS]) {
        yield* change(name, { clanName: "New Pax" });
        yield* says(name, "Alice", { clanName: "New Pax" });
      }
      assert.isNull((yield* managementOf("Alice"))?.role);
      yield* claim("Alice");
      assert.isNull(yield* ownerOf());
      assert.strictEqual(yield* ownerOf("New Pax"), "Alice");
    }).pipe(onOwnDatabase),
  );

  it.effect("isn't possible for a clan that we blocked", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* claim("Alice");
      yield* sql`update clans set blocked_at = now()`;
      assert.deepInclude(yield* managementOf("Alice"), {
        role: null,
        isBlocked: true,
        canClaim: false,
      });
      assert.strictEqual(yield* tagOf(claim("Alice")), "ClanBlocked");
    }).pipe(onOwnDatabase),
  );
});

describe("someone who makes up their own profile", () => {
  it.effect("can't take a clan that someone has", () =>
    Effect.gen(function* () {
      yield* claim("Alice");
      yield* insertKnown("Mallory", { clanRank: 126 });
      assert.strictEqual((yield* claim("Mallory"))?.claim, "pending");
      assert.strictEqual((yield* managementOf("Alice"))?.role, "owner");
    }).pipe(onOwnDatabase),
  );

  it.effect("can't win with fake members while real ones sync", () =>
    Effect.gen(function* () {
      yield* insertKnown("Mallory", { clanRank: 126 });
      for (const n of [0, 1, 2, 3, 4, 5, 6, 7]) {
        yield* insertKnown(`Fake ${n}`);
        yield* says(`Fake ${n}`, "Mallory");
      }
      assert.strictEqual((yield* claim("Mallory"))?.claim, "pending");
      assert.isNull(yield* ownerOf());
    }).pipe(onOwnDatabase),
  );

  it.effect.each(["stays", "is undone"])(
    "can't win by taking off other staff with a list that %s",
    (fate) =>
      Effect.gen(function* () {
        const syncs = yield* ClanSyncs;
        const mallory = accountIdOf("Mallory");
        const fakes = [1, 2, 3, 4, 5].map((n) => `Fake ${n}`);
        for (const name of ["Alice", ...MEMBERS]) {
          yield* change(name, { clanName: "Other" });
        }
        for (const name of ["Mallory", ...fakes]) {
          yield* insertKnown(name);
          yield* says(name, "Mallory");
        }
        yield* withStaff;
        yield* insertStaff("Mallory", yield* insertClan());

        yield* syncs.send(mallory, listOf(["Mallory", ...fakes]));
        const { waiting } = yield* syncs.overview(mallory);
        yield* syncs.confirm(mallory, waiting?.id ?? 0);
        if (fate === "is undone") {
          const { history } = yield* syncs.overview(mallory);
          yield* syncs.undo(mallory, history[0]?.id ?? 0);
        }
        yield* change("Mallory", { clanRank: 126 });
        assert.strictEqual((yield* claim("Mallory"))?.claim, "pending");

        yield* change("Gus", { clanName: "Other" });
        assert.strictEqual((yield* claim("Mallory"))?.role, "owner");
      }).pipe(onOwnDatabase),
  );

  it.effect("can't win by taking off who disagrees, as staff", () =>
    Effect.gen(function* () {
      const syncs = yield* ClanSyncs;
      const mallory = accountIdOf("Mallory");
      const fakes = [1, 2, 3, 4, 5].map((n) => `Fake ${n}`);
      for (const name of ["Mallory", ...fakes]) {
        yield* insertKnown(name);
        yield* says(name, "Mallory");
      }
      // Alice had it, and gave it to Bob in the game.
      yield* insertStaff("Mallory", yield* insertClan("Alice"));
      for (const name of MEMBERS) yield* says(name, "Bob");
      yield* change("Alice", { clanName: "Other" });

      yield* syncs.send(mallory, listOf(["Mallory", ...fakes]));
      const { waiting } = yield* syncs.overview(mallory);
      yield* syncs.confirm(mallory, waiting?.id ?? 0);
      yield* change("Mallory", { clanRank: 126 });
      assert.strictEqual((yield* claim("Mallory"))?.claim, "pending");

      // Who is in another clan since has no say in it.
      for (const name of MEMBERS) yield* change(name, { clanName: "Other" });
      yield* claim("Mallory");
      assert.strictEqual(yield* ownerOf(), "Mallory");
    }).pipe(onOwnDatabase),
  );
});

describe("a clan with a new name", () => {
  const JOINED = { joinedOn: "2024-03-09" };
  const EVERYONE = ["Alice", ...MEMBERS];

  /** What happens after a sync. */
  const sync = Effect.fnUntraced(function* (
    name: string,
    clanName: string,
    { joinedOn = JOINED.joinedOn, owner = "Alice" } = {},
  ) {
    yield* change(name, { clanName });
    const reports = yield* ClanReports;
    yield* asRequest(
      reports.save(accountIdOf(name), { name: clanName, joinedOn, owner }),
    );
  });
  const allSync = (clanName: string, joinedOn?: string) =>
    Effect.forEach(
      EVERYONE,
      (name) =>
        sync(name, clanName, joinedOn === undefined ? {} : { joinedOn }),
      { discard: true },
    );

  const withClaimed = <A, E, R>(test: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      for (const name of EVERYONE) yield* says(name, "Alice", JOINED);
      yield* claim("Alice");
      yield* insertStaff("Bob", yield* insertClan());
      yield* insertLook("Alice", { links: { website: "https://pax.com/" } });
      return yield* test;
    }).pipe(onOwnDatabase);

  const clanIdOf = Effect.fnUntraced(function* (name: string) {
    const sql = yield* SqlClient.SqlClient;
    const [clan] = yield* sql<{ readonly id: number }>`
      select id from clans where name = ${name}
    `;
    return clan?.id;
  });

  it.effect("keeps its page and staff once enough members are in it", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const id = yield* clanIdOf("The Pax");
      // One short of enough.
      for (const name of EVERYONE.slice(0, -1)) yield* sync(name, "The Pox");
      assert.deepInclude(yield* managementOf("Alice"), {
        role: null,
        canClaim: true,
        renamedFrom: "The Pax",
      });
      assert.isUndefined(yield* clanIdOf("The Pox"));

      yield* sync("Fay", "The Pox");
      assert.strictEqual(yield* clanIdOf("The Pox"), id);
      assert.isUndefined(yield* clanIdOf("The Pax"));
      assert.deepInclude(yield* managementOf("Alice"), {
        role: "owner",
        renamedFrom: null,
        staff: [{ username: "Bob", isInClan: true }],
      });
      assert.deepStrictEqual(yield* sql`select clan_id from clan_looks`, [
        { clanId: id },
      ]);
      assert.deepStrictEqual(
        yield* sql`select clan_id, old_name, new_name from clan_name_changes`,
        [{ clanId: id, oldName: "The Pax", newName: "The Pox" }],
      );
    }).pipe(withClaimed),
  );

  it.effect("keeps the Discord channels that follow it", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const watch = (channelId: string, targetId: string, type = "clan") => ({
        id: `${channelId} ${targetId}`,
        channelId,
        targetType: type,
        targetId,
      });
      yield* insert("discord_watches", [
        watch("one", "the pax"),
        // From before we stored them in lower case.
        watch("two", "The Pax"),
        watch("both", "the pax"),
        watch("both", "the pox"),
        watch("other", "someone else"),
        watch("player", "the pax", "player"),
      ]);
      yield* allSync("The Pox");
      const watches = yield* sql<{ readonly watch: string }>`
        select channel_id || ': ' || target_id as watch from discord_watches
      `;
      assert.sameMembers(
        watches.map(({ watch }) => watch),
        [
          "both: the pox",
          "one: the pox",
          "other: someone else",
          "player: the pax",
          "two: the pox",
        ],
      );
    }).pipe(withClaimed),
  );

  it.effect("can go back to a name that it had", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* allSync("The Pox");
      yield* sql`
        update clan_reports set reported_at = now() - interval '2 days'
      `;
      yield* allSync("The Pax");
      assert.strictEqual(yield* ownerOf(), "Alice");
      assert.lengthOf(yield* sql`select from clans`, 1);
    }).pipe(withClaimed),
  );

  it.effect("isn't one that everyone left for another", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* allSync("Other", "2026-12-01");
      assert.deepInclude(yield* managementOf("Alice"), {
        canClaim: true,
        renamedFrom: null,
      });
      assert.strictEqual(yield* ownerOf(), "Alice");
      // Nor when they joined both on the same day.
      yield* sql`update clan_reports set joined_on = reported_at::date`;
      assert.isNull((yield* managementOf("Alice"))?.renamedFrom);
    }).pipe(withClaimed),
  );

  it.effect("isn't a way into the clan of someone else", () =>
    Effect.gen(function* () {
      yield* insertKnown("Zed", { clanRank: 126, clanName: "Victims" });
      yield* insertKnown("Vic", { clanName: "Victims" });
      yield* says("Vic", "Zed", { clanName: "Victims" });
      yield* allSync("Victims");
      assert.strictEqual(yield* ownerOf(), "Alice");
      assert.strictEqual((yield* claim("Alice"))?.claim, "pending");
    }).pipe(withClaimed),
  );

  it.effect("isn't one that its owner left to someone else", () =>
    Effect.gen(function* () {
      // Bob has it in the game now. Alice started another with friends, and
      // says that she joined that one on the same day.
      yield* change("Bob", { clanRank: 126 });
      for (const name of MEMBERS) {
        yield* sync(name, "The Pax", { owner: "Bob" });
      }
      for (const n of [1, 2, 3, 4, 5]) {
        yield* insertKnown(`Friend ${n}`);
        yield* sync(`Friend ${n}`, "Other", { joinedOn: "2026-12-01" });
      }
      yield* sync("Alice", "Other");
      assert.strictEqual((yield* claim("Alice"))?.claim, "pending");
      assert.deepStrictEqual((yield* managementOf("Bob"))?.staff, [
        { username: "Bob", isInClan: true },
      ]);
    }).pipe(withClaimed),
  );

  it.effect.each(["old", "new"])(
    "keeps a claim that was turned down under the %s name",
    (turnedDown) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const old = yield* clanIdOf("The Pax");
        const next = yield* insertClan(null, "The Pox");
        yield* insert(
          "clan_claims",
          [old, next].map((clanId) => ({
            accountId: accountIdOf("Bob"),
            clanId,
            status:
              (clanId === old) === (turnedDown === "old")
                ? "denied"
                : "pending",
          })),
        );
        yield* allSync("The Pox");
        assert.deepStrictEqual(
          yield* sql`select account_id, clan_id, status from clan_claims`,
          [{ accountId: accountIdOf("Bob"), clanId: old, status: "denied" }],
        );
      }).pipe(withClaimed),
  );

  it.effect("takes over claims that wait on the new name", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const id = yield* clanIdOf("The Pax");
      yield* sync("Alice", "The Pox");
      assert.strictEqual((yield* claim("Alice"))?.claim, "pending");
      yield* change("Bob", { clanName: "The Pox", clanRank: 126 });
      yield* claim("Bob");
      yield* change("Bob", { clanRank: 1 });
      yield* allSync("The Pox");
      assert.strictEqual(yield* clanIdOf("The Pox"), id);
      assert.deepStrictEqual(
        yield* sql`select account_id, clan_id, status from clan_claims`,
        [{ accountId: accountIdOf("Bob"), clanId: id, status: "pending" }],
      );
    }).pipe(withClaimed),
  );
});

it.effect("has no evidence for who has no profile", () =>
  Effect.gen(function* () {
    const queries = yield* ClanClaimsSql.make;
    const found = yield* queries.findEvidence(accountIdOf("Nobody"));
    assert.isTrue(Option.isNone(found));
  }).pipe(onOwnDatabase),
);
