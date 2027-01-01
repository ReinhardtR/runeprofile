import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import { SKILLS } from "@runeprofile/runescape/skills";

import {
  LONGEST_SESSION,
  type Reading,
  SYNC_WINDOW,
  type Standing,
  afterHiscores,
  afterSync,
  beginWith,
  canBeAddedUp,
  gainedIn,
  gainsOf,
  isFinal,
  metricsNamed,
  namesOfMetrics,
  problemWithTimes,
  rankPlayers,
  stageAt,
  totalsOfEntry,
  totalsOfProfile,
} from "./competitions.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const START = 1_000 * DAY;
const END = START + 7 * DAY;

const [ATTACK, MINING] = [1, 3];
const METRICS = [ATTACK, MINING];

const known = (at: number, totals: Reading["totals"], { isSync = true } = {}) =>
  beginWith(START, METRICS, { at, totals, isSync });
const sync = (
  standing: Standing,
  at: number,
  ...totals: ReadonlyArray<number | null>
) => afterSync(standing, { at, totals }, END);
const ask = (standing: Standing, at: number, totals: Reading["totals"]) =>
  afterHiscores(standing, { at, totals }, { metrics: METRICS, endsAt: END });
const check = (...args: Parameters<typeof ask>) => ask(...args).standing;
const gained = (standing: Standing) => gainedIn(gainsOf(standing));

describe("what counts", () => {
  it("knows a skill without XP, but not a boss without kills", () => {
    const metrics = metricsNamed(["Mining", "Attack", "Zulrah", "Nobody"]);
    assert.deepStrictEqual(namesOfMetrics(metrics), [
      "Attack",
      "Mining",
      "Zulrah",
    ]);
    assert.deepStrictEqual(
      totalsOfProfile(metrics, {
        skills: [{ name: "Attack", xp: 0 }],
        killCounts: {},
      }),
      [0, null, null],
    );
    assert.deepStrictEqual(
      totalsOfEntry(metrics, {
        skills: [
          { name: "Attack", xp: 0 },
          { name: "Mining", xp: 50 },
        ],
        activities: [{ name: "Zulrah", score: 7 }],
      }),
      [0, 50, 7],
    );
  });

  it("is next to nothing when the hiscores have no number", () => {
    const entry = {
      skills: [{ name: "Attack", xp: -1 }],
      activities: [{ name: "Zulrah", score: -1 }],
    };
    assert.deepStrictEqual(totalsOfEntry([ATTACK], entry), [0]);
    const bosses = metricsNamed(["Zulrah"]);
    assert.deepStrictEqual(totalsOfEntry(bosses, entry), [0]);
    const others = metricsNamed(["Vorkath"]);
    assert.deepStrictEqual(totalsOfEntry(others, entry), [null]);
  });

  it("is XP or kills", () => {
    assert.isTrue(canBeAddedUp(metricsNamed(SKILLS)));
    assert.isTrue(canBeAddedUp(metricsNamed(["Zulrah", "Vorkath"])));
    assert.isFalse(canBeAddedUp(metricsNamed(["Zulrah", "Attack"])));
    assert.isFalse(canBeAddedUp([]));
  });
});

