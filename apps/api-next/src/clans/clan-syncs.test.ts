import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { listOf } from "../testing/clan-lists.ts";
import { ban, change, insertPax, says } from "../testing/clans.ts";
import {
  advance,
  insertCompetition,
  insertCompetitor,
  rankingOf,
} from "../testing/competitions.ts";
import {
  accountIdOf,
  insertClan,
  insertMember,
  insertStaff,
} from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer, sync } from "../testing/world.ts";
import { ClanSyncs } from "./clan-syncs.ts";

/** Alice owns The Pax, Bob is staff, and Cat to Fay are members. */
const withClan = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    yield* insertPax;
    yield* insertStaff("Bob", yield* insertClan("Alice"));
    return yield* test;
  }).pipe(Effect.provide(TestLayer));

const EVERYONE = ["Alice", "Bob", "Cat", "Dan", "Eve", "Fay"];
const without = (...names: ReadonlyArray<string>) =>
  EVERYONE.filter((name) => !names.includes(name));

const send = (
  by: string,
  names: ReadonlyArray<string>,
  fields: Parameters<typeof listOf>[1] = {},
) =>
  ClanSyncs.use((syncs) => syncs.send(accountIdOf(by), listOf(names, fields)));
const overviewOf = (name: string) =>
  ClanSyncs.use((syncs) => syncs.overview(accountIdOf(name)));
const waitingId = Effect.map(
  overviewOf("Alice"),
  ({ waiting }) => waiting?.id ?? 0,
);
const latestId = Effect.map(
  overviewOf("Alice"),
  ({ history }) => history[0]?.id ?? 0,
);
const confirm = (by: string, id: number) =>
  ClanSyncs.use((syncs) => syncs.confirm(accountIdOf(by), id));
const dismiss = (by: string, id: number) =>
  ClanSyncs.use((syncs) => syncs.dismiss(accountIdOf(by), id));
const undo = (by: string, id: number) =>
  ClanSyncs.use((syncs) => syncs.undo(accountIdOf(by), id));

/** The clan has one that was applied, so the next one doesn't have to wait. */
const applyFirst = (names: ReadonlyArray<string> = EVERYONE) =>
  Effect.gen(function* () {
    yield* send("Alice", names);
    yield* confirm("Alice", yield* waitingId);
  });

const membersNow = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly username: string }>`
    select username from accounts where lower(clan_name) = 'the pax'
    order by username
  `;
  return rows.map(({ username }) => username);
});
const clanFields = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql`
    select username, clan_name, clan_rank, clan_icon, clan_title, updated_at
    from accounts order by id
  `;
});
const rosterNames = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly name: string }>`
    select member->>'name' as name
    from clan_rosters, jsonb_array_elements(members) as member
  `;
  return rows.map(({ name }) => name);
});

describe("the first list of a clan", () => {
  it.effect("changes nothing until someone says yes", () =>
    Effect.gen(function* () {
      const before = yield* clanFields;
      assert.deepStrictEqual(
        yield* send("Alice", [...without("Fay"), "Newcomer"], {
          ranks: { Cat: 5 },
        }),
        { result: "waiting", leavers: 1, rankChanges: 1, notOnRuneProfile: 1 },
      );
      assert.deepStrictEqual(yield* clanFields, before);
      assert.isEmpty(yield* rosterNames);

      const { waiting, history } = yield* overviewOf("Bob");
      assert.deepInclude(waiting, {
        by: "Alice",
        leavers: [
          { username: "Fay", before: { rank: 1, icon: 1, title: "Member" } },
        ],
        rankChanges: [
          {
            username: "Cat",
            before: { rank: 1, icon: 1, title: "Member" },
            after: { rank: 5, icon: 50, title: "Captain" },
          },
        ],
        listed: 6,
        notOnRuneProfile: 1,
      });
      assert.isEmpty(history);

      yield* confirm("Bob", waiting?.id ?? 0);
      assert.deepStrictEqual(yield* membersNow, without("Fay"));
      assert.include(yield* rosterNames, "Newcomer");
      const after = yield* overviewOf("Alice");
      assert.isNull(after.waiting);
      assert.deepInclude(after.history[0], {
        status: "applied",
        by: "Alice",
        undoneAt: null,
      });
    }).pipe(withClan),
  );

  it.effect("waits when nobody would leave too", () =>
    Effect.gen(function* () {
      assert.strictEqual((yield* send("Alice", EVERYONE)).result, "waiting");
      yield* confirm("Alice", yield* waitingId);
      assert.include(yield* rosterNames, "Fay");
      assert.deepInclude(yield* overviewOf("Alice"), {
        waiting: null,
        history: [],
      });
    }).pipe(withClan),
  );

  it.effect("makes room for a newer one", () =>
    Effect.gen(function* () {
      yield* send("Alice", without("Fay"));
      const old = yield* waitingId;
      yield* send("Bob", without("Eve"));
      assert.strictEqual(yield* tagOf(confirm("Alice", old)), "ClanSyncGone");
      assert.strictEqual(yield* tagOf(dismiss("Alice", old)), "ClanSyncGone");
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
      yield* confirm("Alice", yield* waitingId);
      assert.deepStrictEqual(yield* membersNow, without("Eve"));
    }).pipe(withClan),
  );

  it.effect("can be dismissed", () =>
    Effect.gen(function* () {
      yield* send("Alice", without("Fay"));
      const id = yield* waitingId;
      yield* dismiss("Bob", id);
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
      assert.isEmpty(yield* rosterNames);
      const { waiting, history } = yield* overviewOf("Alice");
      assert.isNull(waiting);
      assert.strictEqual(history[0]?.status, "dismissed");
      assert.strictEqual(yield* tagOf(confirm("Alice", id)), "ClanSyncGone");
      assert.strictEqual(yield* tagOf(undo("Alice", id)), "ClanSyncGone");
    }).pipe(withClan),
  );
});

