import { describe, expect, it } from "vitest";

import { ActivityEventType } from "@runeprofile/runescape";

import { getDropItemName } from "~/lib/activity-log/drop-item-name";

const drop = (itemId: number) =>
  ({
    type: ActivityEventType.VALUABLE_DROP,
    data: { itemId, value: 5_000_000 },
  }) as const;

describe("getDropItemName", () => {
  it("names drops inside and outside the collection log", () => {
    expect(getDropItemName(drop(22325))).toBe("Scythe of Vitur");
    expect(getDropItemName(drop(11773))).toBe("Berserker ring (i)");
  });

  it("leaves unknown items and other events unnamed", () => {
    expect(getDropItemName(drop(999999))).toBeUndefined();
    expect(
      getDropItemName({ type: ActivityEventType.MAXED, data: {} }),
    ).toBeUndefined();
  });
});
