import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { Timestamp } from "@runeprofile/database";
import { insert } from "@runeprofile/database/testing";
import type { AccountId } from "@runeprofile/domain/account";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import { asRequest } from "../testing/request.ts";
import { accountIdOf } from "../testing/rows.ts";
import { TestLayer, World, sync } from "../testing/world.ts";
import { Names } from "./names.ts";

const onOwnDatabase = Effect.provide(TestLayer);
const [ONE, TWO, THREE, FOUR] = ["one", "two", "three", "four"].map(
  accountIdOf,
) as [AccountId, AccountId, AccountId, AccountId];

const add = (id: AccountId, username: string, columns: object = {}) =>
  insert("accounts", { id, username, accountType: 0, ...columns });

const syncAs = (id: AccountId, username: string) => sync({ id, username });

/** Everyone's name, and the one they wait for. */
const shownNames = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{
    readonly id: AccountId;
    readonly username: string;
    readonly pendingUsername: string | null;
  }>`select id, username, pending_username from accounts`;
  return new Map(
    rows.map(({ id, username, pendingUsername }) => [
      id,
      [
        isPlaceholderUsername(username) ? "(made up)" : username,
        ...(pendingUsername === null ? [] : [pendingUsername]),
      ].join(" waits for "),
    ]),
  );
});

const assertNames = Effect.fnUntraced(function* (
  expected: ReadonlyArray<readonly [AccountId, string]>,
) {
  const found = yield* shownNames;
  assert.deepStrictEqual(
    expected.map(([id]) => found.get(id)),
    expected.map(([, name]) => name),
  );
});

