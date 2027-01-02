import { assert, describe, it } from "@effect/vitest";
import { Exit, Schema } from "effect";

import { ActivityCursor, MemberCursor } from "../paging/cursor.ts";
import { publicPageQuery } from "./released-cursors.ts";

const Query = Schema.Struct(publicPageQuery({ max: 100, default: 50 }));
const read = (cursor: string) =>
  Schema.decodeSync(Query)({ cursor }).cursor ?? "";

// All made with the code from before Effect.
describe("a cursor from before Effect", () => {
  it.each([
    ["r-3i_u-A%20b%5Fc-%C3%A9", { rank: 126, username: "A b_c-é" }],
    ["r--1_u-Example", { rank: -1, username: "Example" }],
    ["r-0_u-Example", { rank: 0, username: "Example" }],
  ])("is the place of a member: %s", (cursor, place) => {
    const found = Schema.decodeSync(MemberCursor)(read(cursor));
    assert.deepStrictEqual(found, place);
  });

  it.each([
    [
      "t-heuc2icf9c_i-000006e9qgIBwlETwRC52V",
      "2026-01-14 12:00:00.123456",
      "00000004-0000-4000-8000-0000000000ff",
    ],
    [
      "t-heuc2i9s00_i-7n42DGM5PW9UTFKxP3NWYh",
      "2026-01-14 12:00:00",
      "ffffffff-ffff-4fff-bfff-ffffffffffff",
    ],
    // From when they held milliseconds.
    [
      "t-mkdyxs3f_i-000006e9qgIBwlETwRC52V",
      "2026-01-14 12:00:00.123",
      "00000004-0000-4000-8000-0000000000ff",
    ],
  ])("is the place of an activity: %s", (cursor, at, id) => {
    const place = Schema.decodeSync(ActivityCursor)(read(cursor));
    assert.deepEqual<unknown>(place, { at, id });
  });

  it.each([
    "t-heuc2icf9c",
    "t-heuc2icf9c_i-",
    "t-heuc2icf9c_i-zzzzzzzzzzzzzzzzzzzzzz",
    `t-${"z".repeat(300)}_i-000006e9qgIBwlETwRC52V`,
    "r-3i_u-%E0",
    "r-zzzzzzzz_u-Example",
    "i-!",
  ])("is refused when it's made up: %s", (cursor) => {
    const text = read(cursor);
    assert.isTrue(Exit.isFailure(Schema.decodeExit(ActivityCursor)(text)));
    assert.isTrue(Exit.isFailure(Schema.decodeExit(MemberCursor)(text)));
  });
});

it("a cursor of now stays as it is", () => {
  const cursor = "eyJyYW5rIjoxMjYsInVzZXJuYW1lIjoiQWxpY2UifQ";
  assert.strictEqual(read(cursor), cursor);
  assert.strictEqual(read(""), "");
});
