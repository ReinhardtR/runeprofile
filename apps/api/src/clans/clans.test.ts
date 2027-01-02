import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, Effect, Layer } from "effect";

import { InvalidCursor } from "@runeprofile/contract/site/errors";
import { Postgres, insert } from "@runeprofile/database/testing";

import { readBothWays } from "../testing/pages.ts";
import {
  accountIdOf,
  insertActivity,
  insertMember,
  uuid,
} from "../testing/rows.ts";
import { Clans } from "./clans.ts";

const TestLayer = Layer.provideMerge(Clans.layer, Postgres.layer);
const onOwnDatabase = Effect.provide(TestLayer);

const FIRST = { direction: "next", limit: 10 } as const;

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
      assert.deepStrictEqual(yield* clans.search("the", 5), [
        {
          name: "The Pax",
          members: 1,
          active: 1,
          isSupporter: true,
          logo: "logo.png",
        },
      ]);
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
      yield* insertMember("Member");
      const clans = yield* Clans;
      assert.isNull(yield* clans.page("The Pax"));
      const [found] = yield* clans.search("the pax", 5);
      assert.deepInclude(found, { isSupporter: false, logo: null });
      assert.deepStrictEqual(yield* clans.supporting, []);
    }).pipe(onOwnDatabase),
  );
});

describe("search", () => {
  const LONG_AGO = "2026-01-01 00:00:00";

  const insertClan = (name: string, members: number) =>
    Effect.forEach(Array.range(1, members), (n) =>
      insertMember(`${name} ${n}`, { clanName: name }),
    );
  const namesOf = (found: ReadonlyArray<{ readonly name: string }>) =>
    found.map(({ name }) => name);

  it.effect("counts who shows up as a member", () =>
    Effect.gen(function* () {
      yield* insertClan("The Pax", 5);
      yield* insertMember("Away", { updatedAt: LONG_AGO });
      yield* insertMember("Without rank", { clanRank: null });
      yield* insertMember("Hidden", { clanTitle: "" });
      yield* insertMember("Cheater");
      yield* insert("bans", {
        accountId: accountIdOf("Cheater"),
        username: "Cheater",
        reason: "Cheating",
      });
      const clans = yield* Clans;

      const pax = {
        name: "The Pax",
        members: 6,
        active: 5,
        isSupporter: false,
        logo: null,
      };
      assert.deepStrictEqual(yield* clans.search("THE", 5), [pax]);
      assert.deepStrictEqual(yield* clans.search("%", 5), []);
      assert.deepStrictEqual(yield* clans.search("", 5), []);
    }).pipe(onOwnDatabase),
  );

  it.effect("finds a small clan by its own name only", () =>
    Effect.gen(function* () {
      yield* insertClan("The Few", 4);
      yield* insertClan("The Few more", 5);
      yield* insertMember("Cheater", { clanName: "The Banned" });
      yield* insert("bans", {
        accountId: accountIdOf("Cheater"),
        username: "Cheater",
        reason: "Cheating",
      });
      const clans = yield* Clans;

      const search = (typed: string) =>
        Effect.map(clans.search(typed, 5), namesOf);
      assert.deepStrictEqual(yield* search("the fe"), ["The Few more"]);
      assert.deepStrictEqual(yield* search("the few"), [
        "The Few",
        "The Few more",
      ]);
      assert.deepStrictEqual(yield* search("the banned"), []);
    }).pipe(onOwnDatabase),
  );

  it.effect("finds a clan with a page after many others", () =>
    Effect.gen(function* () {
      for (const name of ["The", "The a", "The b", "The c", "The d"]) {
        yield* insertClan(name, 5);
      }
      yield* insertMember("Owner", { clanRank: 126, clanName: "The Zoo" });
      yield* insert("supporters", {
        accountId: accountIdOf("Owner"),
        hasFreeClanPerks: true,
      });
      yield* insert("clan_pages", {
        accountId: accountIdOf("Owner"),
        clanName: "The Zoo",
        status: "approved",
        banner: "banner.png",
      });
      const clans = yield* Clans;

      const search = (typed: string) =>
        Effect.map(clans.search(typed, 4), namesOf);
      assert.deepStrictEqual(yield* search("th"), [
        "The Zoo",
        "The",
        "The a",
        "The b",
      ]);
      assert.deepStrictEqual(yield* search("the"), [
        "The",
        "The Zoo",
        "The a",
        "The b",
      ]);
      assert.deepStrictEqual(yield* clans.supporting, [
        {
          name: "The Zoo",
          members: 1,
          active: 1,
          logo: null,
          banner: "banner.png",
        },
      ]);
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
