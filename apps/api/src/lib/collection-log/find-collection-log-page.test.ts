import { describe, expect, test } from "vitest";

import { COLLECTION_LOG_TABS } from "@runeprofile/runescape";

import {
  findCollectionLogPage,
  normalizePageName,
} from "~/lib/collection-log/get-collection-log-page";

describe("findCollectionLogPage", () => {
  test.each([
    "Prison of Ræun",
    "prison of ræun",
    "PRISON OF RÆUN",
    "prison of raeun",
    "prison of rauen",
    "raeun",
    "rauen",
    "prison",
  ])("finds Prison of Ræun by %j", (input) => {
    expect(findCollectionLogPage(input)?.name).toBe("Prison of Ræun");
  });

  test.each([
    ["kreearra", "Kree'arra"],
    ["Kree’arra", "Kree'arra"],
    ["kril tsutsaroth", "K'ril Tsutsaroth"],
    ["giants foundry", "Giants' Foundry"],
    ["hard treasure trails rare", "Hard Treasure Trails (Rare)"],
    ["  sire  ", "Abyssal Sire"],
  ])("finds %j as %j", (input, name) => {
    expect(findCollectionLogPage(input)?.name).toBe(name);
  });

  test("returns undefined for unknown pages", () => {
    expect(findCollectionLogPage("not a page")).toBeUndefined();
    expect(findCollectionLogPage("")).toBeUndefined();
  });

  test("no two pages share a name or alias once normalized", () => {
    const owners = new Map<string, string>();
    const clashes: string[] = [];
    for (const page of COLLECTION_LOG_TABS.flatMap((tab) => tab.pages)) {
      for (const name of [page.name, ...(page.aliases ?? [])]) {
        const key = normalizePageName(name);
        const owner = owners.get(key);
        if (owner && owner !== page.name) {
          clashes.push(`"${key}": ${owner} / ${page.name}`);
        }
        owners.set(key, owner ?? page.name);
      }
    }
    expect(clashes).toEqual([]);
  });
});
