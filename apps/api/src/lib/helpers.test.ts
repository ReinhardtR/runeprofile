import { expect, test } from "vitest";

import { decodeCursor, encodeCursor } from "~/lib/helpers";

const id = "00000000-0000-4000-8000-000000000001";

test("a cursor keeps the microseconds of a timestamp", () => {
  const roundTrip = (createdAt: string) =>
    decodeCursor(encodeCursor({ createdAt, id }));
  expect(roundTrip("2026-12-26 11:18:42.935758")).toEqual({
    createdAt: "2026-12-26T11:18:42.935758Z",
    id,
  });
  // Postgres leaves out trailing zeros.
  expect(roundTrip("2026-12-26 11:18:42.05")?.createdAt).toBe(
    "2026-12-26T11:18:42.050000Z",
  );
  expect(roundTrip("2026-12-26 11:18:42")?.createdAt).toBe(
    "2026-12-26T11:18:42.000000Z",
  );
});

test("a cursor from before that still works", () => {
  const ms = Date.UTC(2026, 11, 26, 11, 18, 42, 935);
  expect(decodeCursor(`t-${ms.toString(36)}`)?.createdAt).toBe(
    "2026-12-26T11:18:42.935Z",
  );
});
