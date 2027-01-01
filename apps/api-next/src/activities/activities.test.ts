import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, Effect, Schema } from "effect";

import {
  AccountNotFound,
  InvalidCursor,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";

import { Clans } from "../clans/clans.ts";
import { readBothWays } from "../testing/pages.ts";
import { asRequest } from "../testing/request.ts";
import {
  accountIdOf,
  insertActivity,
  insertMember,
  uuid,
} from "../testing/rows.ts";
import { TestLayer, World, sync } from "../testing/world.ts";
import { Activities, type FeedItem } from "./activities.ts";

const onOwnDatabase = Effect.provide(TestLayer);

const FIRST = { direction: "next", limit: 10 } as const;

const Uuid = Schema.String.check(Schema.isUUID());

const GROUP = { groupName: "The Duo" };

const add = (n: number, by: string, at: string, type = "level_up") =>
  insertActivity({
    id: uuid(n),
    by,
    at,
    type,
    data: type === "maxed" ? {} : { name: "Attack", level: n },
  });

const nameOf = ({ id }: FeedItem) => id.slice(-1);
const namesOf = (rows: ReadonlyArray<FeedItem>) => rows.map(nameOf).join("");

/** Alice and Bob are a group. Three activities came in with the same sync. */
const setUp = Effect.gen(function* () {
  yield* insertMember("Alice", GROUP);
  yield* insertMember("Bob", GROUP);
  yield* insertMember("Carol");
  const sync = "2026-12-02 10:00:00.123456";
  yield* add(1, "Alice", "2026-12-01 10:00:00");
  yield* add(2, "Bob", sync);
  yield* add(3, "Alice", sync, "maxed");
  yield* add(4, "Alice", sync);
  yield* add(5, "Alice", "2026-12-03 10:00:00");
  yield* add(6, "Carol", "2026-12-04 10:00:00");
});

describe("a feed", () => {
  it.effect("has the milestone after the level of the same sync", () =>
    Effect.gen(function* () {
      const activities = yield* Activities;
      const clans = yield* Clans;
      // Ids are random, so one player says little.
      const names = Array.makeBy(12, (i) => `Example ${i + 10}`);
      for (const username of names) {
        const player = {
          id: accountIdOf(username),
          username,
          clan: { name: username, rank: 1, icon: 1, title: "Owner" },
          groupName: username,
        };
        yield* sync({
          ...player,
          skills: { Attack: 1_000 },
          killCounts: { zulrah: 1 },
        });
        yield* sync({
          ...player,
          skills: { Attack: 13_034_431 },
          killCounts: { zulrah: 500 },
        });
        for (const { rows } of [
          yield* activities.ofPlayer(username, FIRST),
          yield* activities.ofGroup(username, FIRST),
          yield* clans.activities(username, FIRST),
        ]) {
          assert.deepStrictEqual(
            rows.map(({ activity }) => activity.type),
            ["kc_milestone", "level_up"],
          );
        }
      }
    }).pipe(onOwnDatabase),
  );

  it.effect("goes both ways, also through a sync", () =>
    Effect.gen(function* () {
      yield* setUp;
      const activities = yield* Activities;

      const ofAlice = [
        ["5", "4"],
        ["3", "1"],
      ];
      for (const read of [
        yield* readBothWays(
          (page) => activities.ofPlayer("aLICE", page),
          nameOf,
        ),
        yield* readBothWays(
          (page) => activities.ofAccount(accountIdOf("Alice"), page),
          nameOf,
        ),
      ]) {
        assert.deepStrictEqual(read, { there: ofAlice, back: ofAlice });
      }

      const ofGroup = [["5", "4"], ["3", "2"], ["1"]];
      assert.deepStrictEqual(
        yield* readBothWays(
          (page) => activities.ofGroup("THE DUO", page),
          nameOf,
        ),
        { there: ofGroup, back: ofGroup },
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("can be of some types and of some time", () =>
    Effect.gen(function* () {
      yield* setUp;
      const activities = yield* Activities;
      const read = (query: object) =>
        Effect.map(
          activities.ofPlayer("Alice", { ...FIRST, ...query }),
          ({ rows }) => namesOf(rows),
        );

      assert.strictEqual(yield* read({ activityTypes: ["maxed"] }), "3");
      assert.strictEqual(yield* read({ activityTypes: [] }), "5431");
      const at = DateTime.makeUnsafe("2026-12-02T10:00:00.123Z");
      const after = DateTime.makeUnsafe("2026-12-02T10:00:00.124Z");
      assert.strictEqual(yield* read({ from: at }), "543");
      assert.strictEqual(yield* read({ to: at }), "1");
      assert.strictEqual(yield* read({ to: after }), "431");
      assert.strictEqual(yield* read({ from: at, to: after }), "43");
    }).pipe(onOwnDatabase),
  );

  it.effect("is only missing when the player or group is", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice", GROUP);
      const activities = yield* Activities;

      const { rows } = yield* activities.ofPlayer("Alice", FIRST);
      assert.deepStrictEqual(rows, []);
      assert.lengthOf((yield* activities.ofGroup("The Duo", FIRST)).rows, 0);
      for (const read of [
        activities.ofPlayer("Bob", FIRST),
        activities.ofGroup("Bob", FIRST),
      ]) {
        assert.instanceOf(yield* Effect.flip(read), AccountNotFound);
      }
      const unknown = yield* activities.ofAccount(accountIdOf("Bob"), FIRST);
      assert.deepStrictEqual(unknown.rows, []);
    }).pipe(onOwnDatabase),
  );

  it.effect("needs a cursor that is ours", () =>
    Effect.gen(function* () {
      const activities = yield* Activities;
      const error = yield* Effect.flip(
        activities.ofPlayer("Alice", { ...FIRST, cursor: "nope" }),
      );
      assert.instanceOf(error, InvalidCursor);
    }).pipe(onOwnDatabase),
  );

  it.effect("leaves out what we don't understand", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* add(1, "Alice", "2026-12-01 10:00:00");
      yield* add(2, "Alice", "2026-12-02 10:00:00", "from the future");
      const activities = yield* Activities;
      const { rows } = yield* activities.ofPlayer("Alice", FIRST);
      assert.strictEqual(namesOf(rows), "1");
    }).pipe(onOwnDatabase),
  );
});

it.effect("a group's activities have numbered pages of ten", () =>
  Effect.gen(function* () {
    yield* insertMember("Alice", GROUP);
    yield* insertMember("Bob", GROUP);
    for (let i = 0; i < 12; i++) {
      // One did more than a page by themselves.
      yield* add(i, i === 5 ? "Bob" : "Alice", `2026-12-${10 + i} 10:00:00`);
    }
    const activities = yield* Activities;

    const levelsOn = (page: number) =>
      Effect.map(activities.pageOfGroup("the duo", page), (found) => {
        assert.strictEqual(found.total, 12);
        assert.strictEqual(found.pageSize, 10);
        return found.rows.map(({ activity }) =>
          activity.type === "level_up" ? activity.data.level : null,
        );
      });
    assert.deepStrictEqual(
      yield* levelsOn(1),
      [11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
    );
    assert.deepStrictEqual(yield* levelsOn(2), [1, 0]);
    assert.deepStrictEqual(yield* levelsOn(3), []);
    const { total } = yield* activities.pageOfGroup("Nobody", 1);
    assert.strictEqual(total, 0);
  }).pipe(onOwnDatabase),
);

it.effect("two of the same drop are two, also at the same moment", () =>
  Effect.gen(function* () {
    const activities = yield* Activities;
    const clans = yield* Clans;
    const world = yield* World;
    const alice = accountIdOf("Alice");
    yield* insertMember("Alice");
    const drop = {
      type: "valuable_drop",
      data: { itemId: 24777, value: 7_000_000 },
    } as const;

    yield* asRequest(activities.report(alice, [drop, drop]));
    yield* Effect.all(
      Array.makeBy(2, () => asRequest(activities.report(alice, [drop]))),
      { concurrency: "unbounded" },
    );

    for (const { rows } of [
      yield* activities.ofAccount(alice, FIRST),
      yield* clans.activities("The Pax", FIRST),
    ]) {
      assert.deepStrictEqual(
        rows.map(({ activity }) => activity),
        [drop, drop, drop, drop],
      );
    }
    assert.lengthOf(
      world.posted.flatMap(({ activities }) => activities),
      4,
    );
  }).pipe(onOwnDatabase),
);

it.effect("a request with drops that comes more than once counts once", () =>
  Effect.gen(function* () {
    const activities = yield* Activities;
    const clans = yield* Clans;
    const world = yield* World;
    const alice = accountIdOf("Alice");
    const bob = accountIdOf("Bob");
    yield* insertMember("Alice");
    yield* insertMember("Bob");
    const drop = {
      type: "valuable_drop",
      data: { itemId: 24777, value: 7_000_000 },
    } as const;
    const send = (accountId: AccountId, requestId: string) =>
      asRequest(activities.report(accountId, [drop, drop], requestId));

    yield* Effect.all(
      Array.makeBy(5, () => send(alice, uuid(900))),
      { concurrency: "unbounded" },
    );
    yield* send(alice, uuid(900));
    assert.lengthOf((yield* activities.ofAccount(alice, FIRST)).rows, 2);

    yield* send(alice, uuid(901));
    // Someone else who took the id
    yield* send(bob, uuid(900));

    const { rows } = yield* activities.ofAccount(alice, FIRST);
    assert.lengthOf(rows, 4);
    assert.lengthOf((yield* activities.ofAccount(bob, FIRST)).rows, 2);
    assert.lengthOf((yield* clans.activities("The Pax", FIRST)).rows, 6);
    assert.lengthOf(
      world.posted.flatMap(({ activities }) => activities),
      6,
    );
    // The plugin removes a drop by its id, which has to be a UUID.
    for (const { id } of rows) assert.isTrue(Schema.is(Uuid)(id));
  }).pipe(onOwnDatabase),
);