describe("the start", () => {
  it("is what we knew, until something better comes", () => {
    const old = known(START - 9 * DAY, [100, 50]);
    assert.deepInclude(old, { startSource: "known", startTotals: [100, 50] });
    const checked = check(old, START + 2 * MINUTE, [130, 50]);
    assert.deepInclude(checked, {
      startSource: "hiscores",
      startTotals: [130, 50],
      totals: [130, 50],
    });
    const synced = sync(checked, START + 4 * MINUTE, 140, 50);
    assert.deepInclude(synced, {
      startSource: "plugin",
      startTotals: [140, 50],
    });
    assert.strictEqual(gained(synced), 0);
  });

  it("is the sync that is nearest to it", () => {
    const before = known(START - 3 * MINUTE, [100, 50]);
    assert.strictEqual(before.startSource, "plugin");
    const nearer = sync(before, START + MINUTE, 110, 50);
    assert.deepStrictEqual(nearer.startTotals, [110, 50]);
    const later = sync(nearer, START + 4 * MINUTE, 115, 50);
    assert.deepStrictEqual(later.startTotals, [110, 50]);
    assert.strictEqual(gained(later), 5);
  });

  it("isn't a sync that is only near when it is no sync", () => {
    const granted = known(START - MINUTE, [1, 1], { isSync: false });
    assert.strictEqual(granted.startSource, "known");
  });

  it("is never lower on the hiscores than what we knew", () => {
    const standing = check(
      known(START - HOUR, [100, 50]),
      START + 2 * MINUTE,
      [90, 60],
    );
    assert.deepStrictEqual(standing.startTotals, [100, 60]);
    assert.deepStrictEqual(standing.totals, [100, 60]);
  });

  it("doesn't come from hiscores that were down for days", () => {
    const late = [START + 3 * DAY, [500, 50]] as const;
    const recent = check(known(START - DAY, [100, 50]), ...late);
    assert.deepInclude(recent, {
      startSource: "known",
      startTotals: [100, 50],
    });
    assert.strictEqual(gained(recent), 400);
    const old = check(known(START - 60 * DAY, [100, 50]), ...late);
    assert.deepStrictEqual(old.startTotals, [500, 50]);
  });

  it("leaves what they gained since to who synced before it was checked", () => {
    const synced = sync(
      known(START - 30 * DAY, [100, 50]),
      START + 20 * MINUTE,
      300,
      50,
    );
    const standing = check(synced, START + 30 * MINUTE, [280, 50]);
    assert.deepStrictEqual(standing.startTotals, [280, 50]);
    assert.strictEqual(gained(standing), 20);
  });

  it("has what the plugin didn't know of, but not what they gained since", () => {
    const zulrah = { metrics: metricsNamed(["Zulrah"]), endsAt: END };
    const startWith = (kills: number, later?: number) => {
      const first = beginWith(START, zulrah.metrics, {
        at: START + MINUTE,
        totals: [100],
        isSync: true,
      });
      const at = START + 7 * MINUTE;
      const standing =
        later === undefined
          ? first
          : afterSync(first, { at: at - MINUTE, totals: [later] }, END);
      return afterHiscores(standing, { at, totals: [kills] }, zulrah).standing;
    };
    assert.deepInclude(startWith(103), {
      startTotals: [100],
      startSource: "plugin",
    });
    assert.deepStrictEqual(startWith(500).startTotals, [500]);
    assert.deepStrictEqual(startWith(500, 101).startTotals, [500]);
    assert.deepStrictEqual(startWith(90).startTotals, [100]);
  });

  it("isn't one that was made up too low", () => {
    const startWith = (xp: number, at: number) =>
      check(
        sync(beginWith(START, METRICS, null), at, 10, 10),
        START + 25 * MINUTE,
        [xp, 10],
      ).startTotals;
    for (const at of [START + MINUTE, START + 20 * MINUTE]) {
      assert.deepStrictEqual(startWith(30_000_000, at), [30_000_000, 10]);
      assert.deepStrictEqual(startWith(50_000_000, at), [50_000_000, 10]);
      assert.deepStrictEqual(startWith(500_000, at), [10, 10]);
    }
  });

  it("of a number nobody knew is the first time we hear it", () => {
    const nobody = beginWith(START, METRICS, null);
    assert.isNull(gained(nobody));
    const first = check(nobody, START + 2 * DAY, [null, 5_000]);
    assert.deepStrictEqual(gainsOf(first), [null, 0]);
    const second = check(first, START + 3 * DAY, [9_000, 5_100]);
    assert.deepStrictEqual(gainsOf(second), [0, 100]);
  });

  it("doesn't come after the end", () => {
    const nobody = beginWith(START, METRICS, null);
    assert.isNull(gained(sync(nobody, END + MINUTE, 100, 100)));
    assert.isNull(gained(check(nobody, END + 10 * MINUTE, [100, 100])));
  });
});

describe("the end", () => {
  const playing = sync(known(START, [100, 50]), END - 20 * MINUTE, 200, 50);

  it("is the first sync after it", () => {
    const last = sync(playing, END + 30_000, 230, 50);
    assert.strictEqual(gained(last), 130);
    assert.strictEqual(
      gained(sync(last, END + 4 * MINUTE, 260, 50)),
      130,
      "a second one",
    );
    assert.strictEqual(
      gained(check(last, END + 2 * HOUR, [500, 50])),
      130,
      "the hiscores",
    );
  });

  it("is the hiscores without that sync", () => {
    assert.strictEqual(
      gained(sync(playing, END + SYNC_WINDOW + 1, 300, 50)),
      100,
    );
    const checked = check(playing, END + 10 * MINUTE, [240, 50]);
    assert.strictEqual(gained(checked), 140);
    assert.strictEqual(gained(check(checked, END + HOUR, [400, 50])), 140);
  });

  it("isn't what the hiscores say much later", () => {
    const late = check(playing, END + 9 * HOUR, [900, 50]);
    assert.strictEqual(gained(late), 100);
    assert.strictEqual(late.confirmedAt, END + 9 * HOUR);
  });
});

