import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { type Draft, draftOf, readDraft } from "./draft.ts";
import { toField } from "./times.ts";

const now = DateTime.makeUnsafe("2027-01-05T12:00:00Z");
const fresh: Draft = {
  ...draftOf(undefined, now),
  title: " Example race ",
  skills: ["Attack"],
};
const read = (draft: Draft, startedAt?: DateTime.Utc) =>
  readDraft(draft, { now, startedAt });
const inHours = (hours: number) => toField(DateTime.add(now, { hours }));

describe("a new competition", () => {
  it("starts tomorrow and takes a week, unless it says otherwise", () => {
    const { plan } = read(fresh);
    assert.strictEqual(plan?.title, "Example race");
    assert.deepStrictEqual(plan?.metrics, ["Attack"]);
    assert.strictEqual(
      plan?.startsAt && DateTime.formatIso(plan.startsAt),
      "2027-01-06T12:00:00.000Z",
    );
    assert.strictEqual(
      plan && DateTime.formatIso(plan.endsAt),
      "2027-01-13T12:00:00.000Z",
    );
  });

  it("only has the kind that is picked", () => {
    const both = { ...fresh, bosses: ["Zulrah"] };
    assert.deepStrictEqual(read(both).plan?.metrics, ["Attack"]);
    const bosses = { ...both, kind: "bosses" } as const;
    assert.deepStrictEqual(read(bosses).plan?.metrics, ["Zulrah"]);
  });

  it("says what is wrong beside what it is about", () => {
    const empty = read({ ...fresh, title: " ", skills: [], endsAt: "" });
    assert.isUndefined(empty.plan);
    assert.deepStrictEqual(empty.errors, {
      title: "Give it a title.",
      metrics: "Pick at least one skill.",
      start: undefined,
      end: "Pick a date and a time.",
    });
    const long = read({ ...fresh, title: "a".repeat(41) });
    assert.strictEqual(
      long.errors.title,
      "A title can have up to 40 characters.",
    );
    const past = { ...fresh, startsAt: inHours(-1) };
    assert.strictEqual(read(past).errors.start, "The start is in the past.");
    assert.isUndefined(read(past).errors.end);
    const short = read({ ...fresh, endsAt: inHours(24.5) });
    assert.isUndefined(short.errors.start);
    assert.strictEqual(short.errors.end, "It has to take at least 1 hour.");
  });
});

describe("a competition that started", () => {
  const startsAt = DateTime.add(now, { hours: -30 });
  const running = {
    id: 1,
    title: "Example race",
    metrics: ["Zulrah"],
    startsAt: DateTime.formatIso(startsAt),
    endsAt: "2027-01-06T12:00:00.000Z",
    status: "running",
  } as const;

  it("keeps its start", () => {
    const { plan, errors } = read(draftOf(running, now), startsAt);
    assert.isUndefined(errors.start);
    assert.deepStrictEqual(plan?.startsAt, startsAt);
    assert.deepStrictEqual(plan?.metrics, ["Zulrah"]);
  });

  it("can't end in the past", () => {
    const draft = { ...draftOf(running, now), endsAt: inHours(-1) };
    assert.strictEqual(
      read(draft, startsAt).errors.end,
      "The end is in the past.",
    );
  });
});
