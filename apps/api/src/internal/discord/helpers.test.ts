import { describe, expect, test } from "vitest";

import { getItemName } from "~/internal/discord/helpers";

describe("getItemName", () => {
  test("names charged and upgraded gear, which cannot be traded", () => {
    expect(getItemName(22325)).toBe("Scythe of Vitur");
    expect(getItemName(11773)).toBe("Berserker ring (i)");
    expect(getItemName(22550)).toBe("Craw's bow");
  });

  test("falls back to the id for an item no registry has", () => {
    expect(getItemName(999999)).toBe("Unknown Item (999999)");
  });
});
