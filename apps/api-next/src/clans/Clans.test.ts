import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";

import { InvalidCursor } from "@runeprofile/contract/site/Errors";
import { Postgres, insert } from "@runeprofile/database/testing";

import type { Page } from "../paging/Page.ts";
import {
  accountIdOf,
  insertActivity,
  insertMember,
  uuid,
} from "../testing/rows.ts";
import { Clans } from "./Clans.ts";

const TestLayer = Layer.provideMerge(Clans.layer, Postgres.layer);
const onOwnDatabase = Effect.provide(TestLayer);

const FIRST = { direction: "next", limit: 10 } as const;

/** Reads page after page in both directions, two at a time. */
const readBothWays = Effect.fnUntraced(function* <A, E, R>(
  read: (query: {
    readonly cursor?: string;
    readonly direction: "next" | "prev";
    readonly limit: number;
  }) => Effect.Effect<Page<A>, E, R>,
  nameOf: (row: A) => string,
) {
  const there: Array<ReadonlyArray<string>> = [];
  let page = yield* read({ direction: "next", limit: 2 });
  there.push(page.rows.map(nameOf));
  while (page.nextCursor !== null) {
    page = yield* read({
      cursor: page.nextCursor,
      direction: "next",
      limit: 2,
    });
    there.push(page.rows.map(nameOf));
  }
  const back = [page.rows.map(nameOf)];
  while (page.prevCursor !== null) {
    page = yield* read({
      cursor: page.prevCursor,
      direction: "prev",
      limit: 2,
    });
    back.unshift(page.rows.map(nameOf));
  }
  return { there, back };
});