const lastSynced = Effect.fnUntraced(function* (id: AccountId, days: number) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update accounts set updated_at = now() - make_interval(days => ${days})
    where id = ${id}
  `;
});

const sweep = Effect.gen(function* () {
  const names = yield* Names;
  yield* asRequest(names.sweepStaleClaims);
});

describe("a name", () => {
  it.effect("that is free is theirs", () =>
    Effect.gen(function* () {
      yield* add(ONE, "Foo");
      yield* syncAs(ONE, "Bar");
      yield* assertNames([[ONE, "Bar"]]);
    }).pipe(onOwnDatabase),
  );

  it.effect("can get other capitals", () =>
    Effect.gen(function* () {
      yield* add(ONE, "foo bar");
      yield* syncAs(ONE, "Foo Bar");
      yield* assertNames([[ONE, "Foo Bar"]]);
    }).pipe(onOwnDatabase),
  );

  it.effect("that someone has is waited for, whatever its capitals", () =>
    Effect.gen(function* () {
      yield* add(ONE, "Foo");
      yield* add(TWO, "Bar");
      yield* syncAs(TWO, "FOO");
      yield* assertNames([
        [ONE, "Foo"],
        [TWO, "Bar waits for FOO"],
      ]);
      // They changed it again, or back.
      yield* syncAs(TWO, "Baz");
      yield* assertNames([[TWO, "Baz"]]);
    }).pipe(onOwnDatabase),
  );

  it.effect("that someone has isn't one for a new player", () =>
    Effect.gen(function* () {
      yield* add(ONE, "Foo");
      yield* syncAs(TWO, "Foo");
      yield* assertNames([[TWO, "(made up) waits for Foo"]]);

      yield* syncAs(ONE, "Other");
      yield* assertNames([
        [ONE, "Other"],
        [TWO, "Foo"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("moves with the 3D models of a player", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      files.set("foo", "model").set("foo-pet", "pet").set("bar", "other");
      yield* add(ONE, "Foo");
      yield* add(TWO, "Bar");
      yield* syncAs(TWO, "Foo");
      yield* syncAs(ONE, "New");
      yield* assertNames([
        [ONE, "New"],
        [TWO, "Foo"],
      ]);
      assert.deepStrictEqual(Object.fromEntries(files), {
        new: "model",
        "new-pet": "pet",
        foo: "other",
      });
    }).pipe(onOwnDatabase),
  );
});

describe("names that several players change", () => {
  it.effect("are swapped by the second of two", () =>
    Effect.gen(function* () {
      yield* add(ONE, "Foo");
      yield* add(TWO, "Bar");
      yield* syncAs(ONE, "Bar");
      yield* assertNames([[ONE, "Foo waits for Bar"]]);
      yield* syncAs(TWO, "Foo");
      yield* assertNames([
        [ONE, "Bar"],
        [TWO, "Foo"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("are swapped by the last of three", () =>
    Effect.gen(function* () {
      yield* add(ONE, "A");
      yield* add(TWO, "B");
      yield* add(THREE, "C");
      yield* syncAs(ONE, "B");
      yield* syncAs(TWO, "C");
      yield* syncAs(THREE, "A");
      yield* assertNames([
        [ONE, "B"],
        [TWO, "C"],
        [THREE, "A"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("are swapped by two syncs at the same moment", () =>
    Effect.gen(function* () {
      yield* add(ONE, "Foo");
      yield* add(TWO, "Bar");
      const swap = Effect.all([syncAs(ONE, "Bar"), syncAs(TWO, "Foo")], {
        concurrency: "unbounded",
      });
      yield* swap;
      // Each can have seen the other one busy.
      yield* swap;
      yield* assertNames([
        [ONE, "Bar"],
        [TWO, "Foo"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("are given away once the last one is free", () =>
    Effect.gen(function* () {
      yield* add(ONE, "N1");
      yield* add(TWO, "N2");
      yield* add(THREE, "N3");
      yield* syncAs(TWO, "N3");
      yield* syncAs(ONE, "N2");
      yield* syncAs(THREE, "N4");
      yield* assertNames([
        [ONE, "N2"],
        [TWO, "N3"],
        [THREE, "N4"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("move up when the one before waits for a name that is free", () =>
    Effect.gen(function* () {
      yield* add(ONE, "N1");
      yield* add(TWO, "N2", { pendingUsername: "N3" });
      yield* syncAs(ONE, "N2");
      yield* assertNames([
        [ONE, "N2"],
        [TWO, "N3"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("stay when others are in a circle", () =>
    Effect.gen(function* () {
      yield* add(ONE, "A", { pendingUsername: "B" });
      yield* add(TWO, "B", { pendingUsername: "A" });
      yield* add(THREE, "C");
      yield* syncAs(THREE, "A");
      yield* assertNames([
        [ONE, "A waits for B"],
        [TWO, "B waits for A"],
        [THREE, "C waits for A"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("stay when too many have to move", () =>
    Effect.gen(function* () {
      for (let n = 0; n < 12; n++) {
        yield* add(accountIdOf(`${n}p`), `N${n}`, {
          pendingUsername: `N${n + 1}`,
        });
      }
      yield* syncAs(ONE, "N0");
      yield* assertNames([[ONE, "(made up) waits for N0"]]);
    }).pipe(onOwnDatabase),
  );
});

describe("the name of someone who stopped playing", () => {
  it.effect("is theirs for 30 days", () =>
    Effect.gen(function* () {
      yield* add(ONE, "Foo");
      yield* add(TWO, "Bar");
      yield* lastSynced(ONE, 29);
      yield* syncAs(TWO, "Foo");
      yield* assertNames([
        [ONE, "Foo"],
        [TWO, "Bar waits for Foo"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("can be taken after that, and they leave their clan", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* add(ONE, "Foo", { clanName: "The Pax", clanRank: 3 });
      yield* add(TWO, "Bar");
      yield* lastSynced(ONE, 31);
      yield* syncAs(TWO, "Foo");
      yield* assertNames([
        [ONE, "(made up)"],
        [TWO, "Foo"],
      ]);
      assert.deepStrictEqual(
        yield* sql`select clan_name, clan_rank from accounts where id = ${ONE}`,
        [{ clanName: null, clanRank: null }],
      );

      // They play again, with another name.
      yield* syncAs(ONE, "Baz");
      yield* assertNames([
        [ONE, "Baz"],
        [TWO, "Foo"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("can be taken by a new player", () =>
    Effect.gen(function* () {
      yield* add(ONE, "Foo");
      yield* lastSynced(ONE, 60);
      yield* syncAs(TWO, "Foo");
      yield* assertNames([
        [ONE, "(made up)"],
        [TWO, "Foo"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("lets everyone who waits behind it move up", () =>
    Effect.gen(function* () {
      yield* add(ONE, "N1");
      yield* add(TWO, "N2");
      yield* add(THREE, "N3");
      yield* syncAs(TWO, "N3");
      yield* assertNames([[TWO, "N2 waits for N3"]]);
      yield* lastSynced(THREE, 45);
      yield* syncAs(ONE, "N2");
      yield* assertNames([
        [ONE, "N2"],
        [TWO, "N3"],
        [THREE, "(made up)"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("is theirs while they wait for someone who does play", () =>
    Effect.gen(function* () {
      yield* add(ONE, "A", { pendingUsername: "B" });
      yield* add(TWO, "B");
      yield* add(THREE, "C");
      yield* lastSynced(ONE, 90);
      yield* syncAs(THREE, "A");
      yield* assertNames([
        [ONE, "A waits for B"],
        [THREE, "C waits for A"],
      ]);
    }).pipe(onOwnDatabase),
  );
});

describe("the daily check", () => {
  it.effect("gives a name that nobody has to the latest one to ask", () =>
    Effect.gen(function* () {
      yield* add(ONE, "Bar", { pendingUsername: "Foo" });
      yield* add(TWO, "Baz", { pendingUsername: "Foo" });
      yield* lastSynced(ONE, 100);
      yield* lastSynced(TWO, 1);
      yield* sweep;
      yield* assertNames([
        [ONE, "Bar waits for Foo"],
        [TWO, "Foo"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("gives the name of someone who stopped playing, and so on", () =>
    Effect.gen(function* () {
      const { kv, files } = yield* World;
      yield* add(ONE, "Foo");
      yield* add(TWO, "Bar");
      yield* add(THREE, "Baz");
      yield* syncAs(TWO, "Foo");
      yield* syncAs(THREE, "Bar");
      files.set("foo", "one").set("bar", "two").set("baz", "three");
      yield* lastSynced(ONE, 31);
      // They asked after the other one was gone, but don't play now either.
      yield* lastSynced(TWO, 20);
      yield* sweep;
      yield* assertNames([
        [ONE, "(made up)"],
        [TWO, "Foo"],
        [THREE, "Bar"],
      ]);
      assert.strictEqual(files.get("foo"), "two");
      assert.strictEqual(files.get("bar"), "three");
      // Or their next sync is compared with someone of the old name.
      assert.deepStrictEqual([...kv.keys()], []);
    }).pipe(onOwnDatabase),
  );

  it.effect(
    "leaves someone who plays, or asked before the other one left",
    () =>
      Effect.gen(function* () {
        yield* add(ONE, "Foo");
        yield* add(TWO, "Bar");
        yield* add(THREE, "Qux");
        yield* add(FOUR, "Zed");
        yield* syncAs(TWO, "Foo");
        yield* syncAs(FOUR, "Qux");
        yield* lastSynced(THREE, 40);
        yield* lastSynced(FOUR, 50);
        yield* sweep;
        yield* assertNames([
          [TWO, "Bar waits for Foo"],
          [FOUR, "Zed waits for Qux"],
        ]);
      }).pipe(onOwnDatabase),
  );
});

describe("a name that we give ourselves", () => {
  const claimOf = (
    id: AccountId,
    username: string,
    pendingUsername: string,
  ) => ({
    id,
    username,
    pendingUsername,
  });
  const seen = Effect.fnUntraced(function* (id: AccountId) {
    const sql = yield* SqlClient.SqlClient;
    const [holder] = yield* sql<{ readonly updatedAt: string }>`
      select updated_at from accounts where id = ${id}
    `;
    return { id, updatedAt: Timestamp.Timestamp.make(holder?.updatedAt ?? "") };
  });
  const give = Effect.fnUntraced(function* (
    ...input: Parameters<Names["Service"]["give"]>
  ) {
    const names = yield* Names;
    return (yield* asRequest(names.give(...input))).answer;
  });

  it.effect("is taken from someone who still plays", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      files.set("foo", "of one").set("bar", "of two");
      yield* add(ONE, "Foo", { clanName: "The Pax" });
      yield* add(TWO, "Bar", { pendingUsername: "Foo" });
      yield* add(THREE, "Other", { pendingUsername: "Bar" });
      yield* add(FOUR, "Bystander", { pendingUsername: "Someone" });
      assert.isTrue(yield* give(claimOf(TWO, "Bar", "Foo"), yield* seen(ONE)));
      yield* assertNames([
        [ONE, "(made up)"],
        [TWO, "Foo"],
        [THREE, "Bar"],
        [FOUR, "Bystander waits for Someone"],
      ]);
      assert.strictEqual(files.get("foo"), "of two");
    }).pipe(onOwnDatabase),
  );

  it.effect("is taken from someone who waits for a name themselves", () =>
    Effect.gen(function* () {
      yield* add(ONE, "Foo", { pendingUsername: "Baz" });
      yield* add(TWO, "Bar", { pendingUsername: "Foo" });
      yield* add(THREE, "Baz");
      const claim = claimOf(TWO, "Bar", "Foo");
      assert.isFalse(yield* give(claim, null));
      assert.isTrue(yield* give(claim, yield* seen(ONE)));
      yield* assertNames([
        [ONE, "(made up) waits for Baz"],
        [TWO, "Foo"],
        [THREE, "Baz"],
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("stays when anything changed since we looked", () =>
    Effect.gen(function* () {
      yield* add(ONE, "Foo");
      yield* add(TWO, "Bar", { pendingUsername: "Foo" });
      const holder = yield* seen(ONE);
      const claim = claimOf(TWO, "Bar", "Foo");
      yield* syncAs(ONE, "Foo");
      const before = yield* shownNames;
      assert.isFalse(yield* give(claim, holder));
      assert.isFalse(yield* give(claim, null));
      const latest = yield* seen(ONE);
      assert.isFalse(yield* give({ ...claim, username: "Old" }, latest));
      assert.isFalse(yield* give({ ...claim, pendingUsername: "Baz" }, latest));
      assert.deepStrictEqual(yield* shownNames, before);
    }).pipe(onOwnDatabase),
  );

  it.effect("is given once, also when asked twice at the same time", () =>
    Effect.gen(function* () {
      yield* add(ONE, "Foo");
      yield* add(TWO, "Bar", { pendingUsername: "Foo" });
      const once = give(claimOf(TWO, "Bar", "Foo"), yield* seen(ONE));
      const given = yield* Effect.all([once, once, once], {
        concurrency: "unbounded",
      });
      assert.lengthOf(given.filter(Boolean), 1);
      yield* assertNames([
        [ONE, "(made up)"],
        [TWO, "Foo"],
      ]);
    }).pipe(onOwnDatabase),
  );
});
