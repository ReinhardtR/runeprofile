import { assert, describe, it } from "@effect/vitest";
import { Clock, Effect, Exit, Fiber } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { insert } from "@runeprofile/database/testing";
import { xpListOf } from "@runeprofile/domain/player-state";
import { SKILLS } from "@runeprofile/runescape/skills";

import { listOf } from "../testing/clan-lists.ts";
import { insertPax } from "../testing/clans.ts";
import { ranked, turnChecksOn } from "../testing/hiscore-checks.ts";
import {
  accountIdOf,
  insertClan,
  insertMember,
  insertStaff,
} from "../testing/rows.ts";
import { TestLayer, World, sleep, sync, whenAsked } from "../testing/world.ts";
import { ClanSyncs } from "./clan-syncs.ts";
import { RenamedMembers } from "./renamed-members.ts";

const EVERYONE = ["Alice", "Bob", "Cat", "Dan", "Eve", "Fay"];
const without = (...names: ReadonlyArray<string>) =>
  EVERYONE.filter((name) => !names.includes(name));

/** Everyone has their own, in every skill. */
const xpOf = (name: string) =>
  Object.fromEntries(
    SKILLS.map((skill, i) => [
      skill,
      1_000_000 + EVERYONE.indexOf(name) * 1_000 + i,
    ]),
  );

const send = (
  names: ReadonlyArray<string>,
  fields: Parameters<typeof listOf>[1] = {},
) =>
  ClanSyncs.use((syncs) =>
    syncs.send(accountIdOf("Alice"), listOf(names, fields)),
  );
const overview = ClanSyncs.use((syncs) => syncs.overview(accountIdOf("Alice")));

/** What the cron of every minute does. */
const runMinute = Effect.gen(function* () {
  const fiber = yield* Effect.forkChild(
    RenamedMembers.use((renamedMembers) => renamedMembers.run),
    { startImmediately: true },
  );
  while (fiber.pollUnsafe() === undefined) {
    yield* sleep(3);
    yield* TestClock.adjust("250 millis");
  }
  yield* Fiber.join(fiber);
});

/** The Pax, where a list was used before and everyone is on the hiscores. */
const withClan = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const world = yield* World;
    yield* insertPax;
    yield* insertStaff("Bob", yield* insertClan("Alice"));
    for (const name of EVERYONE) {
      const xp = Object.entries(xpOf(name)).map(([name, xp]) => ({ name, xp }));
      yield* insert("player_skills", {
        accountId: accountIdOf(name),
        xp: xpListOf(xp),
      });
      world.hiscoresOf.set(name, ranked(xpOf(name)));
    }
    yield* send(EVERYONE);
    const { waiting } = yield* overview;
    yield* ClanSyncs.use((syncs) =>
      syncs.confirm(accountIdOf("Alice"), waiting?.id ?? 0),
    );
    yield* turnChecksOn();
    return yield* test;
  }).pipe(Effect.provide(TestLayer));

/** In the game, where the hiscores follow. */
const changeName = Effect.fnUntraced(function* (from: string, to: string) {
  const world = yield* World;
  world.hiscoresOf.delete(from);
  world.hiscoresOf.set(to, ranked(xpOf(from)));
});

const membersNow = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly username: string }>`
    select username from accounts where clan_name = 'The Pax' order by username
  `;
  return rows.map(({ username }) => username);
});
const lookedUp = World.use((world) =>
  Effect.sync(() => world.lookedUp.map(({ name }) => name)),
);

describe("a member with another name", () => {
  it.effect("stays, and their profile has it right away", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const world = yield* World;
      const before = yield* sql`
        select updated_at from accounts where username = 'Fay'
      `;
      yield* changeName("Fay", "Fay 2");
      const list = [...without("Fay"), "Stranger", "Fay 2"];
      assert.deepInclude(yield* send(list, { ranks: { "Fay 2": 5 } }), {
        result: "applied",
        leavers: 1,
      });
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
      assert.deepInclude((yield* overview).checking, { by: "Alice" });

      yield* runMinute;
      assert.deepStrictEqual(yield* membersNow, [...without("Fay"), "Fay 2"]);
      // The one that looks like it goes first.
      assert.deepStrictEqual(yield* lookedUp, ["Fay", "Fay 2"]);
      assert.isEmpty(world.posted);
      const { checking, history } = yield* overview;
      assert.isNull(checking);
      assert.deepInclude(history[0], { status: "applied", leavers: [] });
      assert.deepStrictEqual(
        history[0]?.rankChanges.map(({ username }) => username),
        ["Fay 2"],
      );
      assert.deepStrictEqual(
        yield* sql`
          select updated_at from accounts where username = 'Fay 2'
        `,
        before,
      );
      assert.deepStrictEqual(
        yield* sql`select old_name, new_name from name_changes`,
        [{ oldName: "Fay", newName: "Fay 2" }],
      );

      // Their own plugin says the same later.
      yield* sync({ id: accountIdOf("Fay"), username: "Fay 2" });
      assert.lengthOf(yield* sql`select from name_changes`, 1);
    }).pipe(withClan),
  );

  it.effect("keeps being staff", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* changeName("Bob", "Robert");
      yield* send([...without("Bob"), "Robert"]);
      yield* runMinute;
      assert.include(yield* membersNow, "Robert");
      assert.lengthOf(yield* sql`select from clan_staff`, 1);
    }).pipe(withClan),
  );

  it.effect("is told of when the list waits for a yes", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`delete from clan_rosters`;
      yield* changeName("Fay", "Phoebe");
      const list = [...without("Eve", "Fay"), "Phoebe"];
      assert.strictEqual((yield* send(list)).result, "waiting");
      assert.isNull((yield* overview).waiting);

      yield* runMinute;
      const { waiting } = yield* overview;
      assert.deepStrictEqual(
        waiting?.leavers.map(({ username }) => username),
        ["Eve"],
      );
      assert.deepStrictEqual(waiting?.newNames, [
        { before: "Fay", now: "Phoebe" },
      ]);

      // The same list an hour later has nothing new to look up.
      const asked = yield* lookedUp;
      yield* send(list);
      assert.isNotNull((yield* overview).waiting);
      yield* runMinute;
      assert.deepStrictEqual(yield* lookedUp, asked);
    }).pipe(withClan),
  );
});

