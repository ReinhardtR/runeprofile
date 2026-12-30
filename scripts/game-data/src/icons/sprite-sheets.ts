import { Console, Effect, Option } from "effect";
import { Base64 } from "effect/encoding";

import { GameCache } from "../cache/game-cache.ts";
import { SourceError } from "../platform/source-error.ts";
import { readHiscoreSprites } from "./hiscore-sprites.ts";
import { encodePng } from "./png.ts";

/** Base64 PNGs by name. */
export type Sheet = ReadonlyMap<string, string>;

const CLAN_RANK_GRAPHIC = 3798;

const drawSheet = Effect.fn("drawSheet")(function* (
  kind: string,
  sprites: Iterable<readonly [name: string, sprite: number]>,
) {
  const cache = yield* GameCache;
  const sheet = new Map<string, string>();
  for (const [name, sprite] of sprites) {
    const image = yield* cache.sprite(sprite);
    if (Option.isNone(image)) {
      yield* Console.error(
        `No sprite in cache for ${kind}${name} (sprite ${sprite})`,
      );
      continue;
    }
    sheet.set(name, Base64.encode(encodePng(image.value)));
  }
  return sheet;
});

export const drawHiscoreIcons = Effect.flatMap(
  readHiscoreSprites(),
  (sprites) => drawSheet("", sprites),
);

export const drawClanRankIcons = Effect.gen(function* () {
  const graphics = yield* (yield* GameCache).enum(CLAN_RANK_GRAPHIC);
  if (Option.isNone(graphics)) {
    return yield* new SourceError({
      source: "Game cache",
      problem: `no enum ${CLAN_RANK_GRAPHIC} with the clan ranks`,
    });
  }
  return yield* drawSheet(
    "clan rank ",
    [...graphics.value].map(([rank, sprite]) => [String(rank), Number(sprite)]),
  );
});

/** Escaped as Java's Gson does it, which wrote the files we have. */
const quote = (text: string) =>
  JSON.stringify(text).replace(
    /[<>&='\u2028\u2029]/g,
    (character) =>
      `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

export const renderSheet = (sheet: Sheet): string =>
  `{${[...sheet].map(([name, icon]) => `${quote(name)}:${quote(icon)}`).join(",")}}`;

export const compareSheets = (before: Sheet, after: Sheet) => ({
  added: [...after.keys()].filter((name) => !before.has(name)),
  changed: [...after]
    .filter(([name, icon]) => before.has(name) && before.get(name) !== icon)
    .map(([name]) => name),
  removed: [...before.keys()].filter((name) => !after.has(name)),
});