describe("a later list", () => {
  it.effect("is applied right away, and is no sync of its members", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* applyFirst();
      const times = sql`select id, updated_at from accounts order by id`;
      const before = yield* times;
      assert.deepStrictEqual(
        yield* send("Bob", without("Eve", "Fay"), { ranks: { Dan: 5 } }),
        { result: "applied", leavers: 2, rankChanges: 1, notOnRuneProfile: 0 },
      );
      assert.deepStrictEqual(yield* membersNow, without("Eve", "Fay"));
      assert.deepStrictEqual(yield* times, before);
      assert.deepStrictEqual(
        yield* sql`
          select clan_name, clan_rank, clan_icon, clan_title from accounts
          where username = 'Fay'
        `,
        [{ clanName: null, clanRank: null, clanIcon: null, clanTitle: null }],
      );
    }).pipe(withClan),
  );

  it.effect("changes nothing the second time, but is the latest then", () =>
    Effect.gen(function* () {
      yield* applyFirst();
      yield* send("Alice", without("Fay"));
      const { result } = yield* send("Alice", [...without("Fay"), "Newcomer"]);
      assert.strictEqual(result, "unchanged");
      assert.include(yield* rosterNames, "Newcomer");
      assert.lengthOf((yield* overviewOf("Alice")).history, 1);
    }).pipe(withClan),
  );

  it.effect("adds nobody, whether they hide their clan or are banned", () =>
    Effect.gen(function* () {
      yield* applyFirst();
      yield* insertMember("Gus", { clanName: null });
      yield* insertMember("Hal", { clanName: "Example" });
      yield* change("Fay", { clanName: null, username: "Player 1" });
      yield* ban("Fay");
      const sent = yield* send("Alice", [...EVERYONE, "Gus", "Hal"]);
      assert.deepStrictEqual(sent, {
        result: "unchanged",
        leavers: 0,
        rankChanges: 0,
        notOnRuneProfile: 0,
      });
      assert.deepStrictEqual(yield* membersNow, without("Fay"));
    }).pipe(withClan),
  );

  it.effect("waits when it would remove many, and keeps the last one", () =>
    Effect.gen(function* () {
      const many = Array.from({ length: 11 }, (_, n) => `Extra ${n + 101}`);
      for (const name of many) yield* insertMember(name);
      yield* applyFirst([...EVERYONE, ...many]);
      const { result, leavers } = yield* send("Alice", EVERYONE);
      assert.deepStrictEqual([result, leavers], ["waiting", 11]);
      assert.lengthOf(yield* membersNow, 17);
      assert.include(yield* rosterNames, "Extra 101");
      yield* confirm("Alice", yield* waitingId);
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
      assert.notInclude(yield* rosterNames, "Extra 101");
    }).pipe(withClan),
  );

  it.effect("skips who has no name in the game", () =>
    Effect.gen(function* () {
      const nameless = ["#Player1234", "#Player5"];
      const first = yield* send("Alice", [...EVERYONE, ...nameless, "New"]);
      assert.deepStrictEqual(first, {
        result: "waiting",
        leavers: 0,
        rankChanges: 0,
        notOnRuneProfile: 1,
      });
      const { waiting } = yield* overviewOf("Alice");
      assert.deepInclude(waiting, { listed: 7, notOnRuneProfile: 1 });
      yield* confirm("Alice", waiting?.id ?? 0);
      assert.deepStrictEqual(yield* rosterNames, [...EVERYONE, "New"]);
    }).pipe(withClan),
  );

  it.effect("gives nobody the rank of who has their old name now", () =>
    Effect.gen(function* () {
      yield* applyFirst();
      yield* insertMember("Player 1", {
        clanName: null,
        pendingUsername: "cat",
      });
      yield* says("Dan", "Alice", { joinedOn: "2026-01-02" });
      yield* says("Eve", "Alice", { joinedOn: "2026-01-02" });
      const list = listOf(EVERYONE, {
        ranks: { Cat: 5, Dan: 5, Eve: 5, Fay: 5 },
        joinedOn: { Dan: "2026-02-03", Eve: "2026-01-02" },
      });
      yield* ClanSyncs.use((syncs) => syncs.send(accountIdOf("Alice"), list));
      const sql = yield* SqlClient.SqlClient;
      assert.deepStrictEqual(
        yield* sql`
          select username from accounts where clan_rank = 5 order by username
        `,
        [{ username: "Eve" }, { username: "Fay" }],
      );
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
    }).pipe(withClan),
  );

  it.effect("ends the role of staff who aren't on it, for good", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan();
      yield* insertStaff("Cat", clanId);
      yield* applyFirst();
      yield* send("Alice", without("Bob"));
      yield* undo("Alice", yield* latestId);
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
      assert.strictEqual(yield* tagOf(overviewOf("Bob")), "NotClanStaff");
      assert.deepStrictEqual(yield* sql`select account_id from clan_staff`, [
        { accountId: accountIdOf("Cat") },
      ]);
    }).pipe(withClan),
  );

  it.effect("keeps who has another name now", () =>
    Effect.gen(function* () {
      yield* says("Fay", "Alice", { joinedOn: "2026-01-02" });
      const list = listOf([...without("Fay"), "Faye"], {
        joinedOn: { Faye: "2026-01-02" },
      });
      yield* ClanSyncs.use((syncs) => syncs.send(accountIdOf("Alice"), list));
      const { waiting } = yield* overviewOf("Alice");
      assert.deepInclude(waiting, { renamed: ["Fay"], leavers: [] });
      yield* confirm("Alice", waiting?.id ?? 0);
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
    }).pipe(withClan),
  );

  it.effect("comes by itself once an hour at most", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const automatic = { isAutomatic: true };
      yield* applyFirst();
      const early = yield* send("Bob", without("Fay"), automatic);
      assert.deepStrictEqual(early, {
        result: "too_soon",
        leavers: 0,
        rankChanges: 0,
        notOnRuneProfile: 0,
      });
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
      yield* sql`
        update clan_rosters set taken_at = now() - interval '61 minutes'
      `;
      const late = yield* send("Bob", without("Fay"), automatic);
      assert.strictEqual(late.result, "applied");
      // The one that someone asks for never waits.
      assert.strictEqual((yield* send("Alice", EVERYONE)).result, "unchanged");
    }).pipe(withClan),
  );

  it.effect("keeps what someone synced after it was sent", () =>
    Effect.gen(function* () {
      yield* send("Alice", without("Me", "Fay"));
      yield* sync({
        clan: { name: "The Pax", rank: 1, icon: 1, title: "Member" },
      });
      yield* confirm("Alice", yield* waitingId);
      assert.deepStrictEqual(yield* membersNow, [...without("Fay"), "Me"]);
    }).pipe(withClan),
  );
});

