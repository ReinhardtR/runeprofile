import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import { ClanList, Sync } from "@runeprofile/contract/site/plugin";

const decode = (body: object) =>
  Schema.decodeSync(Sync)({
    id: "a".repeat(28),
    username: "Me",
    accountType: 0,
    items: {},
    quests: {},
    skills: {},
    ...body,
  });

describe("a sync", () => {
  it("only loses the records that make no sense", () => {
    const { killCounts, personalBests } = decode({
      killCounts: {
        zulrah: 120,
        bad: -1,
        fraction: 1.5,
        text: "5",
        "": 1,
        "nul\0": 1,
        ["x".repeat(101)]: 1,
      },
      personalBests: { zulrah: 54.6, wintertodt: 9_999_999, zero: 0 },
    });
    assert.deepStrictEqual(killCounts, { zulrah: 120 });
    assert.deepStrictEqual(personalBests, { zulrah: 54.6 });
  });

  it("can have records that aren't there, or are something else", () => {
    for (const body of [{}, { killCounts: "nope", personalBests: [1] }]) {
      const { killCounts, personalBests } = decode(body);
      assert.deepStrictEqual([killCounts, personalBests], [{}, {}]);
    }
  });

  it("has 1000 records at most", () => {
    const many = Object.fromEntries(
      Array.from({ length: 1500 }, (_, i) => [`boss ${i}`, i]),
    );
    const { killCounts } = decode({ killCounts: many });
    assert.strictEqual(Object.keys(killCounts).length, 1000);
  });

  it("only loses details of a clan that make no sense", () => {
    const clan = { name: "The Pax", rank: 1, icon: 1, title: "" };
    const details = (joinedOn: unknown, owner: unknown) => {
      const { clan: decoded } = decode({ clan: { ...clan, joinedOn, owner } });
      return [decoded?.joinedOn, decoded?.owner];
    };
    assert.deepStrictEqual(details("2024-03-09", " Alice "), [
      "2024-03-09",
      "Alice",
    ]);
    for (const day of ["yesterday", "2024-02-30", "2024-3-9", 5, null]) {
      assert.deepStrictEqual(details(day, null), [undefined, undefined]);
    }
    assert.deepStrictEqual(details(undefined, "x".repeat(21)), [
      undefined,
      undefined,
    ]);
  });
});

describe("the name of a clan", () => {
  const ofSync = (name: string) =>
    decode({ clan: { name, rank: 1, icon: 1, title: "" } }).clan?.name;
  const ofList = (clanName: string) =>
    Schema.decodeSync(ClanList)({
      clanName,
      members: [],
      titles: {},
      isAutomatic: false,
    }).clanName;

  it.each([
    ["The\u00a0Pax", "The Pax"],
    ["\u00a0 The Pax \u00a0", "The Pax"],
    ["The Pax", "The Pax"],
    ["the  _-Pax", "the  _-Pax"],
    ["longer than twelve", "longer than twelve"],
    ["", ""],
    [" \u00a0", ""],
  ])("has spaces that we know: %j", (sent, name) => {
    assert.deepStrictEqual([ofSync(sent), ofList(sent)], [name, name]);
  });

  it("can't be one that the database refuses", () => {
    for (const ofEither of [ofSync, ofList]) {
      assert.throws(() => ofEither("The\0Pax"));
    }
  });
});
