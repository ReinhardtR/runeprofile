import { describe, expect, it } from "vitest";

import { COLLECTION_LOG_TABS, getHiscoreKillCounts } from "./collection-log.ts";
import { getDropLuck, getItemDropRates } from "./drop-luck.ts";
import { DROP_RATES } from "./drop-rates.ts";

const TANZANITE_FANG = 12922;
const TWISTED_BOW = 20997;
const YOUNGLLEF = 23757;
const CALLISTO_CUB = 13178;
const GODSWORD_SHARD = 11818;
const BLOODHOUND = 19730;

const kills = (counts: Record<string, number>) =>
  new Map(Object.entries(counts));

// These lean on rates that have been stable for years. If the wiki changes one,
// the regenerated file fails here, which is worth a look.
describe("getDropLuck", () => {
  it("counts every roll towards having the item by now", () => {
    const luck = getDropLuck(TANZANITE_FANG, 0, kills({ Zulrah: 1240 }));
    expect(luck).toMatchObject({ type: "unobtained", isMinimum: false });
    expect(luck).toHaveProperty(
      "chanceByNow",
      expect.closeTo(1 - (1 - 1 / 1024) ** 2480, 6),
    );
  });

  it("ranks an obtained item against other players", () => {
    const luck = getDropLuck(TANZANITE_FANG, 4, kills({ Zulrah: 1240 }));
    if (luck?.type !== "obtained") throw new Error("expected obtained");
    expect(luck.expected).toBeCloseTo(2.42, 2);
    expect(luck.luckierThan).toBeCloseTo(0.774, 3);
    expect(luck.unluckierThan).toBeCloseTo(0.0985, 3);
  });

  it("adds up several bosses, the same as one longer grind", () => {
    const both = getDropLuck(
      YOUNGLLEF,
      2,
      kills({ "The Gauntlet": 1000, "The Corrupted Gauntlet": 1200 }),
    );
    if (both?.type !== "obtained") throw new Error("expected obtained");
    expect(both.expected).toBeCloseTo(1000 / 2000 + 1200 / 800, 3);
    expect(both.luckierThan + both.unluckierThan).toBeLessThan(1);
  });

  it("needs every source's kill count once the item is obtained", () => {
    const corruptedOnly = kills({ "The Corrupted Gauntlet": 500 });
    expect(getDropLuck(YOUNGLLEF, 1, corruptedOnly)).toBeNull();
    expect(getDropLuck(YOUNGLLEF, 0, corruptedOnly)).toMatchObject({
      type: "unobtained",
      isMinimum: true,
    });
    // Shards also drop from the bosses' minions, which nothing counts.
    expect(
      getDropLuck(
        GODSWORD_SHARD,
        1,
        kills({
          "General Graardor": 100,
          "Commander Zilyana": 100,
          "Kree'Arra": 100,
          "K'ril Tsutsaroth": 100,
        }),
      ),
    ).toBeNull();
  });

  it("says nothing without kills, or when the rate depends on the team", () => {
    expect(getDropLuck(CALLISTO_CUB, 0, kills({ Callisto: 5000 }))).toBeNull();
    expect(getDropLuck(TANZANITE_FANG, 0, kills({}))).toBeNull();
    expect(
      getDropLuck(TWISTED_BOW, 0, kills({ "Chambers of Xeric": 1000 })),
    ).toBeNull();
    expect(getItemDropRates(TWISTED_BOW)?.sources[0].perUnique).toBe(true);
  });

  it("stays finite at extreme kill counts", () => {
    const luck = getDropLuck(TANZANITE_FANG, 200, kills({ Zulrah: 2_000_000 }));
    if (luck?.type !== "obtained") throw new Error("expected obtained");
    expect(luck.luckierThan).toBeCloseTo(0, 6);
    expect(luck.unluckierThan).toBeCloseTo(1, 6);
  });
});

describe("DROP_RATES", () => {
  const sources = Object.values(DROP_RATES).flatMap((item) => item.sources);

  it("only uses kill counts the hiscores have", () => {
    const known = new Set(
      COLLECTION_LOG_TABS.flatMap((tab) => tab.pages)
        .flatMap(getHiscoreKillCounts)
        .map(([name]) => name),
    );
    const used = new Set(sources.flatMap((source) => source.killCount ?? []));
    expect([...used].filter((name) => !known.has(name))).toEqual([]);
    expect(used.size).toBeGreaterThan(50);
  });

  it("lists each source once per item", () => {
    const repeated = Object.entries(DROP_RATES).filter(
      ([, { sources }]) =>
        new Set(sources.map((source) => source.name)).size !== sources.length,
    );
    expect(repeated).toEqual([]);
  });

  it("has a possible rate everywhere", () => {
    expect(sources.filter((source) => !(source.oneIn >= 1))).toEqual([]);
  });

  it("rolls the Bloodhound once per casket, unlike the other rewards", () => {
    expect(getItemDropRates(BLOODHOUND)?.sources[0]).toEqual({
      name: "Master clue",
      oneIn: 1000,
      killCount: "Clue Scrolls (master)",
    });
  });
});