it.effect("what lists changed doesn't show the rank of who hides now", () =>
  Effect.gen(function* () {
    yield* insertMember("Me");
    yield* applyFirst([...EVERYONE, "Me"]);
    yield* send("Alice", [...without("Fay"), "Me"], {
      ranks: { Cat: 5, Me: 5 },
    });
    yield* sync({ clan: { name: "", rank: -1, icon: -1, title: "" } });
    const [last] = (yield* overviewOf("Alice")).history;
    const namesOf = (all: ReadonlyArray<{ readonly username: string }> = []) =>
      all.map(({ username }) => username);
    assert.deepStrictEqual(namesOf(last?.rankChanges), ["Cat"]);
    assert.deepStrictEqual(namesOf(last?.leavers), ["Fay"]);
  }).pipe(withClan),
);

describe("undoing a list", () => {
  it.effect("gives back what was there", () =>
    Effect.gen(function* () {
      yield* applyFirst();
      const before = yield* clanFields;
      yield* send("Alice", without("Eve", "Fay"), { ranks: { Cat: 5 } });
      const id = yield* latestId;
      yield* undo("Bob", id);
      assert.deepStrictEqual(yield* clanFields, before);
      const [last] = (yield* overviewOf("Alice")).history;
      assert.strictEqual(last?.status, "undone");
      assert.isString(last?.undoneAt);
      assert.strictEqual(yield* tagOf(undo("Bob", id)), "ClanSyncGone");
    }).pipe(withClan),
  );

  it.effect("makes the next one wait, also when it comes by itself", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* applyFirst();
      yield* send("Alice", without("Fay"));
      yield* undo("Alice", yield* latestId);
      yield* sql`
        update clan_syncs set created_at = now() - interval '2 hours'
      `;
      const next = yield* send("Bob", without("Fay"), { isAutomatic: true });
      assert.strictEqual(next.result, "waiting");
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
    }).pipe(withClan),
  );

  it.effect("leaves who synced, joined another clan or was banned since", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* applyFirst();
      yield* send("Alice", ["Alice", "Bob"]);
      yield* sql`
        update accounts set updated_at = now() where username = 'Cat'
      `;
      yield* change("Dan", { clanName: "Example" });
      yield* ban("Eve");
      yield* undo("Alice", yield* latestId);
      assert.deepStrictEqual(yield* membersNow, ["Alice", "Bob", "Fay"]);
    }).pipe(withClan),
  );

  it.effect("changes nothing about who is in a competition", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* applyFirst([...EVERYONE, "Winner"]);
      const [clan] = yield* sql<{ id: number }>`select id from clans`;
      const clanId = clan?.id ?? 0;
      const over = yield* insertCompetition(clanId, {
        starts: -72,
        ends: -24,
        stage: "ended",
        settledAt: "now",
      });
      const running = yield* insertCompetition(clanId);
      for (const id of [over, running]) {
        yield* insertCompetitor(id, "Alice", [[0], [1]]);
        yield* insertCompetitor(id, "Cat", [[0], [2]]);
        yield* insertCompetitor(id, "Winner", [[0], [3]], {
          hasProfile: false,
        });
      }
      yield* change("Cat", { clanName: null });
      const names = without("Cat", "Dan");
      yield* send("Alice", [...names, "Winner"]);
      yield* advance;
      const before = yield* rankingOf(running);
      assert.include(before, "1 Winner 3");
      assert.include(before, "2 Cat 2");

      yield* insertMember("Stranger");
      yield* undo("Alice", yield* latestId);
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(running), before);
      assert.deepStrictEqual(yield* rankingOf(over), [
        "1 Winner 3",
        "2 Cat 2",
        "3 Alice 1",
      ]);
    }).pipe(withClan),
  );

  it.effect("gives back the clan, whatever it's called by now", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* applyFirst();
      yield* send("Alice", without("Fay"));
      yield* sql`update clans set name = 'Example'`;
      yield* change("Alice", { clanName: "Example" });
      yield* insertClan(null, "The Pax");
      yield* undo("Alice", yield* latestId);
      assert.deepStrictEqual(
        yield* sql`select clan_name from accounts where username = 'Fay'`,
        [{ clanName: "Example" }],
      );
    }).pipe(withClan),
  );
});

