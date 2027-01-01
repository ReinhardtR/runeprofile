import { assert, describe, it } from "@effect/vitest";
import { DateTime, Option, Schema } from "effect";

import {
  fromField,
  millisOf,
  momentText,
  spanText,
  statusNow,
  timeText,
  toField,
} from "./times.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const startsAt = "2027-01-03T18:00:00.000Z";
const endsAt = "2027-01-10T18:00:00.000Z";
const planned = { startsAt, endsAt, status: "planned" } as const;

describe("the time of a competition", () => {
  it("is said in the two largest units", () => {
    assert.strictEqual(spanText(51 * HOUR + 5 * MINUTE), "2 days 3 hours");
    assert.strictEqual(spanText(24 * HOUR), "1 day");
    assert.strictEqual(spanText(61 * MINUTE), "1 hour 1 minute");
    assert.strictEqual(spanText(30_000), "less than a minute");
  });

  it("goes on while someone looks at it", () => {
    const [start, end] = [millisOf(startsAt), millisOf(endsAt)];
    assert.strictEqual(statusNow(planned, start - 1), "planned");
    assert.strictEqual(timeText(planned, start - HOUR), "Starts in 1 hour");
    assert.strictEqual(statusNow(planned, start), "running");
    assert.strictEqual(timeText(planned, start), "7 days left");
    assert.strictEqual(statusNow(planned, end), "provisional");
  });

  it("doesn't make final results provisional again", () => {
    const final = { ...planned, status: "final" } as const;
    assert.strictEqual(statusNow(final, millisOf(endsAt) + 1), "final");
  });

  it("says that it is UTC until it knows where the visitor is", () => {
    assert.strictEqual(
      momentText(startsAt, false),
      "Sun, 3 Jan 2027, 18:00 UTC",
    );
    assert.notInclude(momentText(startsAt, true), "UTC");
  });
});

describe("a field for a moment", () => {
  it.prop(
    "gives back the moment that was put in it",
    // In January nowhere in Europe or America skips or repeats an hour.
    [Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 30 * 24 * 60 }))],
    ([minutes]) => {
      const millis = millisOf("2027-01-01T00:00:00Z") + minutes * MINUTE;
      const back = fromField(toField(DateTime.makeUnsafe(millis)));
      assert.strictEqual(Option.getOrThrow(back).epochMilliseconds, millis);
    },
  );

  it("can be empty", () => {
    assert.isTrue(Option.isNone(fromField("")));
  });
});
