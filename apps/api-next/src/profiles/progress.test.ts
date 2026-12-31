import { assert, describe, it } from "@effect/vitest";

import { toDayNumber } from "@runeprofile/domain/gains";

import { groupLoggedItems } from "./progress.ts";

/** Items that came in together. */
const sync = (createdAt: string, count: number, quantity = 1) =>
  Array.from({ length: count }, (_, id) => ({ id, quantity, createdAt }));

const group = (...syncs: ReadonlyArray<ReturnType<typeof sync>>) =>
  groupLoggedItems(syncs.flat(), "2026-11-30 10:00:00").map(
    ({ day, isOld, itemIds }) => [
      day - toDayNumber("2026-12-01"),
      isOld ? "old" : "new",
      itemIds.length,
    ],
  );

describe("the items in a log", () => {
  it("are together by the day they came in", () => {
    assert.deepStrictEqual(
      group(
        sync("2026-12-03 20:00:00", 1),
        sync("2026-12-01 10:00:00", 200),
        sync("2026-12-03 23:59:59.5", 2),
        sync("2026-12-04 00:00:00", 1),
        sync("2026-12-05 00:00:00", 1, 0),
      ),
      [
        [0, "old", 200],
        [2, "new", 3],
        [3, "new", 1],
      ],
    );
  });

  it("are old when it was opened for the first time, also on a day with new ones", () => {
    assert.deepStrictEqual(
      group(
        sync("2026-12-01 10:00:00", 3),
        sync("2026-12-02 10:00:00", 30),
        sync("2026-12-02 11:00:00", 30),
        sync("2026-12-02 12:00:00", 40),
      ),
      [
        [0, "new", 3],
        [1, "old", 70],
        [1, "new", 30],
      ],
    );
  });

  it("are old when they came in with the profile", () => {
    assert.deepStrictEqual(
      group(sync("2026-11-30 10:00:01.5", 2), sync("2026-11-30 10:00:20", 1)),
      [
        [-1, "old", 2],
        [-1, "new", 1],
      ],
    );
  });
});