it.effect("a clan keeps its last 10 lists, and the one that waits", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* applyFirst();
    yield* insertClan(null, "Example");
    yield* sql`
      insert into clan_syncs (clan_id, status, changes, taken_at)
      select id, 'applied', '[]', now() from clans where name = 'Example'
    `;
    for (const n of Array.from({ length: 12 }, (_, n) => n)) {
      yield* send("Alice", EVERYONE, { ranks: { Cat: n % 2 === 0 ? 5 : 1 } });
    }
    yield* sql`delete from clan_rosters`;
    yield* send("Alice", EVERYONE);
    const { waiting, history } = yield* overviewOf("Alice");
    assert.isNotNull(waiting);
    assert.lengthOf(history, 10);
    const ids = history.map(({ id }) => id);
    assert.deepStrictEqual(
      ids,
      ids.toSorted((a, b) => b - a),
    );
    assert.lengthOf(yield* sql`select from clan_syncs`, 12);
  }).pipe(withClan),
);

it.effect("a list that took someone off can be undone for a month", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* applyFirst();
    yield* send("Alice", without("Fay"));
    const id = yield* latestId;
    const sendMore = Effect.gen(function* () {
      for (const rank of [5, 1, 5, 1, 5, 1, 5, 1, 5, 1, 5, 1]) {
        yield* send("Alice", without("Fay"), { ranks: { Cat: rank } });
      }
    });
    yield* sendMore;
    const { history } = yield* overviewOf("Alice");
    assert.lengthOf(history, 11);
    assert.strictEqual(history.at(-1)?.id, id);
    yield* sql`
      update clan_syncs set applied_at = applied_at - interval '31 days'
      where id = ${id}
    `;
    yield* send("Alice", without("Fay"), { ranks: { Cat: 5 } });
    assert.lengthOf((yield* overviewOf("Alice")).history, 10);
    assert.strictEqual(yield* tagOf(undo("Alice", id)), "ClanSyncGone");
  }).pipe(withClan),
);

