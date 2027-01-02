import { assert, describe, it } from "@effect/vitest";

import { type Names, type Registry, stripTags } from "./names.ts";
import { compareRegistries, renderRegistries } from "./registry-file.ts";

const npcs = (entries: Names): ReadonlyArray<Registry> => [
  { key: "NPC_SOURCE_NAMES", label: "NPCs", comment: "Every npc.", entries },
];

describe("the file with names of loot sources", () => {
  const before = npcs(
    new Map([
      [1, "Molanisk"],
      [2, 'The "Boss"'],
      [3, "Gone"],
    ]),
  );

  it("reads back what it wrote", () => {
    assert.deepStrictEqual(
      compareRegistries(renderRegistries(before), before),
      [],
    );
  });

  it("tells what is new, renamed and gone", () => {
    const after = npcs(
      new Map([
        [1, "Molanisk"],
        [2, "The Boss"],
        [4, "New"],
      ]),
    );
    assert.deepStrictEqual(
      compareRegistries(renderRegistries(before), after).map(
        ({ text }) => text,
      ),
      [
        '~ NPC_SOURCE_NAMES 2 The "Boss" -> The Boss',
        "+ NPC_SOURCE_NAMES 4 New",
        "- NPC_SOURCE_NAMES 3 Gone",
      ],
    );
  });
});

describe("stripTags", () => {
  it("never keeps a bracket", () => {
    assert.strictEqual(stripTags("<col=ff0000>Zulrah</col>"), "Zulrah");
    assert.strictEqual(stripTags("<<b>script>alert"), "alert");
    assert.strictEqual(stripTags("a > b < c"), "a  b");
  });
});
