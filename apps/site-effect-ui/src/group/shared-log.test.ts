import { describe, expect, it } from "@effect/vitest";

import {
  favoritePage,
  itemShares,
  killCountShares,
  mostCommon,
  sharedItems,
} from "./shared-log.ts";

const member = (
  username: string,
  items: Record<number, number>,
  defaultClogPage: string | null = null,
) => ({
  username,
  defaultClogPage,
  items: Object.entries(items).map(([id, quantity]) => ({
    id: Number(id),
    name: "",
    quantity,
  })),
});

const hiscores = (name: string, score: number) => ({
  skills: [],
  activities: [{ id: 1, name, rank: 1, score }],
});

describe("the log of a group", () => {
  const members = [
    member("Example", { 1: 2, 2: 1 }),
    member("Another", { 1: 3, 3: 0 }),
  ];

  it("adds up what the members have", () => {
    const quantities = sharedItems(members).map(({ id, quantity }) => [
      id,
      quantity,
    ]);
    expect(quantities).toEqual([
      [1, 5],
      [2, 1],
      [3, 0],
    ]);
  });

  it("tells who has an item, by name", () => {
    expect(itemShares(members, 1)).toEqual([
      { username: "Another", count: 3 },
      { username: "Example", count: 2 },
    ]);
    expect(itemShares(members, 3)).toBeUndefined();
  });

  it("keeps unranked apart from unknown", () => {
    const page = {
      name: "Zulrah",
      aliases: [],
      items: [],
      counters: [
        { type: "kc" as const, hiscore: "Zulrah", label: "Zulrah kills" },
      ],
    };
    const [zulrah] = killCountShares(page, {
      Example: hiscores("Zulrah", 5),
      Another: hiscores("Zulrah", -1),
      Broken: null,
    });
    expect(zulrah?.shares).toEqual([
      { username: "Another", count: 0 },
      { username: "Broken", count: null },
      { username: "Example", count: 5 },
    ]);
  });
});

describe("the most common value", () => {
  it("is the first to get there in a tie", () => {
    expect(mostCommon(["a", "b", "b", "a"], (value) => value)).toBe("b");
    expect(mostCommon([], String)).toBeUndefined();
  });

  it("is the first page by name for a log", () => {
    const pages = ["Zulrah", "Barrows", null].map((page) =>
      member("Example", {}, page),
    );
    expect(favoritePage(pages)).toBe("Barrows");
  });
});
