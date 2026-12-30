import { assert, describe, it } from "@effect/vitest";
import { Exit, Schema } from "effect";

import { Timestamp } from "@runeprofile/database";

import { ActivityCursor, MemberCursor } from "./Cursor.ts";

describe("MemberCursor", () => {
  const codec = Schema.toCodecJson(MemberCursor);

  it.each([
    ["r-3i_u-A%20b%5Fc-%C3%A9", { rank: 126, username: "A b_c-é" }],
    ["r--1_u-zezima", { rank: -1, username: "zezima" }],
  ])("%s", (text, cursor) => {
    assert.strictEqual(Schema.encodeSync(codec)(cursor), text);
    assert.deepStrictEqual(Schema.decodeSync(codec)(text), cursor);
  });

  it.each(["", "r-3i", "u-Alice", "r-3i_u-", "r-!_u-Alice", "r-3i_u-%E0"])(
    "refuses %j",
    (text) => {
      const exit = Schema.decodeExit(codec)(text);
      assert.isTrue(Exit.isFailure(exit));
    },
  );
});

describe("ActivityCursor", () => {
  const codec = Schema.toCodecJson(ActivityCursor);

  it.each([
    [
      "t-heuc2icf9c_i-000006e9qgIBwlETwRC52V",
      "2026-01-14 12:00:00.123456",
      "00000004-0000-4000-8000-0000000000ff",
    ],
    [
      "t-heuc2ibx5s_i-7n42DGM5PW9UTFKxP3NWYh",
      "2026-01-14 12:00:00.1",
      "ffffffff-ffff-4fff-bfff-ffffffffffff",
    ],
  ])("%s", (text, time, id) => {
    const cursor = { at: Timestamp.Timestamp.make(time), id };
    assert.strictEqual(Schema.encodeSync(codec)(cursor), text);
    assert.deepStrictEqual(Schema.decodeSync(codec)(text), cursor);
  });

  it.each(["t-heuc2icf9c", "t-heuc2icf9c_i-short", "i-000006e9qgIBwlETwRC52V"])(
    "refuses %j",
    (text) => {
      const exit = Schema.decodeExit(codec)(text);
      assert.isTrue(Exit.isFailure(exit));
    },
  );
});
