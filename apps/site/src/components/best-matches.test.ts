import { assert, it } from "@effect/vitest";

import { bestMatches } from "./best-matches.ts";

const matches = (query: string, ...names: ReadonlyArray<string>) =>
  bestMatches(names, (name) => name, query);

it("finds names by their initials", () => {
  assert.deepStrictEqual(
    matches("tob", "Trouble Brewing", "Zulrah", "Theatre of Blood"),
    ["Theatre of Blood", "Trouble Brewing"],
  );
});

it("puts names with the same capitals first, and keeps the order otherwise", () => {
  assert.deepStrictEqual(matches("ex", "Exa", "EXb", "exc", "Exd", "exe"), [
    "exc",
    "exe",
    "Exa",
    "Exd",
    "EXb",
  ]);
});

it("forgives swapped and doubled letters", () => {
  assert.deepStrictEqual(matches("zulrha", "Zulrah", "Vorkath"), ["Zulrah"]);
  assert.deepStrictEqual(matches("zullrah", "Zulrah", "Vorkath"), ["Zulrah"]);
});
