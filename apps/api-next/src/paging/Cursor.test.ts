import { assert, describe, it } from "@effect/vitest";
import { Exit, Schema } from "effect";

import { Timestamp } from "@runeprofile/database";

import { ActivityCursor, MemberCursor } from "./Cursor.ts";

const id = "00000004-0000-4000-8000-0000000000ff";
const madeUp = (place: unknown) =>
  Schema.encodeSync(Schema.StringFromBase64Url)(JSON.stringify(place));

describe("MemberCursor", () => {
  it.each([
    { rank: 126, username: "A b_c-é" },
    { rank: -1, username: "Example" },
  ])("%j", (place) => {
    const text = Schema.encodeSync(MemberCursor)(place);
    assert.match(text, /^[\w-]+$/);
    assert.deepStrictEqual(Schema.decodeSync(MemberCursor)(text), place);
  });

  it.prop("comes back as it was", [Schema.toType(MemberCursor)], ([place]) => {
    const text = Schema.encodeSync(MemberCursor)(place);
    assert.deepStrictEqual(Schema.decodeSync(MemberCursor)(text), place);
  });

  it.each([
    "nope",
    madeUp({ rank: 1 }),
    madeUp({ rank: 1, username: "" }),
    madeUp({ rank: 1, username: "\0" }),
    madeUp({ rank: 2 ** 31, username: "Example" }),
  ])("refuses %j", (text) => {
    assert.isTrue(Exit.isFailure(Schema.decodeExit(MemberCursor)(text)));
  });
});

describe("ActivityCursor", () => {
  it.each(["2026-01-14 12:00:00.123456", "2026-01-14 12:00:00.1"])(
    "keeps the microseconds of %s",
    (time) => {
      const place = { at: Timestamp.Timestamp.make(time), id };
      const text = Schema.encodeSync(ActivityCursor)(place);
      assert.deepStrictEqual(Schema.decodeSync(ActivityCursor)(text), place);
    },
  );

  it.each([
    madeUp({ at: "2026-02-31", id }),
    madeUp({ at: -1, id }),
    madeUp({ at: 1e300, id }),
    madeUp({ at: 1, id: "short" }),
  ])("refuses %j", (text) => {
    assert.isTrue(Exit.isFailure(Schema.decodeExit(ActivityCursor)(text)));
  });
});
