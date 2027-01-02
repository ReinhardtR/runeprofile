import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import { AccountId } from "./account.ts";
import {
  type MemberCheck,
  agreeSince,
  isCutOff,
  missingOn,
} from "./clan-member-checks.ts";
import type { RosterProfile } from "./clan-sync.ts";

const HOUR = 60 * 60 * 1000;
const idOf = (name: string) => AccountId.make(name.padEnd(28, "0"));
const DAVE = { accountId: idOf("dave"), syncedAt: 0 };

const check = (by: string, hour: number, isThere = false): MemberCheck => ({
  accountId: idOf(by),
  takenAt: hour * HOUR,
  missing: new Set(isThere ? [] : [DAVE.accountId]),
});
const hasLeft = (...args: Parameters<typeof agreeSince>) =>
  agreeSince(...args) !== null;
const agree = [check("anna", 1), check("ben", 13), check("cleo", 25)];

const Checks = Schema.Array(
  Schema.Struct({
    by: Schema.Literals(["anna", "ben", "cleo", "dave", "eve"]),
    hour: Schema.Int.check(Schema.isBetween({ minimum: -50, maximum: 50 })),
    isThere: Schema.Boolean,
  }),
);
/** Nobody can send a list without themselves. */
const isOther = (by: string) => by !== "dave";
const checksOf = (all: typeof Checks.Type) =>
  all.map(({ by, hour, isThere }) => check(by, hour, isThere || by === "dave"));

describe("whether someone left the clan", () => {
  it("is so since the first of three members who agree for a day", () => {
    assert.strictEqual(agreeSince(DAVE, agree), HOUR);
    assert.isTrue(hasLeft(DAVE, agree));
    assert.isTrue(hasLeft(DAVE, [...agree].reverse()));
  });

  it("is not for two, however often they say it", () => {
    assert.isFalse(hasLeft(DAVE, []));
    assert.isFalse(
      hasLeft(DAVE, [check("anna", 1), check("ben", 30), check("anna", 60)]),
    );
  });

  it("is not within a day", () => {
    assert.isFalse(
      hasLeft(DAVE, [check("anna", 1), check("ben", 2), check("cleo", 24)]),
    );
  });

  it("starts over when someone saw them", () => {
    assert.isFalse(hasLeft(DAVE, [...agree, check("eve", 26, true)]));
    assert.isFalse(hasLeft(DAVE, [...agree, check("eve", 2, true)]));
    assert.isTrue(hasLeft(DAVE, [...agree, check("eve", 0.5, true)]));
    assert.isFalse(hasLeft(DAVE, [...agree, check("dave", 2, true)]));
  });

  it("starts over when they synced", () => {
    assert.isFalse(hasLeft({ ...DAVE, syncedAt: 2 * HOUR }, agree));
  });

  it("starts over when their own game still has a list", () => {
    assert.isFalse(hasLeft(DAVE, [...agree, check("dave", 2, true)]));
    assert.isTrue(hasLeft(DAVE, [...agree, check("dave", 0.5, true)]));
  });

  it.prop(
    "takes three others, and nobody who saw them last",
    [Checks],
    ([all]) => {
      if (!hasLeft(DAVE, checksOf(all))) return;
      const valid = all.filter(({ hour }) => hour > 0);
      const last = Math.max(...valid.map(({ hour }) => hour));
      const others = new Set(valid.map(({ by }) => by).filter(isOther));
      assert.isAtLeast(others.size, 3);
      assert.isTrue(
        valid.every(
          ({ by, hour, isThere }) => hour !== last || (isOther(by) && !isThere),
        ),
      );
    },
  );

  it.prop("doesn't depend on the order", [Checks], ([all]) => {
    const checks = checksOf(all);
    assert.strictEqual(
      hasLeft(DAVE, checks),
      hasLeft(DAVE, [...checks].reverse()),
    );
  });
});

const profile = (
  name: string,
  username: string,
  joinedOn: string | null,
): RosterProfile => ({
  accountId: idOf(name),
  username,
  pendingUsername: null,
  syncedAt: "1",
  clan: { clanName: "The Pax", rank: 1, icon: 1, title: "Member" },
  joinedOn,
  hasSyncedSince: false,
  isNameTaken: false,
});
const missing = (
  members: ReadonlyArray<readonly [name: string, joinedOn: string | null]>,
  profiles: ReadonlyArray<RosterProfile>,
  { isProven = false }: { readonly isProven?: boolean } = {},
) =>
  missingOn(
    {
      members: members.map(([name, joinedOn]) => ({ name, rank: 1, joinedOn })),
      titles: {},
    },
    profiles,
    null,
  )
    .filter(({ needsProofOfName }) => !isProven || !needsProofOfName)
    .map(({ accountId }) => accountId.replace(/0+$/, ""));

