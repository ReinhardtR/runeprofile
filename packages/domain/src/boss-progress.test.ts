import { assert, describe, it } from "@effect/vitest";

import {
  type BossProgress,
  type KillReport,
  hasPluginKillCounts,
  milestonesBetween,
  newKillsIn,
  withHiscores,
  withKillReport,
  withReported,
} from "./boss-progress.ts";
import type { Numbers } from "./progress.ts";

const milestone = (boss: string, kc: number) => ({
  type: "kc_milestone" as const,
  data: { boss, kc },
});

const NO_RESYNC = { isResync: false, isLower: false };

/** A player whose syncs come one after the other. */
const player = (saved: BossProgress | null = null) => {
  let records = saved;
  const save = (news: ReturnType<typeof withReported>) => {
    if (news) records = news.records;
    return news?.activities ?? [];
  };
  return {
    records: () => records,
    sync: (killCounts: Numbers, { isResync = false, isLower = false } = {}) =>
      save(
        withReported(
          records,
          { killCounts, personalBests: {} },
          { isResync, isLower },
        ),
      ),
    hiscores: (counts: Numbers) => save(withHiscores(records, counts)),
  };
};

describe("records", () => {
  it("are added to the ones from before", () => {
    const first = withReported(
      null,
      {
        killCounts: { zulrah: 10, vorkath: 3 },
        personalBests: { zulrah: 61.2 },
      },
      NO_RESYNC,
    );
    const second = withReported(
      first?.records ?? null,
      { killCounts: { zulrah: 11, nex: 1 }, personalBests: {} },
      NO_RESYNC,
    );
    assert.deepStrictEqual(second?.records, {
      killCounts: { zulrah: 11, vorkath: 3, nex: 1 },
      personalBests: { zulrah: 61.2 },
      highestKillCounts: { Zulrah: 11, Vorkath: 3, Nex: 1 },
    });
  });

  it("don't grow forever", () => {
    const names = (prefix: string) =>
      Object.fromEntries(
        Array.from({ length: 1000 }, (_, index) => [`${prefix}${index}`, 1]),
      );
    const me = player();
    me.sync({ ...names("a"), zulrah: 1 });
    me.sync({ ...names("b"), zulrah: 2 });
    assert.strictEqual(
      Object.keys(me.records()?.killCounts ?? {}).length,
      1001,
    );
    assert.strictEqual(me.records()?.killCounts["zulrah"], 2);
  });

  it("that we know already are no news", () => {
    const saved = {
      killCounts: { zulrah: 10, nex: 2 },
      personalBests: { nex: 5 },
      highestKillCounts: {},
    };
    const news = (
      killCounts: Numbers,
      personalBests: Numbers = {},
      isResync = false,
    ) =>
      withReported(
        saved,
        { killCounts, personalBests },
        { isResync, isLower: false },
      );
    assert.isNull(news({ zulrah: 10 }));
    assert.isNull(news({}, { nex: 5 }));
    assert.isNull(news({}, {}, true));
    assert.isNotNull(news({ zulrah: 12 }));
    assert.isNotNull(news({ zulrah: 10 }, { nex: 4 }));
    assert.isNotNull(news({ zulrah: 10 }, {}, true));
    assert.isNull(
      withReported(null, { killCounts: {}, personalBests: {} }, NO_RESYNC),
    );
  });
});

