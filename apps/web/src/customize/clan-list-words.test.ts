import { assert, describe, it } from "@effect/vitest";

import { renamedText, summaryOf } from "./clan-list-words.ts";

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

  it("says who stays under another name", () => {
    assert.match(renamedText(["Example"]), /^Example probably has/);
    assert.match(renamedText(["Example", "Ex Iron"]), /^Example, Ex Iron prob/);
  });
});
