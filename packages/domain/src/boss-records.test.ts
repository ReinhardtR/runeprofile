import { assert, describe, it } from "@effect/vitest";

import { COLLECTION_LOG_TABS } from "@runeprofile/runescape/collection-log";

import {
  type BossRecords,
  countersOf,
  nonHiscoreKillCountsOf,
  personalBestTablesOf,
  personalBestsOf,
} from "./boss-records.ts";

const recordsOf = (records: Partial<BossRecords>): BossRecords => ({
  killCounts: {},
  personalBests: {},
  ...records,
});

const onPage = (name: string, records: Partial<BossRecords>) => {
  const page = COLLECTION_LOG_TABS.flatMap((tab) => tab.pages).find(
    (page) => page.name === name,
  );
  return countersOf(page ?? {}, recordsOf(records));
};

describe("countersOf", () => {
  it("finds every kill count and personal best of a page", () => {
    const counters = onPage("The Gauntlet", {
      killCounts: { "corrupted gauntlet": 45, gauntlet: 312 },
      personalBests: { "corrupted gauntlet": 372.6, gauntlet: 580 },
    });
    assert.deepStrictEqual(counters, [
      {
        label: "Corrupted Gauntlet completion count",
        shortLabel: "CG KC",
        type: "kc",
        value: 45,
      },
      {
        label: "Gauntlet completion count",
        shortLabel: "KC",
        type: "kc",
        value: 312,
      },
      {
        label: "Personal Best Corrupted",
        shortLabel: "CG PB",
        type: "pb",
        value: 372.6,
      },
      { label: "Personal Best", shortLabel: "PB", type: "pb", value: 580 },
    ]);
  });

  it("has null for what the plugin didn't send", () => {
    const counters = onPage("Dagannoth Kings", {
      killCounts: { "dagannoth rex": 50 },
    });
    assert.deepStrictEqual(
      counters.map(({ label, value }) => [label, value]),
      [
        ["Dagannoth Supreme kills", null],
        ["Dagannoth Prime kills", null],
        ["Dagannoth Rex kills", 50],
      ],
    );
    assert.deepStrictEqual(onPage("Zulrah", {}), [
      { label: "Zulrah kills", shortLabel: "KC", type: "kc", value: null },
      { label: "Personal Best", shortLabel: "PB", type: "pb", value: null },
    ]);
  });

  it("takes the first name that the player has", () => {
    const counters = onPage("Royal Titans", {
      killCounts: { "the royal titans": 7 },
      personalBests: { "royal titan": 95 },
    });
    assert.deepStrictEqual(
      counters.map(({ value }) => value),
      [7, 95],
    );
  });
});

describe("nonHiscoreKillCountsOf", () => {
  it("only has names we know that aren't on the hiscores", () => {
    const found = nonHiscoreKillCountsOf(
      recordsOf({
        killCounts: {
          "hunter rumours": 1204,
          "hallowed sepulchre": 310,
          zulrah: 50,
          "guardians of the rift": 413,
          "gnome restaurant hard deliveries": 32,
          "some made up boss": 4,
        },
      }),
    );
    assert.deepStrictEqual(found, [
      {
        page: "Gnome Restaurant",
        label: "Gnome restaurant hard deliveries",
        count: 32,
      },
      {
        page: "Hallowed Sepulchre",
        label: "Grand Hallowed Coffins opened",
        count: 310,
      },
      { page: "Hunter Guild", label: "Rumours Completed", count: 1204 },
    ]);
    assert.deepStrictEqual(nonHiscoreKillCountsOf(recordsOf({})), []);
  });
});

describe("personalBestsOf", () => {
  it("only has what a page has a line for", () => {
    const found = personalBestsOf(
      recordsOf({
        personalBests: {
          zulrah: 45.6,
          "tztok-jad": 1466.4,
          "some made up boss": 4.2,
          // In the table of its page.
          "theatre of blood": 948,
        },
      }),
    );
    assert.deepStrictEqual(found, [
      {
        page: "The Fight Caves",
        label: "Personal Best",
        seconds: 1466.4,
        extra: true,
      },
      { page: "Zulrah", label: "Personal Best", seconds: 45.6, extra: false },
    ]);
    assert.deepStrictEqual(personalBestsOf(recordsOf({})), []);
  });

  it.each([
    [{ nightmare: 900, "nightmare 5 players": 220 }, 220],
    [{ "nightmare 5 players": 220 }, 220],
    [{ nightmare: 200, "nightmare 5 players": 220 }, 200],
  ])("takes the fastest time of any team size: %j", (personalBests, best) => {
    const found = personalBestsOf(recordsOf({ personalBests }));
    assert.deepStrictEqual(
      found.map(({ seconds }) => seconds),
      [best],
    );
  });
});

describe("personalBestTablesOf", () => {
  it("only has the team sizes and modes with times", () => {
    const found = personalBestTablesOf(
      recordsOf({
        personalBests: {
          "theatre of blood": 948,
          "theatre of blood 4 players": 940,
          "theatre of blood hard mode 5 players": 1200,
          "theatre of blood 99 players": 1,
        },
      }),
    );
    assert.deepStrictEqual(found, [
      {
        page: "Theatre of Blood",
        columns: ["Normal", "Hard"],
        rows: [
          { label: "Any size", seconds: [940, 1200] },
          { label: "4", seconds: [940, null] },
          { label: "5", seconds: [null, 1200] },
        ],
      },
    ]);
    assert.deepStrictEqual(personalBestTablesOf(recordsOf({})), []);
  });

  it("has Sepulchre floors and Jad challenges", () => {
    const found = personalBestTablesOf(
      recordsOf({
        personalBests: {
          "hallowed sepulchre floor 2": 40.8,
          "tzhaar-ket-rak's first challenge": 43,
        },
      }),
    );
    assert.deepStrictEqual(found, [
      {
        page: "Hallowed Sepulchre",
        columns: [""],
        rows: [{ label: "Floor 2", seconds: [40.8] }],
      },
      {
        page: "TzHaar",
        columns: [""],
        rows: [{ label: "First challenge", seconds: [43] }],
      },
    ]);
  });
});
