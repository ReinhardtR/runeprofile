import { assert, describe, it } from "@effect/vitest";

import { COLLECTION_LOG_TABS } from "@runeprofile/runescape/collection-log";

import { searchPages } from "./search-pages.ts";

const namesOf = (query: string) =>
  searchPages(COLLECTION_LOG_TABS, query).flatMap(({ pages }) =>
    pages.map(({ name }) => name),
  );

describe("searchPages", () => {
  it("keeps everything without a query", () => {
    assert.deepStrictEqual(
      searchPages(COLLECTION_LOG_TABS, " "),
      COLLECTION_LOG_TABS,
    );
  });
  it("finds a page by its alias", () => {
    assert.include(namesOf("CoX"), "Chambers of Xeric");
  });
  it("leaves out tabs without results", () => {
    assert.deepStrictEqual(searchPages(COLLECTION_LOG_TABS, "zzzz"), []);
  });
});