describe("the hiscores, when they have less", () => {
  const syncedAt = START + DAY;
  const faked = sync(known(START, [100, 50]), syncedAt, 900, 50);

  it("can be behind on who is still playing, for 6 hours", () => {
    const { standing, verdict } = ask(
      faked,
      syncedAt + LONGEST_SESSION - 1,
      [300, 50],
    );
    assert.strictEqual(verdict, "too_early");
    assert.strictEqual(gained(standing), 800);
    assert.isNull(standing.confirmedAt);
  });

  it("count after that", () => {
    const { standing, verdict } = ask(
      faked,
      syncedAt + LONGEST_SESSION,
      [300, 50],
    );
    assert.strictEqual(verdict, "confirmed");
    assert.strictEqual(gained(standing), 200);
  });

  it("prove nothing without a rank", () => {
    const { standing, verdict } = ask(faked, END + DAY / 2, [null, 50]);
    assert.strictEqual(verdict, "confirmed");
    assert.strictEqual(gained(standing), 800);
  });

  it("never make it less than nothing", () => {
    assert.strictEqual(gained(check(faked, syncedAt + DAY, [10, 50])), 0);
  });

  it("are about someone else when they had more before", () => {
    const checked = check(beginWith(START, METRICS, null), START, [100, 50]);
    const later = ask(checked, START + DAY, [40, 50]);
    assert.strictEqual(later.verdict, "someone_else");
    assert.deepStrictEqual(later.standing, checked);
  });

  it("are about someone else with more XP than anyone gains", () => {
    const standing = known(START, [100, 50]);
    const atOnce = ask(standing, START + DAY, [100_000_000, 50]);
    assert.strictEqual(atOnce.verdict, "someone_else");
    const kills = afterHiscores(
      beginWith(START, [173], { at: START, totals: [1], isSync: true }),
      { at: START + DAY, totals: [60_000_000] },
      { metrics: [173], endsAt: END },
    );
    assert.strictEqual(kills.verdict, "confirmed");
  });
});

describe("whatever comes in", () => {
  const Total = Schema.NullOr(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 30_000_000 })),
  );
  const Pair = Schema.Tuple([Total, Total]);
  const Event = Schema.Struct({
    isSync: Schema.Boolean,
    minutes: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3_000 })),
    totals: Pair,
  });
  const Story = Schema.Struct({
    first: Schema.NullOr(Pair),
    events: Schema.Array(Event).check(Schema.isMaxLength(12)),
  });

  /** One after the other, and the standing after each. */
  const play = ({ first, events }: typeof Story.Type) => {
    let at = START;
    let standing = beginWith(
      START,
      METRICS,
      first && { at: START - DAY, totals: first, isSync: true },
    );
    return events.map(({ isSync, minutes, totals }) => {
      const before = standing;
      at += minutes * MINUTE;
      const canBeBehind: boolean = isSync || before.totalsSource === "hiscores";
      standing = isSync
        ? sync(before, at, ...totals)
        : check(before, at, totals);
      return { at, before, after: standing, canBeBehind };
    });
  };

  it.prop(
    "a gain is never negative, and never of an unknown",
    [Story],
    ([story]) => {
      for (const { after } of play(story)) {
        gainsOf(after).forEach((gain, i) => {
          const isKnown =
            after.totals[i] !== null && after.startTotals[i] !== null;
          assert.strictEqual(gain !== null, isKnown);
          assert.isAtLeast(gain ?? 0, 0);
        });
      }
    },
  );

  it.prop(
    "totals only go down when the hiscores correct a plugin",
    [Story],
    ([story]) => {
      for (const { before, after, canBeBehind } of play(story)) {
        before.totals.forEach((total, i) => {
          if (total === null) return;
          assert.isNotNull(after.totals[i]);
          if (canBeBehind) assert.isAtLeast(after.totals[i] ?? 0, total);
        });
      }
    },
  );

  it.prop("nothing changes the start after the end", [Story], ([story]) => {
    for (const { at, before, after } of play(story)) {
      if (at >= END) {
        assert.deepStrictEqual(after.startTotals, before.startTotals);
      }
    }
  });

  it.prop("nothing raises the last totals", [Story], ([story]) => {
    for (const { before, after } of play(story)) {
      if ((before.totalsAt ?? 0) < END) continue;
      before.totals.forEach((total, i) => {
        const now = after.totals[i] ?? null;
        if (total === null) assert.isNull(now);
        else assert.isAtMost(now ?? 0, total);
      });
    }
  });

  it.prop("what wasn't gained isn't counted", [Story], ([story]) => {
    const last = play(story).at(-1)?.after;
    const heard = [
      ...(story.first ? [story.first] : []),
      ...story.events.map(({ totals }) => totals),
    ];
    if (!last) return;
    gainsOf(last).forEach((gain, i) => {
      const totals = heard.flatMap((pair) => pair[i] ?? []);
      if (gain !== null) {
        assert.isAtMost(gain, Math.max(...totals) - Math.min(...totals));
      }
    });
  });
});

