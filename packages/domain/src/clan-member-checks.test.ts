import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import { AccountId } from "./account.ts";
import { type MemberCheck, hasLeft } from "./clan-member-checks.ts";

const HOUR = 60 * 60 * 1000;
const idOf = (name: string) => AccountId.make(name.padEnd(28, "0"));
const DAVE = { accountId: idOf("dave"), syncedAt: 0 };

const check = (by: string, hour: number, isThere = false): MemberCheck => ({
  accountId: idOf(by),
  takenAt: hour * HOUR,
  missing: new Set(isThere ? [] : [DAVE.accountId]),
});
const agree = [check("anna", 1), check("ben", 13), check("cleo", 25)];

const Checks = Schema.Array(
  Schema.Struct({
    by: Schema.Literals(["anna", "ben", "cleo", "dave", "eve"]),
    hour: Schema.Int.check(Schema.isBetween({ minimum: -50, maximum: 50 })),
    isThere: Schema.Boolean,
  }),
);
const isOther = (by: string) => by !== "dave";
const checksOf = (all: typeof Checks.Type) =>
  all.map(({ by, hour, isThere }) => check(by, hour, isThere));

describe("whether someone left the clan", () => {
  it("is so when three members agree for a day", () => {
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
