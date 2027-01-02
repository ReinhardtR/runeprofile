import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { createHash } from "node:crypto";

import { insert } from "@runeprofile/database/testing";

import { Players } from "../players/players.ts";
import { listOf } from "../testing/clan-lists.ts";
import {
  ban,
  change,
  insertKnown,
  insertPax,
  ownerOf,
  says,
} from "../testing/clans.ts";
import {
  applyRoster,
  insertCompetition,
  insertCompetitor,
  rankingOf,
} from "../testing/competitions.ts";
import {
  checkNow,
  ranked,
  turnChecksOn,
  whoHasATurn,
} from "../testing/hiscore-checks.ts";
import { asRequest } from "../testing/request.ts";
import {
  accountIdOf,
  insertClan,
  insertLook,
  insertMember,
  insertStaff,
} from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer, World, makeSlow, sync } from "../testing/world.ts";
import { ClanClaims } from "./clan-claims.ts";
import { ClanMemberChecks } from "./clan-member-checks.ts";
import { ClanSyncs } from "./clan-syncs.ts";
import { Clans } from "./clans.ts";

const EVERYONE = ["Alice", "Bob", "Cat", "Dan", "Eve", "Fay"];
const without = (...names: ReadonlyArray<string>) =>
  EVERYONE.filter((name) => !names.includes(name));

/** Alice to Fay are in The Pax, which nobody manages, for weeks already. */
const withClan = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    yield* insertPax;
    for (const name of EVERYONE) yield* syncedHoursAgo(name, 80);
    yield* sayForLong;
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

