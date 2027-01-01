import { assert, describe, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { SqlClient } from "effect/sql";

import { MAX_CLAN_STAFF } from "@runeprofile/domain/clan";

import { Players } from "../players/players.ts";
import {
  ban,
  change,
  insertKnown,
  insertPax,
  ownerOf,
} from "../testing/clans.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertClan, insertStaff } from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer } from "../testing/world.ts";
import { ClanStaff } from "./clan-staff.ts";

const withClan = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  insertPax.pipe(
    Effect.andThen(insertClan("Alice")),
    Effect.andThen(test),
    Effect.provide(TestLayer),
  );

const managementOf = (name: string) =>
  ClanStaff.use((staff) => staff.management(accountIdOf(name)));
const add = (owner: string, member: string) =>
  ClanStaff.use((staff) => staff.add(accountIdOf(owner), member));
const remove = (owner: string, member: string) =>
  ClanStaff.use((staff) => staff.remove(accountIdOf(owner), member));
const staffOf = (name: string) =>
  Effect.map(managementOf(name), (management) => management?.staff);

describe("staff", () => {
  it.effect("are picked and removed by the owner", () =>
    Effect.gen(function* () {
      assert.deepInclude(yield* managementOf("Bob"), { role: null, staff: [] });
      yield* add("Alice", "cat");
      yield* add("Alice", "bob");
      yield* add("Alice", "Bob");
      const staff = [
        { username: "Bob", isInClan: true },
        { username: "Cat", isInClan: true },
      ];
      assert.deepStrictEqual(yield* staffOf("Alice"), staff);
      assert.deepInclude(yield* managementOf("Bob"), { role: "staff", staff });

      yield* remove("Alice", "BOB");
      assert.isNull((yield* managementOf("Bob"))?.role);
      assert.strictEqual(yield* tagOf(remove("Alice", "Bob")), "NotClanMember");
    }).pipe(withClan),
  );

  it.effect("can't pick or remove staff, and neither can others", () =>
    Effect.gen(function* () {
      yield* add("Alice", "Bob");
      yield* add("Alice", "Cat");
      yield* insertKnown("Zed", { clanRank: 126, clanName: "Other" });
      yield* insertClan("Zed", "Other");
      yield* insertKnown("Mallory", { clanRank: 126 });
      for (const name of ["Bob", "Dan", "Mallory", "Nobody"]) {
        assert.strictEqual(yield* tagOf(add(name, "Eve")), "NotClanOwner");
        assert.strictEqual(yield* tagOf(remove(name, "Cat")), "NotClanOwner");
      }
      assert.strictEqual(yield* tagOf(add("Zed", "Eve")), "NotClanMember");
      assert.strictEqual(yield* tagOf(remove("Zed", "Cat")), "NotClanMember");
      assert.lengthOf((yield* staffOf("Alice")) ?? [], 2);
    }).pipe(withClan),
  );

  it.effect("have to be in the clan, and not be the owner", () =>
    Effect.gen(function* () {
      yield* insertKnown("Zed", { clanName: "Other" });
      yield* ban("Bob");
      for (const name of ["Zed", "Nobody", "Alice", "Bob"]) {
        assert.strictEqual(yield* tagOf(add("Alice", name)), "NotClanMember");
      }
    }).pipe(withClan),
  );

  it.effect("can't do anything after leaving, until they are back", () =>
    Effect.gen(function* () {
      yield* add("Alice", "Bob");
      yield* change("Bob", { clanName: "Other" });
      assert.deepInclude(yield* managementOf("Bob"), { role: null, staff: [] });
      assert.deepStrictEqual(yield* staffOf("Alice"), [
        { username: "Bob", isInClan: false },
      ]);
      yield* change("Bob", { clanName: "the pax" });
      assert.strictEqual((yield* managementOf("Bob"))?.role, "staff");
      yield* change("Bob", { clanName: null });
      assert.isNull(yield* managementOf("Bob"));
      yield* remove("Alice", "Bob");
      assert.deepStrictEqual(yield* staffOf("Alice"), []);
    }).pipe(withClan),
  );

  it.effect("move along when another clan picks them", () =>
    Effect.gen(function* () {
      yield* add("Alice", "Bob");
      yield* insertKnown("Zed", { clanRank: 126, clanName: "Other" });
      yield* insertClan("Zed", "Other");
      yield* change("Bob", { clanName: "Other" });
      yield* add("Zed", "Bob");
      assert.deepStrictEqual(yield* staffOf("Alice"), []);
      assert.strictEqual((yield* managementOf("Bob"))?.role, "staff");
    }).pipe(withClan),
  );

  it.effect("are limited in number", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      for (const n of Array.range(101, 100 + MAX_CLAN_STAFF)) {
        yield* insertKnown(`Staff ${n}`);
        yield* insertStaff(`Staff ${n}`, clanId);
      }
      assert.strictEqual(yield* tagOf(add("Alice", "Bob")), "ClanStaffFull");
      yield* add("Alice", "Staff 101");
      yield* remove("Alice", "Staff 101");
      yield* add("Alice", "Bob");
    }).pipe(withClan),
  );

  it.effect("don't show while they are banned, and take no place", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      const names = Array.range(101, 100 + MAX_CLAN_STAFF).map(
        (n) => `Staff ${n}`,
      );
      for (const name of names) {
        yield* insertKnown(name);
        yield* insertStaff(name, clanId);
      }
      yield* change("Staff 101", { username: "archive_1", clanName: null });
      yield* ban("Staff 101");
      const shown = ((yield* staffOf("Alice")) ?? []).map(
        ({ username }) => username,
      );
      assert.deepStrictEqual(shown, names.slice(1));
      yield* add("Alice", "Bob");
    }).pipe(withClan),
  );

  it.effect("can't be picked for a blocked clan", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`update clans set blocked_at = now()`;
      assert.strictEqual(yield* tagOf(add("Alice", "Bob")), "NotClanOwner");
    }).pipe(withClan),
  );
});

it.effect("a profile that is deleted takes its role along, not the clan", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const players = yield* Players;
    yield* add("Alice", "Bob");
    yield* add("Alice", "Cat");
    yield* asRequest(players.remove(accountIdOf("Bob")));
    assert.lengthOf((yield* staffOf("Alice")) ?? [], 1);
    yield* asRequest(players.remove(accountIdOf("Alice")));
    assert.lengthOf(yield* sql`select from clans`, 1);
    assert.isNull(yield* ownerOf());
    assert.strictEqual(yield* tagOf(managementOf("Alice")), "AccountNotFound");
  }).pipe(withClan),
);
