import { assert, describe, it } from "@effect/vitest";

import { SKILLS } from "@runeprofile/runescape/skills";

import { AccountId } from "./account.ts";
import type { RosterMember } from "./clan-roster.ts";
import type { RosterProfile } from "./clan-sync.ts";
import {
  canBeKnown,
  hasLostName,
  isSamePlayer,
  nextQuestion,
  searchFrom,
} from "./name-search.ts";
import type { Numbers } from "./progress.ts";

/** A bit more in each skill than in the one before. */
const XP = Object.fromEntries(
  SKILLS.map((name, i) => [name, 1_000_000 + i * 12_345]),
);
const skillsOf = (xp: Numbers) =>
  Object.entries(xp).map(([name, xp]) => ({ name, xp }));
const entryOf = (xp: Numbers) => ({ skills: skillsOf(xp), activities: [] });
const NO_SEARCH = searchFrom(undefined, 0);
const [FIRST = "", SECOND = ""] = SKILLS;

/** Someone who trained this many skills since. */
const trained = (count: number) =>
  Object.fromEntries(
    Object.entries(XP).map(([name, xp], i) => [
      name,
      i < count ? xp + 50_000 : xp,
    ]),
  );

describe("whose XP it is", () => {
  const isSame = (now: Numbers, saved: Numbers = XP) =>
    isSamePlayer(entryOf(now), skillsOf(saved));

  it("is theirs when they only trained some skills since", () => {
    assert.isTrue(isSame(XP));
    assert.isTrue(isSame(trained(SKILLS.length / 2)));
    assert.isFalse(isSame(trained(SKILLS.length - 2)));
  });

  it("isn't theirs with less in one of them", () => {
    assert.isFalse(isSame({ ...XP, [FIRST]: 999_999 }));
    assert.isFalse(isSame({ ...XP, [FIRST]: -1 }));
  });

  it("can't be told from what many players have", () => {
    const few = Object.fromEntries(
      SKILLS.map((name, i) => [name, i < 4 ? 60_000 + i : 20_000]),
    );
    assert.isFalse(isSame(few, few));
    assert.isFalse(canBeKnown(skillsOf(few)));
    assert.isTrue(canBeKnown(skillsOf(XP)));
    const maxed = Object.fromEntries(SKILLS.map((name) => [name, 200_000_000]));
    assert.isFalse(isSame(maxed, maxed));
    assert.isFalse(isSame({}, {}));
  });

  it("isn't theirs when someone just has more", () => {
    const more = Object.fromEntries(
      Object.entries(XP).map(([name, xp]) => [name, xp + 1]),
    );
    assert.isFalse(isSame(more));
  });
});

it("a name is lost when it's gone, or has XP that can't be theirs", () => {
  const isLost = (now: Numbers | null) =>
    hasLostName(now && entryOf(now), skillsOf(XP), 24);
  assert.isTrue(isLost(null));
  assert.isTrue(isLost({ ...XP, [SECOND]: 5 }));
  assert.isFalse(isLost(XP));
  assert.isFalse(isLost(trained(SKILLS.length)));
  // Someone with a lot more took it.
  assert.isTrue(isLost({ ...XP, [FIRST]: 90_000_000 }));
});

describe("what to ask next", () => {
  const profile = (
    username: string,
    columns: Partial<RosterProfile> = {},
  ): RosterProfile => ({
    accountId: AccountId.make(username.padEnd(28, "0")),
    username,
    pendingUsername: null,
    syncedAt: "2026-12-20 12:00:00",
    clan: { clanName: "The Pax", rank: 1, icon: 1, title: "Member" },
    joinedOn: null,
    hasSyncedSince: false,
    isNameTaken: false,
    ...columns,
  });
  const member = (
    name: string,
    joinedOn: string | null = null,
  ): RosterMember => ({ name, rank: 1, joinedOn });
  const old = profile("example2");
  const lost = { ...NO_SEARCH, lost: [old.accountId] };
  const nameAfter = (
    search: typeof NO_SEARCH,
    missing: ReadonlyArray<RosterProfile>,
    unknown: ReadonlyArray<RosterMember>,
  ) => {
    const question = nextQuestion(search, missing, unknown);
    return question?.about === "name" ? question.name : null;
  };

  it("starts with whether they still have their name", () => {
    assert.deepStrictEqual(nextQuestion(NO_SEARCH, [old], [member("New")]), {
      about: "profile",
      profile: old,
    });
  });

  it("is nothing for who still has it, or waits for one", () => {
    const left = { ...NO_SEARCH, left: [old.accountId] };
    assert.isNull(nextQuestion(left, [old], [member("New")]));
    const waits = profile("waits", { pendingUsername: "Other" });
    assert.isNull(nextQuestion(NO_SEARCH, [waits], [member("New")]));
  });

  it("is each name on the list once, and first one that looks like it", () => {
    const list = [member("Other"), member("Ex\u00a0Ample"), member("Last")];
    assert.strictEqual(nameAfter(lost, [old], list), "Ex Ample");
    const after = { ...lost, others: ["ex ample", "other"] };
    assert.strictEqual(nameAfter(after, [old], list), "Last");
    assert.isNull(
      nextQuestion(
        { ...after, others: [...after.others, "last"] },
        [old],
        list,
      ),
    );
  });

  it("is a name that wasn't there again, but not forever", () => {
    const list = [member("First"), member("Last")];
    const after = (...misses: ReadonlyArray<string>) =>
      nameAfter({ ...lost, misses }, [old], list);
    assert.strictEqual(after(), "First");
    assert.strictEqual(after("first"), "Last");
    assert.strictEqual(after("first", "last"), "First");
    const all = ["first", "first", "first", "last", "last", "last"];
    assert.isNull(after(...all));
  });

  it("is never a name that the game doesn't have", () => {
    for (const name of [" New", "New_", "New  One", "\u00a0New", "-"]) {
      assert.isNull(nameAfter(lost, [old], [member(name)]), name);
    }
  });

  it("is never someone who joined on another day", () => {
    const ask = (joinedOn: string, theirs: string | null) =>
      nameAfter(
        lost,
        [{ ...old, joinedOn: theirs }],
        [member("New", joinedOn)],
      );
    assert.strictEqual(ask("2026-12-20", null), "New");
    assert.isNull(ask("2026-12-21", null));
    assert.strictEqual(ask("2026-01-01", "2026-01-01"), "New");
    assert.isNull(ask("2026-01-02", "2026-01-01"));
  });
});

it("a search is kept for some hours, and who was found for longer", () => {
  const last = {
    ...NO_SEARCH,
    others: ["new"],
    renamed: [{ before: "Example", now: "Example 2" }],
  };
  const hour = 60 * 60_000;
  assert.strictEqual(searchFrom(last, 5 * hour), last);
  assert.deepStrictEqual(searchFrom(last, 7 * hour), {
    ...searchFrom(undefined, 7 * hour),
    renamed: last.renamed,
  });
});
