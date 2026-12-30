import { describe, expect, it } from "vitest";

import { NPC_SOURCE_NAMES } from "./loot-sources.ts";
import { PETS, PET_NPCS, isPet } from "./pets.ts";

describe("PETS", () => {
  it("names every pet, as the plugin finds them by name", () => {
    expect(PETS.length).toBeGreaterThan(0);
    expect(PETS.filter((pet) => !pet.name)).toEqual([]);
  });

  it("only lists npcs for real pets", () => {
    expect(Object.keys(PET_NPCS).filter((id) => !isPet(Number(id)))).toEqual(
      [],
    );
  });

  it("spells npcs the way the game does", () => {
    const names = new Set(Object.values(NPC_SOURCE_NAMES));
    const npcs = PETS.flatMap((pet) => pet.npcs);
    expect(npcs.filter((npc) => !names.has(npc))).toEqual([]);
    expect(new Set(npcs).size).toBe(npcs.length);
  });
});
