import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { listOf } from "../testing/clan-lists.ts";
import { ban, change, insertKnown, insertPax, says } from "../testing/clans.ts";
import {
  checkNow,
  ranked,
  turnChecksOn,
  whoHasATurn,
} from "../testing/hiscore-checks.ts";
import {
  accountIdOf,
  insertClan,
  insertMember,
  insertStaff,
} from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer, World, sync } from "../testing/world.ts";
import { ClanMemberChecks } from "./clan-member-checks.ts";
import { ClanSyncs } from "./clan-syncs.ts";

const EVERYONE = ["Alice", "Bob", "Cat", "Dan", "Eve", "Fay"];
const without = (...names: ReadonlyArray<string>) =>
  EVERYONE.filter((name) => !names.includes(name));

/** Alice to Fay are in The Pax, which nobody manages, for weeks already. */
const withClan = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    yield* insertPax;
    for (const name of EVERYONE) yield* syncedHoursAgo(name, 80);
    return yield* test;
  }).pipe(Effect.provide(TestLayer));

const syncedHoursAgo = Effect.fnUntraced(function* (
  name: string,
  hours: number,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update accounts set updated_at = now() - make_interval(hours => ${hours})
    where id = ${accountIdOf(name)}
  `;
});

const isAsked = (name: string) =>
  ClanMemberChecks.use((checks) => checks.isAsked(accountIdOf(name)));
const send = (
  by: string,
  names: ReadonlyArray<string>,
  fields: Parameters<typeof listOf>[1] = {},
) =>
  ClanMemberChecks.use((checks) =>
    checks.send(accountIdOf(by), listOf(names, fields)),
  );
/** As if this much time went by since the lists so far. */
const wait = Effect.fnUntraced(function* (hours: number) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update clan_member_checks set
      taken_at = taken_at - make_interval(hours => ${hours})
  `;
});
const clanOf = Effect.fnUntraced(function* (name: string) {
  const sql = yield* SqlClient.SqlClient;
  const [player] = yield* sql`
    select clan_name, clan_rank, clan_icon, clan_title from accounts
    where id = ${accountIdOf(name)}
  `;
  return player;
});
const isInClan = (name: string) =>
  Effect.map(clanOf(name), (player) => player?.["clanName"] === "The Pax");

const NO_CLAN = {
  clanName: null,
  clanRank: null,
  clanIcon: null,
  clanTitle: null,
};