describe("the ranking", () => {
  const ranksOf = (...players: ReadonlyArray<[string, number | null]>) =>
    rankPlayers(
      players.map(([username, gained]) => ({ username, gained })),
    ).map(({ username, rank }) => [username, rank]);

  it("shares a place, and skips the next", () => {
    assert.deepStrictEqual(ranksOf(["d", 1], ["c", 5], ["B", 5], ["a", 9]), [
      ["a", 1],
      ["B", 2],
      ["c", 2],
      ["d", 4],
    ]);
  });

  it("has who gained nothing, and then who we know nothing of", () => {
    assert.deepStrictEqual(ranksOf(["x", null], ["y", 0], ["z", 1]), [
      ["z", 1],
      ["y", null],
      ["x", null],
    ]);
    assert.deepStrictEqual(ranksOf(["x", null], ["y", 0]), [
      ["y", null],
      ["x", null],
    ]);
  });
});

describe("the results", () => {
  const winner = {
    startTotals: [100],
    totals: [300],
    confirmedAt: END + HOUR,
    isExcluded: false,
    isWaiting: false,
  };
  const at = { endsAt: END, now: END + 2 * HOUR };

  it("are final once everyone who gained something is checked", () => {
    const idle = { ...winner, totals: [100], confirmedAt: null };
    const unknown = { ...winner, totals: [null], confirmedAt: null };
    assert.isTrue(isFinal([winner, idle, unknown], at));
    assert.isFalse(isFinal([winner, { ...winner, confirmedAt: null }], at));
    assert.isFalse(isFinal([{ ...winner, confirmedAt: END - 1 }], at));
    assert.isFalse(isFinal([winner, { ...idle, isWaiting: true }], at));
    assert.isFalse(isFinal([winner], { ...at, now: END + MINUTE }));
  });

  it("don't wait for who was taken out, or longer than a day", () => {
    const cheater = { ...winner, confirmedAt: null };
    assert.isTrue(isFinal([winner, { ...cheater, isExcluded: true }], at));
    assert.isTrue(isFinal([cheater], { ...at, now: END + DAY }));
  });
});

describe("the clock", () => {
  const stageOf = (hours: number, now: number) =>
    stageAt(now, { startsAt: START, endsAt: START + hours * HOUR });

  it("says what there is to ask", () => {
    assert.strictEqual(stageOf(48, START - 1), "planned");
    assert.strictEqual(stageOf(48, START), "running");
    assert.strictEqual(stageOf(48, START + 36 * HOUR), "half_day_left");
    assert.strictEqual(stageOf(48, START + 46 * HOUR), "two_hours_left");
    assert.strictEqual(stageOf(48, START + 48 * HOUR), "two_hours_left");
    assert.strictEqual(
      stageOf(48, START + 48 * HOUR + SYNC_WINDOW + 1),
      "ended",
    );
  });

  it("skips what would be before the start", () => {
    assert.strictEqual(stageOf(12, START), "running");
    assert.strictEqual(stageOf(1, START + 30 * MINUTE), "running");
  });

  it("allows some times", () => {
    const problem = (from: number, to: number, hasStarted = false) =>
      problemWithTimes(
        { startsAt: START + from, endsAt: START + to },
        { now: START, hasStarted },
      );
    assert.isNull(problem(0, HOUR));
    assert.isNull(problem(90 * DAY, 180 * DAY));
    assert.strictEqual(problem(-1, DAY), "starts_in_the_past");
    assert.strictEqual(problem(91 * DAY, 92 * DAY), "starts_too_late");
    assert.strictEqual(problem(0, HOUR - 1), "too_short");
    assert.strictEqual(problem(0, 91 * DAY), "too_long");
    assert.isNull(problem(-DAY, 1, true));
    assert.strictEqual(problem(-DAY, 0, true), "ends_in_the_past");
  });
});