describe("members", () => {
  it.effect("are sorted by rank and name, page after page", () =>
    Effect.gen(function* () {
      yield* insertMember("dan", { clanRank: 5 });
      yield* insertMember("Carol", { clanRank: 5, clanName: "THE PAX" });
      yield* insertMember("b_b", { clanRank: 5 });
      yield* insertMember("Owner", { clanRank: 126 });
      yield* insertMember("Guest", { clanRank: -1 });
      yield* insertMember("Other", { clanName: "Other" });
      const clans = yield* Clans;

      const { there, back } = yield* readBothWays(
        (page) => clans.members("the pax", page),
        ({ username }) => username,
      );
      const pages = [["Owner", "b_b"], ["Carol", "dan"], ["Guest"]];
      assert.deepStrictEqual(there, pages);
      assert.deepStrictEqual(back, pages);

      const all = yield* clans.allMembers("The Pax");
      assert.deepStrictEqual(
        all.map(({ username }) => username),
        pages.flat(),
      );
      assert.strictEqual(yield* clans.countMembers("The Pax"), 5);
    }).pipe(onOwnDatabase),
  );

  it.effect("only show once we know their rank", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* insertMember("NoRank", { clanRank: null });
      yield* insertMember("NoIcon", { clanIcon: null });
      yield* insertMember("NoTitle", { clanTitle: "" });
      const clans = yield* Clans;

      const { rows } = yield* clans.members("The Pax", FIRST);
      assert.deepStrictEqual(
        rows.map(({ username }) => username),
        ["Alice"],
      );
      assert.strictEqual(yield* clans.countMembers("The Pax"), 1);
    }).pipe(onOwnDatabase),
  );

  it.effect("have the perks they support us for", () =>
    Effect.gen(function* () {
      const cosmetics = { nameEffect: "ember" };
      yield* insertMember("Early");
      yield* insertMember("Never");
      yield* insertMember("Past");
      yield* insertMember("Supporter");
      yield* insert("supporters", [
        { accountId: accountIdOf("Early"), isEarlySupporter: true },
        { accountId: accountIdOf("Past"), cosmetics },
        { accountId: accountIdOf("Supporter"), cosmetics, patreonTier: "clan" },
      ]);
      const clans = yield* Clans;

      const members = yield* clans.allMembers("The Pax");
      assert.deepStrictEqual(
        members.map(({ username, perks }) => [username, perks]),
        [
          ["Early", { badge: "early-supporter" }],
          ["Never", null],
          ["Past", null],
          ["Supporter", { badge: "supporter", nameEffect: "ember" }],
        ],
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("need a cursor that is ours", () =>
    Effect.gen(function* () {
      const clans = yield* Clans;
      const error = yield* clans
        .members("The Pax", { ...FIRST, cursor: "nope" })
        .pipe(Effect.flip);
      assert.instanceOf(error, InvalidCursor);
    }).pipe(onOwnDatabase),
  );
});

describe("the page of a clan", () => {
  interface Columns {
    readonly account?: object;
    readonly supporter?: object;
    readonly page?: object;
  }
  const cases = (all: { readonly [name: string]: Columns }) =>
    Object.entries(all);

  const insertPage = Effect.fnUntraced(function* (options: Columns) {
    yield* insertMember("Owner", { clanRank: 126, ...options.account });
    yield* insert("supporters", {
      accountId: accountIdOf("Owner"),
      patreonTier: "clan",
      hasPatreonClanPage: true,
      ...options.supporter,
    });
    yield* insert("clan_pages", {
      accountId: accountIdOf("Owner"),
      clanName: "The Pax",
      status: "approved",
      logo: "logo.png",
      links: { discord: "https://discord.gg/pax" },
      ...options.page,
    });
  });

  it.effect.each(
    cases({
      "of an owner who supports us": {},
      "with free perks": {
        supporter: { patreonTier: null, hasFreeClanPerks: true },
      },
      "of an editor": {
        account: { clanRank: 5 },
        supporter: { isClanEditor: true },
      },
    }),
  )("shows when it is %s", ([, columns]) =>
    Effect.gen(function* () {
      yield* insertPage(columns);
      const clans = yield* Clans;
      assert.deepStrictEqual(yield* clans.page("the pax"), {
        logo: "logo.png",
        banner: null,
        links: { discord: "https://discord.gg/pax" },
      });
      assert.isNull(yield* clans.page("Other"));
    }).pipe(onOwnDatabase),
  );

  it.effect.each(
    cases({
      "isn't approved": { page: { status: "pending" } },
      "is blocked": { page: { status: "blocked" } },
      "is from someone who left": { account: { clanName: "Other" } },
      "is from someone who isn't the owner": { account: { clanRank: 125 } },
      "isn't paid for anymore": { supporter: { patreonTier: null } },
      "is of another tier": { supporter: { patreonTier: "supporter" } },
      "wasn't chosen": { supporter: { hasPatreonClanPage: false } },
    }),
  )("doesn't show when it %s", ([, columns]) =>
    Effect.gen(function* () {
      yield* insertPage(columns);
      const clans = yield* Clans;
      assert.isNull(yield* clans.page("The Pax"));
    }).pipe(onOwnDatabase),
  );
});

describe("activities", () => {
  const levelUp = { type: "level_up", data: { name: "Attack", level: 99 } };
  const drop = { type: "valuable_drop", data: { itemId: 20997, value: 5 } };
  const at = "2026-01-10 12:00:00";

  it.effect("are newest first, page after page, without banned players", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* insertMember("Banned");
      yield* insert("bans", {
        accountId: accountIdOf("Banned"),
        username: "Banned",
        reason: "Cheating",
      });
      yield* Effect.forEach(
        [
          { ...levelUp, id: uuid(1), by: "Alice", at },
          { ...levelUp, id: uuid(2), by: "Alice", at: `${at}.000001` },
          { ...levelUp, id: uuid(3), by: "Alice", at: `${at}.000001` },
          { ...levelUp, id: uuid(4), by: "Banned", at },
          { ...drop, id: uuid(5), by: "Alice", at: "2026-01-11 12:00:00" },
          { ...levelUp, id: uuid(6), by: "Alice", at: "2026-01-09 12:00:00" },
        ],
        insertActivity,
      );
      const clans = yield* Clans;

      const { there, back } = yield* readBothWays(
        (page) => clans.activities("The Pax", page),
        ({ id }) => id,
      );
      const pages = [[uuid(5), uuid(3)], [uuid(2), uuid(1)], [uuid(6)]];
      assert.deepStrictEqual(there, pages);
      assert.deepStrictEqual(back, pages);
    }).pipe(onOwnDatabase),
  );

  it.effect("can be of some types and from some days", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* Effect.forEach(
        [
          { ...drop, id: uuid(1), by: "Alice", at: "2026-01-01 00:00:00" },
          { ...levelUp, id: uuid(2), by: "Alice", at: "2026-01-02 00:00:00" },
          { ...drop, id: uuid(3), by: "Alice", at: "2026-01-03 00:00:00" },
        ],
        insertActivity,
      );
      const clans = yield* Clans;
      const read = (query: Partial<Parameters<typeof clans.activities>[1]>) =>
        Effect.map(
          clans.activities("The Pax", { ...FIRST, ...query }),
          ({ rows }) => rows.map(({ id }) => id),
        );
      const day2 = DateTime.makeUnsafe("2026-01-02T00:00:00Z");

      assert.deepStrictEqual(
        yield* read({ activityTypes: ["valuable_drop"] }),
        [uuid(3), uuid(1)],
      );
      assert.deepStrictEqual(yield* read({ from: day2 }), [uuid(3), uuid(2)]);
      assert.deepStrictEqual(yield* read({ to: day2 }), [uuid(2), uuid(1)]);
      assert.deepStrictEqual(yield* read({ from: day2, to: day2 }), [uuid(2)]);
    }).pipe(onOwnDatabase),
  );

  it.effect("skip one we don't know, without losing the next page", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* Effect.forEach(
        [
          { ...levelUp, id: uuid(5), by: "Alice", at },
          { type: "new_type", data: {}, id: uuid(4), by: "Alice", at },
          { ...drop, data: { value: null }, id: uuid(3), by: "Alice", at },
          { ...levelUp, id: uuid(2), by: "Alice", at },
          { ...levelUp, id: uuid(1), by: "Alice", at },
        ],
        insertActivity,
      );
      const clans = yield* Clans;

      const { there } = yield* readBothWays(
        (page) => clans.activities("The Pax", page),
        ({ id }) => id,
      );
      assert.deepStrictEqual(there, [[uuid(5)], [uuid(2)], [uuid(1)]]);
    }).pipe(onOwnDatabase),
  );
});