describe("who isn't on the list", () => {
  it.effect("left when they still have their name", () =>
    Effect.gen(function* () {
      yield* send([...without("Fay"), "Stranger"]);
      yield* runMinute;
      assert.deepStrictEqual(yield* membersNow, without("Fay"));
      assert.deepStrictEqual(yield* lookedUp, ["Fay"]);
    }).pipe(withClan),
  );

  it.effect("left when nobody on it has their XP", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.hiscoresOf.delete("Fay");
      const more = Object.entries(xpOf("Fay")).map(([skill, xp]) => [
        skill,
        xp + 10,
      ]);
      world.hiscoresOf.set("Stranger", ranked(Object.fromEntries(more)));
      yield* send([...without("Fay"), "Stranger"]);
      yield* runMinute;
      assert.deepStrictEqual(yield* membersNow, without("Fay"));
    }).pipe(withClan),
  );

  it.effect("isn't someone who has a profile", () =>
    Effect.gen(function* () {
      yield* insert("accounts", {
        id: accountIdOf("Phoebe"),
        username: "Phoebe",
        accountType: 0,
      });
      yield* changeName("Fay", "Phoebe");
      yield* send([...without("Fay"), "Phoebe"]);
      yield* runMinute;
      assert.deepStrictEqual(yield* membersNow, without("Fay"));
      assert.deepStrictEqual(yield* lookedUp, ["Fay"]);
    }).pipe(withClan),
  );

  it.effect("stays when they synced meanwhile", () =>
    Effect.gen(function* () {
      yield* changeName("Fay", "Phoebe");
      yield* send([...without("Fay"), "Phoebe"]);
      const sql = yield* SqlClient.SqlClient;
      yield* whenAsked(sql`
        update accounts set updated_at = now() + interval '1 second'
        where username = 'Fay'
      `);
      yield* runMinute;
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
    }).pipe(withClan),
  );
});

describe("a name that isn't there", () => {
  it.effect("gets another try a bit later", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* changeName("Fay", "Phoebe");
      const entry = world.hiscoresOf.get("Phoebe") ?? null;
      world.hiscoresOf.delete("Phoebe");
      const begunAt = yield* Clock.currentTimeMillis;
      yield* whenAsked(
        Effect.map(Clock.currentTimeMillis, (now) => {
          if (now > begunAt + 20_000) world.hiscoresOf.set("Phoebe", entry);
        }),
      );
      yield* send([...without("Fay"), "Phoebe"]);
      yield* runMinute;
      assert.deepStrictEqual(yield* membersNow, [...without("Fay"), "Phoebe"]);
      assert.lengthOf(yield* lookedUp, 4);
    }).pipe(withClan),
  );

  it.effect("is asked three times", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.hiscoresOf.delete("Fay");
      yield* send([...without("Fay"), "Unranked"]);
      yield* runMinute;
      assert.deepStrictEqual(yield* membersNow, without("Fay"));
      assert.lengthOf(yield* lookedUp, 4);
    }).pipe(withClan),
  );
});

it.effect("a made-up way to write a name doesn't count", () =>
  Effect.gen(function* () {
    const world = yield* World;
    yield* changeName("Fay", "Phoebe");
    for (const name of [" Phoebe", "Phoebe_"]) {
      world.hiscoresOf.set(name, ranked(xpOf("Fay")));
      yield* send([...EVERYONE.filter((one) => one !== "Fay"), name]);
      yield* runMinute;
      assert.deepStrictEqual(yield* membersNow, without("Fay"));
    }
  }).pipe(withClan),
);

it.effect("a name that is taken in another spelling stays theirs", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* changeName("Fay", "Phoebe 1");
    yield* send([...without("Fay"), "Phoebe 1"]);
    yield* whenAsked(
      Effect.ignoreCause(
        insert("accounts", {
          id: accountIdOf("Other"),
          username: "Phoebe_1",
          accountType: 0,
        }),
      ),
    );
    yield* runMinute;
    assert.isEmpty(
      yield* sql`select from accounts where username = 'Phoebe 1'`,
    );
  }).pipe(withClan),
);