it.effect("shows the last 200 lists, however many there are", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* applyFirst();
    yield* sql`
      insert into clan_syncs (clan_id, status, changes, taken_at, applied_at)
      select clans.id, 'applied', '[]', now(), now()
      from clans, generate_series(1, 250)
    `;
    const { history } = yield* overviewOf("Alice");
    assert.lengthOf(history, 200);
    const [last] = yield* sql`select max(id) as id from clan_syncs`;
    assert.deepStrictEqual(last, { id: history[0]?.id });
  }).pipe(withClan),
);

it.effect("staff who take themselves off still read how it went", () =>
  Effect.gen(function* () {
    yield* send("Alice", without("Bob", "Fay"));
    const { waiting, history } = yield* confirm("Bob", yield* waitingId);
    assert.isNull(waiting);
    assert.deepStrictEqual(
      history.map(({ status, leavers }) => [status, leavers.length]),
      [["applied", 2]],
    );
    assert.strictEqual(yield* tagOf(overviewOf("Bob")), "NotClanStaff");
    assert.deepStrictEqual(yield* membersNow, without("Bob", "Fay"));
  }).pipe(withClan),
);

describe("who may sync a clan", () => {
  const everything = (name: string, id: number) =>
    Effect.all({
      send: tagOf(send(name, EVERYONE)),
      overview: tagOf(overviewOf(name)),
      confirm: tagOf(confirm(name, id)),
      dismiss: tagOf(dismiss(name, id)),
      undo: tagOf(undo(name, id)),
    });
  const REFUSED = {
    send: "NotClanStaff",
    overview: "NotClanStaff",
    confirm: "NotClanStaff",
    dismiss: "NotClanStaff",
    undo: "NotClanStaff",
  };

  it.effect("isn't a member, someone of another clan, or a stranger", () =>
    Effect.gen(function* () {
      yield* insertMember("Olga", { clanName: "Example", clanRank: 126 });
      yield* insertClan("Olga", "Example");
      yield* send("Alice", without("Fay"));
      const id = yield* waitingId;
      assert.deepStrictEqual(yield* everything("Cat", id), REFUSED);
      assert.deepStrictEqual(yield* everything("Stranger", id), {
        ...REFUSED,
        send: "AccountNotFound",
      });
      assert.strictEqual(
        yield* tagOf(send("Olga", ["Olga", ...EVERYONE])),
        "InvalidRoster",
      );
      for (const decide of [confirm, dismiss, undo]) {
        assert.strictEqual(yield* tagOf(decide("Olga", id)), "ClanSyncGone");
      }
      assert.deepInclude(yield* overviewOf("Olga"), {
        waiting: null,
        history: [],
      });
      assert.strictEqual(yield* waitingId, id);
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
    }).pipe(withClan),
  );

  it.effect("isn't someone who was banned, left, or has a blocked clan", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* send("Alice", without("Fay"));
      const id = yield* waitingId;
      yield* ban("Bob");
      assert.deepStrictEqual(yield* everything("Bob", id), {
        ...REFUSED,
        send: "Banned",
      });
      yield* sql`delete from bans`;
      yield* change("Bob", { clanName: null });
      assert.deepStrictEqual(yield* everything("Bob", id), REFUSED);
      yield* sql`update clans set blocked_at = now()`;
      assert.deepStrictEqual(yield* everything("Alice", id), REFUSED);
    }).pipe(withClan),
  );
});

