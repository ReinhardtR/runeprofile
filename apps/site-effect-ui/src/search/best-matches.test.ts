import { assert, it } from "@effect/vitest";

import { bestMatches } from "./best-matches.ts";

const found = (...usernames: ReadonlyArray<string>) =>
  usernames.map((username) => ({
    username,
    accountType: { id: 0, key: "normal", name: "Normal" },
    perks: null,
  }));

const names = (query: string, ...usernames: ReadonlyArray<string>) =>
  bestMatches(found(...usernames), query).map(({ username }) => username);

it("puts names with the same capitals first, and keeps the order otherwise", () => {
  assert.deepStrictEqual(names("ex", "Exa", "EXb", "exc", "Exd", "exe"), [
    "exc",
    "exe",
    "Exa",
    "Exd",
    "EXb",
  ]);
});

it("leaves out what no longer matches", () => {
  assert.deepStrictEqual(names("Exa", "Example", "Exit", "example two"), [
    "Example",
    "example two",
  ]);
  assert.deepStrictEqual(names("example ", "Examples", "Example Two"), [
    "Example Two",
  ]);
});