/** Who says to be in a clan does so for two months already. */
const sayForLong = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update clan_reports set first_reported_at = now() - interval '60 days'
  `;
});
const insertMembers = Effect.fnUntraced(function* (
  names: ReadonlyArray<string>,
) {
  for (const name of names) {
    yield* insertKnown(name);
    yield* says(name, "Alice");
  }
  yield* sayForLong;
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

  it.effect("tells us when it loses more than half", () =>
    Effect.gen(function* () {
      const { news } = yield* World;
      const quiet = Array.from({ length: 12 }, (_, n) => `Quiet ${n}x`);
      yield* insertMembers(quiet);
      for (const name of quiet) yield* syncedHoursAgo(name, 20 * 24);
      for (const name of ["Alice", "Bob", "Cat"]) {
        yield* wait(13);
        yield* send(name, EVERYONE);
      }
      assert.isFalse(yield* isInClan("Quiet 0x"));
      assert.lengthOf(news, 1);
      assert.deepInclude(news[0], {
        title: "Members say that most of their clan left",
        fields: [
          { name: "Clan", value: "The Pax" },
          { name: "Removed", value: "12" },
        ],
      });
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

  it.effect("keeps who still sends lists themselves", () =>
    Effect.gen(function* () {
      yield* send("Alice", without("Fay"));
      yield* send("Bob", without("Fay"));
      yield* wait(24);
      yield* send("Fay", EVERYONE);
      yield* wait(1);
      yield* send("Cat", without("Fay"));
      assert.isTrue(yield* isInClan("Fay"));
    }).pipe(withClan),
  );

  it.effect("keeps its page, as who pays for it isn't taken off", () =>
    Effect.gen(function* () {
      const links = { website: "https://example.com/" };
      yield* insertLook("Fay", { links });
      yield* insert("supporters", {
        accountId: accountIdOf("Fay"),
        hasFreeClanPerks: true,
      });
      for (const name of ["Alice", "Bob", "Cat"]) {
        yield* send(name, without("Eve", "Fay"));
        yield* wait(13);
      }
      assert.isFalse(yield* isInClan("Eve"));
      assert.isTrue(yield* isInClan("Fay"));
      const page = yield* Clans.use((clans) => clans.page("The Pax"));
      assert.deepStrictEqual(page?.links, links);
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

  it.effect("counts once when they send many at the same time", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* makeSlow("clan_member_checks");
      const used = yield* Effect.all(
        Array.from({ length: 5 }, () => send("Alice", EVERYONE)),
        { concurrency: "unbounded" },
      );
      assert.lengthOf(
        used.filter((one) => one !== null),
        1,
      );
      assert.lengthOf(yield* sql`select from clan_member_checks`, 1);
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

  it.effect("is nobody who is new in the clan", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const fakes = ["Mal 1", "Mal 2", "Mal 3"];
      for (const name of fakes) yield* insertKnown(name);
      for (const name of EVERYONE) yield* syncedHoursAgo(name, 8 * 24);
      assert.isEmpty(yield* Effect.filter(fakes, isAsked), "never said it");
      for (const name of fakes) yield* says(name, "Mal 1");
      yield* sql`
        update clan_reports set first_reported_at = greatest(
          now() - interval '29 days', timestamp '2027-01-02 01:00'
        )
      `;
      assert.isEmpty(yield* Effect.filter(fakes, isAsked), "since a while");
      yield* sayForLong;
      assert.deepStrictEqual(yield* Effect.filter(fakes, isAsked), fakes);
    }).pipe(withClan),
  );

  it.effect("is a few of a large clan", () =>
    Effect.gen(function* () {
      const names = Array.from({ length: 30 }, (_, index) => `${index} Extra`);
      yield* insertMembers(names);
      const asked = yield* Effect.filter([...EVERYONE, ...names], isAsked);
      assert.lengthOf(asked, 8);
    }).pipe(withClan),
  );

  it.effect("isn't up to who makes up their own id", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const [day] = yield* sql<{ readonly today: string }>`
        select current_date::text as today
      `;
      const firstIn = (id: string) =>
        createHash("md5").update(`${id}${day?.today}`).digest("hex");
      const picked = Array.from({ length: 20_000 }, (_, n) =>
        `${n}`.padStart(28, "x"),
      )
        .toSorted((a, b) => (firstIn(a) < firstIn(b) ? -1 : 1))
        .slice(0, 8);
      for (const [n, id] of picked.entries()) {
        yield* insertKnown(`Picked ${n}`, { id });
        yield* insert("clan_reports", { accountId: id, clanName: "The Pax" });
      }
      const names = Array.from({ length: 30 }, (_, n) => `Extra ${n}x`);
      yield* insertMembers(names);
      assert.isNotEmpty(yield* Effect.filter([...EVERYONE, ...names], isAsked));
    }).pipe(withClan),
  );

  it.effect("is nobody when the clan has a competition", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* applyRoster(clanId, EVERYONE);
      assert.isTrue(yield* isAsked("Alice"));
      const id = yield* insertCompetition(clanId, { starts: -99, ends: -9 });
      yield* insertCompetitor(id, "Fay", [[0], [500]]);
      for (const name of ["Alice", "Bob", "Cat"]) {
        assert.isNull(yield* send(name, without("Fay")));
        yield* wait(13);
      }
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Fay 500"]);
    }).pipe(withClan),
  );

  it.effect("is nobody in a clan that has another name now", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan("Alice", "New Pax");
      yield* change("Alice", { clanName: "New Pax" });
      yield* insert("clan_name_changes", {
        clanId,
        oldName: "The Pax",
        newName: "New Pax",
      });
      assert.isFalse(yield* isAsked("Bob"));
      yield* insertClan();
      assert.isTrue(yield* isAsked("Bob"));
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

  it.effect("leaves who it removed, also when its sender is gone", () =>
    Effect.gen(function* () {
      for (const name of ["Alice", "Bob", "Cat"]) {
        yield* send(name, without("Fay"));
        yield* wait(13);
      }
      assert.isFalse(yield* isInClan("Fay"));
      yield* Players.use((players) =>
        asRequest(players.remove(accountIdOf("Cat"))),
      );
      const sql = yield* SqlClient.SqlClient;
      assert.deepStrictEqual(
        yield* sql`
          select account_id, removed->0->>'accountId' as removed
          from clan_member_checks where removed is not null
        `,
        [{ accountId: null, removed: accountIdOf("Fay") }],
      );
    }).pipe(withClan),
  );

  it.effect(
    "is forgotten after a week, and what it removed after a month",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const forgetOld = ClanMemberChecks.use((checks) => checks.forgetOld);
        const left = Effect.map(
          sql<{ readonly accountId: string }>`
          select account_id from clan_member_checks
        `,
          (rows) => rows.map(({ accountId }) => accountId),
        );
        for (const name of ["Alice", "Bob", "Cat"]) {
          yield* wait(13);
          yield* send(name, without("Fay"));
        }
        yield* forgetOld;
        assert.lengthOf(yield* left, 3);
        yield* wait(8 * 24);
        yield* forgetOld;
        assert.deepStrictEqual(yield* left, [accountIdOf("Cat")]);
        yield* wait(23 * 24);
        yield* forgetOld;
        assert.isEmpty(yield* left);
      }).pipe(withClan),
  );
});

describe("who made-up lists take off a clan", () => {
  const FAKES = ["Mal 1", "Mal 2", "Mal 3", "Mal 4", "Mal 5", "Mal 6"];
  const claim = (name: string) =>
    ClanClaims.use((claims) => asRequest(claims.claim(accountIdOf(name))));
  const voteOff = Effect.fnUntraced(function* (
    name: string,
    clanName = "The Pax",
  ) {
    yield* sayForLong;
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      insert into hiscore_checks (account_id, xp_known_at)
      values (${accountIdOf(name)}, now())
    `;
    for (const by of FAKES.slice(0, 3)) {
      yield* send(by, [...FAKES, ...without(name)], { clanName });
      yield* wait(13);
    }
    assert.deepStrictEqual(yield* clanOf(name), NO_CLAN);
  });

  it.effect("still is in the way of who claims it", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`delete from clan_reports`;
      // So that only the others are asked.
      for (const name of EVERYONE) yield* syncedHoursAgo(name, 8 * 24);
      for (const name of FAKES) {
        yield* insertKnown(name);
        yield* says(name, "Mal 1");
      }
      yield* change("Mal 1", { clanRank: 126 });
      yield* claim("Mal 1");
      yield* voteOff("Alice");
      yield* claim("Mal 1");
      assert.isNull(yield* ownerOf());
      yield* sql`update clan_claims set created_at = now() - interval '31 days'`;
      const giveUndisputed = ClanClaims.use((claims) => claims.giveUndisputed);
      yield* giveUndisputed;
      assert.isNull(yield* ownerOf());

      // Until her own game says that she left.
      yield* syncedHoursAgo("Alice", 0);
      yield* giveUndisputed;
      assert.strictEqual(yield* ownerOf(), "Mal 1");
    }).pipe(withClan),
  );

  it.effect("still is in the way of another clan that wants the name", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const joinedOn = "2024-03-09";
      for (const clanName of ["Mals", "The Pax"]) {
        for (const name of FAKES) {
          if (clanName === "Mals") yield* insertKnown(name, { clanName });
          yield* says(name, "Mal 1", { clanName, joinedOn });
        }
      }
      yield* insertClan("Mal 1", "Mals");
      yield* insertLook("Zed", { sponsorId: null });
      yield* sql`delete from clan_reports where owner_name <> 'Mal 1'`;
      for (const name of without("Fay"))
        yield* change(name, { clanName: null });
      for (const name of FAKES) yield* change(name, { clanName: "The Pax" });
      yield* change("Mal 1", { clanRank: 126 });
      yield* claim("Mal 1");
      assert.isNull(yield* ownerOf());

      yield* voteOff("Fay");
      yield* claim("Mal 1");
      assert.isNull(yield* ownerOf());
      yield* syncedHoursAgo("Fay", 0);
      yield* claim("Mal 1");
      assert.strictEqual(yield* ownerOf(), "Mal 1");
    }).pipe(withClan),
  );
});
