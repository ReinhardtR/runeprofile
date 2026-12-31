import { Effect, Schema } from "effect";

import { GameCache } from "../cache/game-cache.ts";
import { asSourceError } from "../platform/source-error.ts";

/** What isn't a boss. The game doesn't have a list of these. */
export const OTHER_SPRITES: ReadonlyArray<readonly [string, number]> = [
  ["Overall", 222],
  ["Attack", 197],
  ["Defence", 199],
  ["Strength", 198],
  ["Hitpoints", 203],
  ["Ranged", 200],
  ["Prayer", 201],
  ["Magic", 202],
  ["Cooking", 212],
  ["Woodcutting", 214],
  ["Fletching", 208],
  ["Fishing", 211],
  ["Firemaking", 213],
  ["Crafting", 207],
  ["Smithing", 210],
  ["Mining", 209],
  ["Herblore", 205],
  ["Agility", 204],
  ["Thieving", 206],
  ["Slayer", 216],
  ["Farming", 217],
  ["Runecraft", 215],
  ["Hunter", 220],
  ["Construction", 221],
  ["Sailing", 228],
  ["League Points", 5857],
  ["Bounty Hunter - Hunter", 5854],
  ["Bounty Hunter - Rogue", 5855],
  ["Clue Scrolls (all)", 5853],
  ["LMS - Rank", 5856],
  ["PvP Arena - Rank", 5859],
  ["Soul Wars Zeal", 5858],
  ["Rifts closed", 5860],
  ["Colosseum Glory", 5862],
  ["Collections Logged", 6390],
];

/** `hiscores_bosses_info`: a name, a sprite and what counts the kills. */
const BOSSES_TABLE = 81;

/** These have another name on the hiscores. */
const HISCORE_NAMES: { readonly [name: string]: string } = {
  "Bryophyta chests opened": "Bryophyta",
  "Doom of Mokhaiotl: Deep delves": "Doom of Mokhaiotl",
  "Obor chests opened": "Obor",
};

const Bosses = Schema.Array(Schema.Tuple([Schema.String, Schema.Finite])).check(
  // Fewer means the table is no longer what we think it is.
  Schema.isMinLength(70),
);

export const readHiscoreSprites = Effect.fn("readHiscoreSprites")(function* () {
  const rows = yield* (yield* GameCache).rows(BOSSES_TABLE);
  const bosses = yield* Schema.decodeUnknownEffect(Bosses)(
    rows.map(({ columns }) => [columns.get(0), columns.get(1)]),
  ).pipe(asSourceError("Game cache"));
  return [
    ...OTHER_SPRITES,
    ...bosses.map(
      ([name, sprite]) => [HISCORE_NAMES[name] ?? name, sprite] as const,
    ),
  ];
});