describe("a clan that nobody manages", () => {
  it.effect("loses who three members miss for a day", () =>
    Effect.gen(function* () {
      yield* says("Fay", "Alice", { joinedOn: "2024-03-09" });
      const list = [...without("Fay"), "Newcomer"];
      const ranks = { Bob: 5 };
      assert.deepStrictEqual(yield* send("Alice", list, { ranks }), {
        missing: 1,
        removed: 0,
      });
      yield* wait(13);
      yield* send("Bob", list, { ranks });
      yield* wait(13);
      assert.isTrue(yield* isInClan("Fay"));
      assert.deepStrictEqual(yield* send("Cat", list, { ranks }), {
        missing: 1,
        removed: 1,
      });
      assert.deepStrictEqual(yield* clanOf("Fay"), NO_CLAN);

      assert.deepInclude(yield* clanOf("Bob"), { clanRank: 1 });
      const sql = yield* SqlClient.SqlClient;
      assert.deepStrictEqual(
        yield* sql`select count(*)::int as lists from clan_rosters`,
        [{ lists: 0 }],
      );
      const [kept] = yield* sql<{ readonly removed: unknown }>`
        select removed from clan_member_checks where removed is not null
      `;
      assert.containSubset(kept?.removed, [
        {
          accountId: accountIdOf("Fay"),
          before: { clanName: "The Pax", rank: 1, icon: 1, title: "Member" },
        },
      ]);
    }).pipe(withClan),
  );

  it.effect("keeps who another member still sees", () =>
    Effect.gen(function* () {
      yield* send("Alice", without("Fay"));
      yield* wait(10);
      yield* send("Dan", EVERYONE);
      yield* wait(10);
      yield* send("Bob", without("Fay"));
      yield* wait(10);
      yield* send("Cat", without("Fay"));
      assert.isTrue(yield* isInClan("Fay"));
    }).pipe(withClan),
  );

  it.effect("keeps who synced in between", () =>
    Effect.gen(function* () {
      yield* send("Alice", without("Fay"));
      yield* wait(13);
      yield* syncedHoursAgo("Fay", 5);
      yield* send("Bob", without("Fay"));
      yield* wait(13);
      yield* send("Cat", without("Fay"));
      assert.isTrue(yield* isInClan("Fay"));
    }).pipe(withClan),
  );

  it.effect("keeps who probably has another name now", () =>
    Effect.gen(function* () {
      yield* says("Fay", "Alice", { joinedOn: "2024-03-09" });
      const list = [...without("Fay"), "Fay New"];
      const joinedOn = { "Fay New": "2024-03-09" };
      assert.deepStrictEqual(yield* send("Alice", list, { joinedOn }), {
        missing: 0,
        removed: 0,
      });
    }).pipe(withClan),
  );

  it.effect("keeps who can have another name, or that of someone else", () =>
    Effect.gen(function* () {
      for (const name of ["Dan", "Eve"]) {
        yield* says(name, "Alice", { joinedOn: "2024-03-09" });
      }
      yield* says("Fay", "Alice", { joinedOn: "2024-05-20" });
      const list = ["Alice", "Bob", "Cat", "New Dan", "New Eve", "Dan"];
      const joinedOn = {
        "New Dan": "2024-03-09",
        "New Eve": "2024-03-09",
        Dan: "2024-05-20",
      };
      assert.deepStrictEqual(yield* send("Alice", list, { joinedOn }), {
        missing: 0,
        removed: 0,
      });
    }).pipe(withClan),
  );

  it.effect(
    "loses who can have a new name once the hiscores have the old",
    () =>
      Effect.gen(function* () {
        const world = yield* World;
        const sql = yield* SqlClient.SqlClient;
        yield* sql`update accounts set totals_day = current_date - 3`;
        const list = [...without("Fay"), "Newcomer"];
        const agree = Effect.gen(function* () {
          for (const by of ["Alice", "Bob", "Cat"]) {
            yield* wait(13);
            yield* send(by, list);
          }
        });
        yield* agree;
        assert.isTrue(yield* isInClan("Fay"));
        assert.isEmpty(yield* whoHasATurn, "the checks are off");

        yield* turnChecksOn();
        yield* send("Dan", list);
        assert.deepStrictEqual(yield* whoHasATurn, ["Fay"]);
        yield* checkNow("Fay");
        yield* send("Eve", list);
        assert.isTrue(yield* isInClan("Fay"), "not found");

        world.hiscores = ranked({ Attack: 1_500 });
        yield* checkNow("Fay");
        yield* sql`delete from clan_member_checks`;
        yield* sql`update hiscore_checks set xp_known_at = now() - interval '2 days'`;
        yield* agree;
        assert.isTrue(yield* isInClan("Fay"), "found before they were missing");

        yield* sql`update accounts set totals_day = current_date - 3`;
        yield* checkNow("Fay");
        yield* send("Dan", list);
        assert.isFalse(yield* isInClan("Fay"));
      }).pipe(withClan),
  );

  it.effect("keeps everyone when lists are cut off", () =>
    Effect.gen(function* () {
      for (const name of EVERYONE) yield* syncedHoursAgo(name, 40);
      assert.strictEqual(
        yield* tagOf(send("Alice", ["Alice", "Bob", "Cat"])),
        "InvalidRoster",
      );
      assert.isTrue(yield* isAsked("Alice"));
      yield* send("Alice", ["Alice", "Bob", "Cat", "Dan"]);
    }).pipe(withClan),
  );

  it.effect("doesn't count members who left or were banned since", () =>
    Effect.gen(function* () {
      yield* send("Alice", without("Fay"));
      yield* send("Bob", without("Fay"));
      yield* wait(26);
      yield* change("Alice", { clanName: "Another" });
      yield* send("Cat", without("Fay"));
      assert.isTrue(yield* isInClan("Fay"));
      yield* change("Alice", { clanName: "The Pax" });
      yield* ban("Bob");
      yield* send("Dan", without("Fay"));
      assert.isFalse(yield* isInClan("Fay"));
    }).pipe(withClan),
  );

  it.effect("gets its member back by their own sync", () =>
    Effect.gen(function* () {
      yield* change("Fay", { clanName: null });
      yield* sync({
        id: accountIdOf("Fay"),
        username: "Fay",
        clan: { name: "The Pax", rank: 1, icon: 1, title: "Member" },
      });
      assert.isTrue(yield* isInClan("Fay"));
    }).pipe(withClan),
  );
});