describe("a list that is cut off", () => {
  const DAY = 24 * HOUR;
  const profiles = Array.from({ length: 20 }, (_, index) => ({
    accountId: idOf(`p${index}x`),
    syncedAt: index < 10 ? 9 * DAY : DAY,
  }));
  const isCutOffWithout = (from: number, to: number) =>
    isCutOff(profiles.slice(from, to), profiles, 10 * DAY);

  it("misses many who synced just now", () => {
    assert.isTrue(isCutOffWithout(0, 3));
    assert.isFalse(isCutOffWithout(0, 2));
    assert.isFalse(isCutOffWithout(10, 20), "these didn't");
  });

  it("isn't one of a large clan that misses a few", () => {
    const many = Array.from({ length: 40 }, (_, index) => ({
      accountId: idOf(`q${index}x`),
      syncedAt: 9 * DAY,
    }));
    assert.isFalse(isCutOff(many.slice(0, 8), many, 10 * DAY));
    assert.isTrue(isCutOff(many.slice(0, 9), many, 10 * DAY));
  });
});

describe("who is missing on a list", () => {
  const [MARCH, MAY] = ["2024-03-09", "2024-05-20"];
  const anna = profile("anna", "anna", MARCH);
  const ben = profile("ben", "ben", MAY);

  it("isn't there by name, and not by the day that they joined", () => {
    assert.deepStrictEqual(missing([["anna", MARCH]], [anna, ben]), ["ben"]);
    assert.deepStrictEqual(missing([["new", MARCH]], [anna, ben]), ["ben"]);
  });

  it("isn't one of two with a new name and the same day", () => {
    const cleo = profile("cleo", "cleo", MARCH);
    const names = [
      ["new", MARCH],
      ["newer", MARCH],
    ] as const;
    assert.isEmpty(missing(names, [anna]));
    assert.isEmpty(missing(names, [anna, cleo]));
    assert.isEmpty(missing([["new", MARCH]], [anna, cleo]));
    assert.deepStrictEqual(missing([["anna", MARCH]], [anna, cleo]), ["cleo"]);
  });

  it("isn't who has the old name of another member", () => {
    const names = [
      ["old anna", MARCH],
      ["anna", MAY],
    ] as const;
    assert.isEmpty(missing(names, [anna, ben]));
    assert.isEmpty(
      missing(names, [profile("anna", "anna", null), ben]),
      "also when we don't know the day of the other one",
    );
  });

  it("needs proof of their name when they can be another one on it", () => {
    const needsProof = (...names: ReadonlyArray<string>) =>
      missingOn(
        {
          members: names.map((name) => ({ name, rank: 1, joinedOn: MARCH })),
          titles: {},
        },
        [anna, profile("ben", "ben", null)],
        null,
      ).map(({ needsProofOfName }) => needsProofOfName);
    assert.deepStrictEqual(needsProof("anna"), [false]);
    assert.deepStrictEqual(needsProof("anna", "new"), [true]);
  });

  const Players = Schema.Array(
    Schema.Struct({
      day: Schema.Literals([MARCH, MAY, "2024-07-01"]),
      hasProfile: Schema.Boolean,
      isDayKnown: Schema.Boolean,
      /** Their name now is the first one that is free from here. */
      newName: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 11 })),
    }),
  ).check(Schema.isMaxLength(6));

  it.prop(
    "is never someone who is still in the clan, whoever has a new name",
    [Players],
    ([players]) => {
      const names = Array.from({ length: 12 }, (_, index) => `name ${index}`);
      const members = players.map(({ day, newName }) => {
        const [name = ""] = names.splice(newName % names.length, 1);
        return [name, day] as const;
      });
      const profiles = players.flatMap(
        ({ day, hasProfile, isDayKnown }, index) =>
          hasProfile
            ? [profile(`p${index}`, `name ${index}`, isDayKnown ? day : null)]
            : [],
      );
      const gone = profile("gone", "gone", "2023-01-01");
      const surely = missing(members, [...profiles, gone], {
        isProven: true,
      });
      assert.deepStrictEqual(surely, ["gone"]);
    },
  );
});