describe("without the hiscores", () => {
  it.effect("a list waits until they are back", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* changeName("Fay", "Phoebe");
      const back = new Map(world.hiscoresOf);
      world.hiscoresOf.clear();
      world.hiscores = "down";
      yield* send([...without("Fay"), "Phoebe"]);
      yield* runMinute;
      assert.deepStrictEqual(yield* lookedUp, ["Fay", "Fay", "Fay"]);
      assert.isNotNull((yield* overview).checking);
      assert.deepStrictEqual(yield* membersNow, EVERYONE);

      world.hiscores = null;
      for (const [name, entry] of back) world.hiscoresOf.set(name, entry);
      yield* runMinute;
      assert.include(yield* membersNow, "Phoebe");
    }).pipe(withClan),
  );

  it.effect("a list waits when we don't know if the checks are on", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* send(without("Fay"));
      world.kv.get = () => {
        throw new Error("KV is down");
      };
      const exit = yield* Effect.exit(runMinute);
      assert.isTrue(Exit.isFailure(exit));
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
    }).pipe(withClan),
  );

  it.effect("a list goes on when we turn the checks off", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* send(without("Fay"));
      world.kv.clear();
      yield* runMinute;
      assert.deepStrictEqual(yield* membersNow, without("Fay"));
      assert.isEmpty(yield* lookedUp);
    }).pipe(withClan),
  );
});

describe("who sent it", () => {
  it.effect("has to be staff by then, or the list waits for a yes", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* ClanSyncs.use((syncs) =>
        syncs.send(accountIdOf("Bob"), listOf(without("Fay"))),
      );
      yield* sql`delete from clan_staff`;
      yield* runMinute;
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
      const { checking, waiting } = yield* overview;
      assert.isNull(checking);
      assert.deepStrictEqual(
        waiting?.leavers.map(({ username }) => username),
        ["Fay"],
      );
    }).pipe(withClan),
  );

  it.effect("sent it for nothing when we blocked the clan", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* send(without("Fay"));
      yield* sql`update clans set blocked_at = now()`;
      yield* runMinute;
      assert.deepStrictEqual(yield* membersNow, EVERYONE);
      assert.lengthOf(
        yield* sql`select from clan_syncs where status in ('checking', 'waiting')`,
        0,
      );
    }).pipe(withClan),
  );
});

it.effect("who has too little XP to know them by isn't looked for", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      update player_skills set xp = xp[1:4] where account_id = ${accountIdOf("Fay")}
    `;
    yield* changeName("Fay", "Phoebe");
    yield* send([...without("Fay"), "Phoebe"]);
    yield* runMinute;
    assert.deepStrictEqual(yield* membersNow, without("Fay"));
    assert.deepStrictEqual(yield* lookedUp, ["Fay"]);
  }).pipe(withClan),
);

it.effect("a large list doesn't hold up the one of another clan", () =>
  Effect.gen(function* () {
    const world = yield* World;
    const sql = yield* SqlClient.SqlClient;
    world.hiscoresOf.delete("Fay");
    world.hiscores = ranked({});
    const strangers = Array.from({ length: 300 }, (_, i) => `Stranger ${i}`);
    yield* send([...without("Fay"), ...strangers]);

    yield* insertMember("Zed", { clanName: "Other", clanRank: 126 });
    yield* insertMember("Yan", { clanName: "Other" });
    const clanId = yield* insertClan("Zed", "Other");
    yield* sql`
      insert into clan_rosters (clan_id, members, titles, taken_at)
      values (${clanId}, '[]', '{}', now() - interval '1 day')
    `;
    yield* ClanSyncs.use((syncs) =>
      syncs.send(accountIdOf("Zed"), listOf(["Zed"], { clanName: "Other" })),
    );
    yield* runMinute;
    assert.isEmpty(
      yield* sql`select from accounts where username = 'Yan' and clan_name = 'Other'`,
    );
    assert.isNotNull((yield* overview).checking);
  }).pipe(withClan),
);

it.effect(
  "a large list takes more than one minute",
  () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* changeName("Fay", "Phoebe");
      world.hiscores = ranked({});
      const strangers = Array.from({ length: 200 }, (_, i) => `Stranger ${i}`);
      yield* send([...without("Fay"), ...strangers, "Phoebe"]);
      yield* runMinute;
      assert.isNotNull((yield* overview).checking);
      while ((yield* overview).checking) yield* runMinute;
      assert.include(yield* membersNow, "Phoebe");
      const asked = yield* lookedUp;
      assert.lengthOf(asked, new Set(asked).size);
    }).pipe(withClan),
  20_000,
);

it.effect("a newer list takes the place of one that is looked up", () =>
  Effect.gen(function* () {
    yield* send(without("Fay"));
    yield* send(EVERYONE);
    assert.isNull((yield* overview).checking);
    yield* runMinute;
    assert.deepStrictEqual(yield* membersNow, EVERYONE);
  }).pipe(withClan),
);