describe("who is asked for the list", () => {
  it.effect("is a member, once a day", () =>
    Effect.gen(function* () {
      assert.isTrue(yield* isAsked("Alice"));
      yield* send("Alice", EVERYONE);
      assert.isFalse(yield* isAsked("Alice"));
      assert.isNull(yield* send("Alice", without("Fay")));
      yield* wait(25);
      assert.isTrue(yield* isAsked("Alice"));
    }).pipe(withClan),
  );

  it.effect("is nobody that we can't know yet", () =>
    Effect.gen(function* () {
      yield* insertMember("Newbie");
      assert.isFalse(yield* isAsked("Newbie"));
      assert.isNull(yield* send("Newbie", ["Newbie"]));
      yield* insertKnown("Loner", { clanName: null });
      assert.isFalse(yield* isAsked("Loner"));
      assert.isFalse(yield* isAsked("Nobody"));
      for (const name of ["Dan", "Eve", "Fay"]) {
        yield* syncedHoursAgo(name, 8 * 24);
      }
      assert.isTrue(yield* isAsked("Alice"));
      yield* ban("Cat");
      assert.isFalse(yield* isAsked("Alice"));
    }).pipe(withClan),
  );

  it.effect("is a few of a large clan", () =>
    Effect.gen(function* () {
      const names = Array.from({ length: 30 }, (_, index) => `${index} Extra`);
      for (const name of names) yield* insertKnown(name);
      const asked = yield* Effect.filter([...EVERYONE, ...names], isAsked);
      assert.lengthOf(asked, 8);
    }).pipe(withClan),
  );

  it.effect("is nobody when someone manages the clan", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan("Alice");
      assert.isFalse(yield* isAsked("Bob"));
      yield* change("Alice", { clanRank: 1 });
      assert.isTrue(yield* isAsked("Bob"));
      yield* insertStaff("Cat", clanId);
      assert.isFalse(yield* isAsked("Bob"));
      yield* syncedHoursAgo("Cat", 31 * 24);
      assert.isTrue(yield* isAsked("Bob"));
      const sql = yield* SqlClient.SqlClient;
      yield* sql`update clans set blocked_at = now()`;
      assert.isFalse(yield* isAsked("Bob"));
    }).pipe(withClan),
  );
});

describe("a list of a member", () => {
  it.effect("is refused when it can't be theirs", () =>
    Effect.gen(function* () {
      const tagFor = (...args: Parameters<typeof send>) => tagOf(send(...args));
      assert.strictEqual(
        yield* tagFor("Alice", without("Alice")),
        "InvalidRoster",
      );
      assert.strictEqual(
        yield* tagFor("Alice", EVERYONE, { clanName: "Another" }),
        "InvalidRoster",
      );
      assert.strictEqual(yield* tagFor("Alice", []), "InvalidRoster");
      assert.strictEqual(yield* tagFor("Nobody", []), "AccountNotFound");
      yield* ban("Bob");
      assert.strictEqual(yield* tagFor("Bob", EVERYONE), "Banned");
    }).pipe(withClan),
  );

  it.effect("gives no rights to run the clan", () =>
    Effect.gen(function* () {
      yield* send("Alice", EVERYONE);
      assert.strictEqual(
        yield* tagOf(
          ClanSyncs.use((syncs) =>
            syncs.send(accountIdOf("Alice"), listOf(EVERYONE)),
          ),
        ),
        "NotClanStaff",
      );
    }).pipe(withClan),
  );

  it.effect(
    "is forgotten after a week, or a month when it removed someone",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const senders = Effect.gen(function* () {
          yield* ClanMemberChecks.use((checks) => checks.forgetOld);
          const rows = yield* sql<{ readonly username: string }>`
          select username
          from clan_member_checks join accounts on accounts.id = account_id
          order by username
        `;
          return rows.map(({ username }) => username);
        });
        yield* send("Alice", without("Fay"));
        yield* wait(13);
        yield* send("Bob", without("Fay"));
        yield* wait(13);
        yield* send("Cat", without("Fay"));
        // Nobody is asked for a list from now on.
        yield* insertStaff("Dan", yield* insertClan());
        yield* wait(5 * 24);
        assert.deepStrictEqual(yield* senders, ["Alice", "Bob", "Cat"]);
        yield* wait(2 * 24);
        assert.deepStrictEqual(yield* senders, ["Cat"]);
        yield* wait(23 * 24);
        assert.deepStrictEqual(yield* senders, []);
      }).pipe(withClan),
  );
});
