import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";

import { COLLECTION_LOG_TABS } from "@runeprofile/runescape/collection-log";

import {
  fillPage,
  findByName,
  findPageByChatName,
  publicLogOf,
} from "./collection-log.ts";

const nameOf = (typed: string) =>
  Option.getOrUndefined(
    Option.map(findPageByChatName(typed), ({ name }) => name),
  );

describe("a page of the log", () => {
  it.each([
    ["Prison of Ræun", "Prison of Ræun"],
    ["PRISON OF RÆUN", "Prison of Ræun"],
    ["prison of raeun", "Prison of Ræun"],
    ["prison of rauen", "Prison of Ræun"],
    ["raeun", "Prison of Ræun"],
    ["rauen", "Prison of Ræun"],
    ["prison", "Prison of Ræun"],
    ["kreearra", "Kree'arra"],
    ["Kree’arra", "Kree'arra"],
    ["kril tsutsaroth", "K'ril Tsutsaroth"],
    ["giants foundry", "Giants' Foundry"],
    ["hard treasure trails rare", "Hard Treasure Trails (Rare)"],
    ["  sire  ", "Abyssal Sire"],
    ["not a page", undefined],
    ["", undefined],
  ])("typed as %j is %j", (typed, name) => {
    assert.strictEqual(nameOf(typed), name);
  });

  it("is the only one with its names", () => {
    for (const page of COLLECTION_LOG_TABS.flatMap((tab) => tab.pages)) {
      for (const name of [page.name, ...(page.aliases ?? [])]) {
        assert.strictEqual(nameOf(name), page.name);
      }
    }
  });

  it("leaves out nothing that the plugin didn't report", () => {
    const page = Option.getOrThrow(
      Option.map(findPageByChatName("cox"), (page) =>
        fillPage(page, {
          items: { ids: [], quantities: [], loggedAt: [] },
          records: {
            killCounts: { "chambers of xeric": 77 },
            personalBests: {},
          },
        }),
      ),
    );
    assert.deepStrictEqual(
      page.counters.map(({ shortLabel, value }) => [shortLabel, value]),
      [
        ["CM KC", null],
        ["KC", 77],
        ["CM PB", null],
        ["PB", null],
      ],
    );
    // For `!log`: normal mode first, and no personal bests.
    assert.deepStrictEqual(page.logCounters, [
      {
        label: "Chambers of Xeric completions",
        shortLabel: "KC",
        type: "kc",
        value: 77,
      },
      {
        label: "Chambers of Xeric (CM) completions",
        shortLabel: "CM KC",
        type: "kc",
        value: null,
      },
    ]);
  });
});

describe("a log", () => {
  const log = publicLogOf({
    items: { ids: [12921, 20997], quantities: [1, 0], loggedAt: ["", ""] },
    records: {
      killCounts: {},
      personalBests: {
        zulrah: 55.2,
        nightmare: 1000,
        "nightmare 3 players": 900,
      },
    },
  });
  const pageIn = (tab: ReturnType<typeof log.tab>, name: string) =>
    Option.getOrThrow(findByName(tab.pages, name));
  const bosses = Option.getOrThrow(findByName(COLLECTION_LOG_TABS, "bosses"));

  it("has the same page by itself, in its tab and in all of it", () => {
    const zulrah = log.page(Option.getOrThrow(findPageByChatName("zulrah")));
    assert.deepStrictEqual(
      zulrah.counters.map(({ type, value }) => [type, value]),
      [
        ["kc", null],
        ["pb", 55.2],
      ],
    );
    const all = log.all();
    assert.deepStrictEqual(pageIn(log.tab(bosses), "zulrah"), zulrah);
    assert.deepStrictEqual(
      Option.map(findByName(all.tabs, "Bosses"), (tab) =>
        pageIn(tab, "zulrah"),
      ),
      Option.some(zulrah),
    );
    assert.strictEqual(all.obtained, 1);
  });

  it("shows the fastest time of any team size, like the personal bests", () => {
    const { counters } = pageIn(log.tab(bosses), "The Nightmare");
    assert.include(
      counters.map(({ value }) => value),
      900,
    );
  });
});
