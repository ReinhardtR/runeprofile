import { assert, describe, it } from "@effect/vitest";

import {
  listText,
  renamedText,
  summaryOf,
  titlesOf,
} from "./clan-list-words.ts";

const before = { rank: 10, icon: 10, title: "Recruit" };
const leaver = { username: "Example", before };
const promoted = { ...leaver, after: { ...before, title: "Captain" } };

describe("what a list of members changes", () => {
  it("fits in a few words", () => {
    const summary = (leavers: number, rankChanges: number) =>
      summaryOf({
        leavers: Array.from({ length: leavers }, () => leaver),
        rankChanges: Array.from({ length: rankChanges }, () => promoted),
      });
    assert.strictEqual(summary(0, 0), "No changes");
    assert.strictEqual(summary(2, 0), "2 left");
    assert.strictEqual(summary(1, 1), "1 left, 1 new rank");
    assert.strictEqual(summary(0, 3), "3 new ranks");
  });

  it("counts one and many", () => {
    const changes = { leavers: [leaver], rankChanges: [promoted, promoted] };
    assert.deepStrictEqual(titlesOf(changes, false), {
      leavers: "1 member will leave the clan",
      rankChanges: "2 members will get another rank",
    });
    assert.deepStrictEqual(titlesOf(changes, true), {
      leavers: "1 member left the clan",
      rankChanges: "2 members got another rank",
    });
    assert.strictEqual(listText(1, 0), "It has 1 name.");
    assert.strictEqual(
      listText(44, 40),
      "It has 44 names, 40 without a RuneProfile.",
    );
    assert.match(renamedText(["Example"]), /^Example probably has/);
    assert.match(renamedText(["Example", "Ex Iron"]), /^Example, Ex Iron prob/);
  });
});