describe("milestones", () => {
  it("are passed once", () => {
    const { sync } = player();
    assert.deepStrictEqual(sync({ zulrah: 499 }), []);
    assert.deepStrictEqual(sync({ zulrah: 503 }), [milestone("Zulrah", 500)]);
    assert.deepStrictEqual(sync({ zulrah: 503 }), []);
    assert.deepStrictEqual(sync({ zulrah: 504 }), []);
  });

  it("go on from counts that are older than milestones", () => {
    const { sync } = player({
      killCounts: { zulrah: 499, vorkath: 800 },
      personalBests: {},
      highestKillCounts: null,
    });
    assert.deepStrictEqual(sync({ zulrah: 500, vorkath: 801 }), [
      milestone("Zulrah", 500),
    ]);
  });

  it("of a new boss are only for a first kill", () => {
    const { sync } = player();
    // Nothing to compare with yet.
    assert.deepStrictEqual(sync({ "tzkal-zuk": 1, zulrah: 900 }), []);
    assert.deepStrictEqual(sync({ "sol heredit": 1, vorkath: 5_000 }), [
      milestone("Sol Heredit", 1),
    ]);
  });

  it("don't take a 1 for a first kill after counts of the game itself", () => {
    const { sync } = player();
    sync({ "guardians of the rift": 413 });
    assert.deepStrictEqual(
      sync({ "guardians of the rift": 413, "tzkal-zuk": 1, zulrah: 900 }),
      [],
    );
    assert.deepStrictEqual(sync({ "sol heredit": 1 }), [
      milestone("Sol Heredit", 1),
    ]);
  });

  it("don't take a 1 for a first kill on a computer that is behind", () => {
    const { sync } = player();
    sync({ zulrah: 500 });
    assert.deepStrictEqual(sync({ zulrah: 80, "sol heredit": 1 }), []);
    assert.deepStrictEqual(
      sync({ zulrah: 80, "sol heredit": 1, "tzkal-zuk": 1 }),
      [milestone("TzKal-Zuk", 1)],
    );
  });

  it("don't come back after a sync with older counts", () => {
    const { sync } = player();
    sync({ zulrah: 499 });
    sync({ zulrah: 505 });
    sync({ zulrah: 480 });
    assert.deepStrictEqual(sync({ zulrah: 506 }), []);
  });

  it("don't come from a resync, which can lower a count", () => {
    const { sync } = player();
    sync({ zulrah: 1_000_000 });
    assert.deepStrictEqual(sync({ zulrah: 499 }), []);
    assert.deepStrictEqual(
      sync({ zulrah: 499 }, { isResync: true, isLower: true }),
      [],
    );
    assert.deepStrictEqual(sync({ zulrah: 500 }), [milestone("Zulrah", 500)]);

    const other = player();
    other.sync({ zulrah: 499 });
    assert.deepStrictEqual(other.sync({ zulrah: 500 }, { isResync: true }), []);
    assert.deepStrictEqual(other.sync({ zulrah: 501 }), []);
  });

  it("aren't passed again when a resync has fewer kills, but not less XP", () => {
    const { sync, hiscores, records } = player();
    sync({ zulrah: 990 });
    assert.deepStrictEqual(hiscores({ Zulrah: 1_010 }), [
      milestone("Zulrah", 1_000),
    ]);
    assert.deepStrictEqual(sync({ zulrah: 990 }, { isResync: true }), []);
    assert.deepStrictEqual(records()?.highestKillCounts, { Zulrah: 1_010 });
    assert.deepStrictEqual(sync({ zulrah: 1_011 }), []);
  });

  it("aren't listed for someone who catches up", () => {
    const bosses = ["zulrah", "vorkath", "kraken", "cerberus", "nex", "yama"];
    const all = (kills: number) =>
      Object.fromEntries(bosses.map((boss) => [boss, kills]));
    const { sync } = player();
    sync(all(10));
    assert.deepStrictEqual(sync(all(3_000)), []);

    const one = player();
    one.sync({ venenatis: 700 });
    assert.deepStrictEqual(one.sync({ venenatis: 1_606 }), []);
    assert.deepStrictEqual(one.sync({ venenatis: 1_607 }), []);
    assert.deepStrictEqual(one.sync({ venenatis: 2_500 }), [
      milestone("Venenatis", 2_500),
    ]);
  });

  it("are the same ones on the hiscores", () => {
    const { records, hiscores, sync } = player();
    assert.deepStrictEqual(hiscores({ Zulrah: 450, "TzKal-Zuk": 1 }), []);
    assert.deepStrictEqual(hiscores({ Zulrah: 510 }), [
      milestone("Zulrah", 500),
    ]);
    // Something odd, and then the right count again.
    assert.deepStrictEqual(hiscores({ Zulrah: 20 }), []);
    assert.deepStrictEqual(hiscores({ Zulrah: 512 }), []);
    // The plugin takes over.
    assert.deepStrictEqual(sync({ zulrah: 513 }), []);
    assert.deepStrictEqual(sync({ zulrah: 1_000 }), [
      milestone("Zulrah", 1_000),
    ]);
    assert.deepStrictEqual(records()?.killCounts, { zulrah: 1_000 });
  });
});

it("finds the milestones that were passed since", () => {
  assert.deepStrictEqual(
    milestonesBetween(
      { Zulrah: 450, Vorkath: 90 },
      { Zulrah: 1_010, Vorkath: 95, Kraken: 700, "TzKal-Zuk": 1 },
    ),
    // The first count we have can be from years ago, also when it's a 1.
    [milestone("Zulrah", 1_000)],
  );
});

it("keeps what a plugin says of each day", () => {
  const saved = {
    killCounts: { zulrah: 5, vorkath: 9 },
    personalBests: {},
    highestKillCounts: null,
  };
  assert.deepStrictEqual(
    newKillsIn(saved, { zulrah: 6, vorkath: 9, "a chair": 3 }),
    { Zulrah: 6 },
  );
  assert.deepStrictEqual(newKillsIn(null, { zulrah: 1 }), { Zulrah: 1 });

  const reports = [
    { at: "2026-12-01T10:00:00Z", killCounts: { Zulrah: 6 } },
    { at: "2026-12-02T10:00:00Z", killCounts: { Zulrah: 7, Vorkath: 10 } },
    { at: "2026-12-02T11:00:00Z", killCounts: { Zulrah: 8 } },
  ].reduce<ReadonlyArray<KillReport>>(withKillReport, []);
  assert.deepStrictEqual(reports, [
    { at: "2026-12-01T10:00:00Z", killCounts: { Zulrah: 6 } },
    { at: "2026-12-02T11:00:00Z", killCounts: { Zulrah: 8, Vorkath: 10 } },
  ]);
});

describe("kill counts of the plugin", () => {
  it("aren't those of the game itself, or of things that are no boss", () => {
    assert.isTrue(hasPluginKillCounts({ zulrah: 5 }));
    assert.isFalse(hasPluginKillCounts({}));
    assert.isFalse(hasPluginKillCounts({ "canifis rooftop": 50 }));
    assert.isFalse(
      hasPluginKillCounts({
        "guardians of the rift": 413,
        "tormented demon": 2073,
      }),
    );
  });
});
