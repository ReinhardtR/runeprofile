import { expect, test } from "vitest";

import { toDayNumber } from "~/lib/history/gains";
import { groupLoggedItems } from "~/lib/history/get-progress";

let nextId = 1;
const sync = (createdAt: string, count: number, quantity = 1) =>
  Array.from({ length: count }, () => ({ id: nextId++, quantity, createdAt }));

const group = (...syncs: ReturnType<typeof sync>[]) =>
  groupLoggedItems(syncs.flat(), "2026-11-30 10:00:00").map(
    ({ day, isOld, itemIds }) => [
      day - toDayNumber("2026-12-01"),
      isOld ? "old" : "new",
      itemIds.length,
    ],
  );

test("groups items by the day they came in", () => {
  expect(
    group(
      sync("2026-12-03 20:00:00", 1),
      sync("2026-12-01 10:00:00", 200),
      sync("2026-12-03 23:59:59.5", 2),
      sync("2026-12-04 00:00:00", 1),
      sync("2026-12-05 00:00:00", 1, 0),
    ),
  ).toEqual([
    [0, "old", 200],
    [2, "new", 3],
    [3, "new", 1],
  ]);
});

test("a log opened for the first time is old, also on a day with new items", () => {
  expect(
    group(
      sync("2026-12-01 10:00:00", 3),
      sync("2026-12-02 10:00:00", 30),
      sync("2026-12-02 11:00:00", 30),
      sync("2026-12-02 12:00:00", 40),
    ),
  ).toEqual([
    [0, "new", 3],
    [1, "old", 70],
    [1, "new", 30],
  ]);
});

test("what comes in with the profile itself is old", () => {
  expect(
    group(sync("2026-11-30 10:00:01.5", 2), sync("2026-11-30 10:00:20", 1)),
  ).toEqual([
    [-1, "old", 2],
    [-1, "new", 1],
  ]);
});
