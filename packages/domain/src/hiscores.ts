import { Schema } from "effect";

import type { Numbers } from "./progress.ts";

/** What the official hiscores say about a name. */
export const HiscoreEntry = Schema.Struct({
  /** Unranked ones have -1. */
  skills: Schema.Array(
    Schema.Struct({ name: Schema.String, xp: Schema.Finite }),
  ),
  activities: Schema.Array(
    Schema.Struct({ name: Schema.String, score: Schema.Finite }),
  ),
});
export interface HiscoreEntry extends Schema.Schema.Type<typeof HiscoreEntry> {}

const byLowerCase = (xp: Numbers) =>
  new Map(
    Object.entries(xp).map(([name, value]) => [name.toLowerCase(), value]),
  );

/** How far someone's XP is from the hiscores, as a part of all XP there. */
const differenceOf = (hiscores: HiscoreEntry, player: Numbers) => {
  const xp = byLowerCase(player);
  let total = 0;
  let difference = 0;
  let more = 0;
  for (const skill of hiscores.skills) {
    if (skill.name === "Overall" || skill.xp <= 0) continue;
    const theirs = xp.get(skill.name.toLowerCase()) ?? 0;
    total += skill.xp;
    difference += Math.abs(theirs - skill.xp);
    more += Math.max(0, theirs - skill.xp);
  }
  return total === 0
    ? null
    : { difference: difference / total, more: more / total };
};

const MAX_DIFFERENCE = 0.02;
const MIN_MISMATCH = 0.1;

/** They are a bit behind on someone who is playing. */
export const isEntryOf = (hiscores: HiscoreEntry, player: Numbers) =>
  (differenceOf(hiscores, player)?.difference ?? 1) <= MAX_DIFFERENCE;

export const HiscoresFit = Schema.Literals(["match", "close", "mismatch"]);
export type HiscoresFit = typeof HiscoresFit.Type;

/** Whether a name can be this player's. Null when it has no XP there. */
export const fitOf = (
  hiscores: HiscoreEntry,
  player: Numbers,
): HiscoresFit | null => {
  const theirs = differenceOf(hiscores, player);
  if (theirs === null) return null;
  if (theirs.difference <= MAX_DIFFERENCE) return "match";
  return theirs.difference < MIN_MISMATCH ? "close" : "mismatch";
};

/** If a name has this player's XP, and not that of who has the name with us. */
export const compareOwners = (
  hiscores: HiscoreEntry,
  claimant: Numbers,
  holder: Numbers,
) => {
  const theirs = differenceOf(hiscores, holder);
  return (
    theirs && {
      claimantMatches: isEntryOf(hiscores, claimant),
      holderMismatches: theirs.difference >= MIN_MISMATCH,
      /** XP never goes down, so then the name can't be theirs. */
      holderHasMore: theirs.more >= MIN_MISMATCH,
    }
  );
};