it.effect("a list that can't be of this clan is refused", () =>
  Effect.gen(function* () {
    yield* applyFirst();
    for (const [names, fields] of [
      [[], {}],
      [without("Alice"), {}],
      [[...EVERYONE, "ALICE"], {}],
      [[...EVERYONE, "<b>"], {}],
      [EVERYONE, { clanName: "Example" }],
    ] as const) {
      assert.strictEqual(
        yield* tagOf(send("Alice", names, fields)),
        "InvalidRoster",
      );
    }
    assert.deepStrictEqual(yield* membersNow, EVERYONE);
    const { result } = yield* send("Alice", EVERYONE, { clanName: "the-pax" });
    assert.strictEqual(result, "unchanged");
  }).pipe(withClan),
);

describe("what the plugin asks of a player", () => {
  const mine = (name: string) =>
    ClanSyncs.use((syncs) => syncs.mine(accountIdOf(name)));
  const NOTHING = { clan: null, lastSyncAt: null, syncTimes: [] };

  it.effect("has their role, and when the last list was", () =>
    Effect.gen(function* () {
      assert.deepInclude(yield* mine("Alice"), { lastSyncAt: null });
      yield* applyFirst();
      for (const [name, role] of [
        ["Alice", "owner"],
        ["Bob", "staff"],
      ] as const) {
        const { clan, lastSyncAt } = yield* mine(name);
        assert.deepInclude(clan, { clanName: "The Pax", role });
        assert.match(lastSyncAt ?? "", /^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
      }
      assert.deepStrictEqual(yield* mine("Cat"), NOTHING);
      assert.deepStrictEqual(yield* mine("Stranger"), NOTHING);
    }).pipe(withClan),
  );

  it.effect("has when their competitions start and end", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const plan = Effect.fnUntraced(function* (
        title: string,
        startsIn: number,
        endsIn: number,
      ) {
        const clanId = yield* insertClan(null);
        yield* sql`
          insert into competitions (clan_id, title, metrics, starts_at, ends_at)
          values (
            ${clanId}, ${title}, '{1}',
            now() + ${startsIn} * interval '1 hour',
            now() + ${endsIn} * interval '1 hour'
          )
        `;
      });
      yield* plan("soon", 2, 5);
      yield* plan("running", -5, 3);
      yield* plan("late", 20, 30);
      yield* plan("later", 30, 40);
      const [running] = yield* sql<{ readonly id: number }>`
        select id from competitions where title = 'running'
      `;
      for (const [name, isExcluded] of [
        ["Cat", false],
        ["Dan", true],
      ] as const) {
        yield* insert("competition_players", {
          competitionId: running?.id,
          nameKey: name.toLowerCase(),
          username: name,
          accountId: accountIdOf(name),
          isExcluded,
          countsFrom: "2026-12-31",
          startTotals: [1],
          totals: [1],
        });
      }

      const hoursOf = Effect.fnUntraced(function* (name: string) {
        const { syncTimes } = yield* mine(name);
        return syncTimes.map((at) =>
          Math.round((Date.parse(at) - Date.now()) / 3_600_000),
        );
      });
      assert.deepStrictEqual(yield* hoursOf("Cat"), [2, 3, 5, 20]);
      assert.deepStrictEqual(yield* hoursOf("Dan"), [2, 5, 20]);
      assert.deepStrictEqual(yield* hoursOf("Alice"), [2, 5, 20]);
      yield* insertMember("Olga", { clanName: "Example" });
      assert.isEmpty(yield* hoursOf("Olga"));
      assert.isEmpty(yield* hoursOf("Stranger"));
      yield* ban("Cat");
      assert.isEmpty(yield* hoursOf("Cat"));
      yield* sql`update clans set blocked_at = now()`;
      assert.isEmpty(yield* hoursOf("Alice"));
    }).pipe(withClan),
  );
});
