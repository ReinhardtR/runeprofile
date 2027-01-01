import { assert, describe, it } from "@effect/vitest";

import { nameKey, spellingsOf } from "./clan-roster.ts";

describe("spellingsOf", () => {
  it("has every way to write a name, also with two kinds of gaps", () => {
    const spellings = spellingsOf("the red pax");
    assert.lengthOf(new Set(spellings), 16);
    assert.include(spellings, "the_red-pax");
    assert.include(spellings, "the\u00a0red pax");
    for (const spelling of spellings) {
      assert.strictEqual(nameKey(spelling), "the red pax");
    }
  });

  it("is the name itself without a gap", () => {
    assert.deepStrictEqual(spellingsOf("example"), ["example"]);
  });

  it("has it as it is written, however it mixes its gaps", () => {
    for (const name of ["-The Pax", "the_pax_", "a_b-c d-e"]) {
      assert.include(spellingsOf(name), name.toLowerCase());
    }
    assert.include(spellingsOf("-a\u00a0b_c-d\u00a0e"), "-a b_c-d e");
  });

  it("doesn't grow without end", () => {
    assert.deepStrictEqual(spellingsOf("a b c d e f"), [
      "a b c d e f",
      "a\u00a0b\u00a0c\u00a0d\u00a0e\u00a0f",
      "a_b_c_d_e_f",
      "a-b-c-d-e-f",
    ]);
  });
});
